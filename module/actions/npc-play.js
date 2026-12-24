import { MISSION_START_ORDER, registerMissionStart } from "./mission-steps.js";
import { postNote } from "../chat/cards.js";
import { postDamageCard } from "../chat/damage-card.js";
import { t, warn } from "../i18n.js";
import { GC_COSTS, cheatFateCost } from "../rules/action-dice.js";
import { EXPOSURE } from "../rules/mission.js";
import { reputationXp } from "../rules/npc.js";
import {
	ANIMAL_COMMANDS,
	COMMAND_ERROR,
	GUARD_RADIUS,
	PRESENCE_QUALITIES,
	errandFits,
	errandLimit,
	presenceDue,
	presenceScope,
	swarmMultiplier
} from "../rules/npc-qualities.js";
import { playerAgents, spendGcDice } from "./action-dice.js";
import { rollAttack, standardDamage, weaponsOf } from "./attack.js";
import { cqbRangeOf } from "./campaign.js";
import { chooseOption, formDialog, rollSkillCheck } from "./check.js";
import { addStatus, hasCondition, removeStatuses } from "./conditions.js";
import { GM_TOOLKIT_TYPE } from "./gm-toolkit.js";
import { combatantOf } from "./initiative.js";
import { diedInDramaticScene } from "./dramatic.js";
import { markNpcDefeated } from "./mission.js";
import { rollSave } from "./save.js";
import { actorToken, actorsInPlay, distanceBetween } from "./scene.js";
import { SYSTEM_ID } from "../system-id.js";
import { SIZE_ORDER, itemSize } from "../rules/gear-codes.js";
import { spycraftDialog } from "../dialogs.js";
import { deletionUpdate } from "../foundry-compat.js";

/**
 * NPC qualities in play (p400, p447–454): the saves captivating, fearsome and
 * horrific call for, a trained animal's commands, a swarm's attack, a feral
 * rage, clumsy's movement, a guard's watch, promotion to special, and the
 * Reputation an NPC spends. The numbers come from module/rules/npc-qualities.js.
 */

/* -------------------------------------------- */
/*  Presence: captivating, fearsome, horrific    */
/* -------------------------------------------- */

/**
 * The characters facing an NPC: those this user targets, or else every
 * player's agent with a token on the NPC's scene.
 * @param {Actor} npc
 * @returns {Actor[]}
 */
function facing(npc) {
	const targeted = [...game.user.targets].map((token) => token.actor).filter((actor) => actor && actor !== npc && actor.system?.saves);
	if (targeted.length) return [...new Set(targeted)];
	const scene = actorToken(npc)?.parent ?? canvas?.scene;
	const present = new Set(scene?.tokens.contents.map((token) => token.actorId) ?? []);
	return playerAgents().filter((agent) => present.has(agent.id));
}

/**
 * Roll the Will saves an NPC's presence calls for (p448–450): each character
 * facing it who owes one makes the save against 10 + the TL, and it's
 * recorded on the NPC so it isn't owed again too soon. Constructs are
 * immune to what either result brings (p449), so they don't roll.
 * @param {Actor} npc
 * @param {object} [options]
 * @param {string} [options.quality]       One of PRESENCE_QUALITIES; every one it has if left out.
 * @param {boolean} [options.action=false] Captivating's full action at one opponent.
 * @param {Actor[]} [options.targets]      Who faces it; `facing` by default.
 * @param {boolean} [options.quiet=false]  Say nothing when no save is owed.
 * @returns {Promise<number>} How many saves were rolled.
 */
export async function rollPresence(npc, { quality, action = false, targets, quiet = false } = {}) {
	if (npc?.type !== "npc" || !npc.isOwner) return 0;
	const qualities = (quality ? [quality] : Object.keys(PRESENCE_QUALITIES)).filter((key) => npc.system.traits?.includes(key));
	if (!qualities.length || !npc.system.fearDc) return 0;
	const who = (targets ?? facing(npc)).filter((actor) => !actor.system.construct);
	if (action && who.length !== 1) {
		warn("spycraft.npc.presence.oneTarget");
		return 0;
	}
	// Captivating's full action reaches one opponent within CQB Range (p448), measured when both have tokens.
	if (action) {
		const target = [...game.user.targets].find((token) => token.actor === who[0]) ?? actorToken(who[0])?.object;
		const feet = distanceBetween(actorToken(npc)?.object, target);
		const cqb = cqbRangeOf(npc);
		if (feet != null && feet > cqb) {
			warn("spycraft.npc.presence.outOfRange", { name: who[0].name, feet: cqb });
			return 0;
		}
	}
	const records = [...(npc.system._source.presence ?? [])];
	const due = [];
	for (const key of qualities) {
		for (const actor of who) {
			if (!presenceDue(key, records, actor.id, { action })) continue;
			records.push({ actor: actor.id, quality: key, scope: presenceScope(key, action), resisted: false });
			due.push([key, actor]);
		}
	}
	if (!due.length) {
		if (!quiet) ui.notifications.info(t("spycraft.npc.presence.noneDue", { name: npc.name }));
		return 0;
	}
	await npc.update({ "system.presence": records });
	for (const [key, actor] of due) {
		await rollSave(actor, "will", {
			dc: npc.system.fearDc,
			reason: t("spycraft.npc.presence.reason", { quality: t(`spycraft.npc.qualityNames.${key}`), name: npc.name }),
			consequence: { type: "presence", quality: key, npc: npc.uuid, name: npc.name, onSuccess: true }
		});
	}
	return due.length;
}

/**
 * A fight starting, or an NPC joining one, counts as meeting it (p448–450):
 * the agents in the combat owe their presence saves. Active GM only.
 * @param {Combat} combat
 * @param {Actor|null} [joined] A combatant's actor that has just joined; everyone is new at the start.
 */
async function presenceInCombat(combat, joined = null) {
	if (game.users.activeGM !== game.user) return;
	const actors = combat.combatants.contents.filter((combatant) => !combatant.hidden).map((combatant) => combatant.actor).filter(Boolean);
	const agents = joined?.type === "agent" ? [joined] : actors.filter((actor) => actor.type === "agent");
	const npcs = joined?.type === "npc" ? [joined] : actors.filter((actor) => actor.type === "npc");
	for (const npc of new Set(npcs)) {
		if (!npc.system.fearDc || !agents.length) continue;
		await rollPresence(npc, { targets: agents, quiet: true });
	}
}

/* -------------------------------------------- */
/*  A trained animal's commands                  */
/* -------------------------------------------- */

/**
 * Ask which of an actor's attacks to use, when it has more than one.
 * @param {Actor} actor
 * @returns {Promise<string|null|undefined>} A weapon id, null for unarmed, undefined if cancelled.
 */
async function pickWeapon(actor) {
	const weapons = weaponsOf(actor);
	if (weapons.length <= 1) return weapons[0]?.id ?? null;
	const choice = await chooseOption({
		title: t("spycraft.npc.swarm.weapon"), options: weapons.map((item) => ({ value: item.id, label: item.name }))
	});
	return choice ?? undefined;
}

/**
 * The trainer's name for a command's card: the one set on the sheet, or the user's character.
 * A GM's character is usually the GM Toolkit, which trains nothing, so it doesn't count.
 * @param {Actor} animal
 * @returns {string}
 */
const trainerName = (animal) => game.actors.get(animal.system.trainer)?.name
	?? (game.user.character?.type === GM_TOOLKIT_TYPE ? null : game.user.character?.name) ?? game.user.name;

/**
 * Give a trained animal a command as its trainer's free action (p448–453):
 * attack, subdue and disarm roll its attack; entertain rolls a Diversion
 * with Acrobatics; guard marks the spot it watches; the rest post what it
 * does.
 * @param {Actor} animal
 * @param {string} quality A key of ANIMAL_COMMANDS the animal has.
 */
export async function commandAnimal(animal, quality) {
	const command = ANIMAL_COMMANDS[quality];
	if (!command || !animal?.isOwner || !animal.system.traits?.includes(quality)) return null;
	const target = game.user.targets.first();
	const say = (key) => postNote(animal, t(`spycraft.npc.commands.${key}`, {
		name: animal.name, trainer: trainerName(animal), target: target?.name ?? t("spycraft.npc.commands.noTarget"),
		// A seek with no target named yet (the work dog's, p458) says so.
		choice: animal.system.qualities.filter((entry) => entry.key === quality && entry.choice)
			.map((entry) => t(`spycraft.npc.seekTargets.${entry.choice}`)).join(", ") || t("spycraft.npc.commands.seekUnnamed")
	}));
	switch (command) {
		case "attack":
		case "subdue":
		case "disarm": {
			const weapon = await pickWeapon(animal);
			if (weapon === undefined) return null;
			await say(command);
			return rollAttack(animal, { weapon, command });
		}
		case "diversion":
			await say(command);
			// An untyped check the animal may make only on command, with its error range increase (p449, p358).
			return rollSkillCheck(animal, "acrobatics", { check: "", attribute: "dex", commanded: true, parts: [{ error: COMMAND_ERROR.diversion }] });
		case "guard": {
			const token = actorToken(animal);
			if (!token) return warn("spycraft.npc.commands.noToken", { name: animal.name });
			await animal.update({ "system.guard": { scene: token.parent.id, x: token.x, y: token.y } });
			return say("guard");
		}
		default:
			// A carried or fetched item is no bigger than the animal's Size less 2 (p448, p452; M144); a seek reaches as far
			// as its nose (p452).
			if (quality === "carryOnCommand" || quality === "retrieveOnCommand") {
				const fits = await errandItemFits(animal);
				if (fits === null) return null;
				if (!fits) return warn("spycraft.npc.commands.tooBig", { name: animal.name, size: t(`spycraft.sizes.${errandLimit(animal.system.size ?? "M") ?? "N"}`) });
			}
			if (quality === "seekOnCommand") return seekWithin(animal, say);
			return say(quality);
	}
}

/**
 * Ask the item a carry or fetch command is for (p448, p452; M144): one of the trainer's or the commander's gear with
 * a printed Size, or a Size given outright. Whether it fits is the animal's Size less 2.
 * @param {Actor} animal
 * @returns {Promise<boolean|null>} Null when the question was closed.
 */
async function errandItemFits(animal) {
	const trainer = game.actors.get(animal.system.trainer) ?? (game.user.character?.type === GM_TOOLKIT_TYPE ? null : game.user.character);
	const items = (trainer?.items.contents ?? []).map((item) => ({ item, size: itemSize(item) })).filter((entry) => entry.size);
	const size = animal.system.size ?? "M";
	const picked = await chooseOption({
		title: t("spycraft.npc.commands.whichItem", { name: animal.name }), label: t("spycraft.npc.commands.item"),
		hint: t("spycraft.npc.commands.itemHint", { size: t(`spycraft.sizes.${errandLimit(size) ?? "N"}`) }),
		options: [
			...items.map(({ item, size: letter }) => ({ value: letter, label: `${item.name} (${t(`spycraft.sizes.${letter}`)})` })),
			...SIZE_ORDER.map((letter) => ({ value: letter, label: t("spycraft.npc.commands.sizedItem", { size: t(`spycraft.sizes.${letter}`) }) }))
		]
	});
	if (!picked) return null;
	return errandFits(size, picked);
}

/**
 * Seek on command (p452; M144): what lies within the animal's scent range, by the tokens on its scene, for the GC to
 * say which hold what it's trained to find.
 * @param {Actor} animal
 * @param {(key: string) => Promise<ChatMessage>} say Posts the command's own card.
 * @returns {Promise<ChatMessage|null>}
 */
async function seekWithin(animal, say) {
	await say("seekOnCommand");
	const token = actorToken(animal);
	const range = Number(animal.system.senses?.scent) || 0;
	if (!token?.object || !range) return postNote(animal, t("spycraft.npc.commands.seekNoRange", { name: animal.name }), { mode: "gm" });
	const near = token.parent.tokens.contents.filter((other) => other !== token && other.object
		&& (distanceBetween(token.object, other.object) ?? Infinity) <= range).map((other) => other.name);
	return postNote(animal, near.length
		? t("spycraft.npc.commands.seekFinds", { name: animal.name, feet: range, names: near.join(", ") })
		: t("spycraft.npc.commands.seekNothing", { name: animal.name, feet: range }), { mode: "gm" });
}

/**
 * Stand an animal down from guarding.
 * @param {Actor} animal
 */
export async function stopGuarding(animal) {
	if (animal?.isOwner) await animal.update({ "system.guard.scene": "" });
}

/* -------------------------------------------- */
/*  Swarm                                        */
/* -------------------------------------------- */

/**
 * The squares around a target's token filled by tokens of the same animal
 * type (p453): the ring of squares touching its footprint.
 * @param {Actor} animal
 * @param {Token} target
 * @returns {number}
 */
export function swarmSquares(animal, target) {
	const scene = target?.document.parent;
	if (!scene || !canvas.grid) return 0;
	const size = scene.grid.size;
	const base = animal.isToken ? animal.token.actorId : animal.id;
	const doc = target.document;
	const [tx, ty] = [Math.round(doc.x / size), Math.round(doc.y / size)];
	const inRing = (x, y) => x >= tx - 1 && x <= tx + doc.width && y >= ty - 1 && y <= ty + doc.height
		&& !(x >= tx && x < tx + doc.width && y >= ty && y < ty + doc.height);
	const filled = new Set();
	for (const token of scene.tokens.contents) {
		if (token.actorId !== base || token === doc || token.hidden) continue;
		if (["dead", "unconscious"].some((id) => hasCondition(token.actor, id))) continue;
		const [x0, y0] = [Math.round(token.x / size), Math.round(token.y / size)];
		for (let x = x0; x < x0 + token.width; x++) {
			for (let y = y0; y < y0 + token.height; y++) if (inRing(x, y)) filled.add(`${x},${y}`);
		}
	}
	return filled.size;
}

/**
 * A swarm's attack (p453): as a half action, animals filling 2 or more
 * squares around a foe hit it automatically with one Standard Attack's
 * damage, ×1 to ×4 by the squares filled. The squares are counted from the
 * canvas; the dialog lets the GC correct them.
 * @param {Actor} animal
 * @returns {Promise<ChatMessage|null>}
 */
export async function swarmAttack(animal) {
	if (!animal?.isOwner || !animal.system.traits?.includes("swarm")) return null;
	const target = game.user.targets.first();
	if (!target?.actor) return warn("spycraft.npc.swarm.noTarget");
	const weapons = weaponsOf(animal);
	const form = await formDialog("npc-swarm", {
		weaponOptions: [
			...weapons.map((item) => ({ value: item.id, label: item.name })),
			...(weapons.length ? [] : [{ value: "", label: t("spycraft.attack.unarmed") }])
		],
		squares: swarmSquares(animal, target)
	}, t("spycraft.npc.swarm.title", { name: animal.name }), { icon: "fa-solid fa-bugs" });
	if (!form) return null;
	const multiplier = swarmMultiplier(Math.trunc(Number(form.squares)) || 0);
	if (!multiplier) return warn("spycraft.npc.swarm.tooFew");
	const weapon = form.weapon ? animal.items.get(form.weapon) : null;
	// The attack's standard damage, its feats' certain damage in it (p453; F-256).
	const damage = standardDamage(animal, weapon, { feats: true });
	if (!damage.formula) return warn("spycraft.npc.swarm.noDamage");
	const formula = multiplier > 1 ? `(${damage.formula}) * ${multiplier}` : damage.formula;
	const roll = await new Roll(formula).evaluate();
	const card = (rolled, rolls, extra = {}) => postDamageCard(animal, {
		attacker: animal.uuid,
		attackerName: animal.name,
		target: target.actor.uuid,
		targetName: target.name,
		weapon: t("spycraft.npc.swarm.label", { weapon: weapon?.name ?? t("spycraft.attack.unarmed"), multiplier }),
		formula: rolled,
		hits: rolls.map((entry) => ({ total: Math.max(1, entry.total), boosted: false })),
		types: damage.types,
		ap: damage.ap,
		against: damage.against,
		qualities: damage.qualities,
		keen: damage.keen,
		strength: damage.strength,
		muscle: damage.muscle,
		...extra
	}, rolls);
	const message = await card(formula, [roll]);
	// An unnerving swarm's stress follows on its own card (p453).
	if (damage.followUp) {
		const stress = await new Roll(damage.followUp.formula).evaluate();
		await card(damage.followUp.formula, [stress], { types: damage.followUp.types, ap: null, qualities: [], muscle: false });
	}
	return message;
}

/* -------------------------------------------- */
/*  Feral, promotion, Reputation                 */
/* -------------------------------------------- */

/**
 * A feral NPC's rage (p449): once per combat the GC may make it enraged.
 * @param {Actor} npc
 */
export async function feralRage(npc) {
	if (!npc?.isOwner || !npc.system.traits?.includes("feral")) return;
	const combat = combatantOf(npc)?.combat ?? null;
	if (combat && npc.system.feralCombat === combat.id) return warn("spycraft.npc.feral.used", { name: npc.name });
	await addStatus(npc, "enraged");
	await npc.update({ "system.feralCombat": combat?.id ?? "" });
	await postNote(npc, t("spycraft.npc.feral.note", { name: npc.name }));
}

/**
 * Promote a standard NPC or animal to special for the mission (p400): the GC
 * spends 2 action dice. It then takes damage as a special character and
 * counts as a 'full' special NPC toward the mission's XP. GM only.
 * @param {Actor} npc
 */
export async function promoteNpc(npc) {
	if (!game.user.isGM || npc?.type !== "npc" || npc.system.category === "special" || npc.system.promoted) return;
	if (!(await spendGcDice(GC_COSTS.promote))) return;
	await npc.update({ "system.promoted": true });
	await postNote(npc, t("spycraft.npc.promoted", { name: npc.name, cost: GC_COSTS.promote }), { mode: "gm" });
}

/** Flag on a special NPC that cheated fate this mission, which keeps it from returning until the next (p400). */
export const CHEATED_FATE_FLAG = "cheatedFate";

/**
 * Whether a special NPC cheated fate this mission (p400).
 * @param {Actor} actor
 * @returns {boolean}
 */
export const cheatedFate = (actor) => Boolean(actor?.getFlag(SYSTEM_ID, CHEATED_FATE_FLAG));

/**
 * Save a special NPC from death or capture (p400): the GC spends 4 dice and
 * it escapes by a contrivance of the GC's making. Its tokens leave the scene
 * and the fight, it counts as defeated toward the mission's XP, and it can't
 * return this mission. One who died in a dramatic scene stays dead (p426).
 * GM only.
 * @param {Actor} npc
 * @returns {Promise<boolean>} Whether it escaped.
 */
export async function cheatFate(npc) {
	if (!game.user.isGM || npc?.type !== "npc" || !npc.system.special) return false;
	if (cheatedFate(npc)) {
		warn("spycraft.npc.cheatFate.already", { name: npc.name });
		return false;
	}
	if (diedInDramaticScene(npc)) {
		warn("spycraft.npc.cheatFate.dramatic", { name: npc.name });
		return false;
	}
	const confirmed = await spycraftDialog.confirm({
		window: { title: t("spycraft.npc.cheatFate.title", { name: npc.name }) },
		content: `<p>${t("spycraft.npc.cheatFate.confirm", { name: foundry.utils.escapeHTML(npc.name), cost: cheatFateCost(npc.system.villain) })}</p>`
	});
	if (!confirmed || !(await spendGcDice(cheatFateCost(npc.system.villain)))) return false;
	await npc.setFlag(SYSTEM_ID, CHEATED_FATE_FLAG, true);
	await removeStatuses(npc, ["dead", "dying"]);
	// It slips away: off the map and out of the fight.
	const tokens = npc.getActiveTokens(false, true).filter((token) => !token.hidden);
	if (tokens.length) await Promise.all(tokens.map((token) => token.update({ hidden: true })));
	for (const combat of game.combats.filter((entry) => entry.started)) {
		const leaving = combat.getCombatantsByActor(npc).filter((combatant) => !combatant.defeated);
		if (leaving.length) {
			await combat.keepTurn(() => combat.updateEmbeddedDocuments("Combatant",
				leaving.map((combatant) => ({ _id: combatant.id, defeated: true, hidden: true })), { turnEvents: false }));
		}
	}
	// Cheating fate is an escape (p400), but its token is hidden, not deleted, so the holds it was in end here, as a
	// deleted token's would, and its holder is no longer vulnerable (p359; F-036).
	const { endHoldsOf } = await import("./grapple.js");
	await endHoldsOf(npc);
	await markNpcDefeated(npc);
	await postNote(npc, t("spycraft.npc.cheatFate.note", { name: npc.name, cost: cheatFateCost(npc.system.villain) }), { mode: "gm" });
	return true;
}

/**
 * Have an NPC use an ability or resource that costs Reputation (p454): its
 * reward for the mission rises by a quarter of the cost, rounded up, and it
 * counts as exposed of the GC's chosen type by as much.
 * @param {Actor} npc
 */
export async function spendNpcReputation(npc) {
	if (!npc?.isOwner || npc.type !== "npc") return;
	const form = await formDialog("npc-reputation", {
		exposureOptions: Object.keys(EXPOSURE).map((key) => ({ value: key, label: t(`spycraft.mission.exposure.${key}`) }))
	}, t("spycraft.npc.reputation.title", { name: npc.name }), {
		label: t("spycraft.npc.reputation.spend"), icon: "fa-solid fa-star-half-stroke", okIcon: "fa-solid fa-check"
	});
	const cost = Math.trunc(Number(form?.cost)) || 0;
	if (!form || cost <= 0) return;
	const entry = { cost, exposure: Object.hasOwn(EXPOSURE, form.exposure) ? form.exposure : "incidents", label: String(form.label ?? "").trim() };
	await npc.update({ "system.reputationCosts": [...(npc.system._source.reputationCosts ?? []), entry] });
	await postNote(npc, t("spycraft.npc.reputation.note", {
		name: npc.name, what: entry.label || t("spycraft.npc.reputation.something"), cost, xp: reputationXp(cost),
		exposure: t(`spycraft.mission.exposure.${entry.exposure}`)
	}), { mode: "gm" });
}

/* -------------------------------------------- */
/*  Scenes and missions                          */
/* -------------------------------------------- */

/**
 * A new mission ends every promotion and cheated fate (p400), Reputation
 * spent (p454) and presence save (p448) of the last one. GM only.
 */
export async function startMissionNpcs() {
	if (!game.user.isGM) return;
	const updates = [];
	for (const actor of actorsInPlay({ allScenes: true, type: "npc" })) {
		const source = actor.system._source;
		// One that cheated fate may come back next mission (p400).
		const cheated = cheatedFate(actor);
		if (!source.promoted && !source.reputationCosts?.length && !source.presence?.length && !cheated) continue;
		updates.push(actor.update({
			"system.promoted": false, "system.reputationCosts": [], "system.presence": [],
			...(cheated ? deletionUpdate(`flags.${SYSTEM_ID}.${CHEATED_FATE_FLAG}`) : {})
		}));
	}
	await Promise.all(updates);
}

/* -------------------------------------------- */
/*  Movement: guards                             */
/* -------------------------------------------- */

/**
 * Tell the GC when someone comes within 20 ft. of a spot an animal guards
 * (p449): it attacks anyone but its trainer. Active GM only.
 * @param {TokenDocument} token
 */
async function checkGuards(token) {
	if (game.users.activeGM !== game.user) return;
	const scene = token.parent;
	if (!scene || scene !== canvas?.scene) return;
	const guards = scene.tokens.contents.map((doc) => doc.actor)
		.filter((actor) => actor?.type === "npc" && actor.system.guard?.scene === scene.id && actor !== token.actor);
	const size = scene.grid.size;
	const center = (x, y, width, height) => ({ x: x + (width * size) / 2, y: y + (height * size) / 2 });
	for (const guard of new Set(guards)) {
		if (token.actor?.id === guard.system.trainer) continue;
		const spot = center(guard.system.guard.x, guard.system.guard.y, 1, 1);
		const distance = canvas.grid.measurePath([spot, center(token.x, token.y, token.width, token.height)]).distance;
		if (distance > GUARD_RADIUS) continue;
		await postNote(guard, t("spycraft.npc.commands.guardAlert", { name: guard.name, intruder: token.name, feet: Math.round(distance) }), { mode: "gm" });
	}
}

/** Called during init. */
export function registerNpcPlay() {
	// Promotions, NPCs' Reputation and presence saves last a mission (p400, p448, p454).
	registerMissionStart(() => startMissionNpcs(), { order: MISSION_START_ORDER.resets });
	Hooks.on("updateToken", (token, changes) => {
		if ("x" in changes || "y" in changes) checkGuards(token);
	});
	Hooks.on("combatStart", (combat) => presenceInCombat(combat));
	// One that cheated fate can't return this mission (p400).
	Hooks.on("createToken", (token, _options, userId) => {
		if (userId === game.user.id && cheatedFate(token.actor)) warn("spycraft.npc.cheatFate.returning", { name: token.name });
	});
	Hooks.on("createCombatant", (combatant) => {
		if (combatant.combat?.started && combatant.actor) presenceInCombat(combatant.combat, combatant.actor);
	});
}
