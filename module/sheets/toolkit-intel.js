import { briefingPages, currentIntelFiles } from "../actions/briefing.js";
import { t } from "../i18n.js";
import { briefingStyle } from "../rules/briefing.js";
import { FILE_FILTERS, UNFILED, fileCabinet, receiptStage, receiptTally } from "../rules/intel-files.js";

/**
 * The GC Toolkit's Intel files page (templates/actor/gm-toolkit/intel.hbs): the briefings the GC has written, kept as
 * folders in a filing cabinet, a drawer for each folder of the Journal. Each shows whether it's been shown to the
 * players, when it was sent and to whom, and which of them opened it and read it to the end
 * (module/rules/intel-files.js). From a folder the GC previews a briefing, transmits it, opens its page, or marks it
 * shown by hand.
 */

/** The light beside a player's receipt, by where they stand with it. */
const STAGE_LEDS = Object.freeze({
	sent: "",
	opened: "spycraft-ops__led-icon--amber",
	finished: "spycraft-ops__led-icon--on"
});

/** The chip that says it, by the same. */
const STAGE_CHIPS = Object.freeze({
	sent: "spycraft-ops__chip--muted",
	opened: "spycraft-ops__chip--amber",
	finished: "spycraft-ops__chip--good"
});

/**
 * When something happened, as the GC's browser writes a date and a time.
 * @param {number} at ms.
 * @returns {string}
 */
const when = (at) => (at ? new Date(at).toLocaleString(game.i18n.lang, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");

/**
 * One sending as the page shows it: when and to whom, and each player's receipt.
 * @param {import("../rules/intel-files.js").Sending} sending
 */
function sendingView(sending) {
	const name = (userId) => game.users.get(userId)?.name ?? t("spycraft.intelFiles.gonePlayer");
	const tally = receiptTally(sending);
	const reader = sending.reader ? name(sending.reader) : "";
	return {
		id: sending.id,
		line: [
			t("spycraft.intelFiles.mission", { mission: sending.mission }),
			when(sending.at),
			sending.to.length ? t("spycraft.intelFiles.sentTo", { names: sending.to.map(name).join(", ") }) : t("spycraft.intelFiles.sentToAll"),
			reader ? t("spycraft.intelFiles.readAloudBy", { name: reader }) : ""
		].filter(Boolean).join(" · "),
		// Sent to the GC alone, to read aloud, it has no one to count.
		tally: tally.audience ? t("spycraft.intelFiles.read", tally) : "",
		allRead: tally.audience > 0 && tally.finished === tally.audience,
		receipts: sending.audience.map((userId) => {
			const stage = receiptStage(sending, userId);
			const user = game.users.get(userId);
			return {
				name: name(userId),
				away: user ? !user.active : true,
				stage,
				stageLabel: t(`spycraft.intelFiles.stages.${stage}`),
				led: STAGE_LEDS[stage],
				chip: STAGE_CHIPS[stage]
			};
		})
	};
}

/**
 * The page's context.
 * @param {object} [view] What the GC has open on the page.
 * @param {Set<string>} [view.closed] The drawers shut, by folder id.
 * @param {string} [view.file] The briefing whose folder lies open, by its page's uuid.
 * @param {string} [view.filter] One of FILE_FILTERS.
 */
export function toolkitIntelContext({ closed = new Set(), file: openFile = "", filter = "all" } = {}) {
	const state = currentIntelFiles();
	const unfiled = t("spycraft.intelFiles.unfiled");
	const pages = briefingPages().map((page) => {
		const entry = page.parent;
		const folder = entry?.folder ?? null;
		const system = page.system;
		const classification = system.classification && system.classification !== "none" ? t(`spycraft.briefing.classifications.${system.classification}`) : "";
		return {
			uuid: page.uuid,
			name: page.name,
			// A page in an entry of several says which entry it's in.
			entry: entry && entry.name !== page.name ? entry.name : "",
			drawer: folder?.id ?? UNFILED,
			drawerName: folder?.name ?? unfiled,
			subject: system.subject ?? "",
			classification,
			memo: [["from", system.from], ["to", system.to], ["subject", system.subject]]
				.filter(([, value]) => value).map(([key, value]) => ({ label: t(`spycraft.briefing.memo.${key}`), value })),
			styleLabel: t(`spycraft.briefing.styles.${briefingStyle(system.style)}`)
		};
	});
	const drawers = fileCabinet(pages, state, { filter })
		// The folders by name, with the unfiled briefings' drawer last.
		.sort((a, b) => Number(a.id === UNFILED) - Number(b.id === UNFILED) || a.name.localeCompare(b.name, game.i18n.lang))
		.map((drawer) => ({
			id: drawer.id,
			name: drawer.name,
			closed: closed.has(drawer.id),
			count: t("spycraft.intelFiles.drawerCount", { shown: drawer.shown, total: drawer.total }),
			files: drawer.files.map(({ file, ...page }, index) => {
				const sendings = [...file.sent].reverse().map(sendingView);
				return {
					...page,
					// Which of three places along the folder's edge its tab stands at, as tabs do in a drawer.
					slot: index % 3,
					open: page.uuid === openFile,
					shown: file.shown,
					stamp: file.shown ? t("spycraft.intelFiles.stamp") : "",
					shownLine: file.shown ? t(`spycraft.intelFiles.shownBy.${file.shownBy || "hand"}`, { mission: file.shownMission, when: when(file.shownAt) }) : t("spycraft.intelFiles.notShown"),
					tally: sendings[0]?.tally ?? "",
					allRead: sendings[0]?.allRead ?? false,
					sendings
				};
			})
		}));
	const total = pages.length;
	const shown = pages.filter((page) => state.files[page.uuid]?.shown).length;
	return {
		drawers,
		total,
		readout: t("spycraft.intelFiles.readout", { total, shown, left: total - shown }),
		empty: !total,
		emptyFilter: total > 0 && !drawers.length,
		filters: FILE_FILTERS.map((key) => ({ key, label: t(`spycraft.intelFiles.filters.${key}`), pressed: key === filter }))
	};
}
