import { t } from "../../i18n.js";
import { bundleCost, bundleEntryProblems, voteTally } from "../../rules/intel-phase.js";
import { bundleXpCost } from "../../rules/gear.js";
import { caliberNumeral } from "../../rules/wealth.js";
import { categoryLabel } from "../../sheets/gear-labels.js";

/** The shared tag tone of each bundle status and vote: offered is lit amber in the ops look, and plain elsewhere. */
const STATUS_TONES = Object.freeze({ accepted: "spycraft-tag--good", refused: "spycraft-tag--bad", offered: "spycraft-ops__chip--amber" });
const VOTE_TONES = Object.freeze({ accept: "spycraft-tag--good", refuse: "spycraft-tag--bad" });

/**
 * The mission bundle as the ledger (module/apps/MissionLedger.js) and the Intel Phase window
 * (module/apps/IntelPhaseApp.js) show it: each entry's name, Caliber and category, what it costs, who carries it, and
 * what still keeps it from being handed out.
 * @param {import("../../rules/intel-phase.js").Bundle} bundle
 * @param {object} options
 * @param {number} options.missionCaliber
 * @param {Actor[]} [options.agents] The team, for the votes and the choice of who carries each entry. The ledger shows
 *   neither, and leaves it out.
 * @param {Actor[]} [options.voters] Those of the team at the table, whose votes settle the offer; everyone by default.
 */
export function bundleContext(bundle, { missionCaliber, agents = null, voters = agents }) {
	const cost = bundleCost(bundle);
	const nameOf = (id) => game.actors.get(id)?.name ?? "";
	const counted = bundle.status !== "refused";
	const holderOptions = agents && [{ value: "", label: t("spycraft.bundle.noHolder") }, ...agents.map((actor) => ({ value: actor.id, label: actor.name }))];
	return {
		status: bundle.status,
		statusLabel: t(`spycraft.bundle.status.${bundle.status}`),
		statusTone: STATUS_TONES[bundle.status] ?? "",
		offered: bundle.status === "offered",
		accepted: bundle.status === "accepted",
		refused: bundle.status === "refused",
		draft: bundle.status === "draft",
		empty: !bundle.items.length,
		costLabel: t(counted ? (bundle.status === "accepted" ? "spycraft.bundle.cost" : "spycraft.bundle.projected") : "spycraft.bundle.costRefused", { xp: cost.xp }),
		waiting: bundle.items.some((entry) => !entry.issued),
		items: bundle.items.map((entry) => {
			const problems = bundleEntryProblems(entry, missionCaliber, (id) => game.actors.has(id));
			const pick = entry.kind === "pick";
			return {
				...entry,
				icon: pick ? "fa-box" : "fa-paperclip",
				label: entry.name || t(pick ? "spycraft.bundle.unchosen" : "spycraft.bundle.commonItem", { caliber: caliberNumeral(entry.caliber) }),
				detail: pick
					? [t("spycraft.bundle.caliber", { caliber: caliberNumeral(entry.caliber) }), entry.category ? categoryLabel(entry.category) : ""].filter(Boolean).join(" · ")
					: t("spycraft.bundle.commonItem"),
				cost: t("spycraft.bundle.entryCost", { xp: pick ? bundleXpCost([entry.caliber]) : bundleXpCost([], 1) }),
				kit: entry.type === "kit",
				holderName: nameOf(entry.holder),
				issuedTo: entry.issued ? t("spycraft.bundle.issuedTo", { name: nameOf(entry.issued.actor) }) : "",
				problems: problems.map((key) => t(`spycraft.bundle.problems.${key}`)).join(" "),
				holderOptions
			};
		}),
		...(agents ? votingContext(bundle, agents, voters ?? agents) : {})
	};
}

/**
 * How the team has voted on the bundle.
 * @param {import("../../rules/intel-phase.js").Bundle} bundle
 * @param {Actor[]} agents Everyone on the team, each with a row.
 * @param {Actor[]} voters Those at the table, whom the tally counts.
 * @returns {{tally: {line: string}, votes: object[]}}
 */
function votingContext(bundle, agents, voters) {
	const tally = voteTally(bundle.votes, voters.map((actor) => actor.id));
	const present = new Set(voters);
	return {
		tally: { line: t("spycraft.bundle.tally", { accept: tally.accept.length, refuse: tally.refuse.length, waiting: tally.waiting.length }) },
		votes: agents.map((actor) => {
			const vote = bundle.votes[actor.id] ?? "";
			return {
				id: actor.id,
				name: actor.name,
				img: actor.img,
				vote,
				// An absent player's agent isn't waited for.
				voteLabel: t(vote ? `spycraft.bundle.vote.${vote}` : present.has(actor) ? "spycraft.bundle.vote.waiting" : "spycraft.bundle.vote.away"),
				tone: VOTE_TONES[vote] ?? "spycraft-tag--muted",
				// The GC owns every agent, and may vote for a player who's away: their row says so beside its buttons.
				mine: actor.isOwner,
				away: !present.has(actor),
				accepted: vote === "accept",
				refused: vote === "refuse"
			};
		})
	};
}
