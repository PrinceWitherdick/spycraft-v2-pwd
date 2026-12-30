import { postNote } from "../chat/cards.js";
import { cardState, linkedCheckCards, registerCardControls } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { answerBy, askAnswerer, serialQueue } from "../queries.js";
import { cardOutcome } from "../rules/check-card.js";
import { contestAttacker } from "../rules/close-combat.js";
import { opposedSides } from "../rules/combat.js";
import { cargoCoverFrom } from "../rules/guarding.js";
import {
	BLOWN_FLAG,
	FLAWLESS,
	HARMLESS_CHECK,
	HARMLESS_OPPOSED,
	IN_CHARACTER_FLAG,
	PERSONA_FLAG,
	harmlessBars,
	harmlessEnded,
	harmlessFools,
	harmlessUntil,
	personaDefined,
	personaDefinition,
	personaEditable,
	personaLimit,
	personaRoom,
	shadowCabinetCut,
	unmaskBarred
} from "../rules/identities.js";
import { registerGearPlay } from "../sheets/gear-play.js";
import { SYSTEM_ID } from "../system-id.js";
import { playerAgents } from "./action-dice.js";
import { attackBarOn, registerAttackBar } from "./attack-bars.js";
import { inIntelPhase } from "./campaign.js";
import { askFields, chooseItem, confirm, rollQuickCheck } from "./check.js";
import { postResult, refuse, registerResult } from "./check-results.js";
import { contestState } from "./contest.js";
import { registerDoppelganger } from "./doppelganger.js";
import { disguiseWorn } from "./falsify.js";
import { actorRules, missionNow, registerActionPart, spendRuleUses, usesLeftFor } from "./feat-rules.js";
import { isSpecialCharacter } from "../rules/sizing-up.js";
import { shownName, targetedActor } from "./scene.js";
import { CARGO_COVER_FLAG, CARGO_FLAG, cargoOf } from "./guarding.js";
import { sourceFor } from "../rules/books.js";
import { touches } from "../foundry-compat.js";

/**
 * M86: covers, identities and looking harmless, the Foundry side (module/rules/identities.js).
 * - Flawless Identity (p211): each alternate identity is a cover identity item of Power Rating 6 whose `persona` flag
 *   holds its Profession focus and 2 Interests. The feat's actions make one (a defined one is replaced only in the
 *   Intel Phase), get into one for 1 action die, and drop it. The agent's `inCharacter` flag names the item they're in,
 *   whose focus and Interests their checks then count (system.persona, module/data-models/agent.js). While they're in
 *   it, the GC's "Look into it" is refused: only brainwashing uncovers them.
 * - Usual Suspects (p76): from Level 7, the linked identities it hands out are held as with Flawless Identity
 *   (module/actions/gear-feats.js).
 * - Protect the Package (p85): from Level 5, a character cargo holds a cover identity matching each of the Transporter's,
 *   and loses it when that one is blown or a new cargo is named.
 * - Shadow Cabinet (p77): as a teammate is charged with exposure, the Illuminatus's player is asked, once a session,
 *   whether to lower it by 1 Reputation or $50,000 (module/actions/mission.js chargeExposure).
 * - Terminally Harmless (p76): as a fight starts, the Illuminatus's player is asked whether to make the Blend/Stealth
 *   check. Its card's GC button rolls each opponent's Sense Motive (Vision); Apply keeps those it fooled from choosing
 *   the Illuminatus as an attack's target for the class level's rounds, until the Illuminatus readies a weapon, takes
 *   an attack action or makes an Intimidate check.
 * - Doppelganger (p37; M147): module/actions/doppelganger.js, registered here, plays a 1,000 Faces persona on a copy of
 *   its source's sheet.
 */

/** The query a GM's client sends a player: Terminally Harmless's check, or Shadow Cabinet's cut. */
const QUERY = `${SYSTEM_ID}.identities`;

/** The Transporter's flag listing the uuids of the copies their cargo holds. */
const CARGO_COPIES_FLAG = "cargoCopies";

/** The combat flag holding Terminally Harmless's entries (HarmlessEntry[]). */
const HARMLESS_FLAG = "harmless";

/** How long a player has to answer Terminally Harmless's or Shadow Cabinet's question, in ms. */
const ANSWER_TIMEOUT = 120000;

/* -------------------------------------------- */
/*  Alternate identities (Flawless Identity)     */
/* -------------------------------------------- */

/** @param {Item} item @returns {object|null} Its persona flag. */
const personaOf = (item) => item?.getFlag?.(SYSTEM_ID, PERSONA_FLAG) ?? null;

/** @param {Item} item @returns {boolean} A cover identity held as an alternate identity. */
const isPersona = (item) => item?.system?.pickKind === "coverIdentity" && Boolean(personaOf(item)?.flawless);

/** @param {Item} item @returns {boolean} */
const isBlown = (item) => Boolean(item?.getFlag?.(SYSTEM_ID, BLOWN_FLAG));

/**
 * A character's alternate identities: their own, and from Level 7 of a teammate's Usual Suspects, the linked ones.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {boolean} [options.own=false] Only those defined with the feat.
 * @returns {Item[]}
 */
export function personasOf(actor, { own = false } = {}) {
	return (actor?.items ?? []).filter((item) => isPersona(item) && (!own || !personaOf(item).linked));
}

/**
 * Whether the character is in this alternate identity now.
 * @param {Item} item
 * @returns {boolean}
 */
export const inCharacterWith = (item) => Boolean(item?.parent) && item.parent.getFlag?.(SYSTEM_ID, IN_CHARACTER_FLAG) === item.id;

/**
 * Ask for an alternate identity's name, Profession focus and Interests.
 * @param {string} title
 * @param {{name?: string, focus?: string, interests?: string[]}} [current]
 * @param {boolean} [named=true] Whether to ask for a name too.
 * @returns {Promise<{name: string, focus: string, interests: string[]}|false>}
 */
async function askPersona(title, current = {}, named = true, hint = t("spycraft.identities.defineHint")) {
	const form = await askFields({
		title, icon: "fa-solid fa-masks-theater", hint,
		fields: [
			...(named ? [{ name: "name", label: t("spycraft.identities.name"), text: true, value: current.name ?? "" }] : []),
			{ name: "focus", label: t("spycraft.identities.focus"), text: true, value: current.focus ?? "" },
			...Array.from({ length: FLAWLESS.interests }, (_, index) => ({
				name: `interest${index}`, label: t("spycraft.identities.interest", { number: index + 1 }), text: true, value: current.interests?.[index] ?? ""
			}))
		]
	});
	if (!form) return false;
	const definition = personaDefinition({ focus: form.focus, interests: Array.from({ length: FLAWLESS.interests }, (_, index) => form[`interest${index}`]) });
	if (!personaDefined(definition)) return refuse("spycraft.identities.incomplete", { count: FLAWLESS.interests });
	const name = String(form.name ?? "").trim();
	if (named && !name) return refuse("spycraft.identities.noName");
	return { name, ...definition };
}

/**
 * The item data of a new alternate identity: a cover identity of Power Rating 6 that's no gear pick (p211).
 * @param {{name: string, focus: string, interests: string[]}} definition
 * @returns {object}
 */
function personaData({ name, focus, interests }, extra = {}) {
	return {
		name: t("spycraft.identities.itemName", { name }),
		type: "gear",
		img: "icons/sundries/documents/document-sealed-signatures-red.webp",
		system: {
			description: `<p>${foundry.utils.escapeHTML(t("spycraft.identities.itemDescription", { power: FLAWLESS.power }))}</p>`,
			source: sourceFor(211),
			category: "T",
			powerRating: String(FLAWLESS.power),
			pick: { source: "", category: "" },
			carried: true
		},
		flags: { [SYSTEM_ID]: { [PERSONA_FLAG]: { flawless: true, focus, interests, ...extra } } }
	};
}

/**
 * Make an alternate identity, or in the Intel Phase replace one (p211): asked before anything is spent.
 * @param {Actor} actor
 * @returns {Promise<{replace: Item|null, definition: object}|false>}
 */
async function prepareNewPersona(actor, rule) {
	// 1,000 Faces: a special character the Faceman has disguised themselves as (p36; M109).
	if (rule?.newPersona?.from === "target") return prepareTargetPersona(actor, rule);
	const limit = personaLimit(actor.system.featEffects?.personaLimit ?? actor.system.actionDice?.count);
	// 1,000 Faces' extra personas don't count against Flawless Identity's (p36).
	const own = personasOf(actor, { own: true }).filter((item) => !personaOf(item).untilMission);
	let replace = null;
	if (!personaRoom({ held: own.length, limit })) {
		if (!inIntelPhase()) return refuse("spycraft.identities.full", { limit });
		replace = await chooseItem({ title: t("spycraft.identities.replaceTitle"), label: t("spycraft.identities.replace"), items: own, actor });
		if (!replace) return false;
	}
	const definition = await askPersona(t("spycraft.identities.newTitle"));
	return definition ? { replace, definition } : false;
}

/**
 * The Profession focus and Interests a character brings as a persona (1,000 Faces, p36): an agent's first Profession
 * focus and Interests, or an NPC's skilled Profession focus and Interests.
 * @param {Actor} actor
 * @returns {{focus: string, interests: string[]}}
 */
function personaOfCharacter(actor) {
	const system = actor.system ?? {};
	const focus = actor.type === "agent" ? [...(system.skills?.profession?.focuses ?? [])][0] ?? ""
		: (system.skilled ?? []).find((entry) => entry.skill === "profession" && entry.focus)?.focus ?? "";
	return { focus, interests: [...(system.interests ?? [])].slice(0, FLAWLESS.interests) };
}

/**
 * 1,000 Faces' persona (p36; M109): the targeted special character, their name, Profession focus and Interests, asked
 * for when they lack some. It's an extra alternate identity, kept until the mission ends. Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<{replace: null, definition: object, extra: object}|false>}
 */
async function prepareTargetPersona(actor, rule) {
	const target = targetedActor();
	if (target === actor) return refuse("spycraft.classAbilities.thousandFaces.targetSelf", { action: rule.label || rule.text });
	if (!isSpecialCharacter(target)) return refuse("spycraft.classAbilities.thousandFaces.notSpecial", { name: shownName(target) });
	if (personasOf(actor).some((item) => personaOf(item).from === target.uuid)) return refuse("spycraft.classAbilities.thousandFaces.already", { name: shownName(target) });
	// Only a character the Faceman has disguised themself as, this mission (p36; F-265).
	const worn = disguiseWorn(actor);
	if (!worn) return refuse("spycraft.classAbilities.thousandFaces.noDisguise", { name: actor.name });
	if (worn.as && worn.as.uuid !== target.uuid) return refuse("spycraft.classAbilities.thousandFaces.otherDisguise", { name: shownName(target), as: worn.as.name });
	// A disguise that didn't say whom it mimics: the player says, and the card tells the GC.
	const said = !worn.as;
	if (said && !(await confirm(rule.label || rule.text, t("spycraft.classAbilities.thousandFaces.askDisguised", { name: shownName(target) })))) return false;
	const known = personaDefinition(personaOfCharacter(target));
	const definition = personaDefined(known) ? known : await askPersona(t("spycraft.classAbilities.thousandFaces.title", { name: shownName(target) }), known, false);
	if (!definition) return false;
	return { replace: null, definition: { ...definition, name: target.name }, extra: { untilMission: missionNow(), from: target.uuid }, said };
}

/**
 * 1,000 Faces with nothing targeted: the character may have no actor, so the player gives all of it (p36). Spends
 * nothing.
 * @param {Actor} _actor
 * @param {object} rule
 * @returns {Promise<{replace: null, definition: object, extra: object}|false>}
 */
async function prepareUntargetedPersona(actor, rule) {
	// Only a character the Faceman has disguised themself as, this mission (p36; F-265).
	if (!disguiseWorn(actor)) return refuse("spycraft.classAbilities.thousandFaces.noDisguise", { name: actor.name });
	const definition = await askPersona(rule.label || rule.text, {}, true, t("spycraft.classAbilities.thousandFaces.untargetedHint"));
	return definition ? { replace: null, definition, extra: { untilMission: missionNow(), from: null } } : false;
}

/**
 * Make or replace the alternate identity, and say so.
 * @param {Actor} actor
 * @param {object} rule
 * @param {{replace: Item|null, definition: object}} state
 * @param {boolean} [untargeted] Made from a character with no actor (prepareUntargetedPersona).
 */
async function runNewPersona(actor, rule, { replace, definition, extra = null, said = false }, untargeted = false) {
	if (replace) {
		if (inCharacterWith(replace)) await actor.unsetFlag(SYSTEM_ID, IN_CHARACTER_FLAG);
		await replace.delete();
	}
	const [item] = await actor.createEmbeddedDocuments("Item", [personaData(definition, extra ?? {})]);
	const made = extra?.untilMission ? "spycraft.classAbilities.thousandFaces.made" : replace ? "spycraft.identities.replaced" : "spycraft.identities.made";
	const lines = [t(made, {
		name: actor.name, persona: item?.name ?? definition.name, old: replace?.name ?? "", focus: definition.focus, interests: definition.interests.join(", ")
	})];
	// Only a special character may be a 1,000 Faces persona (p36): with no actor to read, the GC says.
	if (untargeted) lines.push(t("spycraft.classAbilities.thousandFaces.untargetedGc", { name: definition.name }));
	// The disguise kept didn't say whom it mimicked: the player said it was this one (F-265).
	if (said) lines.push(t("spycraft.classAbilities.thousandFaces.saidGc", { name: actor.name, persona: definition.name }));
	await postResult(actor, rule.name, lines);
}

/**
 * Pick the alternate identity to get into, before the action die is spent (p211).
 * @param {Actor} actor
 * @returns {Promise<Item|false>}
 */
async function prepareAssume(actor) {
	const ready = personasOf(actor).filter((item) => !isBlown(item) && !inCharacterWith(item));
	if (!ready.length) return refuse("spycraft.identities.noneReady", { name: actor.name });
	const undefinedOnes = ready.filter((item) => !personaDefined(personaOf(item)));
	if (undefinedOnes.length === ready.length) return refuse("spycraft.identities.defineFirst", { name: undefinedOnes[0].name });
	const items = ready.filter((item) => personaDefined(personaOf(item)));
	return (await chooseItem({ title: t("spycraft.identities.assumeTitle"), label: t("spycraft.identities.persona"), items, actor })) ?? false;
}

/**
 * Get into the identity (p211): 1 minute, which the system doesn't time.
 * @param {Actor} actor
 * @param {object} rule
 * @param {Item} item
 */
async function runAssume(actor, rule, item) {
	await actor.setFlag(SYSTEM_ID, IN_CHARACTER_FLAG, item.id);
	const { focus, interests } = personaOf(item);
	await postResult(actor, rule.name, [t("spycraft.identities.assumed", {
		name: actor.name, persona: item.name, minutes: FLAWLESS.minutes, focus, interests: interests.join(", ")
	})]);
}

/**
 * Get into an alternate identity from its own sheet (Usual Suspects' linked one, p76): 1 action die, as the feat's
 * action costs.
 * @param {Item} item
 */
async function assumeFromItem(item) {
	const actor = item.parent;
	if (!actor?.isOwner || inCharacterWith(item) || isBlown(item)) return null;
	if (!personaDefined(personaOf(item))) return warn("spycraft.identities.defineFirst", { name: item.name });
	const { spendRollerDice } = await import("./action-dice.js");
	if ((await spendRollerDice(actor, FLAWLESS.dice)) === false) return null;
	return runAssume(actor, { name: t("spycraft.identities.assumeTitle") }, item);
}

/**
 * Drop back to the character's own identity: a free action (p211).
 * @param {Actor} actor
 * @returns {Item|false}
 */
function prepareDrop(actor) {
	const worn = actor.items.get(actor.getFlag(SYSTEM_ID, IN_CHARACTER_FLAG) ?? "");
	if (!worn) return refuse("spycraft.identities.notInCharacter", { name: actor.name });
	return worn;
}

/**
 * @param {Actor} actor
 * @param {object} rule
 * @param {Item} item
 */
async function runDrop(actor, rule, item) {
	await actor.unsetFlag(SYSTEM_ID, IN_CHARACTER_FLAG);
	await postResult(actor, rule.name, [t("spycraft.identities.dropped", { name: actor.name, persona: item.name })]);
}

/**
 * Define an alternate identity's Profession focus and Interests from its sheet: one not yet defined (a linked one) at
 * any time, a defined one only in the Intel Phase (p211).
 * @param {Item} item
 */
async function defineFromItem(item) {
	const persona = personaOf(item);
	if (!item.isOwner || !persona) return null;
	if (!personaEditable({ defined: personaDefined(persona), intelPhase: inIntelPhase() })) return warn("spycraft.identities.intelOnly");
	const definition = await askPersona(t("spycraft.identities.defineTitle", { name: item.name }), persona, false);
	if (!definition) return null;
	await item.setFlag(SYSTEM_ID, PERSONA_FLAG, { ...persona, focus: definition.focus, interests: definition.interests });
	return postResult(item.parent, item.name, [t("spycraft.identities.defined", { persona: item.name, focus: definition.focus, interests: definition.interests.join(", ") })]);
}

/**
 * Mark a cover identity in use, or no longer (p211; M111): the character's IN_CHARACTER_FLAG names it, as an alternate
 * identity's does, so they're in one identity at a time.
 * @param {Item} item
 * @param {boolean} on
 */
async function markCover(item, on) {
	const actor = item.parent;
	if (!actor?.isOwner || item.system?.pickKind !== "coverIdentity" || isPersona(item)) return null;
	if (on && isBlown(item)) return null;
	if (on) await actor.setFlag(SYSTEM_ID, IN_CHARACTER_FLAG, item.id);
	else if (inCharacterWith(item)) await actor.unsetFlag(SYSTEM_ID, IN_CHARACTER_FLAG);
	if (item.sheet?.rendered) item.sheet.render();
	return postResult(actor, item.name, [t(on ? "spycraft.identities.coverUsed" : "spycraft.identities.coverStopped", { name: actor.name, cover: item.name })]);
}

/**
 * Drop the identity from its sheet.
 * @param {Item} item
 */
async function dropFromItem(item) {
	if (!item.parent?.isOwner || !inCharacterWith(item)) return null;
	return runDrop(item.parent, { name: t("spycraft.identities.dropTitle") }, item);
}

/**
 * The gear sheet's lines and buttons for an alternate identity, and for a cargo's matching cover.
 * @param {Item} item
 * @param {import("../sheets/gear-play.js").GearPlayHelpers} helpers
 */
function personaPlay(item, { editable, button }) {
	const lines = [];
	const buttons = [];
	const copy = item.getFlag(SYSTEM_ID, CARGO_COVER_FLAG);
	if (copy) {
		lines.push(copy.guard === item.parent?.uuid ? t("spycraft.identities.cargoPapersLine")
			: t("spycraft.identities.cargoLine", { name: fromUuidSync(copy.guard)?.name ?? "—" }));
	}
	if (!isPersona(item)) {
		// Any other cover identity may be marked in use, which Superior Documentation's Bluff bonus reads (p211; M111).
		if (item.system?.pickKind === "coverIdentity" && item.parent?.type === "agent") {
			// A blown one can't be used for anything (p288; F-233): no line says it's in use, though it may still be dropped.
			const using = inCharacterWith(item);
			if (!isBlown(item)) lines.push(t(using ? "spycraft.identities.coverInUse" : "spycraft.identities.coverNotInUse", { name: item.parent.name }));
			if (editable && using) buttons.push(button("stopCover", "spycraft.identities.stopCover", "fa-solid fa-user"));
			else if (editable && !isBlown(item)) buttons.push(button("useCover", "spycraft.identities.useCover", "fa-solid fa-id-card"));
		}
		return lines.length ? { lines, buttons } : null;
	}
	const persona = personaOf(item);
	const defined = personaDefined(persona);
	const wearing = inCharacterWith(item);
	lines.push(defined
		? t("spycraft.identities.personaLine", { focus: persona.focus, interests: persona.interests.join(", ") })
		: t("spycraft.identities.undefinedLine"));
	lines.push(t(wearing ? "spycraft.identities.wearingLine" : "spycraft.identities.notWearingLine", { name: item.parent?.name ?? "" }));
	if (!editable) return { lines, buttons };
	if (!wearing && defined && !isBlown(item)) buttons.push(button("assumePersona", "spycraft.identities.assume", "fa-solid fa-masks-theater"));
	if (wearing) buttons.push(button("dropPersona", "spycraft.identities.drop", "fa-solid fa-user"));
	if (personaEditable({ defined, intelPhase: inIntelPhase() })) buttons.push(button("definePersona", "spycraft.identities.define", "fa-solid fa-pen"));
	return { lines, buttons };
}

/**
 * Whether the GC's "Look into it" is refused for a cover identity (p211): its owner is in it as an alternate identity,
 * and only brainwashing uncovers them. Warns when it is.
 * @param {Item} item
 * @returns {boolean}
 */
export function unmaskRefused(item) {
	if (!unmaskBarred({ flawless: isPersona(item), inCharacter: inCharacterWith(item) })) return false;
	warn("spycraft.identities.onlyBrainwashing", { name: item.parent.name });
	return true;
}

/* -------------------------------------------- */
/*  The cargo's matching cover (p85)             */
/* -------------------------------------------- */

/** @param {Item} item @returns {boolean} One of the Transporter's own cover identities, not a cargo's copy. */
const givesCargoCover = (item) => item?.system?.pickKind === "coverIdentity" && !item.getFlag(SYSTEM_ID, CARGO_COVER_FLAG) && !isPersona(item);

/**
 * Bring a Transporter's cargo's matching cover identities up to date (p85): a character cargo holds one for each of the
 * Transporter's received since it was named that isn't blown (F-299), and nobody else keeps one. An item cargo's are
 * false shipping papers the Transporter holds for it (F-297). Below Level 5, or with no cargo named, none are held.
 * GM only.
 * @param {Actor} guard
 */
export async function syncCargoCovers(guard) {
	if (!game.user.isGM || !guard || guard.documentName !== "Actor") return;
	const named = guard.system?.featEffects?.cargoCover ? cargoOf(guard) : null;
	const cargo = named?.uuid ? fromUuidSync(named.uuid) : null;
	const cargoActor = cargo?.documentName === "Actor" ? cargo : named?.item ? guard : null;
	const from = cargoCoverFrom(guard.items.filter(givesCargoCover).map((item) => ({ uuid: item.uuid, blown: isBlown(item) })), named?.before);
	const wanted = cargoActor ? guard.items.filter((item) => from.includes(item.uuid)) : [];
	const listed = guard.getFlag(SYSTEM_ID, CARGO_COPIES_FLAG) ?? [];
	const keep = [];
	for (const uuid of listed) {
		const copy = fromUuidSync(uuid);
		if (!copy) continue;
		const from = copy.getFlag(SYSTEM_ID, CARGO_COVER_FLAG)?.from;
		if (copy.parent === cargoActor && wanted.some((item) => item.uuid === from)) keep.push(copy);
		else await copy.delete();
	}
	const missing = wanted.filter((item) => !keep.some((copy) => copy.getFlag(SYSTEM_ID, CARGO_COVER_FLAG)?.from === item.uuid));
	const made = missing.length ? await cargoActor.createEmbeddedDocuments("Item", missing.map((item) => {
		const data = item.toObject();
		delete data._id;
		data.name = cargoActor === guard ? t("spycraft.identities.cargoPapers", { name: item.name, cargo: named.name })
			: t("spycraft.identities.cargoName", { name: item.name, owner: guard.name });
		data.system.pick = { ...(data.system.pick ?? {}), source: "" };
		data.flags = { [SYSTEM_ID]: { [CARGO_COVER_FLAG]: { from: item.uuid, guard: guard.uuid } } };
		return data;
	})) : [];
	const uuids = [...keep, ...made].map((copy) => copy.uuid);
	if (uuids.length !== listed.length || uuids.some((uuid, index) => uuid !== listed[index])) await guard.setFlag(SYSTEM_ID, CARGO_COPIES_FLAG, uuids);
	if (made.length) {
		const items = made.map((copy) => copy.name).join(", ");
		await postNote(guard, cargoActor === guard ? t("spycraft.identities.cargoPapersGiven", { name: guard.name, cargo: named.name, items })
			: t("spycraft.identities.cargoGiven", { name: cargoActor.name, items }));
	}
}

/**
 * Run syncCargoCovers on the active GM's client, soon and once for a burst of changes to the same Transporter.
 * @param {Actor|null} guard
 */
const pendingCargo = new Map();
function queueCargoSync(guard) {
	if (!game.user.isActiveGM || !guard || guard.documentName !== "Actor") return;
	const key = guard.uuid;
	clearTimeout(pendingCargo.get(key));
	pendingCargo.set(key, setTimeout(() => {
		pendingCargo.delete(key);
		syncCargoCovers(fromUuidSync(key)).catch((error) => console.error(error));
	}, 50));
}

/* -------------------------------------------- */
/*  Shadow Cabinet (p77)                         */
/* -------------------------------------------- */

/**
 * A character's Shadow Cabinet rule with its use left this session, or null.
 * @param {Actor} actor
 * @returns {object|null}
 */
function cabinetRule(actor) {
	if (!(actor?.system?.rules ?? []).some((rule) => rule.kind === "effect" && rule.key === "exposureShield")) return null;
	const rule = actorRules(actor).find((entry) => entry.kind === "effect" && entry.key === "exposureShield");
	return rule && usesLeftFor(actor)(rule) > 0 ? rule : null;
}

/**
 * As an agent is charged with exposure, ask each teammate with Shadow Cabinet's use left whether to lower it by 1
 * Reputation or $50,000 (p77), until one does. GM's client.
 * @param {Actor} actor The agent charged.
 * @param {"reputation"|"netWorth"} field
 * @param {number} loss The penalty about to be charged.
 * @param {string} infraction What it's for, in words.
 * @returns {Promise<number>} What comes off it.
 */
export async function shadowCabinet(actor, field, loss, infraction) {
	const cut = shadowCabinetCut(loss, field);
	if (!cut) return 0;
	// Teammates are the players' agents, as for a Request's dice (p221); the GC's spare agents aren't on the team.
	const shielders = playerAgents().filter((other) => other !== actor && !other.system.burned && cabinetRule(other));
	for (const shielder of shielders) {
		const yes = await askAnswerer(shielder, QUERY, answer, {
			action: "cabinet", shielder: shielder.uuid, target: actor.uuid, field, cut, infraction
		}, { timeout: ANSWER_TIMEOUT, waiting: t("spycraft.identities.cabinetWaiting", { name: shielder.name }), fallback: false });
		if (!yes) continue;
		await postNote(shielder, t(`spycraft.identities.cabinetUsed.${field}`, { name: shielder.name, target: actor.name, cut: cut.toLocaleString() }), { mode: "gm" });
		return cut;
	}
	return 0;
}

/**
 * On the Illuminatus's player's client: lower the teammate's penalty? A yes spends the session's use.
 * @param {{shielder: string, target: string, field: string, cut: number, infraction: string}} data
 * @returns {Promise<boolean>}
 */
async function answerCabinet({ shielder: shielderUuid, target: targetUuid, field, cut, infraction, ...data }) {
	const closeAt = answerBy(data);
	const shielder = fromUuidSync(shielderUuid ?? "");
	const target = fromUuidSync(targetUuid ?? "");
	const rule = shielder?.isOwner ? cabinetRule(shielder) : null;
	if (!rule || !target) return false;
	const yes = await confirm(t("spycraft.identities.cabinetTitle", { name: shielder.name }), t(`spycraft.identities.cabinetAsk.${field === "netWorth" ? "netWorth" : "reputation"}`, {
		target: target.name, infraction: String(infraction ?? ""), cut: Number(cut).toLocaleString()
	}), { closeAt });
	if (!yes) return false;
	return (await spendRuleUses(shielder, [rule])).length > 0;
}

/* -------------------------------------------- */
/*  Terminally Harmless (p76)                    */
/* -------------------------------------------- */

/** @param {Combat} combat @returns {import("../rules/identities.js").HarmlessEntry[]} */
const harmlessOf = (combat) => combat?.getFlag?.(SYSTEM_ID, HARMLESS_FLAG) ?? [];

/**
 * The opponents in a fight of a character: those whose tokens stand on the other side (p76).
 * @param {Combat} combat
 * @param {Actor} actor
 * @returns {Actor[]}
 */
function opponentsIn(combat, actor) {
	const own = combat.combatants.find((combatant) => combatant.actor === actor)?.token;
	if (!own) return [];
	const found = combat.combatants.filter((combatant) => combatant.actor && combatant.actor !== actor && !combatant.defeated
		&& opposedSides(combatant.token?.disposition, own.disposition)).map((combatant) => combatant.actor);
	return [...new Set(found)];
}

/**
 * As a fight starts, ask each character whose Terminally Harmless applies whether to make its check (p76), all at once.
 * GM's client; the fight goes on while they choose. An answer only posts a check card: the combat flag is written by
 * its Apply (writeHarmless), so answers can't clobber each other.
 * @param {Combat} combat
 */
async function offerHarmless(combat) {
	if (!game.user.isActiveGM) return;
	const actors = [...new Set(combat.combatants.map((combatant) => combatant.actor).filter(Boolean))];
	await Promise.all(actors.map((actor) => {
		const level = Number(actor.system?.featEffects?.harmlessStart) || 0;
		const opponents = level ? opponentsIn(combat, actor) : [];
		if (!opponents.length) return null;
		return askAnswerer(actor, QUERY, answer, {
			action: "harmless", actor: actor.uuid, combat: combat.id, level, opponents: opponents.map((opponent) => ({ uuid: opponent.uuid, name: opponent.name }))
		}, { timeout: ANSWER_TIMEOUT, fallback: false });
	}));
}

/**
 * The GM's pending writes of the combat flag `harmless`, one after another. A failed write is the caller's to report; the
 * next one still goes ahead.
 */
const harmlessWrites = serialQueue();

/**
 * Change a fight's Terminally Harmless entries, after any change already on its way, so two Applies or an Apply and an
 * attack ending it can't write over each other. GM only.
 * @param {Combat} combat
 * @param {(entries: import("../rules/identities.js").HarmlessEntry[]) => import("../rules/identities.js").HarmlessEntry[]|null} change
 *   The new entries from the current ones, or null to leave them.
 * @returns {Promise<boolean>} Whether they were written.
 */
function writeHarmless(combat, change) {
	return harmlessWrites(async () => {
		const entries = change(harmlessOf(combat));
		if (!entries) return false;
		await combat.setFlag(SYSTEM_ID, HARMLESS_FLAG, entries);
		return true;
	});
}

/**
 * On the Illuminatus's player's client: make the check? It's rolled with Dex or Cha, whichever is better.
 * @param {{actor: string, combat: string, level: number, opponents: {uuid: string, name: string}[]}} data
 * @returns {Promise<boolean>}
 */
async function answerHarmless({ actor: actorUuid, combat, level, opponents, ...data }) {
	const closeAt = answerBy(data);
	const actor = fromUuidSync(actorUuid ?? "");
	if (!actor?.isOwner || !opponents?.length) return false;
	const yes = await confirm(t("spycraft.identities.harmlessTitle", { name: actor.name }), t("spycraft.identities.harmlessAsk", {
		count: opponents.length, rounds: level
	}), { closeAt });
	if (!yes) return false;
	const mod = (key) => actor.system.attributes?.[key]?.mod ?? 0;
	const attribute = HARMLESS_CHECK.attributes.reduce((best, key) => (mod(key) > mod(best) ? key : best));
	const message = await rollQuickCheck(actor, {
		skill: HARMLESS_CHECK.skill, check: HARMLESS_CHECK.check, attribute,
		reason: t("spycraft.identities.harmlessReason", { count: opponents.length }),
		extra: { apply: { kind: "harmless", by: "gm", noDc: true, combat, level, opponents } }
	});
	return Boolean(message);
}

/**
 * Roll each opponent's Sense Motive (Wis) check with the Vision tag against a Terminally Harmless card, those not yet
 * rolled. GM only.
 * @param {ChatMessage} message
 */
async function rollOpponents(message) {
	const state = cardState(message);
	const apply = state?.apply;
	if (apply?.kind !== "harmless") return;
	const rolled = linkedCheckCards(message.id, "harmless");
	const roller = fromUuidSync(state.actor);
	for (const opponent of apply.opponents) {
		if (rolled.has(opponent.uuid)) continue;
		const actor = fromUuidSync(opponent.uuid);
		if (!actor) continue;
		await rollQuickCheck(actor, {
			skill: HARMLESS_OPPOSED.skill, check: null, attribute: HARMLESS_OPPOSED.attribute, tags: [...HARMLESS_OPPOSED.tags],
			aimedAt: roller, reason: t("spycraft.identities.harmlessOpposing", { name: roller?.name ?? "" }),
			extra: { harmless: { message: message.id } }
		});
	}
}

/**
 * Terminally Harmless's Apply (p76): compare the check with each opponent's, and keep those it fooled from attacking
 * the Illuminatus for the class level's rounds. GM only.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function applyHarmless(message, state) {
	const apply = state.apply;
	const roller = fromUuidSync(state.actor);
	const combat = game.combats.get(apply.combat);
	if (!roller) return warn("spycraft.check.gone");
	if (!combat) return warn("spycraft.identities.harmlessNoCombat");
	await rollOpponents(message);
	const cards = linkedCheckCards(message.id, "harmless");
	const ours = { result: cardOutcome(state).result, bonus: state.bonus ?? 0 };
	const fooled = [];
	const spotted = [];
	for (const opponent of apply.opponents) {
		const card = cards.get(opponent.uuid);
		const theirs = card ? { result: cardOutcome(cardState(card)).result, bonus: cardState(card).bonus ?? 0 } : null;
		(harmlessFools(ours, theirs) ? fooled : spotted).push(opponent);
	}
	const until = harmlessUntil(combat.round || 1, apply.level);
	await writeHarmless(combat, (current) => {
		const entries = harmlessEnded(current, roller.uuid);
		if (fooled.length) entries.push({ actor: roller.uuid, from: fooled.map((opponent) => opponent.uuid), until });
		return entries;
	});
	const lines = [];
	if (fooled.length) lines.push(t("spycraft.identities.harmlessFooled", { name: roller.name, names: fooled.map((opponent) => opponent.name).join(", "), round: until }));
	if (spotted.length) lines.push(t("spycraft.identities.harmlessSpotted", { name: roller.name, names: spotted.map((opponent) => opponent.name).join(", ") }));
	await postResult(roller, t("spycraft.identities.harmlessResult", { name: roller.name }), lines);
}

/**
 * Whether an attacker can't choose this target for an attack action now (p76): the target's Terminally Harmless fooled
 * them in a running fight, and its rounds haven't passed.
 * @param {Actor} attacker
 * @param {Actor|null|undefined} target
 * @returns {boolean}
 */
export const harmlessFooled = (attacker, target) => Boolean(attackBarOn(attacker, target, "harmless"));

/**
 * End a character's Terminally Harmless in every fight (p76): they readied a weapon, took an attack action or made an
 * Intimidate check. Active GM's client.
 * @param {Actor|null} actor
 * @param {"draw"|"attack"|"intimidate"} why
 */
async function endHarmless(actor, why) {
	if (!game.user.isActiveGM || !actor) return;
	for (const combat of game.combats) {
		if (!harmlessOf(combat).some((entry) => entry.actor === actor.uuid)) continue;
		const ended = await writeHarmless(combat, (entries) => (entries.some((entry) => entry.actor === actor.uuid) ? harmlessEnded(entries, actor.uuid) : null));
		if (ended) await postNote(actor, t(`spycraft.identities.harmlessEnds.${why}`, { name: actor.name }));
	}
}

/* -------------------------------------------- */
/*  Registration                                 */
/* -------------------------------------------- */

/**
 * The query's handler on a player's client.
 * @param {object} data
 * @returns {Promise<unknown>}
 */
function answer(data) {
	if (data?.action === "harmless") return answerHarmless(data);
	if (data?.action === "cabinet") return answerCabinet(data);
	return Promise.resolve(false);
}

/**
 * Whether a check card's state is one of a character's attack actions or Intimidate checks.
 * @param {object|null} state
 * @returns {"attack"|"intimidate"|null}
 */
function threatOf(state) {
	if (state?.attack) return "attack";
	if (state?.skill === "intimidate") return "intimidate";
	return null;
}

/** Hook up the actions, the queries, the sheet's lines and what ends Terminally Harmless. Called during init. */
export function registerIdentities() {
	CONFIG.queries[QUERY] = answer;
	registerActionPart({
		field: "newPersona", prepare: prepareNewPersona, run: runNewPersona, posts: true,
		// 1,000 Faces' persona is the targeted character's (p36).
		untargeted: {
			applies: (rule) => rule.newPersona?.from === "target",
			prepare: prepareUntargetedPersona,
			run: (actor, rule, state) => runNewPersona(actor, rule, state, true)
		}
	});
	registerActionPart({ field: "persona", prepare: prepareAssume, run: runAssume, posts: true });
	registerActionPart({ field: "dropPersona", prepare: prepareDrop, run: runDrop, posts: true });
	// Doppelganger: the 1,000 Faces persona played on its source's own sheet (p37; M147).
	registerDoppelganger();
	registerGearPlay("identities", {
		order: 71, context: personaPlay, actions: {
			assumePersona: assumeFromItem, dropPersona: dropFromItem, definePersona: defineFromItem,
			useCover: (item) => markCover(item, true), stopCover: (item) => markCover(item, false)
		}
	});
	registerResult("harmless", { label: "spycraft.identities.harmlessApply", run: applyHarmless });
	registerAttackBar("harmless", { flag: HARMLESS_FLAG, bars: harmlessBars, warning: "spycraft.identities.harmlessBarred" });
	registerCardControls((message, state) => {
		const apply = state?.apply;
		if (!game.user.isGM || apply?.kind !== "harmless" || apply.applied || !apply.opponents?.length) return [];
		const rolled = linkedCheckCards(message.id, "harmless");
		if (apply.opponents.every((opponent) => rolled.has(opponent.uuid))) return [];
		return [{
			action: "rollHarmless", icon: "fa-solid fa-eye",
			label: t("spycraft.identities.harmlessRoll", { count: apply.opponents.length }),
			run: () => rollOpponents(message)
		}];
	});
	Hooks.on("combatStart", (combat) => {
		offerHarmless(combat).catch((error) => console.error(error));
	});
	// An attack card or an attack contest ends it for its maker, as does an Intimidate check and a readied weapon (p76).
	Hooks.on("createChatMessage", (message) => {
		if (!game.user.isActiveGM) return;
		const state = cardState(message);
		const kind = threatOf(state);
		const uuid = kind ? state.actor : contestAttacker(contestState(message));
		if (uuid) endHarmless(fromUuidSync(uuid), kind ?? "attack").catch((error) => console.error(error));
	});
	Hooks.on("updateItem", (item, changes) => {
		if (game.user.isActiveGM && changes?.system?.ready === "drawn" && item.parent instanceof Actor) {
			endHarmless(item.parent, "draw").catch((error) => console.error(error));
		}
		// A Transporter's cover identity blown takes the cargo's match with it (p85).
		if (changes?.flags?.[SYSTEM_ID] && BLOWN_FLAG in changes.flags[SYSTEM_ID] && givesCargoCover(item)) queueCargoSync(item.parent);
	});
	// A cover identity the Transporter gains or loses, and a new cargo named, bring the cargo's up to date (p85).
	Hooks.on("createItem", (item) => {
		if (givesCargoCover(item) && item.parent?.system?.featEffects?.cargoCover) queueCargoSync(item.parent);
	});
	Hooks.on("deleteItem", (item) => {
		if (givesCargoCover(item) && (item.parent?.getFlag?.(SYSTEM_ID, CARGO_COPIES_FLAG) ?? []).length) queueCargoSync(item.parent);
	});
	Hooks.on("updateActor", (actor, changes) => {
		if (touches(changes, `flags.${SYSTEM_ID}.${CARGO_FLAG}`)) queueCargoSync(actor);
	});
	// Named with the cargo before the ability reached Level 5, or synced on a player's client: the GM catches up.
	Hooks.once("ready", () => {
		if (!game.user.isActiveGM) return;
		for (const actor of game.actors) if (actor.system?.featEffects?.cargoCover && cargoOf(actor)?.uuid) queueCargoSync(actor);
	});
}

