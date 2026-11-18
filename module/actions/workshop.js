import { recordCheckChange, registerCardAction, registerCardFields, registerCardNotes, rolledFromDialog } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { findCheck } from "../rules/checks-table.js";
import { WHACK_OVER, falseStartDue, falseStartPoint, focusedWorkDc, weaponProficiency, whackLevels } from "../rules/workshop.js";
import { actorRules, refundRuleUses, spendRuleUses, usesLeftFor } from "./feat-rules.js";

/**
 * M84: fixing, building and taking things apart, the Foundry side of module/rules/workshop.js.
 * - Manual Adjustment (Wheelman, p52–53): a failed Mechanics check's card offers its roller a whack, a half action
 *   that spends a use, when the DC is no higher than the class levels + 20; Electronics from Level 11, Security from
 *   Level 19. The card's field puts the limit on it (workshopFields), and module/rules/check-card.js reverses the failure.
 * - Weapon Focus (p178): Build, Modify and Repair checks on a weapon the proficiency covers are 10 easier (weaponFocusDc,
 *   read by module/actions/repair.js and module/actions/building.js).
 * - Breakdown (Inventor, p78) moves the Complexity a Disable check's time is read at; module/actions/check.js reads it.
 * - False Start (p202): a failed card's line naming where the check may begin again, and the money it spends.
 */

/* -------------------------------------------- */
/*  Manual Adjustment (p52–53)                   */
/* -------------------------------------------- */

/**
 * The roller's Manual Adjustment rule with a use left this session, if any: one covering the card's skill.
 * @param {Actor} actor
 * @param {string} skill
 * @returns {object|null}
 */
function whackRule(actor, skill) {
	const left = usesLeftFor(actor);
	return actorRules(actor).find((rule) => rule.kind === "effect" && rule.key === "manualAdjustment"
		&& [rule.when?.skill ?? []].flat().includes(skill) && left(rule) > 0) ?? null;
}

/**
 * Give the device a whack (p52–53): spend a use and a half action, and reverse the card's failure.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function whack(message, state) {
	const actor = fromUuidSync(state.actor ?? "");
	if (!actor?.isOwner) return;
	const rule = whackRule(actor, state.skill);
	if (!rule) {
		warn("spycraft.workshop.noWhacks", { name: actor.name });
		return;
	}
	// The use first, as a re-roll's is (module/actions/rerolls.js), given back if the card won't take the whack.
	const spent = await spendRuleUses(actor, [rule]);
	if (!(await recordCheckChange(message, { type: "whack" }))) {
		await refundRuleUses(actor, spent);
		warn("spycraft.check.changeRefused");
		return;
	}
	const { takeAction } = await import("./combat-actions.js");
	await takeAction(actor, "half");
}

/* -------------------------------------------- */
/*  Weapon Focus (p178)                          */
/* -------------------------------------------- */

/**
 * A Build, Modify or Repair check's DC on an item (p178): 10 lower, at least 5, when it's a weapon whose proficiency the
 * character's Weapon Focus covers.
 * @param {Actor|null} actor
 * @param {{type?: string, system?: object}|null} item The weapon, or a catalog entry for one.
 * @param {number|null} dc
 * @returns {{dc: number|null, focused: boolean}}
 */
export function weaponFocusDc(actor, item, dc) {
	return focusedWorkDc(dc, weaponProficiency(item), actor?.system?.featEffects?.weaponWorkFocus ?? []);
}

/* -------------------------------------------- */
/*  The card's lines                             */
/* -------------------------------------------- */

/**
 * A check card's lines: a whack that reversed the failure (p53), and where a failed check may begin again (p202).
 * @param {object} state
 * @param {object} outcome
 * @returns {string[]}
 */
function workshopNotes(state, outcome) {
	const lines = [];
	if (outcome?.whacked) lines.push(t("spycraft.workshop.whacked", { dc: outcome.result, rolled: outcome.rolled }));
	if (falseStartDue(state, outcome)) {
		lines.push(t("spycraft.workshop.falseStart", { point: t(`spycraft.workshop.restart.${falseStartPoint(state.time)}`) }));
	}
	return lines;
}

/**
 * What a check's rules put on its new card, rolled from its dialog (registerCardFields): Manual Adjustment's whack, on a
 * check that may be retried, the highest DC it beats, the class levels + 20, while a use is left (p52–53); and False
 * Start's restart, offered if the check fails (p202; M84).
 * @param {Actor} _actor
 * @param {object} state
 * @param {import("../chat/check-card.js").CardFieldContext} context
 * @returns {{manualAdjustment?: number, retryable?: true, falseStart?: true}}
 */
function workshopFields(_actor, state, context) {
	if (!rolledFromDialog(context)) return {};
	const whacks = whackLevels(context.rules ?? [], state.skill, context.usesLeft);
	const retried = state.check ? findCheck(state.skill, state.check)?.retry : false;
	return {
		...(whacks > 0 && retried ? { manualAdjustment: whacks + WHACK_OVER, retryable: true } : {}),
		...(context.featRules.effects.falseStart ? { falseStart: true } : {})
	};
}

/** Hook up the whack's button, the card's fields and its lines. Called during init. */
export function registerWorkshop() {
	registerCardFields(workshopFields);
	registerCardAction("whack", {
		icon: "fa-solid fa-hammer",
		label: () => t("spycraft.workshop.whack"),
		run: whack
	});
	registerCardNotes(workshopNotes);
}
