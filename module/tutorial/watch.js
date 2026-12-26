import { detectionSides } from "../actions/detection.js";
import { cardState } from "../chat/check-card.js";
import { flagState } from "../chat/cards.js";
import { isDown } from "../rules/bookends.js";
import { INTEL_FILES_HOOK } from "../settings.js";
import { checkMark, checkSignals, damageSignals, fightSignals, healthSignals, requestSignals } from "../rules/tutorial-signals.js";

/**
 * Listens to the game for the tutorial's coach (M213, docs/plans/m213-m215-tutorial.md §4.3): Foundry's own hooks, read
 * into signals by module/rules/tutorial-signals.js. Only the run's characters, their cards and their fight are heard, so
 * a table that plays on beside it doesn't move the coach.
 */

/** The flags of the damage card and the roll request card (module/chat). */
const DAMAGE_FLAG = "damage";
const REQUEST_FLAG = "rollRequest";

/** The hooks after which a window may have opened or shut. The sidebar's tabs aren't windows, but steps point at them. */
const WINDOW_HOOKS = Object.freeze(["renderApplicationV2", "closeApplicationV2", "changeSidebarTab", "collapseSidebar"]);

/**
 * @typedef {object} Watch
 * @property {() => import("../rules/tutorial.js").Signal[]} standing The signals for what's already so: the windows
 *   open, the user's targets, whose turn it is and who's down. A step waiting for one of these is done as it opens.
 * @property {() => void} stop Stop listening.
 */

/**
 * Listen for the run's signals.
 * @param {object} options
 * @param {(actor: Actor|null|undefined) => string|null} options.partOf A character's part in the run, or null.
 * @param {() => Actor[]} options.actors The run's characters.
 * @param {Record<string, import("../apps/CoachPanel.js").CoachWindow>} options.windows What the script points at.
 * @param {string[]} [options.apps] The windows to tell the opening and shutting of; all of them by default.
 * @param {(signal: import("../rules/tutorial.js").Signal) => unknown} options.onSignal
 * @param {() => boolean} [options.briefed] Whether the run's briefing has been sent to its players.
 * @returns {Watch}
 */
export function watchTutorial({ partOf, actors, windows, apps = Object.keys(windows), onSignal, briefed = () => false }) {
	const whoIs = (uuid) => (uuid ? partOf(fromUuidSync(uuid)) : null);
	const say = (signals) => { for (const signal of signals) onSignal(signal); };

	/* ---- Cards ---- */

	/** By message id: each check card's mark, and how many each damage card was applied to. */
	const checks = new Map();
	const hits = new Map();

	/** A check card's mark now. Whether anyone noticed a hidden character is known once it's applied and all have rolled. */
	const markOf = (message, state) => {
		if (state.apply?.kind !== "detection" || !state.apply.applied) return checkMark(state);
		const { spotted, waiting } = detectionSides(message, state);
		return checkMark(state, waiting ? null : spotted.length > 0);
	};

	/** Read a check card, and say what's new on it unless it's only being learned. */
	const readCheck = (message, { quiet = false } = {}) => {
		const state = cardState(message);
		if (!state || !whoIs(state.actor)) return;
		const [before, after] = [checks.get(message.id) ?? null, markOf(message, state)];
		checks.set(message.id, after);
		if (!quiet) say(checkSignals(state, { whoIs, before, after }));
	};

	const readDamage = (message, { quiet = false } = {}) => {
		const state = flagState(message, DAMAGE_FLAG);
		if (!state) return;
		const before = hits.get(message.id) ?? null;
		hits.set(message.id, state.applied?.length ?? 0);
		if (!quiet) say(damageSignals(state, { whoIs, before }));
	};

	const readCard = (message, options) => {
		readCheck(message, options);
		readDamage(message, options);
		// An observer's roll may be the last a hidden character's card waits for.
		const covert = game.messages.get(cardState(message)?.detection?.message);
		if (covert && checks.has(covert.id)) readCheck(covert, options);
	};

	/* ---- The fight ---- */

	const fights = new Map();
	const isOurs = (combat) => combat.combatants.some((combatant) => partOf(combatant.actor));
	const fightMark = (combat) => ({ round: combat.round ?? 0, turn: combat.combatant?.id ?? null, who: partOf(combat.combatant?.actor) });
	const readFight = (combat, { quiet = false } = {}) => {
		if (!isOurs(combat)) return;
		const [before, after] = [fights.get(combat.id) ?? null, fightMark(combat)];
		fights.set(combat.id, after);
		if (!quiet) say(fightSignals(before, after));
	};

	/* ---- Health ---- */

	const health = new Map();
	const readHealth = (actor, { quiet = false } = {}) => {
		const who = partOf(actor);
		if (!who) return;
		const before = health.get(actor.uuid)?.mark;
		const mark = {
			vitality: Number(actor.system.vitality?.value) || 0, wounds: Number(actor.system.wounds?.value) || 0, down: isDown(actor.statuses)
		};
		health.set(actor.uuid, { who, mark });
		if (!quiet) say(healthSignals(who, before, mark));
	};

	/* ---- Windows ---- */

	const open = new Set();
	const readWindows = ({ quiet = false } = {}) => {
		for (const app of apps) {
			const now = Boolean(windows[app].element()?.checkVisibility());
			if (now === open.has(app)) continue;
			if (now) open.add(app);
			else open.delete(app);
			if (!quiet) say([{ signal: now ? "open" : "close", app }]);
		}
	};

	/* ---- The briefing ---- */

	let sent = briefed();
	const readBriefing = () => {
		const before = sent;
		sent = briefed();
		if (sent && !before) say([{ signal: "sent" }]);
	};

	/* ---- Listening ---- */

	const listening = [];
	const on = (hook, listener) => listening.push([hook, Hooks.on(hook, listener)]);

	// What's already there is learned without a word, so the first change after a reload is told from it.
	for (const message of game.messages) readCard(message, { quiet: true });
	for (const combat of game.combats) readFight(combat, { quiet: true });
	for (const actor of actors()) readHealth(actor, { quiet: true });
	readWindows({ quiet: true });

	on("createChatMessage", (message) => {
		say(requestSignals(flagState(message, REQUEST_FLAG), { whoIs }));
		readCard(message);
	});
	on("updateChatMessage", (message) => readCard(message));
	on("deleteChatMessage", (message) => {
		checks.delete(message.id);
		hits.delete(message.id);
	});
	on("createCombat", (combat) => readFight(combat, { quiet: true }));
	on("updateCombat", (combat) => readFight(combat));
	on("deleteCombat", (combat) => {
		say(fightSignals(fights.get(combat.id) ?? null, null));
		fights.delete(combat.id);
	});
	on("updateActor", (actor) => readHealth(actor));
	on("createActiveEffect", (effect) => {
		const actor = effect.parent;
		const who = actor?.documentName === "Actor" ? partOf(actor) : null;
		if (!who) return;
		readHealth(actor);
		say([...effect.statuses].map((condition) => ({ signal: "condition", who, condition })));
	});
	on("deleteActiveEffect", (effect) => { if (effect.parent?.documentName === "Actor") readHealth(effect.parent); });
	on("targetToken", (user, token, targeted) => {
		const who = user === game.user && targeted ? partOf(token.actor) : null;
		if (who) say([{ signal: "target", who }]);
	});
	for (const hook of WINDOW_HOOKS) on(hook, () => readWindows());
	on(INTEL_FILES_HOOK, readBriefing);

	return {
		standing: () => [
			...[...open].map((app) => ({ signal: "open", app })),
			...(sent ? [{ signal: "sent" }] : []),
			...[...game.user.targets].map((token) => partOf(token.actor)).filter(Boolean).map((who) => ({ signal: "target", who })),
			...[...fights.values()].filter(({ round }) => round > 0).flatMap(({ round, who }) => [{ signal: "fightStart", round }, { signal: "turn", who, round }]),
			...[...health.values()].filter(({ mark }) => mark.down).map(({ who }) => ({ signal: "down", who }))
		],
		stop: () => { for (const [hook, id] of listening.splice(0)) Hooks.off(hook, id); }
	};
}
