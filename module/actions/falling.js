import { appendControls, flagState, postCard, postNote, renderCard } from "../chat/cards.js";
import { registerNoteAction } from "../chat/note-actions.js";
import { wireFuFalls } from "../rules/campaign-qualities.js";
import { cardState, linkedCheckCards, registerCardControls } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { cardOutcome, resultTier, succeeded } from "../rules/check-card.js";
import { FALL, SURFACES, cutDice, dive, fallAp, fallDamage, fallDice, fallFeet, fallFor, fallRounds, fallSaveDcBonus, fallSprawls, fallStress } from "../rules/falling.js";
import { ownDamageCuts } from "../rules/hits.js";
import { SYSTEM_ID } from "../system-id.js";
import { formDialog, num, rollSkillCheck } from "./check.js";
import { addStatus } from "./conditions.js";
import { postResult } from "./check-results.js";
import { applyDamage, isCharacter } from "./damage.js";
import { animateGroundCrack } from "./table-effects.js";

/**
 * Falls (p108–109, p338). The GC's Fall tool (Game Control's Mission page, or a
 * failed Climb or Balance card) asks for the distance and what the fallers
 * land on, and posts a fall card. Each faller's player may roll an
 * Acrobatics/Falling check from it, which links back to the card (`fall` in
 * the check's state); the GC then lands each one: the damage, cut by the
 * check, its armor-piercing and a long fall's stress, and sprawled for anyone
 * without a successful check.
 */

/** Chat flag on a fall card. */
const FLAG = "fall";

/**
 * Ask how far and onto what, then post a fall card for some characters. GM only.
 * @param {Actor[]} actors
 * @param {object} [options]
 * @param {number} [options.feet] The height the dialog starts from (a tornado's throw, a wire-fu leap; M144).
 * @returns {Promise<ChatMessage|null>}
 */
export async function openFall(actors, { feet: from = null } = {}) {
	if (!game.user.isGM) return null;
	const fallers = [...new Set(actors.filter(isCharacter))];
	if (!fallers.length) return warn("spycraft.fall.noFallers");
	const form = await formDialog("fall", {
		names: fallers.map((actor) => actor.name).join(", "),
		feet: from > 0 ? Math.trunc(from) : 10,
		surfaceOptions: SURFACES.map((value) => ({ value, label: t(`spycraft.fall.surfaces.${value}`) }))
	}, t("spycraft.fall.title"), { label: t("spycraft.fall.ok"), icon: "fa-solid fa-person-falling", okIcon: "fa-solid fa-person-falling" });
	if (!form) return null;
	const feet = Math.max(0, Math.trunc(num(form.feet)));
	if (!feet) return null;
	const surface = SURFACES.includes(form.surface) ? form.surface : "solid";
	const state = {
		feet, surface, soft: Boolean(form.soft), dive: surface === "water" && Boolean(form.dive), depth: Math.max(0, num(form.depth)),
		fallers: fallers.map((actor) => ({ uuid: actor.uuid, name: actor.name, landed: false }))
	};
	return postCard(null, await renderFallCard(state), { flags: { [FLAG]: state } });
}

/**
 * The Falling check's DC for a fall: 20, or a dive's (p108, p338).
 * @param {object} state
 * @returns {number}
 */
const checkDc = (state) => (state.dive ? dive(state.feet).dc : FALL.checkDc);

/**
 * @param {object} state
 * @returns {Promise<string>}
 */
function renderFallCard(state) {
	const feet = fallFeet(state.feet, state.soft);
	const dice = fallDice(feet);
	const rounds = fallRounds(state.feet);
	const lines = [
		t("spycraft.fall.line", {
			feet: state.feet, surface: t(`spycraft.fall.surfaces.${state.surface}`), dice, ap: fallAp(feet),
			type: t(state.surface === "water" ? "spycraft.damageTypes.subdual" : "spycraft.damageTypes.lethal")
		}),
		...(state.soft ? [t("spycraft.fall.soft")] : []),
		...(state.dive ? [t("spycraft.fall.dive", { dc: dive(state.feet).dc, depth: dive(state.feet).depth, have: state.depth })] : []),
		t("spycraft.fall.check", { dc: checkDc(state) }),
		...(rounds ? [t("spycraft.fall.rounds", { count: rounds })] : []),
		...state.fallers.filter((entry) => entry.landed).map((entry) => t("spycraft.fall.landed", { name: entry.name }))
	];
	return renderCard("round-summary", { title: t("spycraft.fall.cardTitle"), lines });
}

/**
 * Land a faller (p108–109, p338): roll the fall's dice, cut them by their Falling check, deal the damage with its
 * armor-piercing, the stress a long fall onto something solid brings, and sprawled without a successful check. A
 * successful dive into deep enough water deals nothing. GM only.
 * @param {ChatMessage} message
 * @param {string} uuid
 */
async function land(message, uuid) {
	const state = flagState(message, FLAG);
	const entry = state?.fallers.find((faller) => faller.uuid === uuid);
	const actor = fromUuidSync(uuid);
	if (!entry || entry.landed || !actor) return warn("spycraft.check.gone");
	const card = linkedCheckCards(message.id, FLAG).get(uuid);
	const check = card ? cardState(card) : null;
	const outcome = check ? cardOutcome(check) : null;
	const tier = outcome ? resultTier(outcome) : null;
	const lines = [];
	const rolls = [];
	const water = state.surface === "water";
	if (state.dive && succeeded(tier) && state.depth >= dive(state.feet).depth) {
		lines.push(t("spycraft.fall.cleanDive", { name: actor.name }));
	} else {
		// Equilibrium Basics counts every fall 20 ft. shorter (p196).
		const shorter = actor.system.featEffects?.fallShorter ?? 0;
		if (shorter > 0) lines.push(t("spycraft.fall.shorter", { name: actor.name, feet: fallFor(state.feet, shorter) }));
		const feet = fallFeet(fallFor(state.feet, shorter), state.soft);
		const count = fallDice(feet);
		const roll = count ? await new Roll(`${count}${FALL.die}`).evaluate() : null;
		if (roll) rolls.push(roll);
		// Fall Guy and Spider Mastery take points off each die, never below 1 (p83, p198). The dice are known here, so
		// they're cut one by one before the check's cut, and the hit leaves out `dice` so applyDamage cuts no more.
		const results = cutDice(roll ? roll.dice[0].results.map((die) => die.result) : [], ownDamageCuts(actor.system.featEffects).falling.perDie);
		// A dive's check doesn't cut the damage of a fall it failed to make safe.
		const cutBy = state.dive ? null : tier;
		const { total, reduced } = fallDamage(results, cutBy, outcome?.result ?? 0);
		lines.push(t(reduced ? "spycraft.fall.damageCut" : "spycraft.fall.damage", { name: actor.name, total, reduced }));
		if (total > 0) {
			await applyDamage(actor, {
				amounts: [total], types: ["falling"], asSubdual: water, ap: fallAp(feet), saveDcBonus: fallSaveDcBonus(cutBy),
				reason: t("spycraft.fall.cardTitle")
			});
			// The ground cracks where they land on something hard (M162).
			if (!water) animateGroundCrack(actor);
		}
		const stress = fallStress({ feet, dice: count, lethal: !water });
		// An incorporeal character sinks into what they land on rather than striking it (p282).
		if (stress && !actor.system.featEffects?.incorporeal) {
			await applyDamage(actor, { amounts: [stress], types: ["stress"], ignoreDr: true, reason: t("spycraft.fall.cardTitle") });
			lines.push(t("spycraft.fall.stress", { amount: stress }));
		}
	}
	if (fallSprawls(tier)) {
		await addStatus(actor, "sprawled");
		lines.push(t("spycraft.fall.sprawled", { name: actor.name }));
	}
	entry.landed = true;
	await message.update({ content: await renderFallCard(state), [`flags.${SYSTEM_ID}.${FLAG}`]: state });
	await postResult(actor, t("spycraft.fall.cardTitle"), lines, rolls);
}

/**
 * The fall card's buttons: each faller's player rolls their Falling check, and the GC lands them.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateFallCard(message, html) {
	const state = flagState(message, FLAG);
	if (!state) return;
	// The linked checks are looked up once, and only when a faller here could still roll one.
	let checks;
	const rolled = (uuid) => (checks ??= linkedCheckCards(message.id, FLAG)).has(uuid);
	const controls = state.fallers.filter((entry) => !entry.landed).flatMap((entry) => {
		const actor = fromUuidSync(entry.uuid);
		if (!actor) return [];
		const buttons = [];
		if (actor.isOwner && !rolled(entry.uuid)) {
			buttons.push({ action: "check", icon: "fa-solid fa-person-falling", label: t("spycraft.fall.roll", { name: entry.name }), data: { uuid: entry.uuid } });
		}
		if (game.user.isGM) buttons.push({ action: "land", icon: "fa-solid fa-person-falling-burst", label: t("spycraft.fall.land", { name: entry.name }), data: { uuid: entry.uuid } });
		return buttons;
	});
	if (!controls.length) return;
	appendControls(html, controls, "fallAction", async (button) => {
		const uuid = button.dataset.uuid;
		if (button.dataset.fallAction === "land") return land(message, uuid);
		const actor = fromUuidSync(uuid);
		if (actor) await rollSkillCheck(actor, "acrobatics", { check: "falling", dc: checkDc(state), cardExtra: { fall: { message: message.id } } });
	});
}

/**
 * A Fall button for the GC on a Climb check failed by 5 or more or critically failed, and on a Jump check's critical
 * failure (p110, p115). A Balance critical failure falls only once its second check fails, whose Apply opens the Fall
 * tool (p108; module/actions/body-outcomes.js applyBalance).
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {object[]}
 */
function fallControls(message, state) {
	if (!game.user.isGM || !message.isContentVisible) return [];
	const outcome = cardOutcome(state);
	const climb = state.skill === "athletics" && state.check === "climb"
		&& (outcome.criticalFailure || (outcome.success === false && state.dc != null && state.dc - outcome.result >= 5));
	const critical = state.skill === "acrobatics" && state.check === "jump" && outcome.criticalFailure;
	if (!climb && !critical) return [];
	const actor = fromUuidSync(state.actor);
	return actor ? [{ action: "fall", icon: "fa-solid fa-person-falling", label: t("spycraft.fall.button"), run: () => openFall([actor]) }] : [];
}

/**
 * The Fall tool for the selected tokens, from the GC's panel.
 * @returns {Promise<ChatMessage|null>}
 */
export function fallSelected() {
	const actors = canvas.tokens?.controlled.map((token) => token.actor).filter(Boolean) ?? [];
	if (!actors.length) return warn("spycraft.fall.noFallers");
	return openFall(actors);
}

/** Flag on the GC's note that a wire-fu move ended in the air: {actor, feet, used}. */
const WIRE_FU_FLAG = "wireFuFall";

/** The query that marks a wire-fu note used, on the active GM's client. */
const WIRE_FU_QUERY = `${SYSTEM_ID}.wireFuUsed`;

/**
 * A wire-fu move that ends in the air (p410; M144): with the map's flight reading on, a player or special character
 * whose move ends above the ground, with no flying Speed, may be falling. The GC gets a note whose Fall button opens
 * the Fall tool from that height; whether they're on something stable up there is the GC's. Runs on the mover's client.
 * @param {TokenDocument} token
 * @param {object} movement The TokenMovementOperation.
 * @param {object} operation
 * @param {User} user
 */
async function onWireFuMove(token, movement, operation, user) {
	const actor = token.actor;
	if (!user?.isSelf || !actor) return;
	const [{ characterMoved }, { readsMap }, { activeCampaign }] = await Promise.all([import("./exertion.js"), import("./map-reading.js"), import("./campaign.js")]);
	if (!characterMoved(movement, operation) || !readsMap("flight")) return;
	const feet = Math.trunc(Number(movement?.destination?.elevation ?? token.elevation) || 0);
	const falls = wireFuFalls({
		freeMovement: activeCampaign().freeMovement, eligible: actor.type === "agent" || Boolean(actor.system?.special),
		elevation: feet, from: movement?.origin?.elevation ?? null, flightSpeed: actor.system?.flightSpeed ?? 0
	});
	if (!falls) return;
	await postNote(actor, t("spycraft.fall.wireFu", { name: token.name, feet }), { mode: "gm", flags: { [WIRE_FU_FLAG]: { actor: actor.uuid, feet } } });
}

/**
 * The wire-fu note's Fall button's work: the Fall tool from the height the move ended at.
 * @param {ChatMessage} _message
 * @param {object} state
 * @returns {Promise<ChatMessage|null>}
 */
async function wireFuFall(_message, state) {
	const actor = fromUuidSync(state.actor);
	if (!actor) return warn("spycraft.check.gone");
	return openFall([actor], { feet: state.feet });
}

/** Called during init. */
export function registerFalling() {
	Hooks.on("renderChatMessageHTML", activateFallCard);
	registerCardControls(fallControls);
	// Wire fu's moves up through the air (p410; M144).
	Hooks.on("moveToken", (token, movement, operation, user) => onWireFuMove(token, movement, operation, user).catch((error) => console.error(error)));
	registerNoteAction({
		flag: WIRE_FU_FLAG, query: WIRE_FU_QUERY, owner: (state) => state.actor, offered: () => game.user.isGM,
		button: { action: "fall", icon: "fa-solid fa-person-falling", label: () => t("spycraft.fall.button") },
		run: wireFuFall
	});
}
