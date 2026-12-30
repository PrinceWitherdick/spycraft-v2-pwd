import { postCheckCard } from "../chat/check-card.js";
import { doublesDice } from "../rules/classes.js";
import { SAVES } from "../config.js";
import { parseDc, saveTitle, t } from "../i18n.js";
import { PLAIN_CHECK, cardOutcome, saveResolvable } from "../rules/check-card.js";
import { COVER } from "../rules/combat.js";
import { raisedCover } from "../rules/cover-feats.js";
import { REPEAT_RESIST, repeatResistBonus } from "../rules/conditions.js";
import { takesTenOnSave } from "../rules/damage.js";
import { hitSaves } from "../rules/feat-rules.js";
import { againstContext } from "../rules/known-boxes.js";
import { shotSaveBonus } from "../rules/field-gear.js";
import { SYSTEM_ID } from "../system-id.js";
import { stackModifiers } from "../rules/modifiers.js";
import { coverOptions, formDialog, formValues, num, requestClosed, requestDc, requestDiscretionary, requestNote, shakenBarsTake, underwaterOf } from "./check.js";
import { rollRules, rollerContext, ruleToggles, spendRuleUses, tickedRules, firstRound } from "./feat-rules.js";
import { cargoReflexRaise } from "./guarding.js";
import { guideRows, wireQuickDialog } from "./check-dialog.js";
import { showOfferedBoxes } from "./rule-boxes.js";
import { COVER_SCOPE } from "./cover-feats.js";

/**
 * Saving throws (p349): 1d20 + the save bonus against a DC, with no threat,
 * error or critical result. Action dice may boost one. A save made because
 * of damage carries what failing it does (`consequence`), which the GM
 * applies from the card (module/actions/damage.js).
 */

/**
 * A character's bonus with a save, in parts for the card.
 * @param {Actor} actor An agent or NPC.
 * @param {string} key  A key of SAVES.
 * @returns {{label: string, value: number, type?: string}[]}
 */
export function saveParts(actor, key) {
	const save = actor.system.saves?.[key];
	if (!save) return [];
	return [
		{ label: "save", value: save.base },
		{ label: "attribute", value: save.mod },
		// Named for whose it is, not "Origin" (Career Agent's, F-167).
		{ label: "insight", type: "insight", value: save.insight ?? 0, ...(save.insightName ? { name: save.insightName } : {}) },
		{ label: "armor", value: save.armor ?? 0 },
		{ label: "conditions", value: save.conditions ?? 0 }
	];
}

/**
 * Roll the saves a hit forces on its target (module/rules/feat-rules.js hitSaves): a trick's or feat's, against a DC
 * worked out from the damage dealt.
 * @param {Actor} target
 * @param {{name: string, save?: object}[]} onHit
 * @param {number} damage What the hit dealt.
 * @param {string} [attacker=""] The attacker's uuid, named in each consequence as its prompter (p348).
 */
export async function rollHitSaves(target, onHit, damage, attacker = "") {
	for (const entry of hitSaves(onHit, damage)) {
		const consequence = entry.consequence && attacker ? { ...entry.consequence, prompter: attacker } : entry.consequence;
		await rollSave(target, entry.save, { dc: entry.dc, reason: entry.name, consequence });
	}
}

/**
 * Roll a save and post its card.
 * @param {Actor} actor
 * @param {string} key  A key of SAVES.
 * @param {object} [options]
 * @param {number|null} [options.dc]
 * @param {string} [options.reason]       What the save is against, in words.
 * @param {string|string[]} [options.against] What the save is against, for the rules that read it: failing "stress" or
 *   "explosive" costs more Initiative (Table 5.2); a contagion's save gives its kind, delivery and phase (M115,
 *   module/rules/contagions.js contagionReasons).
 * @param {object|null} [options.consequence] What failing does, for the GM to apply.
 * @param {number} [options.cover=0]      Quarters of cover between the character and the effect (Reflex only, p347).
 * @param {boolean} [options.raiseCover=false] Make that cover ¼ better by each rise the character's rules give, as they
 *   apply or were ticked (Aquatic Training, Home Turf; M89). Blast saves pass cover already raised (ownCover).
 * @param {{discretionary?: number, unnamed?: number}} [options.modifiers]
 * @param {{id: string, round: number, side: string, prompt: string}} [options.conflict] The Dramatic Conflict
 *   check this save answers, such as a brainwashing Crisis (module/actions/conflict.js).
 * @param {import("./check.js").RollRequest|null} [options.request] The GC's request this save answers.
 * @param {string[]} [options.resists] Conditions failing the save brings, for the bonus against one already held (p342–343).
 * @param {object|null} [options.cardExtra] More for the card's state, such as a link to the card that asked for it.
 * @param {boolean|"whenMade"} [options.take10=false] Take 10, where the character's rules allow it (Evasion's Reflex
 *   saves, p39); "whenMade" only when 10 makes the save (takesTenOnSave), for a save rolled with no dialog.
 * @param {(card: object) => boolean} [options.fold] Keeps the card off the chat when true, as postCheckCard's.
 * @returns {Promise<ChatMessage|{folded: object}|null>}
 */
export async function rollSave(actor, key, {
	dc = null, reason = "", against = "", consequence = null, cover = 0, raiseCover = false, modifiers = {}, conflict = null, request = null, resists = [], ticked = new Set(),
	cardExtra = null, take10 = false, fold = null
} = {}) {
	if (!(key in SAVES) || !actor?.system.saves) return null;
	const { featRules, stacked } = saveBonus(actor, key, { against, consequence, resists, ticked, raiseCover, cover, modifiers });
	// Evasion takes 10 on any Reflex save from Level 19 (p39), unless shaken bars taking 10 (p344). A save rolled with no
	// dialog (a blast's, a trap's, acid's) is taken as 10 when 10 makes it ("whenMade", F-200).
	const allowed = Boolean(featRules.effects.saveTake10);
	const take = take10 === "whenMade"
		? (takesTenOnSave({ allowed, bonus: stacked.total, dc, barred: Boolean(actor.system.conditionEffects?.noTake) }) ? 10 : 0)
		: take10 && allowed ? 10 : 0;
	if (shakenBarsTake(actor.system.conditionEffects?.noTake, take)) return null;
	// One in a Million makes a Fortitude save an automatic natural 20 (p52).
	const natural20 = Boolean(featRules.effects.saveNatural20);
	const roll = take || natural20 ? null : await new Roll("1d20").evaluate();
	const ruleUses = await spendRuleUses(actor, featRules.applied);
	return postCheckCard(actor, {
		actor: actor.uuid,
		attribute: SAVES[key],
		...(ruleUses.length ? { ruleUses } : {}),
		natural: natural20 ? 20 : take || roll.total,
		bonus: stacked.total,
		modifiers: stacked.modifiers,
		...PLAIN_CHECK,
		take,
		// A save taken as 10 (Evasion) is never boosted (p91).
		...(take ? { boostable: false } : {}),
		// Shoot First doubles save boosts in a combat's first round (p71).
		...(doublesDice(actor.system.doubledDice, { firstRound: firstRound() }) ? { perDie: 2 } : {}),
		dc,
		save: { key, reason: reason || "", against, consequence, applied: false },
		...(request ? { rollRequest: { message: request.message } } : {}),
		...(conflict ? { conflict } : {}),
		...(cardExtra ?? {})
	}, roll, { fold });
}

/**
 * A save's bonus as rollSave and flatSave both count it: the save's own parts, and every rule and effect that changes
 * it, stacked (module/rules/modifiers.js).
 * @param {Actor} actor
 * @param {string} key
 * @param {object} [options] As rollSave's.
 * @returns {{featRules: ReturnType<typeof rollRules>, stacked: ReturnType<typeof stackModifiers>}}
 */
function saveBonus(actor, key, { against = "", consequence = null, resists = [], ticked = new Set(), raiseCover = false, cover = 0, modifiers = {} } = {}) {
	// Feats' and abilities' rules: those a dialog asked about apply when ticked; otherwise only the certain ones.
	const featRules = rollRules(actor, "save", saveContext(actor, key, { against, consequence, resists }), { ticked, scope: saveScope(key, raiseCover) });
	const stacked = stackModifiers([
		...saveParts(actor, key),
		...featRules.modifiers,
		// A Transporter's cargo within 15 ft. takes their Reflex save when lower (Protect the Package, p85; M80).
		{ label: "cargo", value: key === "reflex" ? cargoReflexRaise(actor, saveParts(actor, key).reduce((sum, part) => sum + (part.value ?? 0), 0)) : 0 },
		// A shot that lasts: an antibiotic or antivenin against disease or poison, a stimulant against sleep deprivation (p285; M115).
		{ label: "shot", type: "gear", value: shotSaveBonus(actor.getFlag(SYSTEM_ID, "shots"), {
			key, against: saveReasons(against, consequence), sleep: consequence?.type === "needs" && consequence.need === "sleep", now: game.time.worldTime
		}) },
		// Underwater, Reflex saves take the Athletics-based penalty (p351).
		{ label: "underwater", value: key === "reflex" ? underwaterOf(actor) : 0 },
		// Cover of ¼ to ¾ may first be ¼ better (Aquatic Training, Home Turf, p208–209; M89).
		{ label: "cover", value: key === "reflex" ? COVER[raisedCover(cover, featRules.effects.coverRise ?? 0)]?.reflex ?? 0 : 0 },
		{ label: "repeat", value: repeatResistBonus(actor.statuses, resists) },
		{ label: "discretionary", type: "discretionary", value: modifiers.discretionary ?? 0 },
		{ label: "unnamed", value: modifiers.unnamed ?? 0 }
	]);
	return { featRules, stacked };
}

/**
 * Roll a save on the spot for a standard NPC or vehicle, as its damage does, with the bonus its card would have
 * (saveBonus): the rules that certainly apply, since nobody is asked, a shot's, underwater's, the repeat bonus against
 * a condition already held, and Protect the Package's. One in a Million's natural 20 counts, and the uses the rules
 * spend are spent, as on a card.
 * @param {Actor} actor
 * @param {string} key
 * @param {number} dc
 * @param {number} [bonus=0] An unnamed modifier, such as cover already worked out.
 * @param {object} [options]
 * @param {string|string[]} [options.against] As rollSave's: what the save is against, for the rules that read it.
 * @param {object|null} [options.consequence] As rollSave's: what failing does, which some rules read.
 * @param {string[]} [options.resists] As rollSave's.
 * @returns {Promise<{roll: Roll, result: number, success: boolean, margin: number}>}
 */
export async function flatSave(actor, key, dc, bonus = 0, { against = "", consequence = null, resists = [] } = {}) {
	// Without saves of its own, only the bonus given counts.
	if (!(key in SAVES) || !actor?.system?.saves) {
		const roll = await new Roll(`1d20 + ${bonus}`).evaluate();
		return { roll, result: roll.total, success: roll.total >= dc, margin: dc - roll.total };
	}
	const { featRules, stacked } = saveBonus(actor, key, { against, consequence, resists, modifiers: { unnamed: bonus } });
	// One in a Million makes a Fortitude save an automatic natural 20 (p52).
	const roll = await new Roll(`${featRules.effects.saveNatural20 ? 20 : "1d20"} + ${stacked.total}`).evaluate();
	await spendRuleUses(actor, featRules.applied);
	return { roll, result: roll.total, success: roll.total >= dc, margin: dc - roll.total };
}

/**
 * Ask for a save's DC and modifiers, then roll it, from a sheet or a GC's
 * request, which fixes the DC and adds its discretionary modifier (p94).
 * @param {Actor} actor
 * @param {string} key
 * @param {object} [options]
 * @param {import("./check.js").RollRequest} [options.request]
 * @param {boolean} [options.quick=false] Roll the dialog's defaults without showing it: a Shift-click, or a requested
 *   roll's one press (M217).
 * @returns {Promise<ChatMessage|null>}
 */
export async function promptSave(actor, key, { request, quick = false } = {}) {
	// A Reflex save's rules include those that make its cover better, asked with the others (M89).
	const early = rollRules(actor, "save", saveContext(actor, key), { scope: saveScope(key, true) });
	const featToggles = ruleToggles(actor, early.offered);
	const form = await formDialog("save", {
		featToggles,
		take10: Boolean(early.effects.saveTake10),
		request: requestNote(request),
		reflex: key === "reflex",
		coverOptions: coverOptions(),
		// A save against a condition the character already has may get a bonus (p342–343).
		resistOptions: [
			{ value: "", label: t("spycraft.save.resistsNone") },
			...Object.keys(REPEAT_RESIST).map((id) => ({ value: id, label: t(`spycraft.conditions.${id}`) }))
		],
		// One unnamed modifier; the guide says what else counts (M187).
		guideRows: guideRows("save")
	}, saveTitle(key), {
		icon: "fa-solid fa-shield-heart", width: 400, quick,
		// The read-out (M185): the save's bonus as rollSave counts it, with the cover, condition and modifiers chosen and the
		// rules that certainly apply, worked out once for each set of choices.
		render: (_event, dialog) => {
			const root = dialog.element.querySelector(".spycraft-check-dialog--quick");
			const value = (name) => root?.querySelector(`[name="${name}"]`)?.value;
			const kept = new Map();
			// The boxes ticked count as the roll counts them (F-099): a feat's box against poison, fire or smoke, and the
			// cover rises a box gives (Aquatic Training, p208).
			const bonusFor = (cover, resists, modifiers, ticked) => {
				const at = JSON.stringify([cover, resists, modifiers, [...ticked]]);
				if (!kept.has(at)) kept.set(at, saveBonus(actor, key, { raiseCover: true, cover, resists: resists ? [resists] : [], modifiers, ticked }));
				return kept.get(at);
			};
			const read = () => bonusFor(num(value("cover")), value("resists") ?? "", {
				discretionary: requestDiscretionary(request), unnamed: num(value("unnamed"))
			}, tickedRules(formValues(root), featToggles));
			// Off the page (quickForm) no read-out follows, but a box the save doesn't ask is unticked all the same.
			if (root && !root.isConnected) showOfferedBoxes(root, featToggles, read().featRules.offered);
			wireQuickDialog(root, dialog, {
				readout: () => {
					// Only the boxes the condition chosen still asks: a rule against a condition the save is now against applies
					// by itself, and one against another can't (F-087; module/actions/rule-boxes.js). Hidden boxes are unticked
					// before the bonus is read.
					showOfferedBoxes(root, featToggles, read().featRules.offered);
					const { stacked } = read();
					return {
						take: early.effects.saveTake10 && root.querySelector("[name=take10]")?.checked ? 10 : 0,
						bonus: stacked.total,
						modifiers: stacked.modifiers,
						dc: parseDc(value("dc"))
					};
				}
			});
		}
	});
	if (!form || requestClosed(request)) return null;
	return rollSave(actor, key, {
		dc: requestDc(request, form.dc),
		cover: num(form.cover),
		raiseCover: true,
		modifiers: { discretionary: requestDiscretionary(request), unnamed: num(form.unnamed) },
		resists: form.resists ? [form.resists] : [],
		request,
		ticked: tickedRules(form, featToggles),
		take10: Boolean(form.take10)
	});
}

/**
 * The effects' scopes a save reads: a Reflex save whose cover rises also reads the cover rules (M89).
 * @param {string} key
 * @param {boolean} raiseCover
 * @returns {string|string[]}
 */
const saveScope = (key, raiseCover) => (key === "reflex" && raiseCover ? ["save", COVER_SCOPE] : "save");

/**
 * What a save's rules may read: the save, and what it's against (a damage type, a condition, an action). A save that
 * names nothing it's against, such as one rolled from the sheet, leaves it unknown, so the rules that read it are asked
 * rather than left out (M151): the takedown save names itself, the sheet's Fortitude save doesn't.
 * @param {Actor} actor
 * @param {string} key
 * @param {object} [options]
 * @returns {object}
 */
function saveContext(actor, key, { against = "", consequence = null, resists = [] } = {}) {
	return { ...rollerContext(actor), save: key, against: againstContext([...saveReasons(against, consequence), ...(resists ?? [])].filter(Boolean)) };
}

/**
 * What a save is against, as a list: what the caller names (one or several), its consequence's type and condition.
 * @param {string|string[]} against
 * @param {object|null} consequence
 * @returns {string[]}
 */
const saveReasons = (against, consequence) => [...[against].flat(), consequence?.type, consequence?.condition].filter(Boolean);

/**
 * What a save's check card waits on, for the list at the head of the combat tracker (module/chat/waiting.js, M152): a
 * failed save the GC hasn't resolved, or for a player, their own failed save they may still boost.
 * @param {ChatMessage} _message
 * @param {object} state The card's check flag.
 * @returns {import("../chat/waiting.js").WaitingEntry|null} Null for a check that isn't a save.
 */
export function saveWaiting(_message, state) {
	if (!state.save) return null;
	const outcome = cardOutcome(state);
	const roller = () => fromUuidSync(state.actor ?? "");
	// A player's own failed save they may still boost.
	const mine = !game.user.isGM && outcome.success === false && Boolean(outcome.canBoost) && !state.save.applied && Boolean(roller()?.isOwner);
	return {
		kind: "save", pending: saveResolvable(state, outcome) || mine, mine,
		label: () => t("spycraft.waiting.save", { name: roller()?.name ?? "", save: t(`spycraft.saves.${state.save.key}`) })
	};
}
