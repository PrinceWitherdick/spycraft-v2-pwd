import { postNote } from "../chat/cards.js";
import { t } from "../i18n.js";
import { askOrRun } from "../queries.js";
import { freshIntelPhaseUses } from "../rules/feat-uses.js";
import { missionPicksHeld } from "../rules/intel-phase.js";
import { SYSTEM_ID } from "../system-id.js";
import { activeAgents, startSession } from "./action-dice.js";
import { inIntelPhase } from "./campaign.js";
import { refuse } from "./check-results.js";
import { registerActionPart } from "./feat-rules.js";

/**
 * The Field Analyst's Sum Up (p73): once a mission, an hour's work makes an extra Intel Phase. In it the analyst may
 * exchange any of the gear they chose this mission, replacing what they have and gaining nothing new; abilities that
 * work in the Intel Phase work in this one, even if already used; and it counts as the start of a new session, so
 * everyone's action dice and what lasts a session start again.
 *
 * The phase is the mission's own flag (the ledger's `intelPhase`), since that is what every Intel Phase ability reads.
 * The ledger also notes whose Sum Up it is and how many mission picks they held as it began (`sumUp`), which is what
 * holds the gear picker to exchanges (module/rules/intel-phase.js sumUpRoom). Ending the phase clears the note.
 */

/** How long making the extra Intel Phase takes, in hours (p73). */
const SUM_UP_HOURS = 1;

/** The query an analyst's player reaches the GC by: the ledger and the session are the GC's to change. */
export const SUM_UP_QUERY = `${SYSTEM_ID}.sumUp`;

/**
 * Whether Sum Up may be used now. Spends nothing.
 * @returns {boolean}
 */
function prepareSumUp() {
	// An Intel Phase already under way has nothing to add to.
	if (inIntelPhase()) return refuse("spycraft.sumUp.inPhase");
	return true;
}

/**
 * On the GC's client: open the extra Intel Phase for an agent, and start a new session (p73).
 * @param {{actor: string}} data The analyst's uuid.
 * @returns {Promise<boolean>} Whether it opened.
 */
export async function startSumUp({ actor: uuid }) {
	const actor = fromUuidSync(uuid);
	if (!game.user.isGM || actor?.type !== "agent" || inIntelPhase()) return false;
	const { changeMission } = await import("./mission.js");
	await changeMission((ledger) => {
		ledger.intelPhase = true;
		ledger.sumUp = { by: actor.id, held: missionPicksHeld(actor.items.map((item) => item.system.pick?.source ?? "")) };
	});
	// The Intel Phase's abilities work again in it, even those used this mission (p73; F-317).
	const agents = activeAgents();
	for (const agent of new Set([...agents, actor])) {
		const records = agent.system.featUses ?? [];
		const fresh = freshIntelPhaseUses(records, agent.system.rules ?? []);
		if (fresh.length !== records.length) await agent.update({ "system.featUses": fresh });
	}
	// It's the beginning of a new session: all action dice, and whatever lasts a session (p73). The hour passes first (F-156).
	const { clockHoursLine } = await import("./own-gear.js");
	const clock = await clockHoursLine(actor, SUM_UP_HOURS);
	await startSession(agents);
	await postNote(actor, `${t("spycraft.sumUp.done", { name: actor.name })} ${clock}`);
	return true;
}

/**
 * Open the extra Intel Phase through the GC's client.
 * @param {Actor} actor
 * @returns {Promise<boolean>}
 */
async function runSumUp(actor) {
	return Boolean(await askOrRun(SUM_UP_QUERY, startSumUp, { actor: actor.uuid }));
}

/** Hook up Sum Up's action. Called during init. */
export function registerSumUp() {
	CONFIG.queries[SUM_UP_QUERY] = startSumUp;
	registerActionPart({ field: "sumUp", posts: true, prepare: prepareSumUp, run: runSumUp });
}
