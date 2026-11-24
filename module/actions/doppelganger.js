import { appendControls, flagState, postNote } from "../chat/cards.js";
import { t } from "../i18n.js";
import { askOrRun } from "../queries.js";
import { DOPPELGANGER_FLAG, doppelgangerBar, doppelgangerCapped, doppelgangerData, doppelgangerDropped } from "../rules/class-extras.js";
import { PERSONA_FLAG } from "../rules/identities.js";
import { SYSTEM_ID } from "../system-id.js";
import { chooseItem } from "./check.js";
import { postResult, refuse } from "./check-results.js";
import { abilityClass, npcFolderId, placeBeside } from "./companions.js";
import { missionNow, registerActionPart } from "./feat-rules.js";
import { personasOf } from "./identities.js";
import { MISSION_END_ORDER, registerMissionEnd } from "./mission-steps.js";

/**
 * Doppelganger (Faceman, p37; M147), an action rule's `doppelganger`: once a mission, the Faceman plays one of their
 * 1,000 Faces personas made from a character the GC has an actor for, with that character's own sheet. The GC's client
 * makes a copy of the character for the Faceman's players (module/rules/class-extras.js doppelgangerData), without its
 * gadgets, what's built into it (augmented, a natural attack), its conditions or the system's flags, beside the Faceman's token, its tokens named as the character. The
 * `doppelganger` flag on the copy says whose it is: {faceman, source, persona, mission}.
 *
 * A character of another species (an animal) or another Faceman's copy can't be played. When the character's level is
 * above the Faceman's class level, the card tells the GC to strike what the higher levels give, which the copy can't
 * work out by itself; and a Faceman with the same built in may keep it, which the GC gives back.
 *
 * The copy goes at End Mission, or sooner from its card's "Step out of the persona". It isn't one of the team: action
 * dice, End Mission's gear and the other team-wide steps leave it out (module/actions/action-dice.js playerAgents).
 */

/** The GM's side of a player's request. */
const QUERY = `${SYSTEM_ID}.doppelganger`;

/** The card's flag: {copy}, the copy's uuid. */
const CARD = "doppelgangerCard";

/** The world folder the copies are kept in. */
const FOLDER = "Doppelgangers";

/**
 * Whether an actor is a Doppelganger's copy.
 * @param {Actor|null|undefined} actor
 * @returns {boolean}
 */
export const isDoppelganger = (actor) => Boolean(actor?.flags?.[SYSTEM_ID]?.[DOPPELGANGER_FLAG]);

/**
 * The world's copies, of one Faceman or all.
 * @param {string} [faceman] The Faceman's uuid.
 * @returns {Actor[]}
 */
const copies = (faceman) => game.actors.filter((actor) => isDoppelganger(actor) && (!faceman || actor.getFlag(SYSTEM_ID, DOPPELGANGER_FLAG).faceman === faceman));

/**
 * A character's level, for the cap (p37): an agent's career level, an NPC's Threat Level.
 * @param {Actor} actor
 * @returns {number}
 */
const levelOf = (actor) => Number(actor.type === "agent" ? actor.system.careerLevel : actor.system.threatLevel) || 0;

/**
 * The persona to play, and the character it was made from. Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<{persona: Item, source: Actor}|false>}
 */
async function prepareDoppelganger(actor, rule) {
	const name = rule.label || rule.text;
	if (isDoppelganger(actor)) return refuse("spycraft.classAbilities.doppelganger.copy", { name: actor.name });
	if (copies(actor.uuid).length) return refuse("spycraft.classAbilities.doppelganger.already", { name: actor.name });
	const personas = personasOf(actor, { own: true }).filter((item) => item.getFlag(SYSTEM_ID, PERSONA_FLAG)?.untilMission);
	const sourced = personas.filter((item) => item.getFlag(SYSTEM_ID, PERSONA_FLAG).from);
	if (!sourced.length) return refuse(personas.length ? "spycraft.classAbilities.doppelganger.noSheet" : "spycraft.classAbilities.doppelganger.noPersona", { name });
	const persona = await chooseItem({ title: name, label: t("spycraft.identities.persona"), items: sourced, actor });
	if (!persona) return false;
	const source = await fromUuid(persona.getFlag(SYSTEM_ID, PERSONA_FLAG).from).catch(() => null);
	if (source?.documentName !== "Actor") return refuse("spycraft.classAbilities.doppelganger.gone", { persona: persona.name });
	const bar = doppelgangerBar({ category: source.system?.category, copy: isDoppelganger(source) });
	if (bar) return refuse(`spycraft.classAbilities.doppelganger.${bar}`, { name: source.name });
	const cls = abilityClass(actor, rule);
	const classLevel = cls ? (actor.system.advancement ?? []).filter((entry) => entry.class === cls.id).length : actor.system.careerLevel;
	return { persona, source, classLevel };
}

/**
 * Ask for the copy, and post what it is.
 * @param {Actor} actor
 * @param {object} rule
 * @param {{persona: Item, source: Actor, classLevel: number}} state
 */
async function runDoppelganger(actor, rule, { persona, source, classLevel }) {
	const id = await askOrRun(QUERY, answerQuery, { op: "make", faceman: actor.uuid, source: source.uuid, persona: persona.id });
	const copy = id ? game.actors.get(id) ?? null : null;
	if (!copy) return postResult(actor, rule.name, [t("spycraft.classAbilities.doppelganger.failed", { name: actor.name, persona: source.name })]);
	const lines = [t("spycraft.classAbilities.doppelganger.made", { name: actor.name, persona: source.name, copy: copy.name })];
	const left = doppelgangerDropped(source.items.map((item) => item.toObject()), SYSTEM_ID).size;
	if (left) lines.push(t("spycraft.classAbilities.doppelganger.gadgets", { count: left, name: actor.name }));
	const level = levelOf(source);
	if (doppelgangerCapped(level, classLevel)) lines.push(t("spycraft.classAbilities.doppelganger.capped", { persona: source.name, level, classLevel }));
	await postNote(actor, lines.join(" "), { flags: { [CARD]: { copy: copy.uuid } } });
	if (copy.isOwner) copy.sheet?.render(true);
}

/**
 * The GM's side: make the copy for the Faceman's players, or end it. Only for a Faceman the user owns.
 * @param {{op: "make"|"end", faceman?: string, source?: string, persona?: string, copy?: string}} request
 * @param {{user: User}} context
 * @returns {Promise<string|boolean|null>} The copy's id once made; whether it ended.
 */
async function answerQuery(request, { user }) {
	if (request?.op === "end") {
		const copy = request.copy ? await fromUuid(request.copy).catch(() => null) : null;
		const faceman = copy ? await fromUuid(copy.getFlag(SYSTEM_ID, DOPPELGANGER_FLAG)?.faceman ?? "").catch(() => null) : null;
		if (!isDoppelganger(copy) || !(user.isGM || faceman?.testUserPermission(user, "OWNER"))) return false;
		await removeCopy(copy, "stepped");
		return true;
	}
	const [faceman, source] = await Promise.all([fromUuid(request?.faceman ?? ""), fromUuid(request?.source ?? "")].map((entry) => entry.catch(() => null)));
	if (!faceman?.testUserPermission?.(user, "OWNER") || source?.documentName !== "Actor") return null;
	const players = game.users.filter((other) => !other.isGM && (other.id === user.id || faceman.testUserPermission(other, "OWNER")));
	const data = doppelgangerData(source.toObject(), {
		systemId: SYSTEM_ID,
		flag: { faceman: faceman.uuid, source: source.uuid, persona: request.persona ?? "", mission: missionNow() },
		name: t("spycraft.classAbilities.doppelganger.copyName", { name: source.name }),
		tokenName: source.prototypeToken?.name || source.name,
		ownership: { default: 0, ...Object.fromEntries(players.map((other) => [other.id, CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER])) }
	});
	data.folder = await npcFolderId(FOLDER, "doppelgangers");
	const copy = await Actor.implementation.create(data);
	if (!copy) return null;
	await placeBeside(copy, faceman);
	return copy.id;
}

/**
 * Remove a copy and its tokens, and tell the table. GM only.
 * @param {Actor} copy
 * @param {"stepped"|"mission"} reason
 */
async function removeCopy(copy, reason) {
	const name = copy.name;
	for (const scene of game.scenes) {
		const ids = scene.tokens.filter((token) => token.actorId === copy.id).map((token) => token.id);
		if (ids.length) await scene.deleteEmbeddedDocuments("Token", ids);
	}
	await copy.delete();
	await postNote(null, t(`spycraft.classAbilities.doppelganger.ends.${reason}`, { name }));
}

/**
 * End Mission's step: every copy goes (p37). GM only.
 */
async function endMissionCopies() {
	if (!game.user.isGM) return;
	for (const copy of copies()) await removeCopy(copy, "mission");
}

/**
 * The card's button, while the copy is in play, for the Faceman's players and the GC.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateCard(message, html) {
	const state = flagState(message, CARD);
	if (!state?.copy) return;
	let copy = null;
	try {
		copy = fromUuidSync(state.copy);
	} catch {
		return;
	}
	if (!isDoppelganger(copy) || !copy.isOwner) return;
	appendControls(html, [{ action: "end", icon: "fa-solid fa-masks-theater", label: t("spycraft.classAbilities.doppelganger.stepOut") }],
		"doppelganger", () => askOrRun(QUERY, answerQuery, { op: "end", copy: copy.uuid }));
}

/** Called during init. */
export function registerDoppelganger() {
	CONFIG.queries[QUERY] = answerQuery;
	registerActionPart({ field: "doppelganger", posts: true, prepare: prepareDoppelganger, run: runDoppelganger });
	registerMissionEnd(() => endMissionCopies(), { order: MISSION_END_ORDER.doppelganger });
	Hooks.on("renderChatMessageHTML", activateCard);
	// The card loses its button once the copy is gone.
	Hooks.on("deleteActor", (actor) => {
		if (!isDoppelganger(actor)) return;
		for (const message of game.messages.filter((entry) => flagState(entry, CARD)?.copy === actor.uuid)) ui.chat?.updateMessage?.(message);
	});
}
