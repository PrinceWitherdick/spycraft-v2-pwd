import { activeAgents, missionThreatLevel } from "../actions/action-dice.js";
import { activeCampaign } from "../actions/campaign.js";
import { threatStepLabel } from "../actions/threat-adjust.js";
import { money, signed, t } from "../i18n.js";
import { threatAdjustments } from "../rules/action-dice.js";
import { threatShiftReward } from "../rules/mission.js";

/**
 * The Threat Level on Game Control's banner (module/sheets/GmToolkitSheet.js): the button's words, the mission's
 * level with the step taken from the team's default, and the panel it drops, Table 7.5's five steps to move it by (p425)
 * with what the step taken does to each agent's reward. A step is applied through module/actions/threat-adjust.js, which
 * shows what it changes first.
 * @returns {object}
 */
export function toolkitThreatContext() {
	const threat = missionThreatLevel(activeAgents());
	const shift = threat.adjustment;
	const netWorth = threatShiftReward("netWorth", shift, activeCampaign().money);
	// The button names a step taken. A fixed level's distance from the default is no step.
	const label = shift && !threat.fixed ? "labelShifted" : "label";
	const tooltip = threat.fixed ? t("spycraft.threat.toolkit.fixed", { level: threat.value }) : t("spycraft.threat.toolkit.buttonTip", { level: threat.default });
	return {
		label: t(`spycraft.threat.toolkit.${label}`, { level: threat.value, shift: signed(shift) }),
		tooltip,
		value: threat.value,
		default: threat.default,
		fixed: threat.fixed,
		steps: threatAdjustments(threat.default).map(({ adjustment, level, allowed }) => {
			const step = threatStepLabel(adjustment);
			return {
				adjustment,
				label: threatStepLabel(adjustment, "short"),
				allowed,
				// A fixed level is no step: every step clears it.
				pressed: !threat.fixed && adjustment === shift,
				tooltip: t(allowed ? "spycraft.threat.toolkit.stepTip" : "spycraft.threat.toolkit.stepBlocked", { step, level })
			};
		}),
		// What the ledger pays for it (module/actions/mission.js missionTotals), a fixed level's move included.
		reward: threatShiftReward("reputation", shift)
			? t("spycraft.threat.toolkit.reward", { reputation: signed(threatShiftReward("reputation", shift)), netWorth: signed(netWorth, money) })
			: ""
	};
}
