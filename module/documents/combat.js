import { addStatus, addStatuses, removeStatuses } from "../actions/conditions.js";
import { applyDamage } from "../actions/damage.js";
import { registerExertion } from "../actions/exertion.js";
import { advanceHazards, hazardsAtCount } from "../actions/hazards.js";
import { initiativeBonus, initiativeMode, postInitiativeCheck, rollInitiativeCheck } from "../actions/initiative.js";
import { postCard, renderCard } from "../chat/cards.js";
import { signed, t, warn } from "../i18n.js";
import { askActiveGm } from "../queries.js";
import { BLEED, bleedDamage } from "../rules/bleeding.js";
import { costsInitiative, roundConditionFluid } from "../rules/conditions.js";
import { compareInitiative, endRound } from "../rules/initiative.js";
import { SYSTEM_ID } from "../system-id.js";

/** GM query that ends a round for a player whose turn was the last. */
const ROUND_QUERY = `${SYSTEM_ID}.nextRound`;

/** Stances that last one full round, to the start of the character's next Initiative Count (p348). */
const ONE_ROUND_STANCES = Object.freeze(["fightDefensively", "totalDefense"]);

/**
 * A combat with fluid Initiative (p325–327). Initiative order follows the
 * book's tie-breaks; at the end of each round the active GM applies every
 * combatant's pending modifiers, held to ±10, sends those at 0 or less
 * reeling and marks those at 50 or more to Press. Dying characters roll to
 * stabilize and bleeding ones take damage as each round ends (p343).
 */
export class SpycraftCombat extends foundry.documents.Combat {
	/**
	 * Combatants the end of the round sent reeling. The statuses go on as the
	 * next round starts, after the old round's last turn has ended, so that
	 * turn's end doesn't take them straight off again.
	 * @type {Set<string>}
	 */
	#reeling = new Set();

	/** @override */
	_sortCombatants(a, b) {
		const entry = (combatant) => ({
			count: Number.isFinite(combatant.initiative) ? combatant.initiative : null,
			bonus: initiativeBonus(combatant.actor).total,
			rollOff: combatant.system?.rollOff ?? 0,
			delayed: (combatant.system?.delayed ?? 0) > 0
		});
		return compareInitiative(entry(a), entry(b)) || (a.id > b.id ? 1 : -1);
	}

	/**
	 * Roll Initiative checks as boostable check cards (module/actions/initiative.js).
	 * @override
	 */
	async rollInitiative(ids, { updateTurn = true, messageMode } = {}) {
		const list = typeof ids === "string" ? [ids] : ids;
		const current = this.combatant?.id;
		const combatants = list.map((id) => this.combatants.get(id)).filter((combatant) => combatant?.isOwner);
		const checks = await Promise.all(combatants.map((combatant) => rollInitiativeCheck(combatant)));
		if (checks.length) await this.updateEmbeddedDocuments("Combatant", checks.map((check) => check.update));
		for (const check of checks) await postInitiativeCheck(check, { messageMode });
		// Keep the turn on whoever had it.
		if (updateTurn && current && this.started) {
			const turn = this.turns.findIndex((entry) => entry.id === current);
			if (turn >= 0 && turn !== this.turn) await this.update({ turn }, { turnEvents: false });
		}
		return this;
	}

	/**
	 * Everyone starts a fight flat-footed unless they joined it on purpose (p325).
	 * @override
	 */
	async startCombat() {
		if (game.user.isGM) {
			const actors = new Set(this.combatants.map((combatant) => combatant.actor).filter(Boolean));
			await Promise.all([...actors].map((actor) => addStatus(actor, "flatFooted")));
		}
		return super.startCombat();
	}

	/**
	 * Settle the round's fluid Initiative before the next one starts, so it
	 * begins in the new order. A player who ends the round, by ending the last
	 * turn, asks the GM.
	 * @override
	 */
	async nextRound() {
		if (!this.started) return super.nextRound();
		if (!game.user.isGM) {
			try {
				const done = await askActiveGm(ROUND_QUERY, { combat: this.id });
				if (done === false) warn("spycraft.combat.notYourRound");
			} catch (error) {
				console.error(error);
			}
			return this;
		}
		await this.#endRound();
		return super.nextRound();
	}

	/**
	 * The end of a round (p326, p343), on the GM's client.
	 */
	async #endRound() {
		const mode = initiativeMode();
		const updates = [];
		const lines = [];
		for (const combatant of this.combatants) {
			const actor = combatant.actor;
			// Anyone burning still makes the round's save to act (p339), and anyone whose count was passed over the save against smoke (p351).
			if (actor) await hazardsAtCount(combatant, { smoke: !combatant.system.counted }).catch((error) => console.error(error));
			if (actor) lines.push(...(await this.#endOfRoundHarm(actor, combatant)));
			// What bleeding looks back on starts afresh each round (p342).
			const rested = { "system.attacked": false, "system.moved": 0, "system.counted": false };
			if (!Number.isFinite(combatant.initiative)) {
				updates.push({ _id: combatant.id, ...rested });
				continue;
			}
			const statuses = [...(actor?.statuses ?? [])];
			const seen = [...new Set([...combatant.system.seen, ...statuses])];
			const conditionModifiers = mode === "static" ? [] : roundConditionFluid(seen).map((entry) => entry.value);
			// A readied action's trigger at a lower count sets where the count starts from (p361).
			const count = combatant.system.readyAt === null ? combatant.initiative : Math.min(combatant.initiative, combatant.system.readyAt);
			const result = endRound({
				count,
				modifiers: [...combatant.system.pendingEntries.map((entry) => entry.value), ...conditionModifiers],
				bonus: initiativeBonus(actor).total,
				mode
			});
			const cleared = Object.fromEntries(Object.keys(combatant.system.pending)
				.map((key) => [`system.pending.${key}`, new foundry.data.operators.ForcedDeletion()]));
			updates.push({
				_id: combatant.id,
				initiative: result.count,
				...cleared,
				"system.pressed": false,
				"system.delayed": 0,
				"system.readyAt": null,
				"system.mustPress": result.mustPress,
				"system.untrained": [],
				...rested,
				// Conditions still held carry into the next round's costs.
				"system.seen": statuses.filter(costsInitiative)
			});
			const change = result.count - combatant.initiative;
			if (change || result.reeling || result.mustPress) {
				const notes = [
					result.reeling ? t("spycraft.combat.roundReeling") : "",
					result.mustPress ? t("spycraft.combat.roundMustPress") : ""
				].filter(Boolean).join(" ");
				lines.push(t("spycraft.combat.roundLine", {
					name: combatant.name, from: combatant.initiative, to: result.count, change: signed(change), notes
				}));
			}
			if (result.reeling && actor) this.#reeling.add(combatant.id);
		}
		if (updates.length) await this.updateEmbeddedDocuments("Combatant", updates, { turnEvents: false });
		if (lines.length) {
			const content = await renderCard("round-summary", { title: t("spycraft.combat.roundEnds", { round: this.round }), lines });
			await postCard(null, content, { mode: "gm" });
		}
	}

	/**
	 * Dying and bleeding at the end of a round (p343, p342). A dying special
	 * character rolls d% against Con: at or under it they stabilize at 0
	 * wounds, otherwise they lose a wound. A bleeding one takes 1 subdual,
	 * or 1d4 lethal if they attacked or moved past the bonus 5-ft. step this
	 * round (module/actions/exertion.js).
	 * @param {Actor} actor
	 * @param {Combatant} combatant
	 * @returns {Promise<string[]>} Lines for the round's summary.
	 */
	async #endOfRoundHarm(actor, combatant) {
		const lines = [];
		const name = actor.name;
		const system = actor.system;
		if (actor.statuses.has("dying") && system.wounds && "damage" in system.wounds) {
			const roll = await new Roll("1d100").evaluate();
			const con = system.attributes?.con?.value ?? 10;
			if (roll.total <= con) {
				await actor.update(system.healthUpdate("wounds", 0));
				await removeStatuses(actor, ["dying"]);
				await addStatus(actor, "unconscious");
				lines.push(t("spycraft.combat.stabilized", { name, roll: roll.total, con }));
			} else {
				await applyDamage(actor, { amounts: [1], types: ["lethal"], toWounds: true, ignoreDr: true, silent: true, reason: t("spycraft.conditions.dying") });
				lines.push(t("spycraft.combat.stillDying", { name, roll: roll.total, con }));
			}
		}
		if (actor.statuses.has("bleeding") && !actor.statuses.has("dead")) {
			const bleed = bleedDamage({ attacked: combatant.system.attacked, moved: combatant.system.moved });
			const roll = await new Roll(bleed.formula).evaluate();
			await applyDamage(actor, { amounts: [roll.total], types: [bleed.type], ignoreDr: true, silent: true, reason: t("spycraft.conditions.bleeding") });
			lines.push(t(bleed === BLEED.exerted ? "spycraft.combat.bleedsExerted" : "spycraft.combat.bleeds", { name, amount: roll.total }));
		}
		return lines;
	}

	/**
	 * Those the end of the round sent reeling become reeling and flat-footed
	 * as the new round starts (p326).
	 * @override
	 */
	async _onStartRound(context) {
		await super._onStartRound(context);
		const reeling = [...this.#reeling];
		this.#reeling.clear();
		for (const id of reeling) {
			const actor = this.combatants.get(id)?.actor;
			if (actor) await addStatuses(actor, ["reeling", "flatFooted"]);
		}
		// The scene's fires, clouds and lights move on, and harm those in them, before the round's first turn.
		if (context.round > 1) await advanceHazards(this.scene ?? canvas.scene, this).catch((error) => console.error(error));
	}

	/**
	 * A combatant stops being flat-footed when they act, and their one-round
	 * stances end as their count comes round again (p344, p348). A reeling
	 * one doesn't act this turn, so stays flat-footed. Saves against smoke and
	 * to act while burning come now (p339, p351). Turns Foundry passes over
	 * when the order changes don't count.
	 * @override
	 */
	async _onStartTurn(combatant, context) {
		await super._onStartTurn(combatant, context);
		const actor = combatant.actor;
		if (!actor || context.skipped) return;
		await removeStatuses(actor, actor.statuses.has("reeling") ? ONE_ROUND_STANCES : ["flatFooted", ...ONE_ROUND_STANCES]);
		if (!combatant.system.counted) await combatant.update({ "system.counted": true });
		await hazardsAtCount(combatant).catch((error) => console.error(error));
	}

	/**
	 * Reeling costs the character their next 2 half actions: once that turn
	 * has passed, it's over (p344).
	 * @override
	 */
	async _onEndTurn(combatant, context) {
		await super._onEndTurn(combatant, context);
		if (context.skipped) return;
		if (combatant.actor?.statuses.has("reeling")) await removeStatuses(combatant.actor, ["reeling"]);
	}
}

/**
 * Tell a combatant's owners when their turn starts with a forced Press (p326).
 * Turn events run only on the GM's client, so this listens on every client.
 * @param {Combat} combat
 */
function noticeMustPress(combat) {
	const combatant = combat.combatant;
	if (!combat.started || !combatant?.system?.mustPress || !combatant.isOwner) return;
	if (game.user.isGM && combatant.hasPlayerOwner) return;
	ui.notifications.info(t("spycraft.combat.mustPress", { name: combatant.name }));
}

/**
 * A combatant, whose data holds its fluid Initiative (module/data-models/combatant.js).
 */
export class SpycraftCombatant extends foundry.documents.Combatant {
	/** The actor's Initiative bonus, for ties and Delay. */
	get initiativeBonus() {
		return initiativeBonus(this.actor).total;
	}

	/**
	 * Roll this combatant's check through the combat, so it posts a card.
	 * @override
	 */
	async rollInitiative() {
		await this.parent.rollInitiative([this.id]);
		return this;
	}
}

/**
 * The GM's side of the round query. Only whoever owns the combatant whose
 * turn it is may end the round, as the tracker's End Turn button is theirs.
 * @param {{combat: string}} data
 * @param {{user: User}} context
 * @returns {Promise<boolean>}
 */
async function onRoundQuery({ combat }, { user } = {}) {
	const document = game.combats.get(combat);
	if (!document?.started) return false;
	if (!user || (!user.isGM && !document.combatant?.testUserPermission(user, "OWNER"))) return false;
	await document.nextRound();
	return true;
}

/** Called during init. */
export function registerCombat() {
	CONFIG.Combat.documentClass = SpycraftCombat;
	CONFIG.Combatant.documentClass = SpycraftCombatant;
	CONFIG.queries[ROUND_QUERY] = onRoundQuery;
	Hooks.on("combatTurnChange", noticeMustPress);
	registerExertion();
}
