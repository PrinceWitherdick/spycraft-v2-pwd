import { appendControls, flagState, postNote } from "../chat/cards.js";
import { cardState, registerCardControls } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { criticalMissOptions } from "../rules/combat.js";
import { unbreakableItem } from "../rules/gear-feats.js";
import { JAM_FLAG, isJammed, jamOf, missEffect, missWeaponCondition } from "../rules/critical-misses.js";
import { SYSTEM_ID } from "../system-id.js";
import { addStatus, removeStatuses } from "./conditions.js";
import { applyDamage } from "./damage.js";
import { combatantOf } from "./initiative.js";
import { actorToken, currentTargets, distanceBetween, shownName } from "./scene.js";
import { strayCandidates } from "../rules/known-boxes.js";

/**
 * Table 5.4's critical misses carried out (module/rules/critical-misses.js, p332). Once the opponent has spent dice on an
 * attack's error, the GC's Apply buttons on the attack card do what the row says: a status or damage for the attacker,
 * a weapon dropped, jammed, broken or destroyed, a hit on someone the GC targets or picks from those in reach (M151), an
 * explosive down in the thrower's own square. A jammed, misfired or stuck weapon can't attack until its owner clears it
 * from the card it posts, which takes the half or full action the row names (module/actions/readiness.js refuses it
 * until then).
 */

/** Message flag on an attack card: the critical miss applied, by its row's key. */
const MISS_FLAG = "criticalMiss";

/** Message flag on a jam's card: the actor and weapon it's about. */
const JAM_CARD_FLAG = "jamCard";

/**
 * Whether a weapon is jammed, misfired or stuck, so it can't attack until it's cleared (p332).
 * @param {Item|null|undefined} weapon
 * @returns {boolean}
 */
export const weaponJammed = (weapon) => isJammed(weapon?.flags?.[SYSTEM_ID]?.[JAM_FLAG]);

/**
 * The critical miss rows the opponent's dice reach on an attack card, as the card lists them (p332).
 * @param {object} state
 * @returns {{key: string}[]}
 */
function missRows(state) {
	return criticalMissOptions(state.attack.kind, state.errorDice, state.error, state.errorCost ?? 1, state.strayCost ?? 0, { safe: Boolean(state.attack.safeAction) });
}

/**
 * The attack card's weapon, if the attacker still has it.
 * @param {Actor} actor
 * @param {object} state
 * @returns {Item|null}
 */
const missWeapon = (actor, state) => (state.attack.weapon?.id ? actor.items.get(state.attack.weapon.id) ?? null : null);

/**
 * Jam, misfire or stick a weapon fast (p332): its flag, and a card whose Clear button its owner presses.
 * @param {Actor} actor
 * @param {Item} weapon
 * @param {string} key
 * @returns {Promise<string>} A line for the report.
 */
async function jamWeapon(actor, weapon, key) {
	const jam = jamOf(key);
	await weapon.setFlag(SYSTEM_ID, JAM_FLAG, jam);
	const text = t(`spycraft.criticalMiss.jammed.${key}`, { name: shownName(actor), weapon: weapon.name, time: t(`spycraft.readiness.times.${jam.clear}`) });
	await postNote(actor, text, { flags: { [JAM_CARD_FLAG]: { actor: actor.uuid, weapon: weapon.id } } });
	return text;
}

/**
 * Lose the attacker's Aim and Brace (a dud or jam, p332).
 * @param {Actor} actor
 */
async function loseAim(actor) {
	const combatant = combatantOf(actor);
	if (combatant?.system?.aimTarget) await combatant.update({ "system.aimTarget": null, "system.aimMoved": 0 });
	if (actor.statuses.has("braced")) await removeStatuses(actor, ["braced"]);
}

/**
 * Whom a critical miss's stray hit lands on (Table 5.4, p332): the one the GC targets, or else one the GC picks from
 * the tokens within the row's reach of the attack's target on the map, the attacker among them (M151). With neither a
 * target nor a map to read, the GC is asked to target someone.
 * @param {Actor} actor The attacker.
 * @param {object} state The attack card's.
 * @param {{feet: number}} effect The row's.
 * @returns {Promise<{token: Token, actor: Actor}|null>}
 */
export async function strayPick(actor, state, effect) {
	const [targeted] = currentTargets();
	if (targeted) return targeted;
	const aimedAt = fromUuidSync(state.attack.target?.uuid ?? "");
	const targetToken = canvas.ready ? actorToken(aimedAt)?.object ?? null : null;
	if (!targetToken || targetToken.document.parent !== canvas.scene) {
		warn("spycraft.criticalMiss.pickTarget", { feet: effect.feet });
		return null;
	}
	const attackerId = actorToken(actor)?.object?.id ?? "";
	const tokens = canvas.tokens.placeables.filter((token) => token.actor);
	const distances = new Map(tokens.map((token) => [token.id, distanceBetween(targetToken, token)]));
	const ids = strayCandidates(tokens.map((token) => ({ id: token.id, distance: distances.get(token.id) })), {
		target: targetToken.id, attacker: attackerId, feet: effect.feet
	});
	if (!ids.length) {
		warn("spycraft.criticalMiss.pickTarget", { feet: effect.feet });
		return null;
	}
	const { chooseOption } = await import("./check.js");
	const choice = await chooseOption({
		title: t("spycraft.knownBoxes.strayTitle"),
		label: t("spycraft.knownBoxes.strayLabel"),
		hint: t("spycraft.knownBoxes.strayHint", { feet: effect.feet, name: targetToken.name }),
		options: ids.map((id) => {
			const token = canvas.tokens.get(id);
			const label = id === attackerId ? t("spycraft.knownBoxes.strayAttacker", { name: token.name })
				: t("spycraft.knownBoxes.strayOption", { name: token.name, feet: distances.get(id) ?? 0 });
			return { value: id, label };
		})
	});
	const token = choice ? canvas.tokens.get(choice) : null;
	return token?.actor ? { token, actor: token.actor } : null;
}

/**
 * Carry out one critical miss row on an attack card (Table 5.4, p332). GC only, once a card. A hit on someone else goes
 * to the GC's target, or one the GC picks among those in reach (strayPick); the GC may pick the attacker.
 * @param {ChatMessage} message
 * @param {string} key
 */
export async function applyMiss(message, key) {
	const state = cardState(message);
	const actor = state ? fromUuidSync(state.actor) : null;
	const effect = missEffect(key);
	if (!game.user.isGM || !actor || !effect || message.getFlag(SYSTEM_ID, MISS_FLAG)) return;
	const picked = effect.stray ? await strayPick(actor, state, effect) : null;
	if (effect.stray && !picked) return;
	// Another click may have applied it while the GC picked.
	if (message.getFlag(SYSTEM_ID, MISS_FLAG)) return;
	await message.setFlag(SYSTEM_ID, MISS_FLAG, { key });
	const label = t(`spycraft.attack.criticalMisses.${key}`);
	const weapon = missWeapon(actor, state);
	const name = shownName(actor);
	const lines = [];
	const rolls = [];
	if (effect.status) {
		await addStatus(actor, effect.status, effect.rounds ? { rounds: effect.rounds, prompter: actor } : undefined);
		lines.push(t("spycraft.criticalMiss.status", { name, condition: t(`spycraft.conditions.${effect.status}`) }));
	}
	if (effect.loseAim) {
		await loseAim(actor);
		lines.push(t("spycraft.criticalMiss.aimLost", { name }));
	}
	if (effect.weapon && weapon) {
		const { brokenUpdate, destroyedUpdate } = await import("./repair.js");
		switch (effect.weapon) {
			case "drop": {
				// An explosive is used up as it's thrown (p306); the one that fell isn't the next in the stack.
				if (effect.explosive) break;
				const { dropWeapon } = await import("./readiness.js");
				await dropWeapon(actor, weapon, { reason: label });
				lines.push(t("spycraft.criticalMiss.dropped", { name, weapon: weapon.name }));
				break;
			}
			case "jam":
				lines.push(await jamWeapon(actor, weapon, key));
				break;
			case "broken":
			case "destroyed": {
				// A critical failure can't destroy a Signature Gear item (p199): it's left as it was.
				const spared = effect.weapon === "destroyed"
					&& unbreakableItem(weapon.name, actor.system?.featEffects, weapon.system.pick?.source ?? "", weapon.id);
				const condition = missWeaponCondition(effect, spared);
				if (condition && weapon.isOwner) await weapon.update((condition === "broken" ? brokenUpdate : destroyedUpdate)(weapon));
				if (condition) lines.push(t(condition === "broken" ? "spycraft.criticalMiss.broken" : "spycraft.criticalMiss.destroyed", { weapon: weapon.name }));
				if (spared) lines.push(t("spycraft.repair.spared", { item: weapon.name }));
				break;
			}
		}
	}
	if (effect.selfDamage) {
		const roll = await new Roll(effect.selfDamage.formula).evaluate();
		rolls.push(roll);
		await applyDamage(actor, { amounts: [roll.total], types: [...effect.selfDamage.types], reason: label, source: `${message.id}-miss` });
		lines.push(t("spycraft.criticalMiss.hurt", { name, amount: roll.total, type: t(`spycraft.damageTypes.${effect.selfDamage.types[0]}`) }));
	}
	const { strayHit } = await import("./attack/damage-roll.js");
	if (effect.selfHit) {
		await strayHit(message, state, { uuid: actor.uuid, name });
		lines.push(t("spycraft.criticalMiss.selfHit", { name }));
	}
	if (effect.stray) {
		await strayHit(message, state, { uuid: picked.actor.uuid, name: picked.token.name });
		lines.push(t("spycraft.criticalMiss.strayHit", { name: picked.token.name }));
	}
	if (effect.explosive) {
		const { blastAtThrower } = await import("./area.js");
		const placed = await blastAtThrower(message);
		lines.push(t(placed ? "spycraft.criticalMiss.explosiveBlast" : "spycraft.criticalMiss.explosiveDropped", { name, weapon: state.attack.weapon?.name ?? "" }));
	}
	if (effect.squares) lines.push(t("spycraft.criticalMiss.wild", { squares: effect.squares }));
	await postNote(actor, [t("spycraft.criticalMiss.applied", { miss: label }), ...lines].join(" "), { rolls });
	if (effect.save) {
		const { rollSave } = await import("./save.js");
		await rollSave(actor, effect.save.key, {
			dc: effect.save.dc, reason: label,
			consequence: { type: "condition", condition: effect.save.condition, rounds: effect.save.rounds }
		});
	}
}

/**
 * The GC's Apply buttons on an attack card whose error the opponent has activated: one for each row the dice reach,
 * until one is applied (p332).
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {object[]}
 */
function missControls(message, state) {
	if (!game.user.isGM || !state?.attack || state.attack.purpose !== "attack" || message.getFlag(SYSTEM_ID, MISS_FLAG)) return [];
	if (!cardOutcome(state).criticalFailure) return [];
	return missRows(state).filter((row) => missEffect(row.key)).map((row) => ({
		action: `criticalMiss.${row.key}`, icon: "fa-solid fa-skull-crossbones",
		label: t("spycraft.criticalMiss.apply", { miss: t(`spycraft.criticalMiss.short.${row.key}`) }),
		run: () => applyMiss(message, row.key)
	}));
}

/**
 * Clear a jam, a dud or a stuck weapon (p332): the half or full action the row named, in a fight, and the weapon may
 * attack again.
 * @param {Actor} actor
 * @param {Item} weapon
 * @returns {Promise<boolean>} Whether it was cleared.
 */
async function clearJam(actor, weapon) {
	const jam = weapon?.flags?.[SYSTEM_ID]?.[JAM_FLAG];
	if (!actor?.isOwner || !weapon?.isOwner || !isJammed(jam)) return false;
	const { canAct, takeAction } = await import("./combat-actions.js");
	if (combatantOf(actor)?.combat?.started && !canAct(actor)) return false;
	await takeAction(actor, jam.clear);
	await weapon.unsetFlag(SYSTEM_ID, JAM_FLAG);
	await postNote(actor, t("spycraft.criticalMiss.cleared", { name: shownName(actor), weapon: weapon.name, time: t(`spycraft.readiness.times.${jam.clear}`) }));
	return true;
}

/**
 * A jam's card: its Clear button, for the weapon's owner, while it's still jammed.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateJamCard(message, html) {
	const state = flagState(message, JAM_CARD_FLAG);
	const actor = state ? fromUuidSync(state.actor) : null;
	const weapon = actor?.items.get(state.weapon) ?? null;
	if (!actor?.isOwner || !weaponJammed(weapon)) return;
	appendControls(html, [{ action: "clear", icon: "fa-solid fa-screwdriver-wrench", label: t("spycraft.criticalMiss.clear", { weapon: weapon.name }) }], "jamAction",
		async () => {
			if (await clearJam(actor, weapon)) ui.chat?.updateMessage?.(message);
		});
}

/** Called during init. */
export function registerCriticalMisses() {
	registerCardControls(missControls);
	Hooks.on("renderChatMessageHTML", activateJamCard);
}
