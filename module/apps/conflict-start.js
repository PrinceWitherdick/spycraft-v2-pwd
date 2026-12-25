import { formDialog } from "../actions/check.js";
import { secondGcRefused, startConflict } from "../actions/conflict.js";
import { SETUP } from "../actions/conflict/constants.js";
import { keyOptions, t } from "../i18n.js";
import { PURSUITS, PURSUIT_TYPES } from "../rules/conflict-play.js";
import {
	DIALOG_SETUP, QUICK_TYPES, QUIET_TYPES, combatSides, lastStart, matchesSearch, rememberStart, sortCandidates, startCondition, startRole
} from "../rules/conflict-start.js";
import {
	ACCESS, APPROACHES, CONFLICT_KEYS, INTERROGATION_RISK, MANHUNT_RADIUS, PUBLICITY, ROOM_GRADES
} from "../rules/conflicts.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { bookArtPaths } from "../importer/book-text.js";
import { askUsing } from "./conflict-using.js";

/** The roles for a second, third and fourth hunting group in a chain or a hunt (p366, p385). */
const HUNTER_ROLES = Object.freeze(["predator2", "predator3", "predator4"]);

/** The actors that may take a side. */
const SIDE_TYPES = Object.freeze(["agent", "npc", "vehicle", "organization"]);

/**
 * Each setup field's choices, by key (an approach's by type): the dialog's (M161 item 2) and the GC's drawer's. A
 * dialog field with none is a number or a tick.
 */
export const FIELD_OPTIONS = Object.freeze({
	room: () => keyOptions(ROOM_GRADES, "spycraft.conflict.room"),
	approach: (type) => keyOptions(Object.keys(APPROACHES[type] ?? {}), "spycraft.conflict.approaches"),
	access: () => keyOptions(ACCESS, "spycraft.conflict.access"),
	force: () => keyOptions(["mental", "physical"], "spycraft.conflict.force"),
	risk: () => keyOptions(Object.keys(INTERROGATION_RISK), "spycraft.conflict.risk"),
	radius: () => keyOptions(Object.keys(MANHUNT_RADIUS), "spycraft.conflict.radius"),
	authority: () => keyOptions(Object.keys(PUBLICITY.authority), "spycraft.conflict.authority"),
	notoriety: () => keyOptions(Object.keys(PUBLICITY.notoriety), "spycraft.conflict.notoriety")
});

/**
 * Each type's few setup fields, for the dialog (M161 item 2), at the type's starting setup.
 * @returns {{type: string, hint: string, fields: object[]}[]}
 */
function setupGroups() {
	return CONFLICT_KEYS.filter((type) => DIALOG_SETUP[type]?.length).map((type) => {
		// What must hold before this type can start at all (a manhunt, p384–385), said under its fields.
		const condition = startCondition(type);
		return {
			type,
			hint: condition ? t(condition.key, condition.data) : "",
			fields: DIALOG_SETUP[type].map((key) => {
				const value = SETUP[type]?.[key];
				return {
					id: `${type}-${key}`, name: `setup.${type}.${key}`, key, value, label: t(`spycraft.conflict.fields.${key}`),
					options: FIELD_OPTIONS[key]?.(type) ?? null, checkbox: typeof value === "boolean"
				};
			})
		};
	});
}

/**
 * Who can take a side (M161 item 1): the scene's tokens, then every agent, NPC, vehicle and organization in the world.
 * Each starts on the side whoever opened the dialog gave it, or the GC's controlled tokens on the Predator's and their
 * targets on the Prey's.
 * @param {{a?: string[], b?: string[]}} preset
 * @returns {object[]}
 */
function candidatesFor(preset) {
	const seen = new Set();
	const candidates = [];
	const controlled = (canvas?.tokens?.controlled ?? []).map((token) => token.actor?.uuid).filter(Boolean);
	const targeted = [...(game.user.targets ?? [])].map((token) => token.actor?.uuid).filter(Boolean);
	const add = (actor, onScene) => {
		if (!actor || seen.has(actor.uuid) || !SIDE_TYPES.includes(actor.type)) return;
		seen.add(actor.uuid);
		candidates.push({
			uuid: actor.uuid, name: actor.name, img: actor.img, onScene,
			kind: game.i18n.localize(CONFIG.Actor.typeLabels?.[actor.type] ?? actor.type),
			role: startRole(actor.uuid, { controlled, targeted, preset })
		});
	};
	for (const token of canvas?.scene?.tokens ?? []) add(token.actor, true);
	// One named by whoever opened the dialog, though not on this scene (a vehicle's sheet, another scene's fight).
	for (const uuid of [...(preset.a ?? []), ...(preset.b ?? [])]) add(fromUuidSync(uuid), false);
	for (const actor of game.actors) add(actor, false);
	return sortCandidates(candidates);
}

/**
 * Wire the dialog: the type shows its own setup, the quick and quiet ticks and the pursuit; the search narrows the
 * list; "Same as the last" fills the labels and setup from the last conflict of the type (M161 items 1–3, 6, 7).
 * @param {HTMLElement} root
 */
function wireDialog(root) {
	const form = root.querySelector(".spycraft-new-conflict-dialog");
	if (!form) return;
	const memory = JSON.parse(form.dataset.memory || "{}");
	const listed = (key) => String(form.dataset[key] ?? "").split(" ").filter(Boolean);
	const type = () => form.querySelector("[name=type]")?.value ?? "";
	const art = JSON.parse(form.querySelector("[data-art]")?.dataset.art || "{}");
	const picture = form.querySelector(".spycraft-conflict__art--pick");
	const show = () => {
		const current = type();
		// The type's picture, hidden for a type the import has none for.
		if (picture) {
			picture.hidden = !art[current];
			if (art[current]) picture.src = art[current];
		}
		for (const group of form.querySelectorAll("[data-setup-type]")) group.hidden = group.dataset.setupType !== current;
		const toggle = (selector, on) => {
			const element = form.querySelector(selector);
			if (!element) return;
			element.hidden = !on;
			if (!on) for (const box of element.querySelectorAll("input[type=checkbox]")) box.checked = false;
		};
		toggle("[data-quick]", listed("quickTypes").includes(current));
		toggle("[data-quiet]", listed("quietTypes").includes(current));
		const pursuit = form.querySelector("[data-pursuit]");
		if (pursuit) pursuit.hidden = !listed("pursuitTypes").includes(current);
		const same = form.querySelector("[data-same-as-last]");
		if (same) {
			same.hidden = !lastStart(memory, current);
			same.textContent = "";
			same.append(Object.assign(document.createElement("i"), { className: "fa-solid fa-clock-rotate-left", inert: true }), " ",
				t("spycraft.conflict.starting.sameAsLast", { type: t(`spycraft.conflict.types.${current}`) }));
		}
	};
	form.querySelector("[name=type]")?.addEventListener("change", show);
	show();
	form.querySelector("[data-same-as-last]")?.addEventListener("click", () => {
		const last = lastStart(memory, type());
		if (!last) return;
		for (const role of ["predator", "prey"]) {
			const input = form.querySelector(`[name="${role}.label"]`);
			if (input && last.labels?.[role]) input.value = last.labels[role];
		}
		for (const [key, value] of Object.entries(last.setup ?? {})) {
			const input = form.querySelector(`[name="setup.${type()}.${key}"]`);
			if (!input) continue;
			if (input.type === "checkbox") input.checked = Boolean(value);
			else input.value = String(value);
		}
	});
	const search = form.querySelector("[name=search]");
	search?.addEventListener("input", () => {
		for (const row of form.querySelectorAll(".spycraft-new-conflict__candidates li")) {
			// One already given a side stays in sight.
			row.hidden = !matchesSearch(row.dataset.name, search.value) && !row.querySelector("select")?.value;
		}
	});
	// Enter in the search box narrows the list; it doesn't start the conflict.
	search?.addEventListener("keydown", (event) => {
		if (event.key === "Enter") event.preventDefault();
	});
}

/**
 * Ask the GC for a new conflict and start it (M161): its type and the type's own setup, its sides from the map and
 * the world, and whether to settle it the quick way or keep its Prey in the dark.
 * @param {{type?: string, combat?: string, sides?: {a?: string[], b?: string[]}}} [preset] A chase out of a fight or
 *   from a vehicle's sheet.
 * @returns {Promise<{id: string, quick: boolean}|null>}
 */
export async function askNewConflict(preset = {}) {
	// A second GC on Foundry 13 is told before filling it in that it can't start one (F-324).
	if (!game.user.isGM || secondGcRefused()) return null;
	const candidates = candidatesFor(preset.sides ?? {});
	const memory = getSetting(SETTINGS.conflictLastStart) ?? {};
	const combat = preset.combat ? game.combats.get(preset.combat) : null;
	const type = preset.type ?? CONFLICT_KEYS[0];
	// The book's picture for each type the GC imported one for (module/importer/book-art.js).
	const pictures = await bookArtPaths();
	const art = Object.fromEntries(CONFLICT_KEYS.map((key) => [key, pictures[`conflict.${key}`]]).filter(([, path]) => path));
	const form = await formDialog("new-conflict", {
		type,
		art: Object.keys(art).length ? JSON.stringify(art) : "",
		typeArt: art[type] ?? "",
		typeOptions: keyOptions(CONFLICT_KEYS, "spycraft.conflict.types"),
		pursuitOptions: keyOptions(PURSUITS, "spycraft.conflict.pursuits"),
		pursuitTypes: PURSUIT_TYPES.map((key) => t(`spycraft.conflict.types.${key}`)).join(", "),
		pursuitKeys: PURSUIT_TYPES.join(" "),
		quickTypes: QUICK_TYPES.join(" "),
		quietTypes: QUIET_TYPES.join(" "),
		memory: JSON.stringify(memory),
		combat: combat?.id ?? "",
		combatName: combat ? (combat.scene?.name ?? combat.id) : "",
		setupGroups: setupGroups(),
		roleOptions: [
			{ value: "", label: "—" },
			{ value: "predator", label: t("spycraft.conflict.roles.predator") },
			{ value: "prey", label: t("spycraft.conflict.roles.prey") },
			...HUNTER_ROLES.map((role, index) => ({ value: role, label: t("spycraft.conflict.hunter", { number: index + 2 }) }))
		],
		candidates
	}, t("spycraft.conflict.newTitle"), {
		label: t("spycraft.conflict.start"), icon: "fa-solid fa-chess-knight", okIcon: "fa-solid fa-flag", width: 880,
		render: (_event, dialog) => wireDialog(dialog.element)
	});
	if (!form) return null;
	const data = foundry.utils.expandObject(form);
	const members = (role) => Object.entries(data.role ?? {}).filter(([, value]) => value === role).map(([index]) => candidates[Number(index)]?.uuid).filter(Boolean);
	const sides = Object.fromEntries([["a", "predator"], ["b", "prey"]].map(([key, role]) => [key, {
		actors: members(role),
		label: data[role]?.label ?? "",
		bonus: Number(data[role]?.bonus) || 0
	}]));
	// More hunting groups make a chain or several hunters after one Prey (p366, p385).
	const hunters = HUNTER_ROLES.map((role) => ({ actors: members(role), label: "", bonus: 0 }));
	const setup = data.setup?.[data.type] ?? {};
	// What each side uses, where that isn't clear (M200). Closing it starts nothing.
	const using = await askUsing(data.type, { sides, hunters }, setup);
	if (!using) return null;
	const answer = await startConflict({
		type: data.type, name: data.name, pursuit: data.pursuit, sides: using.sides, hunters: using.hunters, setup,
		combat: data.combat ?? "", quiet: Boolean(data.quiet) && QUIET_TYPES.includes(data.type), dialog: true
	});
	if (!answer?.id) {
		// Those put at the wheel for it go back.
		await using.unseat();
		return null;
	}
	// The next conflict of this type can start the same way (M161 item 7).
	await setSetting(SETTINGS.conflictLastStart, rememberStart(memory, {
		type: data.type, labels: { predator: data.predator?.label ?? "", prey: data.prey?.label ?? "" }, setup
	}));
	return { id: answer.id, quick: Boolean(data.quick) && QUICK_TYPES.includes(data.type) };
}

/**
 * The dialog's sides for a chase out of a fight (M161 item 4): the team and its friends as the Predator, those hostile
 * to it as the Prey.
 * @param {Combat} combat
 * @returns {{a: string[], b: string[]}}
 */
export function sidesFromCombat(combat) {
	return combatSides([...(combat?.combatants ?? [])].map((combatant) => ({
		uuid: combatant.actor?.uuid ?? "",
		disposition: combatant.token?.disposition ?? 0,
		players: Boolean(combatant.actor?.hasPlayerOwner)
	})));
}
