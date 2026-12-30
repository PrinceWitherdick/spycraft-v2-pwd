import { EXTRA_SURPRISE_FLAG, claimAmbush } from "../actions/ambush.js";
import { playedByPlayer } from "../actions/action-dice.js";
import { addStatus, addStatuses, removeStatuses } from "../actions/conditions.js";
import { noteCompulsions } from "../actions/condition-play.js";
import { applyDamage } from "../actions/damage.js";
import { registerExertion } from "../actions/exertion.js";
import { advanceHazards, hazardsAtCount } from "../actions/hazards.js";
import { offerRefresh, rollDying, rollGroupInitiativeCheck, spendForfeitedHalves } from "../actions/combat-actions.js";
import { JOINED_OPTION, NOTICE_OPTION, QUIET_OPTION, fluidLabel, fluidList, inCombat, initiativeBonus, initiativeMode, postInitiativeCheck, rollInitiativeCheck, startRound } from "../actions/initiative.js";
import { expireSmashDefense } from "../actions/vehicles.js";
import { expireTumble } from "../actions/body-outcomes.js";
import { idleStanceMarks } from "../actions/opponent-facts.js";
import { countInSight } from "../actions/senses.js";
import { grantStartDice, noteRoundInitiative, roundInitiativeBonuses } from "../actions/team-rules.js";
import { grantTemporaryVitality } from "../actions/teamwork.js";
import { cardData, notesData, ofCombat, postNote, renderCard } from "../chat/cards.js";
import { dial, tick } from "../actions/dials.js";
import { isDown, newlyDown, ownRoundLine, roundHeadline } from "../rules/bookends.js";
import { flatFootedPlan } from "../rules/dials.js";
import { signed, t, warn } from "../i18n.js";
import { askActiveGm, noteNoGm } from "../queries.js";
import { ROUNDS_PER_MINUTE } from "../rules/areas.js";
import { BLEED, bleedDamage } from "../rules/bleeding.js";
import { FIGHT_END_STATUSES, ROUND_END_STATUSES, costsInitiative, roundConditionFluid } from "../rules/conditions.js";
import { initiativeRolls, nextActingTurn } from "../rules/crowd.js";
import { alreadyRun, compareInitiative, endRound, limitFluid, roundEndReset, roundSources, turnStartReset } from "../rules/initiative.js";
import { firstStandardRound } from "../rules/fight-timing.js";
import { lapseSurgeGifts } from "../actions/fight-timing.js";
import { FLIGHT } from "../rules/movement.js";
import { fullRoundMarksKept } from "../rules/strikes.js";
import { SYSTEM_ID } from "../system-id.js";
import { spycraftDialog, styleCoreDialog } from "../dialogs.js";
import { systemFields } from "../data-models/fields.js";
import { askerUnheard, deletionEntry, optionsChatMode, statusConfig } from "../foundry-compat.js";
import { expireAtTurnStart } from "../actions/effect-expiry.js";

/** GM query that ends a round for a player whose turn was the last. */
const ROUND_QUERY = `${SYSTEM_ID}.nextRound`;

/** Combat flags: who may act in the surprise round, and which round it is (p325). */
const SURPRISE_FLAG = "surprise";
const SURPRISE_ROUND_FLAG = "surpriseRound";
const FIRST_STANDARD_FLAG = "firstStandardRound";

/**
 * Combat flags: the last round whose end was settled, and the last whose start ran. Foundry lets the GC step the
 * tracker back a round and on again; the same round's end or start mustn't run twice (M149).
 */
const SETTLED_ROUND_FLAG = "settledRound";
const STARTED_ROUND_FLAG = "startedRound";

/** Combat flag: the combatants down (dead, dying or unconscious) as the last round ended, or as the fight started (M156). */
const DOWN_FLAG = "downAtRound";
/** Marks a player's own line from the round's end, which a GC's chat leaves out: the summary has it (F-043). */
const ROUND_OWN_FLAG = "roundOwn";

/**
 * The ids of a combat's combatants who are down now.
 * @param {Combat} combat
 * @returns {string[]}
 */
const downIds = (combat) => combat.combatants.filter((combatant) => isDown(combatant.actor?.statuses ?? [])).map((combatant) => combatant.id);

/** Stances that last one full round, to the start of the character's next Initiative Count (p348). */
const ONE_ROUND_STANCES = Object.freeze(["fightDefensively", "totalDefense"]);

/**
 * A side's initiative bonuses for the round (Stratagem, p83), only for combatants with a count.
 * @param {Combat} combat
 * @param {Map<string, {value: number}>} bonuses By combatant id.
 * @returns {Map<string, {value: number}>}
 */
const countedBonuses = (combat, bonuses) => new Map([...bonuses].filter(([id]) => Number.isFinite(combat.combatants.get(id)?.initiative)));

/**
 * A combat with fluid Initiative (p325–327). Initiative order follows the
 * book's tie-breaks; at the end of each round the active GM applies every
 * combatant's pending modifiers, held to ±10, sends those at 0 or less
 * reeling and marks those at 50 or more to Press. Dying characters roll to
 * stabilize and bleeding ones take damage as each round ends (p343).
 */
export class SpycraftCombat extends foundry.documents.Combat {
	/**
	 * The round's end under way on this client, so a second Next Round clicked before it's done waits on it rather than
	 * settling the round again (M149).
	 * @type {Promise<unknown>|null}
	 */
	#ending = null;

	/** This client has asked for the combat to be deleted (`gone`). */
	#deleting = false;

	/**
	 * Whether the combat is deleted, or this client has asked for it to be (M149). A turn's or round's steps still under
	 * way as a fight is deleted would otherwise update it or its combatants after the server deleted it (`The Combat …
	 * does not exist in combats`), so those updates are dropped.
	 * @returns {boolean}
	 */
	get gone() {
		return this.#deleting || (Boolean(this.id) && !game.combats?.has(this.id));
	}

	/** @override */
	async _preDelete(options, user) {
		const allowed = await super._preDelete(options, user);
		if (allowed !== false) this.#deleting = true;
		return allowed;
	}

	/**
	 * A delete that a `preDeleteCombat` hook vetoed, or the server refused, leaves the fight in place, so it isn't gone
	 * after all and takes updates again.
	 * @override
	 */
	static async deleteDocuments(ids = [], operation = {}) {
		try {
			return await super.deleteDocuments(ids, operation);
		} finally {
			const kept = operation.deleteAll ? [...(game.combats ?? [])] : ids.map((id) => game.combats?.get(id));
			for (const combat of kept) if (combat instanceof SpycraftCombat) combat.#deleting = false;
		}
	}

	/**
	 * Nothing is written to a fight that's gone.
	 * @override
	 */
	async update(data = {}, operation = {}) {
		if (this.gone) return undefined;
		return super.update(data, operation);
	}

	/**
	 * Nor to its combatants.
	 * @override
	 */
	async updateEmbeddedDocuments(embeddedName, updates = [], operation = {}) {
		if (this.gone) return [];
		return super.updateEmbeddedDocuments(embeddedName, updates, operation);
	}

	/**
	 * Joint Action members sort with their leader in the round it's for
	 * (p360). Foundry sorts with this unbound, so the combat comes from the
	 * combatants.
	 * @override
	 */
	_sortCombatants(a, b) {
		const entry = (combatant) => {
			const leader = jointLeaderOf(combatant);
			const source = leader ?? combatant;
			return {
				count: Number.isFinite(source.initiative) ? source.initiative : null,
				// Only a tie reads it, and it runs the feats' rules.
				get bonus() {
					return initiativeBonus(source.actor).total;
				},
				rollOff: source.system?.rollOff ?? 0,
				delayed: (source.system?.delayed ?? 0) > 0,
				joint: leader ? 1 : 0
			};
		};
		return compareInitiative(entry(a), entry(b)) || (a.id > b.id ? 1 : -1);
	}

	/**
	 * Sort the turns again as a new round starts, since a Joint Action's
	 * order holds only in its own round (p360). Foundry re-sorts only when
	 * combatants change. Only the order is set here: Foundry works out the
	 * current turn, and the one ending, from it.
	 * @override
	 */
	_onUpdate(changed, options, userId) {
		if ("round" in changed && this.turns?.length) {
			this.turns = this.combatants.contents.sort(this._sortCombatants);
			this.turns.forEach((combatant, index) => (combatant.turnNumber = index));
		}
		super._onUpdate(changed, options, userId);
	}

	/**
	 * Run some changes to the combatants that may reorder them without moving
	 * the turn off whoever has it. Foundry keeps the turn's index, not its
	 * combatant, so a reorder would otherwise hand the turn (and its start
	 * and end events) to whoever lands in that slot. The changes must be made
	 * with `turnEvents: false`.
	 * @param {() => Promise<unknown>} change
	 */
	async keepTurn(change) {
		const current = this.combatant?.id;
		await change();
		if (!current || !this.started) return;
		const turn = this.turns.findIndex((entry) => entry.id === current);
		if (turn >= 0 && turn !== this.turn) await this.update({ turn }, { turnEvents: false });
	}

	/**
	 * Roll Initiative checks as boostable check cards (module/actions/initiative.js). The chat mode a core asks for (v14's
	 * `messageMode`, v13's `messageOptions.rollMode`) is read in the code's spelling (M211).
	 * @override
	 */
	async rollInitiative(ids, { updateTurn = true, ...options } = {}) {
		const messageMode = optionsChatMode(options);
		const list = typeof ids === "string" ? [ids] : ids;
		const combatants = list.map((id) => this.combatants.get(id)).filter((combatant) => combatant?.isOwner);
		const checks = await Promise.all(combatants.map((combatant) => rollInitiativeCheck(combatant)));
		await this.#saveCounts(checks.map((check) => check.update), { updateTurn });
		for (const check of checks) await postInitiativeCheck(check, { messageMode });
		return this;
	}

	/**
	 * The GC's one Initiative check for a group of opponents (p325): one roll
	 * with the group's best bonus gives them all the same count; each keeps
	 * its own roll-off for ties. Its card, boosted, moves the whole group.
	 * @param {Combatant[][]} groups
	 */
	async rollGroupInitiative(groups, { updateTurn = true } = {}) {
		const checks = await Promise.all(groups.filter((members) => members.length).map((group) => rollGroupInitiativeCheck(group)));
		await this.#saveCounts(checks.flatMap((check) => check.updates), { updateTurn });
		for (const check of checks) await postInitiativeCheck(check);
	}

	/**
	 * Roll Initiative for some combatants the way a crowd is rolled (p325; M154): each player's character its own
	 * check, and everyone else, whatever their side, one check with the others of its kind. A player rolls only their
	 * own, one check each.
	 * @param {Combatant[]} combatants
	 * @param {object} [options]
	 * @param {boolean} [options.updateTurn=true]
	 */
	async rollByKind(combatants, { updateTurn = true } = {}) {
		const owned = combatants.filter((combatant) => combatant?.isOwner);
		const { own, groups } = initiativeRolls(owned.map((combatant) => ({
			id: combatant.id, playerOwned: combatant.playedByPlayer || !game.user.isGM, kind: combatant.actorId ?? combatant.id
		})));
		if (own.length) await this.rollInitiative(own, { updateTurn });
		if (groups.length) await this.rollGroupInitiative(groups.map((ids) => ids.map((id) => this.combatants.get(id))), { updateTurn });
	}

	/**
	 * Core's Roll All rolls the crowd by kind (M154).
	 * @override
	 */
	async rollAll(options = {}) {
		await this.rollByKind(this.combatants.filter((combatant) => combatant.isOwner && !Number.isFinite(combatant.initiative)), options);
		return this;
	}

	/**
	 * Core's Roll NPCs rolls them by kind (M154). The tutorial's agent isn't one, though no player owns it (M214).
	 * @override
	 */
	async rollNPC(options = {}) {
		await this.rollByKind(this.combatants.filter((combatant) => combatant.isOwner && combatant.isNPC && !combatant.playedByPlayer && !Number.isFinite(combatant.initiative)), options);
		return this;
	}

	/**
	 * The combatants of a combatant's kind who roll Initiative together (M154): the others of the same actor no player
	 * owns, the combatant among them. A player's character has no group.
	 * @param {Combatant} combatant
	 * @returns {Combatant[]}
	 */
	kindOf(combatant) {
		if (!combatant || combatant.playedByPlayer) return [];
		const kind = combatant.actorId ?? combatant.id;
		return this.combatants.filter((other) => !other.playedByPlayer && (other.actorId ?? other.id) === kind);
	}

	/**
	 * Save rolled counts in one update, keeping the turn on whoever has it unless told not to.
	 * @param {object[]} updates
	 * @param {object} [options]
	 * @param {boolean} [options.updateTurn=true]
	 */
	async #saveCounts(updates, { updateTurn = true } = {}) {
		if (!updates.length) return;
		// The check's card shows the count, so it needs no notice.
		const save = () => this.updateEmbeddedDocuments("Combatant", updates, { turnEvents: false, [QUIET_OPTION]: true });
		await (updateTurn ? this.keepTurn(save) : save());
	}

	/**
	 * Everyone starts a fight flat-footed unless they joined it on purpose
	 * (p325). The GC is asked first about anyone without a count, who would
	 * otherwise sit at the bottom and be passed over; Initiative checks can't
	 * be boosted once the fight begins. A surprise round set up beforehand
	 * starts with the first character who may act in it.
	 * @override
	 */
	async startCombat() {
		if (game.user.isGM) {
			const unrolled = this.combatants.filter((combatant) => !Number.isFinite(combatant.initiative));
			if (unrolled.length) {
				const roll = await spycraftDialog.confirm({
					window: { title: t("spycraft.combat.unrolledTitle") },
					content: `<p>${t("spycraft.combat.unrolled", { names: unrolled.map((combatant) => foundry.utils.escapeHTML(combatant.name)).join(", ") })}</p>`,
					yes: { label: t("spycraft.combat.unrolledRoll"), icon: "fa-solid fa-dice-d20", default: true },
					no: { label: t("spycraft.combat.unrolledStart"), icon: "fa-solid fa-play", default: false },
					rejectClose: false
				});
				if (roll === null || roll === undefined) return this;
				// The crowd rolls by kind (M154).
				if (roll) await this.rollByKind(unrolled, { updateTurn: false });
			}
			const actors = new Set(this.combatants.map((combatant) => combatant.actor).filter(Boolean));
			// The flat-footed dial (M156): everyone flat-footed, the GC told who would be, or neither.
			const footing = flatFootedPlan(dial("flatFooted"));
			if (footing.apply) await Promise.all([...actors].map((actor) => addStatus(actor, "flatFooted")));
			if (footing.tell && actors.size) {
				await postNote(null, t("spycraft.bookends.flatFootedSkipped", { names: [...actors].map((actor) => actor.name).join(", ") }), { mode: "gm", flags: ofCombat(this) });
			}
			// Who's down as it starts, so the round's public line names only those who fall in the fight (M156). It's
			// written below, with the surprise round's flags, in one combat update.
			const flags = { [DOWN_FLAG]: downIds(this) };
			// The first round's start: a side's abilities raise its counts (Stratagem, p83), and some give bonus action dice
			// (Hot-Blooded, p73).
			const raised = countedBonuses(this, roundInitiativeBonuses(this));
			if (raised.size) {
				// Horde Supremacy halves the rise of an opponent it sees (p176), and the note says so.
				const sights = new Map([...raised].map(([id, bonus]) => {
					const combatant = this.combatants.get(id);
					return [id, countInSight(combatant, combatant.initiative + bonus.value)];
				}));
				await this.updateEmbeddedDocuments("Combatant", [...sights].map(([id, sight]) => ({ _id: id, initiative: sight.count })));
				await noteRoundInitiative(this, raised, sights);
			}
			// The start's dice, and Blood of Heroes' temporary vitality (p84; M94): different holders and fields, so together.
			await Promise.all([grantStartDice(this), grantTemporaryVitality(this)]);
			// With no surprise round set by hand, an ambush's favored act in one (p170).
			if (!this.surpriseList.length) {
				const ambushers = await claimAmbush(this);
				if (ambushers.length) flags[SURPRISE_FLAG] = ambushers;
			}
			if ((flags[SURPRISE_FLAG] ?? this.surpriseList).length) flags[SURPRISE_ROUND_FLAG] = 1;
			// The first standard round, after an opening surprise round, which a later Ambush's doesn't move (Shoot First, p71).
			flags[FIRST_STANDARD_FLAG] = flags[SURPRISE_ROUND_FLAG] === 1 ? 2 : 1;
			// One combat update for them all, since each sets off every client's combat hooks.
			await this.update(Object.fromEntries(Object.entries(flags).map(([key, value]) => [`flags.${SYSTEM_ID}.${key}`, value])));
		}
		// A surprise round opens on its first eligible character (onCombatStart), so no one else's turn starts.
		return super.startCombat();
	}

	/** Combatant ids who may act in the surprise round, set before the fight starts (p325). */
	get surpriseList() {
		return this.getFlag(SYSTEM_ID, SURPRISE_FLAG) ?? [];
	}

	/**
	 * Set who may act in the surprise round.
	 * @param {string[]} ids Combatant ids.
	 */
	async setSurpriseList(ids) {
		await this.setFlag(SYSTEM_ID, SURPRISE_FLAG, ids);
	}

	/** The fight's first standard round: 2 after an opening surprise round, else 1 (p325; F-311). */
	get firstStandardRound() {
		return firstStandardRound({ recorded: this.getFlag(SYSTEM_ID, FIRST_STANDARD_FLAG), surpriseRound: this.getFlag(SYSTEM_ID, SURPRISE_ROUND_FLAG) });
	}

	/** Whether the round under way is the surprise round (p325). */
	get isSurpriseRound() {
		return this.started && this.round === this.getFlag(SYSTEM_ID, SURPRISE_ROUND_FLAG);
	}

	/**
	 * In a surprise round only those who won it act, in Initiative order (p325). Those who can't act are passed over,
	 * with their turns' start and end run for them (M154).
	 * @override
	 */
	async nextTurn() {
		// Those who can't act are passed over (p342–344; M154), behind a world setting.
		const passing = this.started && passesOverUnable();
		if (!this.isSurpriseRound && !passing) return super.nextTurn();
		const { next, passed } = actingTurn(this, this.turn ?? -1, this.isSurpriseRound, passing);
		// Their turns still start and end, so durations, hazards' saves and reeling run (M154).
		if (passed.length) await passOver(this, passed);
		if (next === null) return this.nextRound();
		const updateData = { round: this.round, turn: next };
		const updateOptions = { direction: 1, worldTime: { delta: this.getTimeDelta(this.round, this.turn, this.round, next) } };
		Hooks.callAll("combatTurn", this, updateData, updateOptions);
		await this.update(updateData, updateOptions);
		return this;
	}

	/**
	 * Settle the round's fluid Initiative before the next one starts, so it
	 * begins in the new order. A player who ends the round, by ending the last
	 * turn, asks the GM.
	 * @override
	 */
	async nextRound() {
		if (!this.started) return super.nextRound();
		// The round's end runs on the active GM's client, where the turn events run too; a player, or a second GC, asks
		// it (M149).
		if (!game.users.activeGM?.isSelf) {
			// A second GC on Foundry 13 would be answered as nobody (F-324): say so, and who can.
			if (askerUnheard()) {
				warn("spycraft.combat.secondGcRound", { name: game.users.activeGM.name });
				return this;
			}
			// askActiveGm warns of a GC that doesn't answer itself.
			const answer = await askActiveGm(ROUND_QUERY, { combat: this.id });
			if (answer === false) warn("spycraft.combat.notYourRound");
			else if (answer === "kept") warn("spycraft.combat.roundKept");
			return this;
		}
		if (this.#ending) {
			await this.#ending;
			return this;
		}
		// Cards still waiting on someone: the GC is asked once a round (M152).
		const { confirmRoundEnd } = await import("../chat/waiting.js");
		const round = this.round;
		if (!(await confirmRoundEnd(this))) return this;
		// The answer is for the round asked about: one ended meanwhile, or a fight that's over, isn't ended again (M217).
		if (!this.started || this.round !== round) return this;
		if (this.#ending) {
			await this.#ending;
			return this;
		}
		this.#ending = (async () => {
			// The new counts mustn't move the turn off whoever went last, or their turn's end lands on someone else.
			await this.keepTurn(() => this.#endRound());
			await this.#openExtraSurprise();
			return super.nextRound();
		})();
		try {
			await this.#ending;
		} finally {
			this.#ending = null;
		}
		return this;
	}

	/**
	 * Stepping back doesn't undo a round's end: its bleeding, costs and counts stand, and it won't be settled again
	 * (M149). The GC hears so.
	 * @override
	 */
	async previousRound() {
		const before = this.round;
		await super.previousRound();
		this.#noteSteppedBack(before);
		return this;
	}

	/** @override */
	async previousTurn() {
		const before = this.round;
		await super.previousTurn();
		this.#noteSteppedBack(before);
		return this;
	}

	/**
	 * Tell the GC that stepping back over a settled round's end leaves it as it was.
	 * @param {number} before The round before stepping back.
	 */
	#noteSteppedBack(before) {
		if (!game.user.isGM || !(this.round < before)) return;
		if (alreadyRun(this.getFlag(SYSTEM_ID, SETTLED_ROUND_FLAG), this.round)) ui.notifications.info(t("spycraft.combat.steppedBack"));
	}

	/**
	 * An Ambush made during the fight adds a surprise round at the start of the next round (p170; M117): that round
	 * becomes the surprise round for those it favors, and the one after it is as usual. GM only.
	 */
	async #openExtraSurprise() {
		const extra = this.getFlag(SYSTEM_ID, EXTRA_SURPRISE_FLAG);
		if (!extra) return;
		await this.unsetFlag(SYSTEM_ID, EXTRA_SURPRISE_FLAG);
		const next = (this.round ?? 0) + 1;
		const ids = (extra.ids ?? []).filter((id) => this.combatants.has(id));
		if (extra.round !== next || !ids.length) return;
		await this.setSurpriseList(ids);
		await this.setFlag(SYSTEM_ID, SURPRISE_ROUND_FLAG, next);
	}

	/**
	 * The end of a round (p326, p343), on the GM's client.
	 */
	async #endRound() {
		const mode = initiativeMode();
		const round = this.round;
		// Stepped back to a round already settled and on again (M149).
		if (alreadyRun(this.getFlag(SYSTEM_ID, SETTLED_ROUND_FLAG), round)) return;
		const updates = [];
		const lines = [];
		// Each player's own line, as a notice and a whisper, by combatant id.
		const own = new Map();
		// What a side's abilities add to its counts as the next round starts, beyond Table 5.2's ±10 (Stratagem, p83).
		const bonuses = roundInitiativeBonuses(this);
		// Who the round sent reeling, for its public line (M156).
		const headline = { reeling: [] };
		for (const combatant of this.combatants) {
			try {
				await this.#settleCombatant(combatant, { mode, round, bonuses, updates, lines, own, headline });
			} catch (error) {
				// One combatant failing doesn't stop the round: the rest settle, and the GC hears whose didn't (M149).
				console.error(error);
				lines.push(t("spycraft.combat.roundFailed", { name: combatant.name }));
			}
		}
		// Each player hears what the round did to their own count; the GC has the summary.
		const notices = Object.fromEntries([...own].map(([id, { line }]) => [id, { round: line }]));
		if (updates.length) await this.updateEmbeddedDocuments("Combatant", updates, { turnEvents: false, [QUIET_OPTION]: true, [NOTICE_OPTION]: notices });
		// Who fell this round: down now, and not as the last round ended (M156).
		const down = downIds(this);
		const fell = newlyDown(this.getFlag(SYSTEM_ID, DOWN_FLAG) ?? [], down)
			.map((id) => this.combatants.get(id)).filter((combatant) => combatant && !combatant.hidden).map((combatant) => combatant.name);
		// One combat update for both, since each sets off every client's combat hooks.
		await this.update({ [`flags.${SYSTEM_ID}.${SETTLED_ROUND_FLAG}`]: round, [`flags.${SYSTEM_ID}.${DOWN_FLAG}`]: down });
		const raised = countedBonuses(this, bonuses);
		if (raised.size) await noteRoundInitiative(this, raised);
		// The GC's summary, then each player's own line, in one go.
		const messages = await notesData([...own.values()].map(({ line, actor, players }) => ({
			actor, text: line, options: { mode: "gm", whisper: players.map((user) => user.id), flags: { [ROUND_OWN_FLAG]: true } }
		})));
		if (lines.length) {
			const content = await renderCard("round-summary", { title: t("spycraft.combat.roundEnds", { round }), lines });
			messages.unshift(cardData(null, content, { mode: "gm", flags: ofCombat(this) }));
		}
		// The round's public line, when the world has it on: names only, never counts.
		const parts = tick("roundHeadline") ? roundHeadline({ reeling: headline.reeling, fell }) : [];
		if (parts.length) {
			const text = [t("spycraft.bookends.headline.round", { round }), ...parts.map((part) => t(`spycraft.bookends.headline.${part.key}`, { names: part.names }))].join(" ");
			messages.push(...(await notesData([{ actor: null, text, options: { mode: "public", flags: ofCombat(this) } }])));
		}
		if (messages.length) await ChatMessage.implementation.createDocuments(messages);
	}

	/**
	 * One combatant's part of the round's end: its harm and hazards, and its new count (p326, p343).
	 * @param {Combatant} combatant
	 * @param {object} settling The round's end so far, which this adds to.
	 * @param {"fluid"|"static"} settling.mode
	 * @param {number} settling.round The round ending.
	 * @param {Map<string, {value: number}>} settling.bonuses A side's bonuses, by combatant id.
	 * @param {object[]} settling.updates The combatants' updates.
	 * @param {string[]} settling.lines The GC's summary.
	 * @param {Map<string, object>} settling.own Each player's own line, by combatant id.
	 * @param {{reeling: string[]}} settling.headline Names for the round's public line (M156).
	 */
	async #settleCombatant(combatant, { mode, round, bonuses, updates, lines, own, headline }) {
		const actor = combatant.actor;
		const system = combatant.system;
		// Anyone burning still makes the round's save to act (p339), and anyone whose count was passed over the save against smoke (p351).
		if (actor) await hazardsAtCount(combatant, { smoke: !system.counted }).catch((error) => console.error(error));
		const harm = actor ? await this.#endOfRoundHarm(actor, combatant) : [];
		lines.push(...harm);
		// The owners hear their own harm, the dying roll's d% with it, and their count's change in one whisper (M156).
		const tell = (count = "") => {
			const line = ownRoundLine({ harm, count });
			if (line && !combatant.hidden && combatant.players.length) own.set(combatant.id, { line, actor, players: combatant.players });
		};
		// A round in Intense Stance with no attack check readies its bonus for the next round (p182; M111).
		const idle = actor ? await idleStanceMarks(actor, combatant, this).catch((error) => console.error(error)) : null;
		if (idle) lines.push(idle);
		// Statuses that last until the round ends, such as Ready Stance's −2 (p187).
		if (actor && ROUND_END_STATUSES.some((id) => actor.statuses.has(id))) await removeStatuses(actor, ROUND_END_STATUSES);
		const counted = Number.isFinite(combatant.initiative);
		const rested = systemFields(roundEndReset(system, round, { counted }));
		if (!counted) {
			updates.push({ _id: combatant.id, ...rested });
			tell();
			return;
		}
		const statuses = [...(actor?.statuses ?? [])];
		const seen = [...new Set([...system.seen, ...statuses])];
		// Guts shrugs off fatigued's −3 (p176).
		const conditionEntries = mode === "static" ? []
			: roundConditionFluid(seen, { shrugFatigue: Boolean(actor?.system?.featEffects?.shrugFatigue) });
		const modifiers = [...system.pendingEntries.map((entry) => entry.value), ...conditionEntries.map((entry) => entry.value)];
		// A readied action's trigger at a lower count sets where the count starts from (p361); the static variant moves
		// no count but by Regroup and character options (p327). A rise that lasted only the round goes (Synchronized, p39).
		const start = combatant.initiative - system.roundRise;
		const count = system.readyAt === null || mode === "static" ? start : Math.min(start, system.readyAt);
		const result = endRound({
			count,
			modifiers,
			bonus: initiativeBonus(actor).total,
			electrical: system.pendingEntries.some((entry) => entry.event === "electrical"),
			mode
		});
		const cleared = Object.fromEntries(Object.keys(system.pending)
			.map((key) => deletionEntry(`system.pending.${key}`)));
		// The side's bonus is noted on its own below, but the lines give the count the tracker shows. An opponent's Horde
		// Supremacy halves a rise while they see the character with a 2-to-1 advantage (p176).
		const side = bonuses.get(combatant.id);
		const sight = countInSight(combatant, result.count + (side?.value ?? 0));
		const to = sight.count;
		updates.push({
			_id: combatant.id,
			initiative: to,
			...cleared,
			...rested,
			"system.mustPress": result.mustPress,
			// Reeling goes on as the next round starts, after this round's last turn has ended, so that turn's end
			// doesn't take it straight off again.
			"system.reelingNext": Boolean(actor && result.reeling && !result.knockout),
			// Conditions still held carry into the next round's costs.
			"system.seen": statuses.filter(costsInitiative)
		});
		const change = to - combatant.initiative;
		let countLine = "";
		// The round's public line names those sent reeling; a knockout falls, and is named with the fallen (M156).
		if (actor && result.reeling && !result.knockout && !combatant.hidden) headline.reeling.push(combatant.name);
		if (change || result.reeling || result.knockout || result.mustPress) {
			const notes = [
				result.knockout ? t("spycraft.combat.roundShocked", { minutes: result.knockout })
					: result.reeling ? t("spycraft.combat.roundReeling") : "",
				result.mustPress ? t("spycraft.combat.roundMustPress") : "",
				sight.sources.length ? t("spycraft.senses.riseHalved", { names: sight.sources.join(", ") }) : ""
			].filter(Boolean).join(" ");
			// Each source named with what it came to, not only the count's total change (F-125).
			const sources = roundSources([
				...(system.roundRise ? [{ name: t("spycraft.combat.sourceRise"), value: -system.roundRise }] : []),
				...(count < start ? [{ name: t("spycraft.combat.sourceReady"), value: count - start }] : []),
				...system.pendingEntries.map((entry) => ({ name: fluidLabel(entry), value: entry.value })),
				...conditionEntries.map((entry) => ({ name: t(statusConfig(entry.id)?.name ?? entry.id), value: entry.value })),
				...(side?.value ? [{ name: t("spycraft.combat.sourceSide", { name: this.combatants.get(side.from)?.name ?? "" }), value: side.value }] : [])
			]);
			const raw = modifiers.reduce((sum, value) => sum + value, 0);
			const named = [
				sources.length ? t("spycraft.combat.roundSources", { list: fluidList(sources.map(({ name, value }) => ({ label: name, value }))) }) : "",
				raw !== limitFluid(modifiers) ? t("spycraft.combat.roundLimited", { change: signed(limitFluid(modifiers)) }) : ""
			].filter(Boolean).join(" ");
			// A count sent to 0 or below rises by 20 as it reels (p326), so the change says so rather than reading as a bonus (F-042).
			const low = count + result.change;
			const shown = result.reeling
				? t("spycraft.combat.roundReelingChange", { change: signed(result.change), low, rise: signed(result.count - low) })
				: signed(change);
			const data = { name: combatant.name, from: combatant.initiative, to, change: shown, notes: [named, notes].filter(Boolean).join(" "), round };
			lines.push(t("spycraft.combat.roundLine", data));
			countLine = t("spycraft.combat.roundOwnLine", data).trim();
		}
		tell(countLine);
		if (result.knockout && actor) await addStatus(actor, "unconscious", { rounds: result.knockout * ROUNDS_PER_MINUTE });
	}

	/**
	 * Dying and bleeding at the end of a round (p343, p342). A dying special
	 * character rolls d% against Con: at or under it they stabilize at 0
	 * wounds, otherwise they lose a wound. A bleeding one takes 1 subdual,
	 * or 1d4 lethal if they attacked or moved past the bonus 5-ft. step this
	 * round (module/actions/exertion.js). A flier who did anything but fly
	 * straight and level takes 1 subdual (p449).
	 * @param {Actor} actor
	 * @param {Combatant} combatant
	 * @returns {Promise<string[]>} Lines for the round's summary.
	 */
	async #endOfRoundHarm(actor, combatant) {
		const lines = [];
		const name = actor.name;
		const dying = await rollDying(actor);
		if (dying) lines.push(dying);
		if (actor.statuses.has("bleeding") && !actor.statuses.has("dead")) {
			const bleed = bleedDamage({ attacked: combatant.system.attacked, moved: combatant.system.moved });
			const roll = await new Roll(bleed.formula).evaluate();
			await applyDamage(actor, { amounts: [roll.total], types: [bleed.type], ignoreDr: true, silent: true, reason: t("spycraft.conditions.bleeding") });
			lines.push(t(bleed === BLEED.exerted ? "spycraft.combat.bleedsExerted" : "spycraft.combat.bleeds", { name, amount: roll.total }));
		}
		// Anything but straight, level flight this round costs a flier 1 subdual (p449, module/actions/exertion.js).
		if (combatant.system.flightManeuver && !actor.statuses.has("dead")) {
			await applyDamage(actor, { amounts: [FLIGHT.subdual], types: ["subdual"], ignoreDr: true, silent: true, reason: t("spycraft.npc.qualityNames.flight") });
			lines.push(t("spycraft.npc.flightSubdual", { name, amount: FLIGHT.subdual }));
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
		// A round whose start already ran, reached again by stepping back and on (M149).
		if (alreadyRun(this.getFlag(SYSTEM_ID, STARTED_ROUND_FLAG), context.round)) return;
		// The turn events run unawaited after the round's update, so the GC may have ended the fight meanwhile (M142).
		if (this.gone) return;
		await this.setFlag(SYSTEM_ID, STARTED_ROUND_FLAG, context.round);
		if (this.gone) return;
		const reeling = this.combatants.filter((combatant) => combatant.system?.reelingNext);
		if (reeling.length) {
			await this.updateEmbeddedDocuments("Combatant", reeling.map((combatant) => ({ _id: combatant.id, "system.reelingNext": false })),
				{ turnEvents: false, [QUIET_OPTION]: true });
		}
		// Each actor once, all at once: their statuses are their own.
		await Promise.all([...new Set(reeling.map((combatant) => combatant.actor).filter(Boolean))].map((actor) => addStatuses(actor, ["reeling", "flatFooted"])));
		if (this.gone) return;
		// The scene's fires, clouds and lights move on, and harm those in them, before the round's first turn.
		if (context.round > 1) await advanceHazards(this.scene ?? canvas.scene, this).catch((error) => console.error(error));
		// Drunks stagger, vehicles burn fuel, breached suits lose air (onRoundStart).
		await startRound(this);
	}

	/**
	 * A combatant stops being flat-footed when they act, and their one-round
	 * stances end as their count comes round again (p344, p348), as do feats' marks for 1 full round. A reeling
	 * one doesn't act this turn, so stays flat-footed. Saves against smoke and
	 * to act while burning come now (p339, p351). Turns Foundry passes over
	 * when the order changes don't count.
	 * @override
	 */
	async _onStartTurn(combatant, context) {
		await super._onStartTurn(combatant, context);
		// On Foundry 13, effects that end at this combatant's count end now, as v14's own expiry has them (p348; M211).
		if (!context.skipped) await expireAtTurnStart(this, combatant, context).catch((error) => console.error(error));
		const actor = combatant.actor;
		if (!actor || context.skipped) return;
		// A turn stepped back to and on again, or a delayed count coming round a second time, already started (M149):
		// its hazards, Refresh and forfeited half actions came then.
		if (alreadyRun(combatant.system?.turnStarted, context.round)) return;
		await removeStatuses(actor, actor.statuses.has("reeling") ? ONE_ROUND_STANCES : ["flatFooted", ...ONE_ROUND_STANCES]);
		// The fight may have ended while the statuses went, and its combatants with it.
		if (this.gone) return;
		const { fields, refresh } = turnStartReset(combatant.system, context.round);
		await combatant.update(systemFields({ ...fields, turnStarted: context.round }));
		if (refresh) await offerRefresh(combatant, refresh).catch((error) => console.error(error));
		if (this.gone) return;
		// Half actions given up ahead, such as shedding gear against acid (p335), go now.
		await spendForfeitedHalves(combatant).catch((error) => console.error(error));
		// A feat's mark for 1 full round, set in an earlier round, ends as the count comes round (Darting Weapon's −2, p180; M74).
		const marksKept = fullRoundMarksKept(actor.system.marks, context.round);
		if (marksKept && actor.isOwner) await actor.update({ "system.marks": marksKept });
		await hazardsAtCount(combatant).catch((error) => console.error(error));
		await expireSmashDefense(actor, context.round).catch((error) => console.error(error));
		// A failed Tumble's lost Dex bonus ends now, and a Tumble's movement left from last round (p111; M114).
		await expireTumble(actor, context.round).catch((error) => console.error(error));
	}

	/**
	 * Run a passed-over combatant's turn, its start and then its end, as if it came and went (M154). The guards on each
	 * keep a turn already started or ended from running again. Active GM.
	 * @param {Combatant} combatant
	 */
	async runPassedTurn(combatant) {
		if (!game.users.activeGM?.isSelf || !this.started || !this.combatants.has(combatant.id)) return;
		const turn = this.turns.findIndex((entry) => entry.id === combatant.id);
		const context = { round: this.round, turn, skipped: false };
		await this._onStartTurn(combatant, context);
		if (this.combatants.has(combatant.id)) await this._onEndTurn(combatant, context);
	}

	/**
	 * Reeling costs the character their next 2 half actions: once that turn
	 * has passed, it's over (p344). An enraged or fixated character's compulsion is checked (M142).
	 * @override
	 */
	async _onEndTurn(combatant, context) {
		await super._onEndTurn(combatant, context);
		if (context.skipped) return;
		if (combatant.actor?.statuses.has("reeling")) await removeStatuses(combatant.actor, ["reeling"]);
		// Once per turn started: a turn stepped back to and on again has had its end (M149).
		const started = combatant.system?.turnStarted ?? context.round;
		if (alreadyRun(combatant.system?.turnEnded, started)) return;
		if (!this.gone && combatant.isOwner) await combatant.update({ "system.turnEnded": started }, { turnEvents: false });
		// A half action Tempo gave a teammate on this count, not taken, is gone (p83; F-241).
		if (!this.gone) await lapseSurgeGifts(this, combatant).catch((error) => console.error(error));
		// What an enraged, frenzied or fixated character had to do and didn't, for the GC (p343–344; M142).
		await noteCompulsions(combatant).catch((error) => console.error(error));
	}
}

/** GM query that runs passed-over combatants' turns (M154). */
const PASS_QUERY = `${SYSTEM_ID}.passOver`;

/** The world setting that passes over those who can't act (M154; Q6's default). */
const PASS_OVER_SETTING = "passOverUnable";

/** @returns {boolean} Whether the tracker passes over those who can't act. */
export const passesOverUnable = () => game.settings.get(SYSTEM_ID, PASS_OVER_SETTING) !== false;

/**
 * Run the turns the tracker passes over, on the active GM's client, where turn events run; anyone else asks it.
 * @param {SpycraftCombat} combat
 * @param {string[]} ids
 */
async function passOver(combat, ids) {
	if (game.users.activeGM?.isSelf) {
		for (const id of ids) {
			const combatant = combat.combatants.get(id);
			if (combatant) await combat.runPassedTurn(combatant).catch((error) => console.error(error));
		}
		return;
	}
	await askActiveGm(PASS_QUERY, { combat: combat.id, ids });
}

/**
 * The GM's side of the pass-over query: only the GC, or the owner of the turn ending, may move the turn on, and only
 * combatants who can't act are run.
 * @param {{combat: string, ids: string[]}} data
 * @param {{user: User}} context
 * @returns {Promise<boolean>}
 */
async function onPassQuery({ combat, ids }, { user } = {}) {
	const document = game.combats.get(combat);
	if (!document?.started || !Array.isArray(ids)) return false;
	if (!user || (!user.isGM && !document.combatant?.testUserPermission(user, "OWNER"))) return false;
	const unable = ids.filter((id) => document.combatants.get(id)?.actor?.system?.conditionEffects?.noActions);
	await passOver(document, unable);
	return true;
}

/**
 * The leader whose count a combatant acts on this round, through a Joint
 * Action (p360); null if none.
 * @param {Combatant} combatant
 * @returns {Combatant|null}
 */
function jointLeaderOf(combatant) {
	const system = combatant.system;
	const combat = combatant.parent;
	if (!system?.jointLeader || !combat || system.jointRound !== combat.round || system.jointLeader === combatant.id) return null;
	return combat.combatants.get(system.jointLeader) ?? null;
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

	/** Whether it's played as a player's character (module/actions/action-dice.js playedByPlayer). */
	get playedByPlayer() {
		return this.hasPlayerOwner || playedByPlayer(this.actor);
	}

	/**
	 * Roll this combatant's check through the combat, so it posts a card.
	 * @override
	 */
	async rollInitiative() {
		await this.parent.rollInitiative([this.id]);
		return this;
	}

	/**
	 * Nothing is written to a combatant whose fight is gone (SpycraftCombat#gone).
	 * @override
	 */
	async update(data = {}, operation = {}) {
		if (this.parent?.gone) return undefined;
		return super.update(data, operation);
	}
}

/**
 * The GM's side of the round query. Only whoever owns the combatant whose
 * turn it is may end the round, as the tracker's End Turn button is theirs.
 * @param {{combat: string}} data
 * @param {{user: User}} context
 * @returns {Promise<boolean|"kept">} False when it isn't theirs to end; "kept" when the GC kept the round open.
 */
async function onRoundQuery({ combat }, { user } = {}) {
	const document = game.combats.get(combat);
	if (!document?.started) return false;
	if (!user || (!user.isGM && !document.combatant?.testUserPermission(user, "OWNER"))) return false;
	const round = document.round;
	await document.nextRound();
	return document.started && document.round === round ? "kept" : true;
}

/**
 * Open a fight with a surprise round on its first eligible combatant, in
 * the start's own update (p325). Foundry passes the update through this hook.
 * @param {Combat} combat
 * @param {{round: number, turn: number}} updateData
 */
function onCombatStart(combat, updateData) {
	if (combat instanceof SpycraftCombat) openOn(combat, updateData, combat.surpriseList.length > 0);
}

/**
 * The turn a round opens on (p325; M154): in a surprise round its first eligible character's, and with passing over
 * on, the first who can act. Those passed over have their turns run once the round's update is made.
 * @param {SpycraftCombat} combat
 * @param {{round: number, turn: number}} updateData
 * @param {boolean} surprise
 */
function openOn(combat, updateData, surprise) {
	const passing = passesOverUnable();
	if (!surprise && !passing) return;
	const { next, passed } = actingTurn(combat, -1, surprise, passing);
	if (next === null) return;
	updateData.turn = next;
	if (passed.length) OPENING_PASSES.set(combat.id, { round: updateData.round, ids: passed });
	else OPENING_PASSES.delete(combat.id);
}

/**
 * By combat, those a round's opening passed over, run once its update is made (M154).
 * @type {Map<string, {round: number, ids: string[]}>}
 */
const OPENING_PASSES = new Map();

/**
 * Run the turns a round's opening passed over, on the client that made the update.
 * @param {Combat} combat
 * @param {object} changed
 * @param {object} _options
 * @param {string} userId
 */
async function onRoundOpened(combat, changed, _options, userId) {
	const pending = OPENING_PASSES.get(combat.id);
	if (!pending || userId !== game.user.id || !("round" in changed) || changed.round !== pending.round) return;
	OPENING_PASSES.delete(combat.id);
	await passOver(combat, pending.ids);
}

/**
 * A combat's turns as nextActingTurn reads them.
 * @param {Combat} combat
 * @returns {{id: string, defeated: boolean, unable: boolean}[]}
 */
const turnEntries = (combat) => combat.turns.map((combatant) => ({
	id: combatant.id, defeated: combatant.isDefeated, unable: Boolean(combatant.actor?.system?.conditionEffects?.noActions)
}));

/**
 * The next turn after `from` that someone can take (nextActingTurn), and those passed over on the way.
 * @param {SpycraftCombat} combat
 * @param {number} from The turn to count from; -1 for the round's start.
 * @param {boolean} surprise Whether only the surprise round's winners act.
 * @param {boolean} passing Whether those who can't act are passed over.
 * @returns {{next: number|null, passed: string[]}}
 */
const actingTurn = (combat, from, surprise, passing) => nextActingTurn(turnEntries(combat), from, {
	eligible: surprise ? new Set(combat.surpriseList) : null, skipDefeated: Boolean(combat.settings?.skipDefeated), passing
});

/**
 * A round an Ambush made during the fight turned into a surprise round opens on its first eligible combatant (p170;
 * M117). Foundry passes the round's update through this hook.
 * @param {Combat} combat
 * @param {{round: number, turn: number}} updateData
 */
function onCombatRound(combat, updateData) {
	if (combat instanceof SpycraftCombat) openOn(combat, updateData, combat.getFlag(SYSTEM_ID, SURPRISE_ROUND_FLAG) === updateData.round);
}

/**
 * A fight that ends takes its own statuses with it (M149): someone whose turn never came would otherwise stay
 * flat-footed, without their Dex or dodge bonus, and a stance would outlast it. An actor still in another started fight
 * keeps them. Active GM.
 * @param {Combat} combat
 */
async function onCombatDeleted(combat) {
	if (game.users.activeGM?.isSelf !== true || !combat.started) return;
	const fighting = (actor) => game.combats.some((other) => other.id !== combat.id && other.started && other.getCombatantsByActor(actor).length);
	const actors = new Set(combat.combatants.map((combatant) => combatant.actor).filter(Boolean));
	// Each actor's statuses are their own, so they go all at once.
	await Promise.all([...actors].filter((actor) => FIGHT_END_STATUSES.some((id) => actor.statuses.has(id)) && !fighting(actor))
		.map((actor) => removeStatuses(actor, FIGHT_END_STATUSES).catch((error) => console.error(error))));
}

/**
 * Someone added to a fight under way is flat-footed unless they entered it on purpose (p325; M150): the GC who added
 * them is asked, and their Initiative is rolled if they have no count, since they'd be passed over without one.
 * @param {Combatant} combatant
 * @param {object} options
 * @param {string} userId
 */
async function onCombatantJoined(combatant, options, userId) {
	const combat = combatant.combat;
	if (userId !== game.user.id || !game.user.isGM || !combat?.started || !combatant.actor || options?.[JOINED_OPTION]) return;
	const name = foundry.utils.escapeHTML(combatant.name);
	const purpose = await spycraftDialog.confirm({
		window: { title: t("spycraft.combat.lateTitle") },
		content: `<p>${t("spycraft.combat.late", { name })}</p>`,
		yes: { label: t("spycraft.combat.lateOnPurpose"), icon: "fa-solid fa-person-running", default: true },
		no: { label: t("spycraft.combat.lateCaught"), icon: "fa-solid fa-person-falling", default: false },
		rejectClose: false
	});
	if (purpose === false) await addStatus(combatant.actor, "flatFooted");
	if (!Number.isFinite(combatant.initiative) && combat.combatants.has(combatant.id)) await combat.rollInitiative([combatant.id]);
}

/**
 * A GC's chat leaves out each player's own line from the round's end, which repeats the GC's summary (F-043), unless
 * the GC is among those it was whispered to.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function hideOwnRoundLine(message, html) {
	if (!game.user.isGM || !message.getFlag(SYSTEM_ID, ROUND_OWN_FLAG) || message.whisper.includes(game.user.id)) return;
	html.hidden = true;
	html.classList.add("spycraft-round-own");
}

/** Called during init. */
export function registerCombat() {
	CONFIG.Combat.documentClass = SpycraftCombat;
	CONFIG.Combatant.documentClass = SpycraftCombatant;
	CONFIG.queries[ROUND_QUERY] = onRoundQuery;
	CONFIG.queries[PASS_QUERY] = onPassQuery;
	game.settings.register(SYSTEM_ID, PASS_OVER_SETTING, {
		name: "spycraft.settings.passOverUnable.name",
		hint: "spycraft.settings.passOverUnable.hint",
		scope: "world",
		config: true,
		type: Boolean,
		default: true
	});
	Hooks.on("combatStart", onCombatStart);
	Hooks.on("combatRound", onCombatRound);
	Hooks.on("updateCombat", (combat, changed, options, userId) => onRoundOpened(combat, changed, options, userId).catch((error) => console.error(error)));
	Hooks.on("combatTurnChange", noticeMustPress);
	Hooks.on("renderChatMessageHTML", hideOwnRoundLine);
	Hooks.on("deleteCombat", (combat) => onCombatDeleted(combat).catch((error) => console.error(error)));
	Hooks.on("createCombatant", (combatant, options, userId) => onCombatantJoined(combatant, options, userId).catch((error) => console.error(error)));
	// A player moving in a fight with no GC logged in hears once that its bookkeeping waits (M149).
	Hooks.on("moveToken", (token, _movement, _operation, user) => {
		if (user?.isSelf && inCombat(token.actor)) noteNoGm();
	});
	// Core's "End this combat?", from the tracker, in the system's dialog look.
	styleCoreDialog("COMBAT.EndTitle");
	registerExertion();
}
