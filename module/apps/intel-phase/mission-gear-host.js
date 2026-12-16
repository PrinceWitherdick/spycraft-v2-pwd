import { currentMission, inIntelPhase } from "../../actions/campaign.js";
import { formDialog } from "../../actions/check.js";
import { playerAgents } from "../../actions/action-dice.js";
import { CATEGORY_LETTERS } from "../../config.js";
import { WEAPON_CATEGORIES } from "../../rules/weapons.js";
import { t, warn } from "../../i18n.js";
import { takeTeamPick } from "../../actions/intel-phase.js";
import { ownedCopy } from "../../actions/pick-items.js";
import { anotherButton, heldByKey, heldFor, pickButton } from "../../rules/gear-picker.js";
import { pickModeCaliber, raisedPickOpen, raisedPicksOver } from "../../rules/gear.js";
import { missionPickFit, missionPicksHeld, pickRoom, sumUpRoom, teamPickPool } from "../../rules/intel-phase.js";
import { toolLimit } from "../../rules/organizations.js";
import { caliberNumeral } from "../../rules/wealth.js";
import { categoryLabel } from "../../sheets/gear-labels.js";
import { GearPicker, gearPickerCatalog } from "../GearPicker.js";
import { adoptOnRender } from "../window-owner.js";

/**
 * The gear picker (module/apps/GearPicker.js) opened from the Intel Phase window for one agent's mission gear
 * (p220–221): each entry's buttons take it as a mission pick or as the team pick, and the sidebar counts the picks left
 * in each category. Players own their agents, so the items are made on the agent from here; the board on every other
 * client redraws from the item hooks.
 */

/** The sources this picker hands out. Reserve picks and Common Items are counts and names, kept in the picks window. */
const SOURCES = Object.freeze(["mission", "team"]);

/** The button that takes a mission pick a Caliber higher (F-202): a mission pick whose mode is "up". */
const RAISED = "up";

/** Open pickers by actor id, so the item hooks can redraw them. */
const PICKERS = new Map();

/** The catalog, read once while any picker is open. */
let catalog = null;

/** @returns {boolean} Whether any agent's mission gear picker is open. */
export const missionPickersOpen = () => PICKERS.size > 0;

/** A value from a map, made the first time it's asked for. */
const remember = (cache, key, make) => {
	if (!cache.has(key)) cache.set(key, make());
	return cache.get(key);
};

/**
 * What an agent's mission gear holds, and how each entry fits. Most entries share a kind, category and Caliber, so each
 * fit and each button's words are worked out once per reading.
 * @param {Actor} actor
 */
export function missionPickState(actor) {
	const { loadout, toolLimits } = actor.system;
	const { picks } = loadout;
	const inPhase = inIntelPhase();
	const heldItems = heldByKey(actor.items.filter((item) => SOURCES.includes(item.system.pick?.source)));

	const pool = teamPickPool(playerAgents().map((agent) => ({
		id: agent.id,
		teamPick: agent.system.gear?.teamPick ?? "",
		teamItems: agent.items.filter((item) => item.system.pick?.source === "team").map((item) => ({ category: item.system.pickCategory }))
	})));
	// In a Sum Up's extra Intel Phase the analyst only exchanges gear they chose, and no one takes a team pick (p73).
	const { sumUp } = currentMission();
	const heldNow = missionPicksHeld(actor.items.map((item) => item.system.pick?.source ?? ""));
	// Under Long-Term Gear the picks brought are held to their total alone, whatever their categories (p224).
	const totalLeft = Math.max(0, picks.total.allowed - picks.total.spent);
	const usualRoom = (category) => (loadout.longTerm ? totalLeft : pickRoom(picks, category).total);
	const roomIn = (category) => sumUpRoom({ sumUp, actorId: actor.id, heldNow, room: usualRoom(category) });
	const teamOpen = (category) => !sumUp && Boolean(pool.find((entry) => entry.category === category)?.open);
	// A kit may come from any category (p213): it fits wherever there's room.
	const categoriesOf = (entry) => (entry.type === "kit" ? CATEGORY_LETTERS : entry.category ? [entry.category] : []);
	const caliberLimit = (source) => (source === "team" ? loadout.teamCaliber : loadout.missionCaliber);
	const fitIn = (entry, source, category) => missionPickFit({
		caliber: entry.caliber,
		room: source === "team" ? (teamOpen(category) ? 1 : 0) : roomIn(category),
		caliberLimit: caliberLimit(source),
		toolLimit: toolLimit(toolLimits, category),
		inPhase
	});
	const fitsByKey = new Map();
	const fitFor = (entry, source) => remember(fitsByKey, `${source}|${entry.type === "kit" ? "kit" : entry.category}|${entry.caliber}`, () => {
		const fits = categoriesOf(entry).map((category) => fitIn(entry, source, category));
		return fits.find((fit) => fit.fits) ?? fits[0] ?? { fits: false, reason: "noRoom" };
	});
	// A mission pick taken a Caliber higher, as a feat or ability allows (Gear Prep, Spy vs. Spy, Custom Ride, Heavily
	// Armed, Cutting Edge, Big Stick; p39, p50, p51, p52, p74, p80; F-202): only an entry above the mission's Caliber, in
	// a category with room, while an allowance for it is left. A kit's category is chosen as it's taken, so it isn't one.
	const raisedLimit = pickModeCaliber("up", loadout.missionCaliber);
	const proficiencyOf = (entry) => (entry.type === "weapon" ? WEAPON_CATEGORIES[entry.system?.category]?.proficiency ?? "" : "");
	const raisedFor = (entry) => {
		if (entry.type === "kit" || !entry.category || !(Number(entry.caliber) > loadout.missionCaliber)) return null;
		if (!raisedPickOpen(loadout.raised, { category: entry.category, proficiency: proficiencyOf(entry) })) return null;
		return missionPickFit({ caliber: entry.caliber, room: roomIn(entry.category), caliberLimit: raisedLimit, toolLimit: toolLimit(toolLimits, entry.category), inPhase });
	};
	const raisedHint = t("spycraft.gearPicker.raisedHint", { caliber: caliberNumeral(raisedLimit) });
	const sourceLabels = Object.fromEntries(SOURCES.map((source) => [source, t(`spycraft.pickSources.${source}`)]));
	const putBack = t("spycraft.intelPhase.putBack");
	const anotherLabel = t("spycraft.gearPicker.another");
	const anotherHint = t("spycraft.gearPicker.anotherHint");
	const tooltips = new Map();
	const fitTooltip = (source, fit) => remember(tooltips, `${source}|${fit.reason}`, () => (fit.fits ? t(`spycraft.intelPhase.take.${source}`)
		: t(`spycraft.intelPhase.fit.${fit.reason}`, { caliber: caliberNumeral(caliberLimit(source)) })));
	return {
		stateOf(entry) {
			const held = heldFor(heldItems, entry);
			// One held as a pick a Caliber higher presses that button, not the plain mission pick's.
			const raisedItem = held?.system.pick.source === "mission" && held.system.pick.mode === "up" ? held : null;
			const item = raisedItem ? undefined : held;
			const mission = fitFor(entry, "mission");
			const team = fitFor(entry, "team");
			const raised = raisedItem ? null : raisedFor(entry);
			const button = (source, fit) => pickButton(source, sourceLabels[source], item, (pressed) => (pressed ? putBack : fitTooltip(source, fit)));
			const fits = mission.fits || team.fits || Boolean(raised?.fits);
			return {
				fits,
				// Why it doesn't fit, for the row's badge (F-057).
				reason: fits ? "" : mission.reason,
				held: Boolean(held),
				buttons: [
					button("mission", mission),
					...(raisedItem ? [{ source: RAISED, label: t("spycraft.gearPicker.raised"), pressed: true, tooltip: putBack, itemId: raisedItem.id }]
						: raised?.fits ? [{ source: RAISED, label: t("spycraft.gearPicker.raised"), pressed: false, tooltip: raisedHint, itemId: "" }] : []),
					...(team.fits || item?.system.pick.source === "team" ? [button("team", team)] : []),
					// Two picks may buy two of one item, and the pressed button only puts one back.
					...(item?.system.pick.source === "mission" && mission.fits ? [anotherButton("mission", anotherLabel, anotherHint)] : [])
				]
			};
		},
		status: () => [
			...picks.categories.filter((entry) => entry.class || entry.spent).map((entry) => ({
				// Used of the class's own, as the sidebar's "Picks used" heading reads (M209): what the Charisma picks took is theirs.
				label: t("spycraft.intelPhase.categoryLine", { category: categoryLabel(entry.key), used: entry.spent - (entry.charisma ?? 0), class: entry.class }),
				over: entry.over > 0
			})),
			...(picks.charisma.bonus ? [{
				label: t("spycraft.intelPhase.charismaLine", { used: picks.charisma.used, bonus: picks.charisma.bonus }),
				over: false
			}] : []),
			{ label: t("spycraft.loadout.total", picks.total), over: picks.total.spent > picks.total.allowed },
			...(loadout.raised?.allowed.length ? [{
				label: t("spycraft.gearPicker.raisedLine", {
					taken: loadout.raised.taken.length,
					allowed: loadout.raised.allowed.reduce((sum, entry) => sum + Math.max(0, Math.trunc(entry.picks) || 0), 0)
				}),
				over: raisedPicksOver(loadout.raised.taken, loadout.raised.allowed) > 0
			}] : []),
			...(sumUp ? [{ label: t(sumUp.by === actor.id ? "spycraft.sumUp.exchange" : "spycraft.sumUp.notYours", { count: Math.max(0, sumUp.held - heldNow) }), over: sumUp.by !== actor.id }] : []),
			...(inPhase ? [] : [{ label: t("spycraft.loadout.intelOver"), over: true }])
		],
		fitFor,
		fitIn,
		roomIn,
		raisedFor
	};
}

/**
 * Ask which category a kit's pick comes from (p213). A player is offered those it fits: with an agent's own picks left
 * or, for the team pick, one of the categories its three agents gave (p221), and within the Caliber and the Tools there.
 * @param {object} entry
 * @param {string} source
 * @param {ReturnType<typeof missionPickState>} state Its room in each category, as the picks are counted now (Long-Term
 *   Gear's total, a Sum Up's exchange).
 * @returns {Promise<string|null>}
 */
async function kitCategory(entry, source, state) {
	const team = source === "team";
	const options = CATEGORY_LETTERS.filter((category) => game.user.isGM || state.fitIn(entry, source, category).fits)
		.map((category) => ({
			value: category,
			label: team ? categoryLabel(category) : `${categoryLabel(category)} (${t("spycraft.intelPhase.left", { count: state.roomIn(category) })})`
		}));
	if (!options.length) return null;
	const form = await formDialog("kit-category", { name: entry.name, options }, t("spycraft.intelPhase.kitCategory"), {
		label: t(`spycraft.intelPhase.take.${source}`), icon: "fa-solid fa-toolbox", okIcon: "fa-solid fa-check"
	});
	return form?.category ?? null;
}

/**
 * Take an entry as mission gear, or put it back.
 * @param {Actor} actor
 * @param {object} entry
 * @param {{source: string, itemId: string, pressed: boolean}} button
 * @returns {Promise<boolean>} Whether an item was made, moved or put back: the item hooks redraw the picker for it.
 */
export async function chooseMissionGear(actor, entry, { source, itemId, pressed }) {
	if (![...SOURCES, RAISED].includes(source) || !actor.isOwner) return false;
	if (pressed && itemId) {
		const item = actor.items.get(itemId);
		if (!item) return false;
		const { bringKeptGear, keepsGear, removeGear } = await import("../../actions/gear.js");
		// Under Long-Term Gear the agent owns it: put back, it's left behind, not handed in (p224).
		if (keepsGear(actor) && await bringKeptGear(item, false)) return true;
		return (await removeGear(actor, [item])) > 0;
	}
	// The GC may hand out what doesn't fit; a player is held to the rules.
	const state = missionPickState(actor);
	if (source === RAISED) return takeRaisedPick(actor, entry, itemId, state);
	const fit = state.fitFor(entry, source);
	if (!fit.fits && !game.user.isGM) {
		const { teamCaliber, missionCaliber } = actor.system.loadout;
		warn(`spycraft.intelPhase.fit.${fit.reason}`, { caliber: caliberNumeral(source === "team" ? teamCaliber : missionCaliber) });
		return false;
	}
	const document = await fromUuid(entry.uuid);
	if (!document) return false;
	let category = "";
	if (document.type === "kit") {
		category = await kitCategory(entry, source, state);
		if (!category) return false;
	}
	// A player's team pick is made on the GC's client, so two players can't both take it.
	if (source === "team" && !game.user.isGM) return takeTeamPick(actor, { uuid: entry.uuid, itemId, category });
	// An item the agent already holds from elsewhere moves to this pick instead of being made twice.
	const existing = itemId ? actor.items.get(itemId) : null;
	if (existing) return Boolean(await existing.update({ "system.pick.source": source, ...(category ? { "system.pick.category": category } : {}) }));
	return (await actor.createEmbeddedDocuments("Item", [ownedCopy(document, { source, category })])).length > 0;
}

/**
 * Take an entry as a mission pick a Caliber higher (F-202): the pick counts in its category as any mission pick, and the
 * loadout holds it to the feats' and abilities' allowance (raisedPicksOver).
 * @param {Actor} actor
 * @param {object} entry
 * @param {string} itemId The item held for it already, from elsewhere, which moves to this pick.
 * @param {ReturnType<typeof missionPickState>} state
 * @returns {Promise<boolean>}
 */
async function takeRaisedPick(actor, entry, itemId, state) {
	const fit = state.raisedFor(entry);
	if (!fit?.fits && !game.user.isGM) {
		warn("spycraft.gearPicker.raisedRefused", { name: entry.name, caliber: caliberNumeral(pickModeCaliber("up", actor.system.loadout.missionCaliber)) });
		return false;
	}
	const document = await fromUuid(entry.uuid);
	if (!document) return false;
	const existing = itemId ? actor.items.get(itemId) : null;
	if (existing) return Boolean(await existing.update({ "system.pick.source": "mission", "system.pick.mode": "up" }));
	const data = ownedCopy(document, { source: "mission" });
	data.system.pick.mode = "up";
	return (await actor.createEmbeddedDocuments("Item", [data])).length > 0;
}

/**
 * The picker host for an agent's mission gear.
 * @param {Actor} actor
 * @returns {import("../GearPicker.js").GearPickerHost}
 */
function missionGearHost(actor) {
	return {
		id: `intel-${actor.id}`,
		get title() {
			return t("spycraft.intelPhase.pickerTitle", { name: actor.name });
		},
		catalog: () => (catalog ??= gearPickerCatalog()),
		state: () => missionPickState(actor),
		// The picker disables the pressed button. A choice that changed an item is redrawn by the item hooks
		// (module/apps/IntelPhaseApp.js); a cancelled, refused or failed one changes nothing for them, so it's redrawn here.
		async choose(entry, button) {
			let changed = false;
			try {
				changed = await chooseMissionGear(actor, entry, button);
			} finally {
				if (!changed) await PICKERS.get(actor.id)?.refresh();
			}
		}
	};
}

/**
 * Open the mission gear picker for an agent, or bring it forward.
 * @param {Actor} actor
 * @returns {Promise<GearPicker|null>}
 */
export async function openMissionPicker(actor) {
	if (actor?.type !== "agent" || !actor.isOwner) return null;
	let picker = PICKERS.get(actor.id);
	if (!picker) {
		picker = new GearPicker(missionGearHost(actor));
		PICKERS.set(actor.id, picker);
		// Closed, it's forgotten, and the catalog with the last one, so a reopened picker sees new homebrew.
		picker.addEventListener("close", () => {
			PICKERS.delete(actor.id);
			if (!PICKERS.size) catalog = null;
		}, { once: true });
	}
	adoptOnRender(picker);
	await picker.render({ force: true });
	picker.bringToFront();
	return picker;
}

/**
 * Redraw the open pickers when what they read changes: an agent's items, the team's picks, the phase.
 * @param {string} [actorId] Only this agent's picker, when the change is theirs alone.
 */
export function refreshMissionPickers(actorId) {
	if (actorId) PICKERS.get(actorId)?.refresh();
	else for (const picker of PICKERS.values()) picker.refresh();
}
