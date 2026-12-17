import { packDocumentByName, packEntries } from "../apps/pack-entries.js";
import { postNote } from "../chat/cards.js";
import { t } from "../i18n.js";
import { askOrRun } from "../queries.js";
import { contactsAdded, ruleContactCount, ruleContactData } from "../rules/contacts.js";
import { boostedFacts } from "../rules/feat-picks.js";
import { endsWithMission, lendPlan, lendableFeats, lentInForce, temporaryFeatChoices } from "../rules/lent-feats.js";
import { parsePrerequisites } from "../rules/prerequisites.js";
import { PERIOD_HOOK } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { playerAgents } from "./action-dice.js";
import { chooseMany, chooseOption } from "./check.js";
import { refuse } from "./check-results.js";
import { epochs, registerActionPart, runningCombats } from "./feat-rules.js";
import { combatantOf } from "./initiative.js";
import { actorToken, actorsInPlay } from "./scene.js";
import { holdersOf, sideOf } from "./team-rules.js";
import { MISSION_END_ORDER, registerMissionEnd } from "./mission-steps.js";

/**
 * Building-area rules that act in the world (M44): feats lent to the team as
 * temporary feats (Professor, Trailblazer, Fire Team, p43, p45, p73; the pure
 * part is module/rules/lent-feats.js), and the contacts a feat's or ability's
 * action adds to the Dossier (the Contacts feats, Connected, p33, p203–207).
 *
 * A lent feat is a copy of the feat on the borrower, held as a temporary feat with
 * its prerequisites waived, and the flag `lent` ({per, until, from, source}). It
 * counts only in the session or combat it was lent for, and the active GC's client
 * deletes it once that's over. Teammates are the players' agents (or, with none,
 * the agents on the holder's side of the scene); in a fight, the holder's side in
 * it. The GC settles anyone else.
 *
 * A class ability's temporary feat for the mission (SWAT, Smooth Operator, Art of War…, p31, p173) is a feat of
 * the tree it names, picked from the feats compendium, held the same way, stamped for the mission, and cleared as
 * a new one starts. Unlike a lent feat, its prerequisites must be met (p173).
 */

/** The query a player's client sends the GC to lend feats to the team. */
const LEND_QUERY = `${SYSTEM_ID}.lendFeats`;

/** The flag on a combat once Fire Team's feats have been lent in it. */
const COMBAT_FLAG = "lentFeats";

/** The flag on a combat once an action has lent feats for it (Fight Club, p68; M106). */
const LENT_IN_FLAG = "lentInCombat";

/**
 * A feat item as module/rules/lent-feats.js reads it.
 * @param {Item} item
 * @returns {{id: string, name: string, tree: string, held: string, lent: object|null}}
 */
const featEntry = (item) => ({ id: item.id, name: item.name, tree: item.system.tree, held: item.system.held, lent: item.flags?.[SYSTEM_ID]?.lent ?? null });

/**
 * Give feats to borrowers as temporary feats for a period, skipping those a borrower already holds, and clearing
 * their lent copies whose period is over. GM only.
 * @param {object} input
 * @param {object[]} input.feats   Feat data to copy (toObject()).
 * @param {Actor[]} input.borrowers
 * @param {"session"|"combat"|"mission"} input.per
 * @param {string} input.until     The period's epoch.
 * @param {string} input.from      The lender's name.
 * @param {string} input.source    The ability's name.
 * @param {boolean} [input.waived=true] Whether the copies waive their prerequisites: a lent feat does, a class
 *   ability's temporary feat doesn't (p173).
 * @returns {Promise<string[]>} The names of those who gained at least one feat.
 */
async function giveFeats({ feats, borrowers, per, until, from, source, waived = true }) {
	const now = { ...epochs(), [per]: until };
	// Each borrower's feats are their own, so they're all given at once.
	const given = await Promise.all([...new Set(borrowers)].map(async (borrower) => {
		const running = per === "combat" ? [...new Set([...runningCombats(), until])] : runningCombats();
		const plan = lendPlan(borrower.items.filter((item) => item.type === "feat").map(featEntry), feats.map((feat) => feat.name), now, running);
		if (plan.stale.length) await borrower.deleteEmbeddedDocuments("Item", plan.stale);
		const data = feats.filter((feat) => plan.give.includes(feat.name)).map((feat) => {
			const copy = foundry.utils.deepClone(feat);
			delete copy._id;
			copy.system = { ...copy.system, held: "temporary", ...(waived ? { waived: true } : {}) };
			copy.flags = { ...copy.flags, [SYSTEM_ID]: { ...copy.flags?.[SYSTEM_ID], lent: { per, until, from, source } } };
			return copy;
		});
		if (!data.length) return null;
		await borrower.createEmbeddedDocuments("Item", data);
		return borrower.name;
	}));
	return given.filter(Boolean);
}

/**
 * The GC's side of lending a holder's feats to their teammates for the session (Professor, Trailblazer). GM only.
 * @param {{holder: string, feats: string[], borrowers: string[], source: string}} data UUIDs of the holder, their feats
 *   and the borrowers.
 * @returns {Promise<boolean>}
 */
async function onLendQuery({ holder, feats, borrowers, source, combat = "" }) {
	if (!game.user.isGM) return false;
	const actor = await fromUuid(holder);
	const items = (await Promise.all((feats ?? []).map((uuid) => fromUuid(uuid)))).filter((item) => item?.type === "feat" && item.parent === actor);
	const team = (await Promise.all((borrowers ?? []).map((uuid) => fromUuid(uuid)))).filter((other) => other && other !== actor);
	if (!actor || !items.length || !team.length) return false;
	// Fight Club lends for the combat (p68; M106): its copies are cleared as that combat ends, as Fire Team's are.
	const fight = combat ? game.combats.get(combat) : null;
	if (combat && !fight) return false;
	if (fight && !fight.getFlag(SYSTEM_ID, LENT_IN_FLAG)) await fight.setFlag(SYSTEM_ID, LENT_IN_FLAG, true);
	const per = fight ? "combat" : "session";
	const until = fight ? fight.id : epochs()[per];
	const gained = await giveFeats({ feats: items.map((item) => item.toObject()), borrowers: team, per, until, from: actor.name, source });
	await postNote(actor, t(fight ? "spycraft.lentFeats.lentCombat" : "spycraft.lentFeats.lent", {
		name: actor.name, feats: items.map((item) => item.name).join(", "), names: gained.join(", ") || "—", source
	}));
	return true;
}

/**
 * The teammates a holder lends to: the players' agents but the holder's own, or with none (the GC running the team)
 * the agents on the holder's side of the scene being viewed.
 * @param {Actor} actor
 * @returns {Actor[]}
 */
export function teammatesOf(actor) {
	const players = playerAgents().filter((other) => other !== actor);
	if (players.length) return players;
	// Everyone on the holder's side of the scene, whether still in the fight or not.
	return [...new Set(sideOf(actorToken(actor), { able: false }).map((token) => token.actor)
		.filter((other) => other?.type === "agent" && other !== actor))];
}

/**
 * Choose which of the holder's feats to lend, up to the rule's `max` (the starting action dice), and who gets them.
 * @param {Actor} actor
 * @param {object} rule The action rule, with `lend: {tree}`.
 * @returns {Promise<{feats: string[], borrowers: string[]}|false>}
 */
async function prepareLend(actor, rule) {
	const owned = actor.items.filter((item) => item.type === "feat");
	const lendable = lendableFeats(owned.map(featEntry), rule.lend.tree);
	if (!lendable.length) return refuse("spycraft.lentFeats.none", { name: rule.name });
	// A lend for the combat (Fight Club, p68; M106) needs a fight the holder is in; it goes to their side in it.
	const fight = rule.lend.per === "combat" ? combatantOf(actor) : null;
	if (rule.lend.per === "combat" && !fight?.combat?.started) return refuse("spycraft.lentFeats.noCombat", { name: rule.name });
	const team = fight ? [...new Set(sideOf(fight, { able: false }).map((other) => other.actor).filter((other) => other && other !== actor))] : teammatesOf(actor);
	if (!team.length) return refuse("spycraft.lentFeats.noTeam");
	const max = Math.max(0, Number(rule.max) || 0);
	const picked = await chooseMany({
		title: rule.label || rule.name,
		icon: "fa-solid fa-people-arrows",
		hint: t(fight ? "spycraft.lentFeats.hintCombat" : "spycraft.lentFeats.hint", { max, names: team.map((other) => other.name).join(", ") }),
		entries: lendable.map((feat, index) => ({ id: feat.id, label: feat.name, checked: index < max })),
		ok: t("spycraft.lentFeats.ok")
	});
	if (!picked?.size) return false;
	if (picked.size > max) return refuse("spycraft.lentFeats.tooMany", { max });
	return { feats: [...picked].map((id) => actor.items.get(id).uuid), borrowers: team.map((other) => other.uuid), ...(fight ? { combat: fight.combat.id } : {}) };
}

/**
 * Lend the feats Fire Team names to the holders' sides as a fight starts (p73): each holder and every member of
 * their side on the scene still in the fight. GM only, once a combat.
 * @param {Combat} combat
 */
async function lendCombatFeats(combat) {
	if (!game.user.isActiveGM || combat.getFlag(SYSTEM_ID, COMBAT_FLAG)) return;
	const members = combat.combatants.filter((combatant) => combatant.actor && combatant.token);
	const holders = holdersOf(members, "combatFeats").filter((held) => held.value?.length);
	// Most fights have no Fire Team at all: write nothing then, so a fight deleted at once isn't updated after.
	if (!holders.length || !game.combats.has(combat.id)) return;
	await combat.setFlag(SYSTEM_ID, COMBAT_FLAG, true);
	// One holder after another, since their sides may share borrowers.
	for (const { member: holder, value: names, sources } of holders) {
		const borrowers = [...new Set(sideOf(holder).map((other) => other.actor))];
		const feats = (await Promise.all(names.map((name) => packDocumentByName("feats", name)))).filter(Boolean).map((feat) => feat.toObject());
		if (!feats.length) continue;
		const source = sources.join(", ");
		const gained = await giveFeats({ feats, borrowers, per: "combat", until: combat.id, from: holder.actor.name, source });
		if (gained.length) {
			await postNote(holder.actor, t("spycraft.lentFeats.combat", { feats: feats.map((feat) => feat.name).join(", "), names: gained.join(", "), source }));
		}
	}
}

/**
 * The feats an actor holds now: its own, and those lent to it whose session or combat isn't over (p73).
 * @param {Actor} actor
 * @returns {Item[]}
 */
export function featsInForce(actor) {
	const now = epochs();
	const running = runningCombats();
	return actor.items.filter((item) => item.type === "feat" && lentInForce(item.flags?.[SYSTEM_ID]?.lent, now, running));
}

/**
 * Delete the lent feats whose session or combat is over, on every actor in the world and every scene's unlinked
 * tokens. Feats lent in another combat still running stay. GM only.
 * @param {string} [ended] A combat being deleted, which counts as over.
 */
async function clearStaleFeats(ended = "") {
	if (!game.user.isActiveGM) return;
	const now = epochs();
	const running = runningCombats(ended);
	await Promise.all(actorsInPlay({ allScenes: true }).map((actor) => {
		const stale = actor.items.filter((item) => item.type === "feat" && !lentInForce(item.flags?.[SYSTEM_ID]?.lent, now, running)).map((item) => item.id);
		return stale.length ? actor.deleteEmbeddedDocuments("Item", stale) : null;
	}));
}

/** The session and mission last seen as a period ended: lent feats outlast a new scene, not a new session or mission. */
let seen = null;

/** As a period ends: clear lent feats when the session or the mission changed (a mission's temporary feats, p31). */
function onPeriodEnd() {
	const { session, mission } = epochs();
	const now = `${session}:${mission}`;
	if (now === seen) return;
	seen = now;
	clearStaleFeats();
}

/**
 * Choose a temporary feat of the rule's tree for the mission (p31, p173): one the agent meets the prerequisites for
 * and doesn't hold yet, from the feats compendium and the world's own feats.
 * @param {Actor} actor
 * @param {object} rule The action rule, with `temporaryFeat: {tree}`.
 * @returns {Promise<{feats: {uuid: string, name: string}[]}|false>}
 */
async function prepareTemporaryFeat(actor, rule) {
	if (actor.type !== "agent") return false;
	const tree = rule.temporaryFeat.tree;
	const world = game.items.filter((item) => item.type === "feat" && item.visible)
		.map((item) => ({ uuid: item.uuid, name: item.name, system: item.system }));
	const catalog = [...await packEntries("feats", ["system.tree", "system.prerequisites"], ["feat"]), ...world]
		.filter((entry) => entry.system?.tree === tree)
		.map((entry) => ({ ...entry, requirements: parsePrerequisites(entry.system?.prerequisites ?? "") }));
	const held = featsInForce(actor).map((item) => item.name);
	// The Mark feats' and Magic Touch's higher readings count for the tree (p82, p192).
	const facts = boostedFacts(actor.system.prerequisiteFacts, tree, actor.system.prerequisiteBoosts);
	const choices = temporaryFeatChoices({ catalog, tree, facts, held });
	const treeName = t(`spycraft.featTrees.${tree}`);
	if (!choices.length) return refuse("spycraft.lentFeats.temporary.none", { tree: treeName });
	// Know It All takes 2 at once (p44; M106): each picked from those not picked yet.
	const count = Math.max(1, Math.trunc(Number(rule.temporaryFeat.count) || 1));
	const feats = [];
	for (let index = 0; index < count; index++) {
		const left = choices.filter((choice) => !feats.some((taken) => taken.uuid === choice.uuid));
		if (!left.length) break;
		const picked = await chooseOption({
			title: count > 1 ? `${rule.label || rule.name} (${index + 1}/${count})` : rule.label || rule.name,
			label: t("spycraft.lentFeats.temporary.label", { tree: treeName }),
			hint: t(temporaryPer(rule) === "session" ? "spycraft.lentFeats.temporary.hintSession" : "spycraft.lentFeats.temporary.hint"),
			options: left.map((entry) => ({ value: entry.uuid, label: entry.unknown ? t("spycraft.lentFeats.temporary.check", { name: entry.name }) : entry.name })),
			ok: t("spycraft.lentFeats.temporary.ok")
		});
		const entry = left.find((choice) => choice.uuid === picked);
		if (!entry) return false;
		feats.push({ uuid: entry.uuid, name: entry.name });
	}
	return { feats };
}

/**
 * How long a rule's temporary feat lasts: the mission (p31), or the session (Everyday Genius, p202).
 * @param {object} rule
 * @returns {"mission"|"session"}
 */
const temporaryPer = (rule) => (rule.temporaryFeat?.per === "session" ? "session" : "mission");

/**
 * Give the agent the feat chosen, as a temporary feat stamped for the mission (p31), or the session (Everyday Genius,
 * p202). Its prerequisites aren't waived.
 * @param {Actor} actor
 * @param {object} rule
 * @param {{feats: {uuid: string}[]}} state The feats picked, one or more (Know It All's 2, p44).
 * @returns {Promise<boolean>} Whether the agent gained them.
 */
async function takeTemporaryFeat(actor, rule, state) {
	const picked = state?.feats ?? [];
	const sources = (await Promise.all(picked.map(({ uuid }) => fromUuid(uuid)))).filter(Boolean);
	if (!sources.length) return false;
	const feats = sources.map((source) => (source.pack ? game.items.fromCompendium(source) : source.toObject()));
	const per = temporaryPer(rule);
	const given = await giveFeats({ feats, borrowers: [actor], per, until: epochs()[per], from: actor.name, source: rule.name, waived: false });
	const key = per === "session" ? "spycraft.lentFeats.temporary.takenSession" : "spycraft.lentFeats.temporary.taken";
	if (given.length) await postNote(actor, t(key, { name: actor.name, feat: feats.map((feat) => feat.name).join(", "), source: rule.name }));
	return given.length > 0;
}

/**
 * The contact item an action rule brings (p146, p203–207), as its button and the archetype builder add it.
 * @param {object} rule
 * @returns {object}
 */
export function ruleContactItem(rule) {
	return {
		name: t("spycraft.lentFeats.contactName", { source: rule.name }),
		type: "contact",
		system: ruleContactData(rule),
		// Connected's contact is paid by the hour of help (p34; M138; module/actions/contacts.js).
		flags: { [SYSTEM_ID]: { grantedBy: rule.ref, ...(rule.contact.fee ? { hourlyFee: Number(rule.contact.fee) } : {}) } }
	};
}

/**
 * Add the contact an action rule brings to the Dossier (p146, p203–207), and say how long finding one took
 * (Connected's 1d6 hours, p34), on the game clock.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<Item|null>}
 */
async function addRuleContact(actor, rule) {
	const [contact] = await actor.createEmbeddedDocuments("Item", [ruleContactItem(rule)]);
	if (rule.contact.hours) {
		const roll = await new Roll(String(rule.contact.hours)).evaluate();
		// The hours pass on the game clock (F-156).
		const { clockHoursLine } = await import("./own-gear.js");
		const clock = await clockHoursLine(actor, roll.total);
		await postNote(actor, `${t("spycraft.lentFeats.contactHours", { name: actor.name, hours: roll.total, source: rule.name })} ${clock}`);
	}
	contact?.sheet?.render(true);
	return contact ?? null;
}

/** Called during init. */
export function registerLentFeats() {
	CONFIG.queries[LEND_QUERY] = onLendQuery;
	// Professor and Trailblazer: the feats chosen go to every teammate for the session (p43, p45).
	registerActionPart({
		field: "lend",
		prepare: prepareLend,
		posts: true,
		run: (actor, rule, state) => askOrRun(LEND_QUERY, onLendQuery, { holder: actor.uuid, ...state, source: rule.name })
	});
	// A Contacts feat's contact, or Connected's, Networks' or Schmooze's (p32–33, p36, p44, p49, p203–207); one that
	// isn't `repeat` comes as many times as its `max`, once if it has none.
	registerActionPart({
		field: "contact",
		prepare: (actor, rule) => {
			if (actor.type !== "agent") return false;
			if (rule.contact.repeat) return true;
			const added = contactsAdded(rule, actor.items.filter((item) => item.type === "contact").map((item) => ({ grantedBy: item.flags?.[SYSTEM_ID]?.grantedBy })));
			const count = ruleContactCount(rule);
			if (added >= count) return refuse(count > 1 ? "spycraft.lentFeats.contactsAll" : "spycraft.lentFeats.contactHeld", { source: rule.name });
			return true;
		},
		run: (actor, rule) => addRuleContact(actor, rule)
	});
	// Fire Team as the first round starts (p73), and lent feats cleared once their period is over.
	Hooks.on("updateCombat", (combat, changed) => {
		if (changed.round === 1 && combat.started) lendCombatFeats(combat);
	});
	Hooks.on("deleteCombat", (combat) => {
		if (combat.getFlag(SYSTEM_ID, COMBAT_FLAG) || combat.getFlag(SYSTEM_ID, LENT_IN_FLAG)) clearStaleFeats(combat.id);
	});
	// A class ability's temporary feat for the mission (p31).
	registerActionPart({ field: "temporaryFeat", prepare: prepareTemporaryFeat, posts: true, run: takeTemporaryFeat });
	Hooks.once("ready", () => {
		const { session, mission } = epochs();
		seen = `${session}:${mission}`;
	});
	Hooks.on(PERIOD_HOOK, onPeriodEnd);
	// The mission's temporary feats go as it ends, not at the next mission's start (p31, p37; F-267).
	registerMissionEnd(async () => {
		await Promise.all(actorsInPlay({ allScenes: true }).map((actor) => {
			const ending = actor.items.filter((item) => item.type === "feat" && endsWithMission(item.flags?.[SYSTEM_ID]?.lent)).map((item) => item.id);
			return ending.length ? actor.deleteEmbeddedDocuments("Item", ending) : null;
		}));
	}, { order: MISSION_END_ORDER.lentFeats });
}
