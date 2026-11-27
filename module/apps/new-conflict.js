import { formDialog } from "../actions/check.js";
import { startConflict } from "../actions/conflict.js";
import { t } from "../i18n.js";
import { PURSUITS, PURSUIT_TYPES, sceneRoles } from "../rules/conflict-play.js";
import { CONFLICT_KEYS } from "../rules/conflicts.js";

/** The roles for a second, third and fourth hunting group in a chain or a hunt (p366, p385). */
const HUNTER_ROLES = Object.freeze(["predator2", "predator3", "predator4"]);

/**
 * Choices for a select, localized under a prefix.
 * @param {string[]} keys
 * @param {string} prefix
 */
const choices = (keys, prefix) => keys.map((key) => ({ value: key, label: t(`${prefix}.${key}`) }));

/**
 * The actors a new conflict may put on a side: those with a token on the scene, the world's agents, and its
 * organizations. An organization on a side gives it its Ratings, as the Prey of an infiltration (p377).
 * @returns {{uuid: string, name: string, img: string}[]}
 */
function conflictCandidates() {
	const seen = new Set();
	const candidates = [];
	const add = (actor) => {
		if (!actor || seen.has(actor.uuid) || !["agent", "npc", "vehicle", "organization"].includes(actor.type)) return;
		seen.add(actor.uuid);
		candidates.push({ uuid: actor.uuid, name: actor.name, img: actor.img });
	};
	for (const token of canvas?.scene?.tokens ?? []) add(token.actor);
	for (const actor of game.actors.filter((entry) => entry.type === "agent")) add(actor);
	for (const actor of game.actors.filter((entry) => entry.type === "organization")) add(actor);
	return candidates;
}

/**
 * The roles the GC's selection on the scene gives (module/rules/conflict-play.js sceneRoles): the controlled tokens
 * the Predator, the targeted ones the Prey.
 * @returns {Record<string, string>}
 */
function selectedRoles() {
	const uuids = (tokens) => [...(tokens ?? [])].map((token) => token.actor?.uuid).filter(Boolean);
	const controlled = globalThis.canvas?.ready ? uuids(canvas.tokens?.controlled) : [];
	return sceneRoles(controlled, uuids(game.user?.targets));
}

/**
 * Open the New Conflict dialog and start the conflict it describes (GC). The ConflictTracker's New button and the GC
 * Toolkit's Dramatic Conflicts panel both open it; each shows the tracker on the answer itself, so this doesn't import
 * the tracker. A Prey who held out is warned of by conflictAction (spycraft.conflict.barred).
 * @param {object} [options]
 * @param {string} [options.type] The type the dialog opens on.
 * @param {Record<string, string>} [options.roles] Roles already chosen, by actor uuid. With none given, the scene's
 *   selection chooses them.
 * @returns {Promise<object|null>} startConflict's answer, or null if the GC closed the dialog.
 */
export async function openNewConflict({ type = "", roles = null } = {}) {
	const candidates = conflictCandidates();
	const chosen = roles ?? selectedRoles();
	const roleOptions = [
		...choices(["predator", "prey"], "spycraft.conflict.roles"),
		...HUNTER_ROLES.map((role, index) => ({ value: role, label: t("spycraft.conflict.hunter", { number: index + 2 }) }))
	];
	const known = new Set(roleOptions.map((option) => option.value));
	// A uuid that isn't a candidate, or a role that isn't one, is ignored.
	for (const candidate of candidates) candidate.role = known.has(chosen[candidate.uuid]) ? chosen[candidate.uuid] : "";
	const form = await formDialog("new-conflict", {
		type: CONFLICT_KEYS.includes(type) ? type : "",
		typeOptions: choices(CONFLICT_KEYS, "spycraft.conflict.types"),
		pursuitOptions: choices(PURSUITS, "spycraft.conflict.pursuits"),
		pursuitTypes: PURSUIT_TYPES.map((key) => t(`spycraft.conflict.types.${key}`)).join(", "),
		roleOptions,
		candidates
	}, t("spycraft.conflict.newTitle"), { label: t("spycraft.conflict.start"), icon: "fa-solid fa-chess-knight", okIcon: "fa-solid fa-flag" });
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
	return (await startConflict({ type: data.type, name: data.name, pursuit: data.pursuit, sides, hunters })) ?? null;
}
