import { drawn } from "../apps/coach-ring.js";
import { RollRequestApp } from "../apps/RollRequestApp.js";
import { openCombatWindow } from "../apps/combat-window.js";
import { openBriefingPage, previewBriefing } from "../actions/briefing.js";
import { panToPoint, placedToken } from "../actions/scene.js";
import { CHECK_FLAG, cardState } from "../chat/check-card.js";
import { flagState, flaggedMessages } from "../chat/cards.js";
import { SYSTEM_ID } from "../system-id.js";

/**
 * What the tutorial's steps point at (M214, docs/plans/m213-m215-tutorial.md §4.2), by the short names the script gives
 * them: windows, the newest chat card of a kind, and the tokens on the map. Everything that knows a window's class, id or
 * place in the sidebar is here, so one that moves is one edit.
 */

/** @typedef {import("../apps/CoachPanel.js").CoachWindow} CoachWindow */

/** The briefing's viewer, by its id: its class is only loaded once there's a briefing to show. */
const briefingViewer = () => foundry.applications.instances.get(`${SYSTEM_ID}-briefing`) ?? null;

/** Bring an application to the front, up from its minimized bar. */
async function toFront(app) {
	if (app?.minimized) await app.maximize();
	app?.bringToFront?.();
}

/**
 * A window that's an application.
 * @param {() => foundry.applications.api.ApplicationV2|null|undefined} find
 * @param {() => unknown} [open]
 * @returns {CoachWindow}
 */
const appWindow = (find, open) => ({
	element: () => (find()?.rendered ? find().element : null),
	front: () => toFront(find()),
	...(open ? { open } : {})
});

/** A character's sheet, opened at the tab its rolls are on. */
const sheetWindow = (actor, tab) => appWindow(() => actor()?.sheet, async () => {
	const sheet = actor()?.sheet;
	if (!sheet) return;
	await sheet.render({ force: true });
	await toFront(sheet);
	if (sheet.tabGroups?.primary !== tab) sheet.changeTab(tab, "primary");
});

/** A message's element: where it's drawn, since the sidebar and the notices beside it can both hold it. */
function messageElement(id) {
	const found = [...document.querySelectorAll(`[data-message-id="${id}"]`)];
	return found.find(drawn) ?? found[0] ?? null;
}

/**
 * The newest chat card of a kind.
 * @param {string} flag The flag its kind has.
 * @param {() => (message: ChatMessage) => boolean} finder Makes the test for the one wanted. It's asked for afresh each
 *   time, so that whose cards count is worked out once and not for every card in the log.
 * @returns {CoachWindow}
 */
const cardWindow = (flag, finder) => {
	const element = () => {
		const message = flaggedMessages(flag).findLast(finder());
		return message ? messageElement(message.id) : null;
	};
	return {
		element,
		open: () => {
			ui.chat.activate?.();
			element()?.scrollIntoView({ block: "center" });
		}
	};
};

/**
 * A token, which the page knows nothing of: the canvas draws it. An empty element is kept over it, taking no presses,
 * for the ring to go round.
 * @param {() => Token|null} token Null while another scene is viewed.
 * @param {() => Scene|null} scene The scene it's on.
 * @param {HTMLElement[]} marks Every mark made, for the caller to take away.
 * @returns {CoachWindow}
 */
function tokenWindow(token, scene, marks) {
	const mark = document.createElement("div");
	mark.className = "spycraft-coach-mark";
	marks.push(mark);
	return {
		element: () => {
			const at = canvas.ready ? token() : null;
			if (!at?.visible) {
				mark.remove();
				return null;
			}
			const from = canvas.clientCoordinatesFromCanvas({ x: at.document.x, y: at.document.y });
			const to = canvas.clientCoordinatesFromCanvas({ x: at.document.x + at.w, y: at.document.y + at.h });
			// Off the screen it isn't drawn at all, so Show me knows to go to it.
			if (to.x <= 0 || to.y <= 0 || from.x >= window.innerWidth || from.y >= window.innerHeight) {
				mark.remove();
				return null;
			}
			Object.assign(mark.style, { left: `${from.x}px`, top: `${from.y}px`, width: `${to.x - from.x}px`, height: `${to.y - from.y}px` });
			if (!mark.isConnected) document.body.append(mark);
			return mark;
		},
		open: async () => {
			// The run's scene isn't in the navigation bar, so a reader who has looked away has no other way back.
			const map = scene();
			if (map && canvas.scene?.id !== map.id) await map.view();
			const at = canvas.ready ? token() : null;
			if (at) await panToPoint(at.document.parent.id, { x: at.center.x, y: at.center.y });
		}
	};
}

/**
 * Everything the run's steps can point at.
 * @param {object} options
 * @param {(part: string) => Actor[]} options.actorsOf A part's characters. Its sheet and token are the first's, and its
 *   cards are any of theirs.
 * @param {() => Scene|null} options.scene The run's scene.
 * @param {() => JournalEntryPage|null} options.page Its briefing.
 * @param {(page: JournalEntryPage) => unknown} [options.readBriefing] Opens it to read.
 * @returns {{windows: Record<string, CoachWindow>, remove: () => void}} `remove` takes the token marks off the page.
 */
export function tutorialWindows({ actorsOf, scene, page, readBriefing = previewBriefing }) {
	const actorOf = (part) => actorsOf(part)[0] ?? null;
	const uuidsOf = (part) => new Set(actorsOf(part).map((actor) => actor.uuid));
	const marks = [];
	const tokenOf = (part) => (canvas.scene?.id === scene()?.id ? placedToken(actorOf(part)) : null);
	const rolledBy = (part) => cardWindow(CHECK_FLAG, () => {
		const theirs = uuidsOf(part);
		return (message) => {
			const { actor, initiative } = cardState(message);
			return theirs.has(actor) && !initiative;
		};
	});
	const hits = (part) => cardWindow("damage", () => {
		const theirs = uuidsOf(part);
		return (message) => theirs.has(flagState(message, "damage").target);
	});
	const tracker = () => (ui.combat?.popout?.rendered ? ui.combat.popout : ui.combat);
	const windows = {
		briefing: appWindow(briefingViewer, () => (page() ? readBriefing(page()) : null)),
		// Its page in the journal, where the GC sends it from.
		briefingPage: appWindow(() => page()?.parent?.sheet, () => (page() ? openBriefingPage(page()) : null)),
		sheet: sheetWindow(() => actorOf("agent"), "main"),
		guardSheet: sheetWindow(() => actorOf("guard"), "combat"),
		rollRequest: appWindow(() => RollRequestApp.instance, () => RollRequestApp.open({ agents: actorsOf("agent") })),
		// A roll's dialog, whichever it is: the last opened.
		dialog: { element: () => [...document.querySelectorAll(".spycraft-dialog")].filter(drawn).at(-1) ?? null },
		request: cardWindow("rollRequest", () => {
			const agents = uuidsOf("agent");
			return (message) => Boolean(flagState(message, "rollRequest").participants?.some((entry) => agents.has(entry.actor)));
		}),
		agentCard: rolledBy("agent"),
		guardCard: rolledBy("guard"),
		guardDamage: hits("guard"),
		agentDamage: hits("agent"),
		tracker: { ...appWindow(tracker, () => openCombatWindow()), front: () => (ui.combat.popout?.rendered ? toFront(ui.combat.popout) : ui.combat.activate?.()) },
		// The weapons listed beside a target (module/actions/targeting.js).
		readout: { element: () => [...document.querySelectorAll(".spycraft-target-readout")].find(drawn) ?? null },
		agentToken: tokenWindow(() => tokenOf("agent"), scene, marks),
		guardToken: tokenWindow(() => tokenOf("guard"), scene, marks),
		porterToken: tokenWindow(() => tokenOf("porter"), scene, marks)
	};
	return { windows, remove: () => { for (const mark of marks) mark.remove(); } };
}
