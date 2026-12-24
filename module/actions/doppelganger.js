import { BY_HAND_FLAG } from "../apps/agent-builder/shared.js";
import { t } from "../i18n.js";
import { askOrRun } from "../queries.js";
import {
	DOPPELGANGER_FLAG, cappedAgentData, cappedThreatLevel, copiedParts, doppelgangerRefusal, isDoppelgangerCopy, portrayalLevel
} from "../rules/doppelganger.js";
import { BLOWN_FLAG, IN_CHARACTER_FLAG, PERSONA_FLAG } from "../rules/identities.js";
import { SYSTEM_ID } from "../system-id.js";
import { postResult, refuse } from "./check-results.js";
import { missionNow, registerActionPart } from "./feat-rules.js";
import { MISSION_END_ORDER, registerMissionEnd } from "./mission-steps.js";

/**
 * Doppelganger (Faceman, Level 14, p37; M147), the Foundry side (module/rules/doppelganger.js).
 * - The action, once a mission, reads the 1,000 Faces persona the Faceman is in (p36): one made from a character with an
 *   actor, of the Faceman's species. The GC's client makes a copy of that actor for the Faceman's players, named as a
 *   Doppelganger, which they play while in the persona: its attribute scores, feats and skills.
 * - A character of a higher career level than the Faceman's is copied at the Faceman's class level: an agent's levels
 *   past it are cut from the copy's record, with their skill ranks and the feats they gave (worked out as a drain of
 *   those levels would forfeit them, p342), and a special NPC's Threat Level is lowered by as many. The source is
 *   unchanged.
 * - The copy holds no implanted gear the Faceman lacks (built-in items, natural attack weapons, an NPC's augmented
 *   items, p27, p448) and no Doppelganger ability. It starts with the Faceman's damage, and an agent's copy shares the
 *   Faceman's action dice both ways.
 * - The copy is gone at End Mission, and is never one of the team (module/actions/action-dice.js playerAgents).
 */

/** The query a player's client asks the GC's to make the copy with. */
const QUERY = `${SYSTEM_ID}.doppelganger`;

/** The health and harm a copy takes from the Faceman, who is the one wearing it. */
const HARM_PATHS = ["vitality.damage", "vitality.temp", "wounds.damage", "stress", "subdual"];

/** The action dice fields an agent's copy shares with the Faceman. */
const DICE_PATHS = ["value", "spent"];

/**
 * The 1,000 Faces persona the Faceman is in, not blown: its item and flag.
 * @param {Actor} actor
 * @returns {{item: Item, persona: object}|null}
 */
function wornPersona(actor) {
	const item = actor.items.get(actor.getFlag(SYSTEM_ID, IN_CHARACTER_FLAG) ?? "");
	const persona = item?.getFlag(SYSTEM_ID, PERSONA_FLAG);
	if (!persona?.flawless || !persona.untilMission || item.getFlag(SYSTEM_ID, BLOWN_FLAG)) return null;
	return { item, persona };
}

/**
 * Why the action is refused for this Faceman and source, as module/rules/doppelganger.js reads it.
 * @param {Actor} actor
 * @param {{item: Item, persona: object}|null} worn
 * @param {Actor|null} source
 * @returns {string|null}
 */
const refusalFor = (actor, worn, source) => doppelgangerRefusal({
	inPersona: Boolean(worn), from: worn?.persona.from ?? null,
	source: source ? { type: source.type, category: source.system?.category } : null,
	self: Boolean(source) && (source === actor || source.uuid === actor.uuid)
});

/**
 * The actor a worn persona was made from, if it's still about.
 * @param {{persona: object}|null} worn
 * @returns {Promise<Actor|null>}
 */
async function personaSource(worn) {
	const source = worn?.persona.from ? await fromUuid(worn.persona.from).catch(() => null) : null;
	return source?.documentName === "Actor" ? source : null;
}

/**
 * The persona, checked with its source before the use is spent (p37).
 * @param {Actor} actor
 * @returns {Promise<{persona: string}|false>}
 */
async function prepareDoppelganger(actor) {
	const worn = wornPersona(actor);
	const refusal = refusalFor(actor, worn, await personaSource(worn));
	if (refusal) return refuse(`spycraft.classAbilities.doppelganger.${refusal}`, { name: actor.name, persona: worn?.item.name ?? "" });
	return { persona: worn.item.id };
}

/**
 * Make the copy, then say what it is and open it.
 * @param {Actor} actor
 * @param {object} rule
 * @param {{persona: string}} state
 */
async function runDoppelganger(actor, rule, state) {
	const classLevel = Number(rule.value) || facemanLevel(actor);
	const made = await askOrRun(QUERY, makeCopy, { faceman: actor.uuid, ...state, classLevel });
	if (!made) return postResult(actor, rule.name, [t("spycraft.classAbilities.doppelganger.notMade", { name: actor.name })]);
	const lines = [t("spycraft.classAbilities.doppelganger.made", { name: actor.name, source: made.source, copy: made.name })];
	if (made.capped) lines.push(t("spycraft.classAbilities.doppelganger.capped", { source: made.source, from: made.from, level: made.level, feats: made.feats }));
	if (made.stripped.length) lines.push(t("spycraft.classAbilities.doppelganger.stripped", { items: made.stripped.join(", ") }));
	if (made.ability) lines.push(t("spycraft.classAbilities.doppelganger.noAbility"));
	lines.push(t("spycraft.classAbilities.doppelganger.until"));
	await postResult(actor, rule.name, lines);
	const copy = await fromUuid(made.uuid).catch(() => null);
	copy?.sheet?.render(true);
}

/**
 * The Faceman's class level, when the rule doesn't carry it.
 * @param {Actor} actor
 * @returns {number}
 */
const facemanLevel = (actor) => (actor.system.classes ?? []).find((entry) => /^faceman$/i.test(entry.name))?.level ?? 0;

/**
 * The names of what the Faceman has built in, which a copy may keep (p37: "unless you actually possess such
 * modifications yourself").
 * @param {Actor} actor
 * @returns {string[]}
 */
function builtInNames(actor) {
	const flagged = actor.items.filter((item) => item.getFlag(SYSTEM_ID, "fitted") || item.getFlag(SYSTEM_ID, "naturalAttack") || item.getFlag(SYSTEM_ID, "naturalKind")).map((item) => item.name);
	const augmented = (actor.system.qualities ?? []).filter((entry) => entry.key === "augmented").map((entry) => entry.choice);
	return [...flagged, ...augmented];
}

/**
 * The feats an agent's levels past a career level gave, as a drain of them would forfeit them (p342): read from an
 * unsaved copy of the agent with those levels drained, whose items keep their ids and the order they were taken in.
 * @param {object} data The agent's data (toObject()).
 * @param {number} drop Levels to take off the record.
 * @returns {Set<string>|null} Their item ids; null when they couldn't be worked out.
 */
function forfeitedFeats(data, drop) {
	if (drop <= 0) return new Set();
	try {
		const drained = foundry.utils.deepClone(data);
		drained.system.drained = drop;
		const probe = new Actor.implementation(drained);
		return new Set(Object.entries(probe.system.featChecks ?? {}).filter(([, check]) => check?.drained).map(([id]) => id));
	} catch (error) {
		console.warn(error);
		return null;
	}
}

/**
 * Make the copy (p37). GM only; the requester must own the Faceman.
 * @param {{faceman: string, persona: string, classLevel: number}} request
 * @param {{user: User}} context
 * @returns {Promise<object|null>} What it made, for the card.
 */
async function makeCopy(request, { user }) {
	const faceman = await fromUuid(request?.faceman ?? "").catch(() => null);
	if (faceman?.documentName !== "Actor" || !faceman.testUserPermission(user, "OWNER")) return null;
	// The copy is of the character the persona the Faceman wears was made from, read here rather than taken from the
	// asking client, and is made once a mission (p37): a Faceman whose copy is still about is turned down here too.
	const worn = wornPersona(faceman);
	if (!worn || worn.item.id !== request.persona) return null;
	const source = await personaSource(worn);
	if (refusalFor(faceman, worn, source) || copiesOf(faceman).length) return null;
	const data = source.toObject();
	const target = Number(source.system.careerLevel) || 1;
	const { level, capped, lost } = portrayalLevel({ target, careerLevel: faceman.system.careerLevel, classLevel: request.classLevel });
	let feats = 0;
	let unsure = false;
	if (source.type === "agent") {
		// The levels a drain holds are gone from the career level too, so the copy's record is cut to the level played.
		const recorded = data.system.advancement?.length ?? 0;
		const forfeit = forfeitedFeats(data, recorded - level);
		unsure = forfeit === null;
		feats = forfeit?.size ?? 0;
		if (forfeit?.size) data.items = data.items.filter((item) => !forfeit.has(item._id));
		if (recorded > level || data.system.drained) {
			const cut = cappedAgentData(data.system, level);
			data.system.advancement = cut.advancement;
			for (const [key, skill] of Object.entries(cut.skills)) if (data.system.skills?.[key]) data.system.skills[key].bought = skill.bought;
			data.system.drained = cut.drained;
		}
	} else if (capped) {
		// A drain's levels are gone from the level it stands at: the copy is stored undrained at the level played.
		const current = target + Math.max(0, Math.trunc(Number(data.system.drained)) || 0);
		data.system.threatLevel = cappedThreatLevel({ met: source.system.threatLevels?.met ?? target, current, level });
		data.system.drained = 0;
	}
	const parts = copiedParts({ items: data.items, qualities: data.system.qualities ?? [], held: builtInNames(faceman), systemId: SYSTEM_ID });
	data.items = parts.items;
	if (Array.isArray(data.system.qualities)) data.system.qualities = parts.qualities;
	// The Faceman wears it: their harm, and for an agent's copy their action dice, which stay shared (mirrorDice).
	for (const path of HARM_PATHS) {
		if (foundry.utils.hasProperty(data.system, path)) foundry.utils.setProperty(data.system, path, foundry.utils.getProperty(faceman._source.system, path) ?? 0);
	}
	if (source.type === "agent" && faceman.type === "agent") {
		for (const path of DICE_PATHS) data.system.actionDice[path] = faceman._source.system.actionDice[path];
	}
	const name = t("spycraft.classAbilities.doppelganger.copyName", { name: source.name });
	const { _id, folder: _folder, sort: _sort, _stats, ...rest } = data;
	const copy = await Actor.implementation.create({
		...rest,
		name,
		folder: null,
		effects: [],
		ownership: foundry.utils.deepClone(faceman.ownership),
		prototypeToken: { ...(rest.prototypeToken ?? {}), name, actorLink: true },
		flags: {
			...Object.fromEntries(Object.entries(rest.flags ?? {}).filter(([scope]) => scope !== SYSTEM_ID)),
			// None of the source's own state comes along; an agent's copy opens on its sheet, not the builder's first page.
			[SYSTEM_ID]: {
				...(source.type === "agent" ? { [BY_HAND_FLAG]: true } : {}),
				[DOPPELGANGER_FLAG]: { of: faceman.uuid, from: source.uuid, persona: request.persona, mission: missionNow() }
			}
		}
	});
	if (!copy) return null;
	return {
		uuid: copy.uuid, name: copy.name, source: source.name, from: target, level, capped: capped && lost > 0,
		feats: unsure ? "?" : feats, stripped: parts.stripped, ability: parts.ability
	};
}

/**
 * The copies made for a Faceman.
 * @param {Actor} actor
 * @returns {Actor[]}
 */
const copiesOf = (actor) => game.actors.filter((other) => other.getFlag(SYSTEM_ID, DOPPELGANGER_FLAG)?.of === actor.uuid);

/**
 * An agent's copy and its Faceman share one pool of action dice: a change to either's goes to the other. Active GM.
 * @param {Actor} actor
 * @param {object} changes
 */
async function mirrorDice(actor, changes) {
	if (!game.user.isActiveGM || actor.type !== "agent" || !foundry.utils.hasProperty(changes, "system.actionDice")) return;
	const flag = actor.getFlag(SYSTEM_ID, DOPPELGANGER_FLAG);
	const others = flag ? [fromUuidSync(flag.of)].filter(Boolean) : copiesOf(actor);
	for (const other of others.filter((entry) => entry.type === "agent")) {
		const update = Object.fromEntries(DICE_PATHS.filter((path) => other._source.system.actionDice[path] !== actor._source.system.actionDice[path])
			.map((path) => [`system.actionDice.${path}`, actor._source.system.actionDice[path]]));
		if (Object.keys(update).length) await other.update(update);
	}
}

/**
 * End Mission takes every copy away, with its tokens (p37: "once per mission"). GM only.
 * @returns {Promise<number>} The copies removed.
 */
async function removeDoppelgangers() {
	if (!game.user.isGM) return 0;
	const copies = game.actors.filter((actor) => isDoppelgangerCopy(actor.flags?.[SYSTEM_ID]));
	if (!copies.length) return 0;
	const ids = new Set(copies.map((actor) => actor.id));
	for (const scene of game.scenes) {
		const tokens = scene.tokens.filter((token) => ids.has(token.actorId)).map((token) => token.id);
		if (tokens.length) await scene.deleteEmbeddedDocuments("Token", tokens);
	}
	await Actor.implementation.deleteDocuments([...ids]);
	return ids.size;
}

/** Hook up the action, the query, the shared dice and End Mission's step. Called during init. */
export function registerDoppelganger() {
	CONFIG.queries[QUERY] = makeCopy;
	registerActionPart({ field: "doppelganger", prepare: prepareDoppelganger, run: runDoppelganger, posts: true });
	registerMissionEnd(() => removeDoppelgangers(), { order: MISSION_END_ORDER.doppelganger });
	Hooks.on("updateActor", (actor, changes) => {
		mirrorDice(actor, changes).catch((error) => console.error(error));
	});
}
