import { packDocumentByName } from "../apps/pack-entries.js";
import { postNote } from "../chat/cards.js";
import { t } from "../i18n.js";
import { askOrRun } from "../queries.js";
import { ruleContactData } from "../rules/contacts.js";
import { lendPlan, lendableFeats, lentInForce } from "../rules/lent-feats.js";
import { PERIOD_HOOK } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { playerAgents } from "./action-dice.js";
import { chooseMany } from "./check.js";
import { refuse } from "./check-results.js";
import { epochs, registerActionPart, runningCombats } from "./feat-rules.js";
import { actorToken, actorsInPlay } from "./scene.js";
import { holdersOf, sideOf } from "./team-rules.js";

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
 */

/** The query a player's client sends the GC to lend feats to the team. */
const LEND_QUERY = `${SYSTEM_ID}.lendFeats`;

/** The flag on a combat once Fire Team's feats have been lent in it. */
const COMBAT_FLAG = "lentFeats";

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
 * @param {"session"|"combat"} input.per
 * @param {string} input.until     The period's epoch.
 * @param {string} input.from      The lender's name.
 * @param {string} input.source    The ability's name.
 * @returns {Promise<string[]>} The names of those who gained at least one feat.
 */
async function giveFeats({ feats, borrowers, per, until, from, source }) {
	const now = { ...epochs(), [per]: until };
	// Each borrower's feats are their own, so they're all given at once.
	const given = await Promise.all([...new Set(borrowers)].map(async (borrower) => {
		const running = per === "combat" ? [...new Set([...runningCombats(), until])] : runningCombats();
		const plan = lendPlan(borrower.items.filter((item) => item.type === "feat").map(featEntry), feats.map((feat) => feat.name), now, running);
		if (plan.stale.length) await borrower.deleteEmbeddedDocuments("Item", plan.stale);
		const data = feats.filter((feat) => plan.give.includes(feat.name)).map((feat) => {
			const copy = foundry.utils.deepClone(feat);
			delete copy._id;
			copy.system = { ...copy.system, held: "temporary", waived: true };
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
async function onLendQuery({ holder, feats, borrowers, source }) {
	if (!game.user.isGM) return false;
	const actor = await fromUuid(holder);
	const items = (await Promise.all((feats ?? []).map((uuid) => fromUuid(uuid)))).filter((item) => item?.type === "feat" && item.parent === actor);
	const team = (await Promise.all((borrowers ?? []).map((uuid) => fromUuid(uuid)))).filter((other) => other && other !== actor);
	if (!actor || !items.length || !team.length) return false;
	const per = "session";
	const gained = await giveFeats({ feats: items.map((item) => item.toObject()), borrowers: team, per, until: epochs()[per], from: actor.name, source });
	await postNote(actor, t("spycraft.lentFeats.lent", {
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
function teammatesOf(actor) {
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
	const team = teammatesOf(actor);
	if (!team.length) return refuse("spycraft.lentFeats.noTeam");
	const max = Math.max(0, Number(rule.max) || 0);
	const picked = await chooseMany({
		title: rule.label || rule.name,
		icon: "fa-solid fa-people-arrows",
		hint: foundry.utils.escapeHTML(t("spycraft.lentFeats.hint", { max, names: team.map((other) => other.name).join(", ") })),
		entries: lendable.map((feat, index) => ({ id: feat.id, label: feat.name, checked: index < max })),
		ok: t("spycraft.lentFeats.ok")
	});
	if (!picked?.size) return false;
	if (picked.size > max) return refuse("spycraft.lentFeats.tooMany", { max });
	return { feats: [...picked].map((id) => actor.items.get(id).uuid), borrowers: team.map((other) => other.uuid) };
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

/** The session last seen as a period ended: lent feats outlast a new mission or scene, only not a new session. */
let seenSession = null;

/** As a period ends: clear lent feats only when it's the session that changed. */
function onPeriodEnd() {
	const { session } = epochs();
	if (session === seenSession) return;
	seenSession = session;
	clearStaleFeats();
}

/**
 * Add the contact an action rule brings to the Dossier (p146, p203–207), and say how long finding one took
 * (Connected's 1d6 hours, p33).
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<Item|null>}
 */
async function addRuleContact(actor, rule) {
	const [contact] = await actor.createEmbeddedDocuments("Item", [{
		name: t("spycraft.lentFeats.contactName", { source: rule.name }),
		type: "contact",
		system: ruleContactData(rule),
		flags: { [SYSTEM_ID]: { grantedBy: rule.ref } }
	}]);
	if (rule.contact.hours) {
		const roll = await new Roll(String(rule.contact.hours)).evaluate();
		await postNote(actor, t("spycraft.lentFeats.contactHours", { name: actor.name, hours: roll.total, source: rule.name }));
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
	// A Contacts feat's contact, or Connected's (p33, p203–207); one that isn't `repeat` comes once.
	registerActionPart({
		field: "contact",
		prepare: (actor, rule) => {
			if (actor.type !== "agent") return false;
			const held = actor.items.some((item) => item.type === "contact" && item.flags?.[SYSTEM_ID]?.grantedBy === rule.ref);
			if (held && !rule.contact.repeat) return refuse("spycraft.lentFeats.contactHeld", { source: rule.name });
			return true;
		},
		run: (actor, rule) => addRuleContact(actor, rule)
	});
	// Fire Team as the first round starts (p73), and lent feats cleared once their period is over.
	Hooks.on("updateCombat", (combat, changed) => {
		if (changed.round === 1 && combat.started) lendCombatFeats(combat);
	});
	Hooks.on("deleteCombat", (combat) => {
		if (combat.getFlag(SYSTEM_ID, COMBAT_FLAG)) clearStaleFeats(combat.id);
	});
	Hooks.once("ready", () => {
		seenSession = epochs().session;
	});
	Hooks.on(PERIOD_HOOK, onPeriodEnd);
}
