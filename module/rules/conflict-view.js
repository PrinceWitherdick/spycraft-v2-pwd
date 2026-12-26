/**
 * How the Dramatic Conflicts window presents a round (p365–390): which stage
 * it's at, what each user should do next, and the Strategy cards a side may
 * play. Pure, with no Foundry globals: words come back as localization keys,
 * or through a `format(key, data)` the caller passes in.
 */
import { ROLES, advantageNumbers, advantageStep, durationMessage, involvement } from "./conflicts.js";

/** The stages the window steps through each round, in order. */
export const STAGES = Object.freeze(["choose", "reveal", "roll", "advantages", "checks", "next"]);

/** Where the call-to-action keys live. */
const CTA = "spycraft.conflict.cta";

/**
 * The stage a conflict is at. Choosing turns into revealing once both sides
 * have picked; the checks Advantages call for are "checks"; outside actions
 * and a Pause wait on the next round. A lasting seduction between the rounds
 * given to it is "held" (p60, p379).
 * @param {object} conflict
 * @returns {string} A STAGES key, "held", or "ended".
 */
export function stageOf(conflict) {
	if (conflict.status !== "active") return "ended";
	switch (conflict.step) {
		case "held": return "held";
		// A quick version's Complex Task decides it, outside the rounds (p373, p384).
		case "quick": return "quick";
		case "choose": return conflict.picked?.a && conflict.picked?.b ? "reveal" : "choose";
		case "roll": return "roll";
		case "advantages": return "advantages";
		case "prompts": return "checks";
		default: return "next";
	}
}

/**
 * The strip of steps across the top of the window.
 * @param {string} stage
 * @returns {{key: string, state: "done"|"current"|"todo"}[]}
 */
export function stepStrip(stage) {
	const at = stage === "ended" ? STAGES.length : STAGES.indexOf(stage === "held" ? "next" : stage === "quick" ? "roll" : stage);
	return STAGES.map((key, index) => ({ key, state: index < at ? "done" : index === at ? "current" : "todo" }));
}

/**
 * What this user should do now, or what they're waiting on. Their own
 * moves come first, then the GC's, then waiting.
 * @param {object} facts
 * @param {string} facts.stage stageOf()
 * @param {boolean} facts.isGM
 * @param {boolean} [facts.grouped] The pair is one of a chain or a hunt, run together.
 * @param {boolean} [facts.paused]
 * @param {Record<string, object>} facts.sides By side key: `mine` (this user plays it), `name`, `picked`, `canRoll`, `rolled`, `helpers` (helper rolls this user may make).
 * @param {string|null} [facts.winner] The round's winner.
 * @param {number} [facts.advantages] How many Advantages the winner chooses.
 * @param {boolean} [facts.tied] Level rolls wait on a roll-off.
 * @param {number} [facts.prompts] Prompted checks this user may roll.
 * @param {boolean} [facts.settled] Every prompted check has an answer.
 * @param {string} [facts.ended] Who won, in words, once it's over.
 * @param {{kind: string, status: string}|null} [facts.fight] A Showdown's or Confront's fight still to settle (p380, p387).
 * @param {boolean} [facts.raid] A Raid's escape still to settle (p380; M143).
 * @param {string} [facts.lasting] A held seduction's kind: "convert" or "romance".
 * @param {string[]} [facts.calls] Sides that may still call the other's Strategy before the reveal (Driving Instincts,
 *   p194), which holds the reveal for the GC's button (F-085).
 * @returns {{key: string, data: object, tone: "act"|"wait"|"done", icon: string}}
 */
export function callToAction(facts) {
	const act = (key, icon, data = {}) => ({ key: `${CTA}.${key}`, data, tone: "act", icon });
	const wait = (key, data = {}) => ({ key: `${CTA}.${key}`, data, tone: "wait", icon: "fa-solid fa-hourglass-half" });
	const sides = Object.entries(facts.sides ?? {}).map(([key, side]) => ({ key, ...side }));
	const mine = sides.filter((side) => side.mine);
	const gm = facts.isGM;
	// A Showdown's or Confront's fight, settled by the GC.
	const fight = () => (gm ? act(facts.fight.status === "pending" ? "startFight" : "settleFight", "fa-solid fa-hand-fist") : wait("waitingFight"));
	switch (facts.stage) {
		case "ended":
			return { key: `${CTA}.ended`, data: { text: facts.ended ?? "" }, tone: "done", icon: "fa-solid fa-flag-checkered" };
		case "held":
			// An infiltrator who stayed inside waits on the GC's Seek a benefit (p381; M123).
			if (facts.inside) return gm ? act("heldInside", "fa-solid fa-user-secret") : wait("waitingInside");
			return wait(facts.lasting === "romance" ? "heldRomance" : "heldConvert");
		case "quick":
			return wait("waitingQuick");
		case "choose":
		case "reveal": {
			const toPick = mine.find((side) => !side.picked);
			if (toPick) return act("pickStrategy", "fa-solid fa-hand", { name: toPick.name });
			if (facts.stage === "reveal") {
				// A side's own call comes before the reveal (p194); the GC is told who may still call.
				const calls = facts.calls ?? [];
				const other = (key) => sides.find((side) => side.key !== key)?.name ?? "";
				const caller = mine.find((side) => calls.includes(side.key));
				if (caller) return act("callStrategy", "fa-solid fa-binoculars", { name: caller.name, other: other(caller.key) });
				if (!gm) return wait("waitingReveal");
				if (facts.grouped) return act("useGroup", "fa-solid fa-layer-group");
				const calling = sides.find((side) => calls.includes(side.key));
				return calling ? act("revealAfterCall", "fa-solid fa-eye", { name: calling.name, other: other(calling.key) }) : act("revealNow", "fa-solid fa-eye");
			}
			return wait("waitingOther", { name: sides.find((side) => !side.picked)?.name ?? "" });
		}
		case "roll": {
			const toRoll = mine.find((side) => side.canRoll);
			if (toRoll) return act("rollCheck", "fa-solid fa-dice-d20", { name: toRoll.name });
			if (mine.some((side) => side.helpers > 0)) return act("rollHelp", "fa-solid fa-hands-helping");
			const rolled = sides.every((side) => side.rolled);
			if (gm && rolled && facts.tied) return act("rollOffNow", "fa-solid fa-scale-balanced");
			if (gm && rolled) return facts.grouped ? act("useGroup", "fa-solid fa-layer-group") : act("resolveNow", "fa-solid fa-gavel");
			return wait(rolled ? "waitingResolve" : "waitingRolls");
		}
		case "advantages": {
			const winner = sides.find((side) => side.key === facts.winner);
			if (winner?.mine) return act("chooseAdvantages", "fa-solid fa-star", { count: facts.advantages ?? 1 });
			return wait("waitingAdvantages", { name: winner?.name ?? "" });
		}
		case "checks":
			// A quick version's check is its own, not an Advantage's (F-046).
			if (facts.prompts > 0) return act(facts.quick ? "makeQuickCheck" : "makeCheck", "fa-solid fa-dice-d20");
			if (facts.fight) return fight();
			if (gm && facts.settled) return act(facts.quick ? "settleQuickCheck" : "settleChecks", "fa-solid fa-gavel");
			return wait(facts.quick ? "waitingQuickCheck" : "waitingChecks");
		default:
			if (facts.fight) return fight();
			// A Raid's escape, which the GC settles (p380; M143).
			if (facts.raid) return gm ? act("settleRaid", "fa-solid fa-person-running") : wait("waitingRaid");
			if (!gm) return wait("waitingNext");
			if (facts.grouped) return act("useGroup", "fa-solid fa-layer-group");
			return facts.paused ? act("passPause", "fa-solid fa-forward-step") : act("nextRound", "fa-solid fa-forward-step");
	}
}

/**
 * The facts the board shows of how much of this round each side must be there for (p370, p373, p377, p382, p385,
 * p389; M143), Predator first: a localization key and its data, with the time as a message of its own (durationMessage).
 * Nothing enforces it.
 * @param {object} conflict
 * @param {Record<string, string>} names Each role's side, in words.
 * @returns {{key: string, data: {name: string}, time: {key: string, data: object}|null}[]}
 */
export function involvementFacts(conflict, names) {
	if (conflict?.status !== "active") return [];
	return ROLES.flatMap((role) => {
		const need = involvement(conflict, role, conflict.duration);
		if (!need) return [];
		return [{
			key: `spycraft.conflict.info.involvement.${need.whole ? "whole" : "part"}`,
			data: { name: names?.[role] ?? "" },
			time: need.whole ? null : durationMessage(need.seconds)
		}];
	});
}

/** The icons of a finished conflict's ending moves (p369, p372, p381, p388). */
const ENDING_ICONS = Object.freeze({
	surprise: "fa-solid fa-user-ninja", impact: "fa-solid fa-car-burst", crisis: "fa-solid fa-road-barrier",
	stayInside: "fa-solid fa-user-secret", stealBenefit: "fa-solid fa-sack-dollar", setAmbush: "fa-solid fa-crosshairs",
	eject: "fa-solid fa-door-open", stringAlong: "fa-solid fa-link", slowAmbush: "fa-solid fa-hourglass-half",
	moveIn: "fa-solid fa-person-rifle", keepTabs: "fa-solid fa-binoculars",
	forget: "fa-solid fa-eraser", compel: "fa-solid fa-hand-point-right"
});

/**
 * The GC's buttons at the foot of the stage, from callToAction's facts.
 * Players have none: they act from their hands, the face-off and the checks.
 * A grouped pair reveals, resolves and moves on from its group's buttons.
 * @param {object} facts callToAction's, and `chase`: the round's Advantages started a chase; `quick`: the conflict
 *   may still be settled the quick way (p373, p382, p384); `mismatched`: a mismatched chase may still be one opposed
 *   check (p366); `endings`: a finished chase's ending moves still open
 *   (p369); `leap`: an Impact between vehicles waits on the GC's leave to leap aboard (p369); `cancelQuick`: a quick
 *   version may still be taken back, its check unrolled or its card gone (M157).
 * @returns {{action: string, icon: string, label: string, disabled?: boolean, tooltip?: string}[]} Labels and tooltips as keys.
 */
export function stageActions(facts) {
	if (!facts.isGM) return [];
	const button = (action, icon, label, extra = {}) => ({ action, icon, label: `spycraft.conflict.${label}`, ...extra });
	const own = !facts.grouped;
	const chase = button("startChase", "fa-solid fa-car-side", "startChase");
	// A Showdown's or Confront's fight: start it, then say how it went, or read it from the fighters (p380, p387).
	const fight = facts.fight ? [
		...(facts.fight.status === "pending" ? [button("startFight", "fa-solid fa-hand-fist", "startFight")] : []),
		button("fightRead", "fa-solid fa-eye", "fightRead", { tooltip: "spycraft.conflict.fightReadHint" }),
		button("fightPredator", "fa-solid fa-trophy", "fightPredator"),
		button("fightPrey", "fa-solid fa-trophy", "fightPrey"),
		...(facts.fight.kind === "confront" ? [button("fightNone", "fa-solid fa-equals", "fightNone")] : [])
	] : [];
	// A Raid's escape: the Predator got out, or was caught (p380; M143).
	const raid = facts.raid ? [
		button("raidEscaped", "fa-solid fa-person-running", "raidEscaped", { tooltip: "spycraft.conflict.raidEscapedHint" }),
		button("raidCaught", "fa-solid fa-handcuffs", "raidCaught", { tooltip: "spycraft.conflict.raidCaughtHint" })
	] : [];
	const leap = [
		...(facts.leap ? [button("leapAboard", "fa-solid fa-person-falling", "leapAboard", { tooltip: "spycraft.conflict.leapAboardHint" })] : []),
		// A failed Trace's location is enough to start a manhunt (p376; M123).
		...(facts.traced ? [button("huntTraced", "fa-solid fa-magnifying-glass-location", "huntTraced", { tooltip: "spycraft.conflict.huntTracedHint" })] : [])
	];
	// What the GC does to a running hack or interrogation between its steps, any round (p375, p382; M124).
	const tools = [
		...(facts.hacking ? [button("startTransfer", "fa-solid fa-file-export", "startTransfer", { tooltip: "spycraft.conflict.startTransferHint" })] : []),
		...(facts.interrogating ? [button("inflict", "fa-solid fa-hand-back-fist", "inflictAct", { tooltip: "spycraft.conflict.inflictActHint" })] : [])
	];
	const cancelQuick = facts.cancelQuick ? [button("cancelQuick", "fa-solid fa-rotate-left", "cancelQuick", { tooltip: "spycraft.conflict.cancelQuickHint" })] : [];
	switch (facts.stage) {
		// A quick version's task or contest decides it outside the rounds; the GC may take it back (M157).
		case "quick":
			return cancelQuick;
		case "choose":
		case "reveal":
			return [
				...(facts.quick ? [button("quickVersion", "fa-solid fa-forward-fast", "quickVersion", { tooltip: "spycraft.conflict.quickVersionHint" })] : []),
				// A chase between vehicles more than twice as far apart a Lead point is one opposed check (p366), not rounds.
				...(facts.mismatched ? [button("singleCheck", "fa-solid fa-scale-unbalanced", "singleCheck", { tooltip: "spycraft.conflict.singleCheckHint" })] : []),
				...(own && !facts.mismatched ? [button("reveal", "fa-solid fa-eye", "reveal", { disabled: facts.stage !== "reveal", tooltip: "spycraft.conflict.revealHint" })] : []),
				...tools
			];
		case "roll":
			return [
				...(facts.tied ? [button("rollOff", "fa-solid fa-scale-balanced", "rollOff")] : []),
				...(own ? [button("resolve", "fa-solid fa-gavel", "resolve")] : []),
				...tools
			];
		// A chase may start as soon as the Advantages call for it, before their checks are settled.
		case "checks":
			return [
				...(facts.chase ? [chase] : []),
				...leap,
				...tools,
				...fight,
				...(facts.settled ? [button("resolvePrompts", "fa-solid fa-gavel", "resolvePrompts")] : []),
				...cancelQuick
			];
		case "next":
			return [
				...(facts.chase ? [chase] : []),
				...leap,
				...tools,
				...fight,
				...raid,
				...(own && !facts.fight && !facts.raid ? [button("nextRound", "fa-solid fa-forward-step", facts.paused ? "passPause" : "nextRound")] : [])
			];
		// An infiltrator who stayed inside seeks a benefit or slips away (p381; M123).
		case "held":
			return facts.inside ? [
				button("seekBenefit", "fa-solid fa-forward-step", "seekBenefit", { tooltip: "spycraft.conflict.seekBenefitHint" }),
				button("slipAway", "fa-solid fa-person-walking-arrow-right", "slipAway", { tooltip: "spycraft.conflict.slipAwayHint" })
			] : [];
		// What a finished conflict's winner may still do (p369, p372, p381, p388).
		case "ended":
			return [
				...(facts.endings ?? []).map((move) => button(`end${move[0].toUpperCase()}${move.slice(1)}`, ENDING_ICONS[move], `endingMoves.${move}`, {
					tooltip: `spycraft.conflict.endingMoves.${move}Hint`
				})),
				...leap
			];
		default:
			return [];
	}
}

/**
 * Which hand to show a user who plays more than one side: the one they chose
 * this round, else the first of their own still to pick, else the first still
 * to pick, else the first.
 * @param {{key: string, picked: boolean, mine: boolean}[]} controlled The sides this user plays, in order.
 * @param {{id: string, round: number, side: string}|null} chosen The hand they last chose.
 * @param {{id: string, round: number}} conflict
 * @returns {string|null}
 */
export function activeHand(controlled, chosen, conflict) {
	if (chosen?.id === conflict.id && chosen.round === conflict.round && controlled.some((side) => side.key === chosen.side)) return chosen.side;
	return (controlled.find((side) => !side.picked && side.mine) ?? controlled.find((side) => !side.picked) ?? controlled[0])?.key ?? null;
}

/** A class ability's key as its name: "bald-faced lie" is "Bald-Faced Lie". */
const titleCase = (key) => key.replace(/(^|[\s-])([a-z])/g, (_, before, letter) => `${before}${letter.toUpperCase()}`);

/**
 * A Strategy's requirement in words.
 * @param {object} term A requirement term (conflict-strategies.js).
 * @param {(key: string, data?: object) => string} format Localizes a key.
 * @returns {string}
 */
export function describeTerm(term, format) {
	const or = format("spycraft.conflict.requires.or");
	if (term.lead) return format("spycraft.conflict.requires.lead", { min: term.lead[0], max: term.lead[1] });
	if (term.any) return term.any.map((entry) => describeTerm(entry, format)).join(or);
	if (term.stat) return format("spycraft.conflict.requires.stat", { stat: format(`spycraft.conflict.stats.${term.stat}`), min: term.min });
	if (term.feat) return format("spycraft.conflict.requires.feat", { name: term.feat });
	if (term.ability) {
		// An ability that opens it in one role alone says which (The Getaway's Prey, p85; M108).
		// …and one open on foot or in some vehicles alone says where (Insane Stunt, p83; F-238).
		const where = (key, name) => (term.onlyIn?.[key]
			? format("spycraft.conflict.requires.onlyIn", { name, modes: term.onlyIn[key].map((mode) => format(`spycraft.conflict.requires.modes.${mode}`)).join(or) })
			: name);
		const names = term.ability.map((key) => where(key, term.onlyAs?.[key]
			? format("spycraft.conflict.requires.onlyAs", { name: titleCase(key), role: format(`spycraft.conflict.roles.${term.onlyAs[key]}`) })
			: titleCase(key)));
		return format("spycraft.conflict.requires.ability", { names: names.join(or) });
	}
	if (term.software) return format(`spycraft.conflict.requires.software.${term.software}`);
	// A class ability's Strategy with none of the ability's uses left (M108).
	if (term.usesLeft) return format("spycraft.conflict.noUsesLeft");
	if (term.approach) return format(`spycraft.conflict.approaches.${term.approach}`);
	return "";
}

/**
 * What a requirement would need to be known, in words.
 * @param {object} term A part that can't be told (conflicts.js unknownTerms).
 * @param {(key: string, data?: object) => string} format Localizes a key.
 * @returns {string}
 */
function describeMissing(term, format) {
	if (term.stat) return format(`spycraft.conflict.stats.${term.stat}`);
	if (term.feat) return format("spycraft.strategy.cantTellFeats");
	if (term.ability) return format("spycraft.strategy.cantTellAbilities");
	if (term.approach) return format("spycraft.strategy.cantTellApproach");
	return describeTerm(term, format);
}

/**
 * Why a requirement can't be told, for its hint on the card.
 * @param {object[]} missing The parts that aren't known (checkStrategy).
 * @param {boolean} playable Whether the card may be played all the same.
 * @param {(key: string, data?: object) => string} format Localizes a key.
 * @returns {string} Empty when nothing's missing.
 */
export function cantTellHint(missing, playable, format) {
	if (!missing?.length) return "";
	const names = [...new Set(missing.map((term) => describeMissing(term, format)))].join(", ");
	return format(`spycraft.strategy.${playable ? "cantTellPlay" : "cantTell"}`, { missing: names });
}

/**
 * An Advantage taken a number of times: the keys for its name and for what
 * it comes to, with the numbers that text needs.
 * @param {string} type The conflict.
 * @param {string} key The Advantage.
 * @param {number} count
 * @param {(key: string) => boolean} has Whether a localization key exists, so a conflict's own wording wins over the shared one.
 * @returns {{name: string, text: string, data: object}}
 */
export function advantageMessage(type, key, count, has) {
	const specific = `spycraft.conflict.advantageText.${type}.${key}`;
	// Chosen once, an Advantage whose extra picks add a second number reads without it ("threat range 0 wider").
	const once = count === 1 ? [`spycraft.conflict.advantageOnce.${type}.${key}`, `spycraft.conflict.advantageOnce.any.${key}`].find(has) : null;
	return {
		name: `spycraft.conflict.advantages.${key}`,
		text: once ?? (has(specific) ? specific : `spycraft.conflict.advantageText.any.${key}`),
		data: { count, ...advantageNumbers(type, key, count) }
	};
}

/**
 * What each extra pick of an Advantage in the same round adds, as a message (advantageStep): each number that grows
 * by its name, with `<name>Every` the extra picks it takes and `<name>Max` or `<name>Floor` where it stops.
 * @param {string} type
 * @param {string} key
 * @param {(key: string) => boolean} has Whether a localization key exists.
 * @returns {{text: string, data: Record<string, number>}|null} Null when extra picks add nothing, or nothing is written for it.
 */
export function advantageMoreMessage(type, key, has) {
	const steps = advantageStep(type, key);
	if (!steps) return null;
	const text = [`spycraft.conflict.advantageMore.${type}.${key}`, `spycraft.conflict.advantageMore.any.${key}`].find(has);
	if (!text) return null;
	const data = {};
	for (const [name, step] of Object.entries(steps)) {
		data[name] = step.amount;
		data[`${name}Every`] = step.every;
		if (step.max !== undefined) data[`${name}Max`] = step.max;
		if (step.floor !== undefined) data[`${name}Floor`] = step.floor;
	}
	return { text, data };
}

/**
 * The Advantage texts that open on what they're about ("Obstacles: …"), drawn bold. The rest with a colon in them are
 * sentences, so they're listed rather than guessed.
 */
const LED_TEXTS = new Set(["any.fakeOut", "chase.crisis", "brainwashing.crisis", "infiltration.crisis", "seduction.crisis"]
	.map((key) => `spycraft.conflict.advantageText.${key}`));

/**
 * An Advantage's text in the words it opens on, colon and all, and the rest.
 * @param {string} key The text's key (advantageMessage).
 * @param {string} text The text, localized.
 * @returns {{lead: string, rest: string}} No lead when it opens on a sentence.
 */
export function leadText(key, text) {
	const end = LED_TEXTS.has(key) ? text.indexOf(": ") : -1;
	return end < 0 ? { lead: "", rest: text } : { lead: text.slice(0, end + 1), rest: text.slice(end + 2) };
}

/**
 * A Strategy as a card shows it, before any words: its numbers, its
 * requirements and whether each holds, and whether it may be played.
 * @param {object} row A STRATEGIES row.
 * @param {object} [options]
 * @param {{term: object, met: boolean|null, missing?: object[]}[]} [options.terms] checkStrategy's terms; without them the requirements are just listed.
 * @param {boolean|null} [options.met] checkStrategy's verdict.
 * @param {boolean} [options.picked] This side's pick this round.
 * @param {string} [options.opened] What opens the card whatever its requirements: "bailOut" (Bail Out!, p193) or
 *   "anyStrategy" (Breaking Points, Hold Out, p210–211). Its unmet requirements aren't drawn as failing (F-088).
 * @param {string} [options.barred] The lock that rules the card out: "same" (Ghost in the Machine, p39) or "different"
 *   (Shortest Way to the Heart and the like, p70), the card's reason in place of a requirement (F-209).
 * @returns {object}
 */
export function strategyCardData(row, { terms = null, met = true, picked = false, opened = "", barred = "" } = {}) {
	const open = Boolean(opened) && met !== false;
	const requires = (terms ?? row.requires.map((term) => ({ term, met: undefined }))).map(({ term, met: termMet, missing }) => ({
		term,
		...(missing?.length ? { missing } : {}),
		status: termMet === undefined || (open && termMet === false) ? "neutral" : termMet === false ? "unmet" : termMet === null ? "unknown" : "met"
	}));
	return {
		key: row.key,
		conflict: row.conflict,
		side: row.side,
		modifier: row.modifier,
		skill: row.skill ?? null,
		time: row.time ?? null,
		publicity: row.publicity ?? 0,
		page: row.page,
		advantages: row.advantages === "any" ? "any" : [...row.advantages],
		requires,
		blocked: met === false,
		unknown: met === null,
		reason: barred && met === false ? null : requires.find((entry) => entry.status === "unmet")?.term ?? null,
		opened: open ? opened : "",
		barred: met === false ? barred || "" : "",
		picked: Boolean(picked)
	};
}

/**
 * A hand of cards in the order to show them: those that may be played,
 * then those the window can't check, then those ruled out. Each group
 * keeps the table's order.
 * @param {object[]} cards strategyCardData() results.
 * @returns {object[]}
 */
export function handOrder(cards) {
	const rank = (card) => (card.blocked ? 2 : card.unknown ? 1 : 0);
	return cards.map((card, index) => ({ card, index })).sort((x, y) => rank(x.card) - rank(y.card) || x.index - y.index).map(({ card }) => card);
}
