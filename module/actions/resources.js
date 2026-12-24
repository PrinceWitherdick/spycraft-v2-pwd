import { SKILLS } from "../config.js";
import { appendControls, flagState, flaggedMessages, postCard, renderCard, whisperTo } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { SQUARE_FEET } from "../rules/areas.js";
import { TIME_UNITS } from "../rules/time.js";
import { parseNumber } from "../rules/gear-codes.js";
import { missionFeatures } from "../rules/gear-feats.js";
import { BLOWN_FLAG, IN_CHARACTER_FLAG } from "../rules/identities.js";
import { wholeNumber } from "../rules/modifiers.js";
import {
	BAG_ERROR, BAG_ROLLS, SKILL_TRAINING, STRIKE_HOURS, bagWeapon, immediateStrike, pardonCovers, pardonRelease, strikePower, strikeWeapons,
	trainableFeat
} from "../rules/resources.js";
import { caliberNumeral } from "../rules/wealth.js";
import { SYSTEM_ID } from "../system-id.js";
import { packDocumentWhere, packEntries } from "../apps/pack-entries.js";
import { registerGearPlay } from "../sheets/gear-play.js";
import { playerAgents } from "./action-dice.js";
import { mayAddToActor } from "./campaign-bans.js";
import { pickPoint, placeBlast } from "./area.js";
import { askFields, chooseOption } from "./check.js";
import { postResult, rollAmount } from "./check-results.js";
import { onClockTick } from "./scene.js";

/**
 * Resource picks in play (module/rules/resources.js, p283–284, p288, p290):
 * - Feat training lends its owner one temporary feat from its Caliber's list,
 *   which goes when the resource does (at the mission's end);
 * - a Bag Full of Guns rolls each agent a weapon on Table 4.67, each 1 error
 *   range worse;
 * - a Guided/Indirect Strike is called on a point of the map and lands when the
 *   game clock gets there, or for an immediate strike when the GC lands it;
 * - a pardon names the crime it covers (Table 4.69) and rolls when those in
 *   custody go free.
 * Skill training's ranks are worked out with the agent (module/rules/agent.js).
 */

/** Flag holding a strike card's state. */
const STRIKE_FLAG = "strike";

/** Flag on a weapon from a Bag Full of Guns, and on the feat Feat training lent. */
const FROM_FLAG = "fromResource";

/* -------------------------------------------- */
/*  Feat training                                */
/* -------------------------------------------- */

/**
 * The feats a Feat training resource offers, from the feats compendium (p283–284).
 * @param {number} caliber
 * @returns {Promise<{uuid: string, name: string}[]>}
 */
async function trainingFeats(caliber) {
	const feats = await packEntries("feats", ["system.tree"], ["feat"]);
	return feats.filter((entry) => trainableFeat({ name: entry.name, tree: entry.system.tree }, caliber));
}

/**
 * Take a temporary feat from Feat training (p283–284): one of its Caliber's
 * feats, held until the mission ends, one resource's at a time. Choosing again
 * swaps the feat.
 * @param {Item} resource
 * @returns {Promise<Item|null>} The feat.
 */
export async function trainFeat(resource) {
	const actor = resource?.parent;
	if (!actor?.isOwner || resource.system.resourceKind !== "featTraining") return null;
	const other = actor.items.find((item) => item.id !== resource.id && item.system.resourceKind === "featTraining" && item.system.trainingFeat);
	if (other) return warn("spycraft.training.oneFeat", { name: actor.name, other: other.name });
	const caliber = resource.system.caliber || 1;
	const feats = await trainingFeats(caliber);
	if (!feats.length) return warn("spycraft.training.noFeats");
	const picked = await chooseOption({
		title: t("spycraft.training.featTitle", { caliber: caliberNumeral(caliber) }),
		label: t("spycraft.training.feat"),
		options: feats.map((entry) => ({ value: entry.uuid, label: entry.name }))
	});
	if (!picked) return null;
	const source = (await fromUuid(picked))?.toObject();
	if (!source) return null;
	// One the GC left out of the campaign isn't a player's to take (p210; module/actions/campaign-bans.js): the feat
	// trained before stays.
	// The GC is told once, by the gate, as the feat is made.
	if (!mayAddToActor(actor, { type: "feat", name: source.name, system: source.system }, { quiet: game.user.isGM })) return null;
	const previous = actor.items.get(resource.system.trainingFeat);
	if (previous) await previous.delete();
	const [feat] = await actor.createEmbeddedDocuments("Item", [{
		...source, _id: undefined,
		system: { ...source.system, held: "temporary" },
		flags: { ...(source.flags ?? {}), [SYSTEM_ID]: { ...(source.flags?.[SYSTEM_ID] ?? {}), [FROM_FLAG]: resource.id } },
		_stats: { ...source._stats, compendiumSource: picked }
	}]);
	await resource.update({ "system.trainingFeat": feat.id });
	await postResult(actor, resource.name, [t("spycraft.training.featTaken", { name: actor.name, feat: feat.name })]);
	return feat;
}

/**
 * A Feat training resource gone, at the mission's end or by hand: the feat it lent goes with it (p283).
 * @param {Item} item
 * @param {object} _options
 * @param {string} userId
 */
async function onResourceDeleted(item, _options, userId) {
	if (userId !== game.user.id || item.system?.resourceKind !== "featTraining") return;
	const feat = item.parent?.items.get(item.system.trainingFeat);
	if (feat) await feat.delete();
}

/* -------------------------------------------- */
/*  Bag Full of Guns                             */
/* -------------------------------------------- */

/**
 * Find a weapon's pick entry by Table 4.67's name and the caliber it prints (p283).
 * @param {{name: string, note?: string}} weapon
 * @returns {Promise<object|null>} Its data.
 */
async function bagEntry(weapon) {
	const document = await packDocumentWhere("weapons", (index) => {
		const named = index.filter((entry) => entry.name.toLowerCase().startsWith(`${weapon.name.toLowerCase()},`));
		return (weapon.note && named.find((row) => row.name.includes(weapon.note))) || named[0];
	});
	return document?.toObject() ?? null;
}

/**
 * Open a Bag Full of Guns (p283): each agent rolls once on Table 4.67 by its
 * Caliber, and gets the weapon, its error range 1 worse. The GC rolls for the
 * whole team; a player for the agents they own. Each agent rolls once a bag.
 * @param {Item} bag
 * @returns {Promise<Item[]>} The weapons given.
 */
export async function openBag(bag) {
	if (!bag?.parent || bag.system.resourceKind !== "bagOfGuns") return [];
	const rolled = new Set(bag.getFlag(SYSTEM_ID, "bagRolled") ?? []);
	const team = (game.user.isGM ? playerAgents() : game.actors.filter((actor) => actor.type === "agent" && actor.isOwner));
	const agents = [...new Set([bag.parent, ...team])].filter((actor) => actor.type === "agent" && !rolled.has(actor.id));
	if (!agents.length) {
		warn("spycraft.bag.allRolled", { item: bag.name });
		return [];
	}
	const formula = BAG_ROLLS[bag.system.caliber || 1];
	const given = [];
	const lines = [];
	const rolls = [];
	// Each agent's roll, weapon and new item, worked out together; reported in the agents' order.
	const results = await Promise.all(agents.map(async (agent) => {
		const roll = await new Roll(formula).evaluate();
		const weapon = bagWeapon(roll.total);
		const source = weapon ? await bagEntry(weapon) : null;
		const [item] = source ? await agent.createEmbeddedDocuments("Item", [{
			...source, _id: undefined,
			system: {
				...source.system,
				pick: { source: bag.system.pick.source, category: "R", mode: "" },
				// Worn or unstable: 1 more error range (p283).
				rules: [...(source.system.rules ?? []), { id: "bagOfGuns", kind: "effect", key: "errorChange", value: BAG_ERROR }]
			},
			flags: { [SYSTEM_ID]: { [FROM_FLAG]: bag.id } }
		}]) : [];
		return { agent, roll, weapon, item };
	}));
	for (const { agent, roll, weapon, item } of results) {
		rolls.push(roll);
		if (!item) {
			lines.push(t("spycraft.bag.notFound", { name: agent.name, roll: roll.total, weapon: weapon?.name ?? "—" }));
			continue;
		}
		given.push(item);
		rolled.add(agent.id);
		lines.push(t(weapon.anyCaliber ? "spycraft.bag.gotAny" : "spycraft.bag.got", { name: agent.name, roll: roll.total, weapon: item.name }));
	}
	if (bag.isOwner) await bag.setFlag(SYSTEM_ID, "bagRolled", [...rolled]);
	await postResult(bag.parent, bag.name, lines, rolls);
	return given;
}

/* -------------------------------------------- */
/*  Guided/Indirect Strikes                      */
/* -------------------------------------------- */

/** @param {ChatMessage|undefined} message @returns {object|null} */
export const strikeState = (message) => flagState(message, STRIKE_FLAG);

/**
 * A strike card's content.
 * @param {object} state
 * @returns {Promise<string>}
 */
function renderStrike(state) {
	const lines = [t(state.immediate ? "spycraft.strike.immediateLine" : "spycraft.strike.plannedLine", { weapon: state.weapon, hours: state.hours })];
	if (state.formula) lines.push(t("spycraft.strike.damageLine", { formula: state.formula, increment: state.increment }));
	if (state.immediate) lines.push(t("spycraft.strike.attackLine", { attack: state.attack }));
	lines.push(t(`spycraft.strike.status.${state.status}`, { attack: state.attackRoll ?? "—", scene: state.sceneName ?? "—" }));
	return renderCard("round-summary", { title: t("spycraft.strike.title", { name: state.name }), lines });
}

/**
 * Call a Guided/Indirect Strike (p284): a vehicle weapon from Table 4.68 at its
 * Power Rating or below, on a point of the map, landing 1–24 hours later and
 * hitting; or, with a way to reach the organization, an immediate strike, which
 * lands 3d10 minutes later with weapons a Caliber lower and may miss (an attack
 * at 3 × the Caliber, −8). The weapon's damage and blast increment fill in its
 * blast when it lands. The card goes to the caller and the GC.
 * @param {Item} resource
 * @returns {Promise<ChatMessage|null>}
 */
export async function callStrike(resource) {
	const actor = resource?.parent;
	if (!actor?.isOwner || resource.system.resourceKind !== "strike") return null;
	const caliber = resource.system.caliber || 1;
	const power = strikePower(caliber);
	const mode = await chooseOption({
		title: t("spycraft.strike.title", { name: resource.name }),
		label: t("spycraft.strike.mode"),
		options: [{ value: "planned", label: t("spycraft.strike.planned") }, { value: "immediate", label: t("spycraft.strike.immediate") }]
	});
	if (!mode) return null;
	const immediate = mode === "immediate";
	const weapons = strikeWeapons(power, { immediate });
	if (!weapons.length) return warn("spycraft.strike.noWeapons");
	const form = await askFields({
		title: t("spycraft.strike.title", { name: resource.name }),
		icon: "fa-solid fa-satellite-dish",
		hint: t("spycraft.strike.hint"),
		fields: [
			{ name: "weapon", label: t("spycraft.strike.weapon"), value: weapons.at(-1).name, options: weapons.map((weapon) => ({ value: weapon.name, label: `${weapon.name} (${weapon.power})` })) },
			...(immediate ? [] : [{ name: "hours", label: t("spycraft.strike.hours"), value: STRIKE_HOURS.least, min: STRIKE_HOURS.least }]),
			{ name: "formula", label: t("spycraft.strike.damage"), value: "", text: true },
			{ name: "increment", label: t("spycraft.strike.increment"), value: 10, min: 0 }
		],
		ok: t("spycraft.strike.call")
	});
	if (!form) return null;
	const point = await pickPoint(form.weapon, 1, "blast", "spycraft.strike.placeHint");
	if (!point) return null;
	const timing = immediate ? await new Roll(immediateStrike(caliber).minutes).evaluate() : null;
	const hours = immediate ? 0 : wholeNumber(form.hours, { min: STRIKE_HOURS.least, max: STRIKE_HOURS.most });
	const delay = immediate ? timing.total * TIME_UNITS.minute : hours * TIME_UNITS.hour;
	const state = {
		name: resource.name, caller: actor.uuid, weapon: form.weapon, immediate, attack: immediateStrike(caliber).attack,
		formula: String(form.formula ?? "").trim(), increment: wholeNumber(form.increment),
		scene: canvas.scene?.id ?? "", point, due: game.time.worldTime + delay, hours: immediate ? Math.round((timing.total / 60) * 10) / 10 : hours,
		status: "called", attackRoll: null
	};
	return postCard(actor, await renderStrike(state), { rolls: timing ? [timing] : [], whisper: whisperTo(), flags: { [STRIKE_FLAG]: state } });
}

/**
 * Land a strike (p284): an immediate strike rolls its attack first, and the
 * blast goes down where it was called, with the damage entered. A blast can
 * only be placed with its scene on the canvas, so with another one showing the
 * strike waits, its card telling the GC to land it from there.
 * @param {ChatMessage} message
 */
async function landStrike(message) {
	const state = strikeState(message);
	if (!state || state.status === "landed") return;
	if (state.formula && canvas.scene?.id !== state.scene) {
		const scene = game.scenes.get(state.scene)?.name ?? "—";
		if (state.status === "waiting") return warn("spycraft.strike.viewScene", { scene });
		const next = { ...state, status: "waiting", sceneName: scene };
		await message.update({ content: await renderStrike(next), [`flags.${SYSTEM_ID}.${STRIKE_FLAG}`]: next });
		return;
	}
	let attackRoll = null;
	if (state.immediate) attackRoll = (await new Roll(`1d20 + ${state.attack}`).evaluate()).total;
	const next = { ...state, status: "landed", attackRoll };
	await message.update({ content: await renderStrike(next), [`flags.${SYSTEM_ID}.${STRIKE_FLAG}`]: next });
	if (!state.formula || canvas.scene?.id !== state.scene) {
		await postResult(null, t("spycraft.strike.title", { name: state.name }), [t("spycraft.strike.landedByHand", { weapon: state.weapon })], [], { mode: "gm" });
		return;
	}
	// The weapon's blast increment is printed in feet; the blast is placed in squares.
	await placeBlast({ name: state.weapon, point: state.point, formula: state.formula, increment: Math.max(1, Math.round(state.increment / SQUARE_FEET)) });
}

/**
 * As the game clock moves, planned strikes land when they're due, and
 * immediate ones arrive for the GC to land, as their attack may miss. The
 * active GC's client.
 */
async function tickStrikes() {
	const now = game.time.worldTime;
	for (const message of flaggedMessages(STRIKE_FLAG)) {
		const state = strikeState(message);
		if (state.status !== "called" || state.due > now) continue;
		if (!state.immediate) {
			await landStrike(message);
			continue;
		}
		const next = { ...state, status: "arrived" };
		await message.update({ content: await renderStrike(next), [`flags.${SYSTEM_ID}.${STRIKE_FLAG}`]: next });
	}
}

/**
 * The strike card's GC button: land it now.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateStrike(message, html) {
	const state = strikeState(message);
	if (!state || state.status === "landed" || !game.user.isGM) return;
	appendControls(html, [{ action: "land", icon: "fa-solid fa-burst", label: t("spycraft.strike.land") }], "strikeAction", async () => {
		await landStrike(game.messages.get(message.id) ?? message);
	});
}

/* -------------------------------------------- */
/*  Pardons                                      */
/* -------------------------------------------- */

/**
 * What an item serves as for its owner: a resource's own kind, or legal immunity of its Power Rating for a cover
 * identity whose owner has Circumstantial Evidence (p77; module/rules/gear-feats.js missionFeatures), while they're using
 * it (the identity their IN_CHARACTER_FLAG names) and it isn't blown, since a blown one serves no purpose (p288; F-233).
 * @param {Item} item
 * @returns {string|null}
 */
function resourceKindOf(item) {
	const kind = item?.system.resourceKind;
	if (kind) return kind;
	const owner = item?.parent;
	const immune = item?.system.pickKind === "coverIdentity" && missionFeatures(owner?.system?.featEffects ?? {}).coverImmunity
		&& owner?.getFlag?.(SYSTEM_ID, IN_CHARACTER_FLAG) === item.id && !item.getFlag(SYSTEM_ID, BLOWN_FLAG);
	return immune ? "immunity" : null;
}

/**
 * Use a pardon or immunity (Table 4.69, p288, p290): the crime it covers, up
 * to its Power Rating. A pardon expunges an illegal action and frees the team
 * members in custody in 1d8 hours plus a fifth of its Caliber, or of its
 * Reputation cost when it was bought with Reputation. An immunity covers a crime
 * still to come, with the GC's approval.
 * @param {Item} resource
 * @returns {Promise<void>}
 */
export async function usePardon(resource) {
	const actor = resource?.parent;
	const kind = resourceKindOf(resource);
	if (!actor?.isOwner || !["pardon", "immunity"].includes(kind)) return;
	const covers = pardonCovers(resource.system.powerValue ?? 0);
	if (!covers.length) return void warn("spycraft.pardon.nothing", { item: resource.name });
	const crime = await chooseOption({
		title: resource.name, label: t("spycraft.pardon.crime"),
		options: [...covers].reverse().map((key) => ({ value: key, label: t(`spycraft.pardon.crimes.${key}`) }))
	});
	if (!crime) return;
	const lines = [t(`spycraft.pardon.${kind}Line`, { crime: t(`spycraft.pardon.crimes.${crime}`) })];
	const rolls = [];
	if (kind === "pardon") {
		const reputation = resource.system.pick.source === "reputation" ? parseNumber(String(resource.system.reputation).split("/")[0]) : null;
		lines.push(t("spycraft.pardon.release", { hours: await rollAmount(pardonRelease(reputation ?? resource.system.caliber ?? 1), rolls) }));
	}
	await postResult(actor, resource.name, lines, rolls);
}

/* -------------------------------------------- */
/*  Skill training and the gear sheet            */
/* -------------------------------------------- */

/**
 * Ask how Skill training's ranks are split (p284): up to 3 skills, its Power Rating's worth, none past 4 ranks.
 * The agent works out what they add (module/rules/agent.js).
 * @param {Item} item
 */
async function chooseTrainingRanks(item) {
	const rows = item.system.trainingRanks ?? [];
	const skills = [{ value: "", label: "—" }, ...Object.keys(SKILLS).map((key) => ({ value: key, label: t(`spycraft.skills.${key}`) }))];
	const fields = [];
	for (let index = 0; index < SKILL_TRAINING.skills; index++) {
		fields.push({ name: `skill${index}`, label: t("spycraft.training.skill", { number: index + 1 }), options: skills, value: rows[index]?.skill ?? "" });
		fields.push({ name: `ranks${index}`, label: t("spycraft.training.ranks", { number: index + 1 }), value: rows[index]?.ranks ?? 0, min: 0 });
	}
	const form = await askFields({
		title: item.name, icon: "fa-solid fa-graduation-cap",
		hint: t("spycraft.training.ranksHint", { power: item.system.powerValue ?? 0, cap: SKILL_TRAINING.cap }), fields, ok: t("spycraft.training.save")
	});
	if (!form) return;
	const chosen = [];
	for (let index = 0; index < SKILL_TRAINING.skills; index++) {
		const skill = form[`skill${index}`];
		const ranks = wholeNumber(form[`ranks${index}`]);
		if (skill && ranks) chosen.push({ skill, ranks });
	}
	await item.update({ "system.trainingRanks": chosen });
}

/**
 * The gear sheet's resource pick section (p283–284, p288, p290): Skill training's ranks and Feat training's feat,
 * with a button to choose them; opening a Bag Full of Guns; calling a strike; and what a pardon or immunity covers.
 * @param {Item} item
 * @param {import("../sheets/gear-play.js").GearPlayHelpers} helpers
 */
function resourcePlay(item, { actor, editable, button }) {
	const system = item.system;
	const kind = resourceKindOf(item);
	if (!kind) return null;
	const lines = [];
	const buttons = [];
	if (kind === "skillTraining") {
		const rows = (system.trainingRanks ?? []).filter((row) => row.skill && row.ranks);
		lines.push(rows.length
			? t("spycraft.training.ranksLine", { ranks: rows.map((row) => `${t(`spycraft.skills.${row.skill}`)} ${row.ranks}`).join(", "), power: system.powerValue ?? 0 })
			: t("spycraft.training.noRanks", { power: system.powerValue ?? 0 }));
		if (editable) buttons.push(button("trainSkills", "spycraft.training.chooseRanks", "fa-solid fa-graduation-cap"));
	}
	if (kind === "featTraining") {
		const feat = actor.items.get(system.trainingFeat);
		lines.push(feat ? t("spycraft.training.featLine", { feat: feat.name }) : t("spycraft.training.noFeat"));
		if (editable) buttons.push(button("trainFeat", "spycraft.training.chooseFeat", "fa-solid fa-graduation-cap"));
	}
	if (kind === "bagOfGuns" && editable) buttons.push(button("bag", "spycraft.bag.open", "fa-solid fa-sack-xmark"));
	if (kind === "strike" && editable) buttons.push(button("strike", "spycraft.strike.call", "fa-solid fa-satellite-dish"));
	if (kind === "pardon" || kind === "immunity") {
		const covers = pardonCovers(system.powerValue ?? 0);
		lines.push(covers.length ? t("spycraft.pardon.coversLine", { crime: t(`spycraft.pardon.crimes.${covers.at(-1)}`) }) : t("spycraft.pardon.nothing", { item: item.name }));
		if (editable && covers.length) buttons.push(button("pardon", kind === "pardon" ? "spycraft.pardon.use" : "spycraft.pardon.useImmunity", "fa-solid fa-scale-balanced"));
	}
	return { lines, buttons };
}

/** Called during init. */
export function registerResources() {
	Hooks.on("deleteItem", (item, options, userId) => onResourceDeleted(item, options, userId).catch((error) => console.error(error)));
	Hooks.on("renderChatMessageHTML", activateStrike);
	onClockTick(tickStrikes);
	registerGearPlay("resources", {
		order: 60, context: resourcePlay,
		actions: { trainSkills: chooseTrainingRanks, trainFeat, bag: openBag, strike: callStrike, pardon: usePardon }
	});
}
