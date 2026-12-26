/**
 * The tutorial's coach (M213, module/apps/CoachPanel.js) on the practice script: its panel over real windows, its ring
 * round a real sheet's button, and both inside a modal dialog. The mission itself isn't here.
 */
import { describe, expect, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { frames, setSetting } from "./helpers.js";
import { groupRows, practiceCoach } from "./practice-script.js";
import { CoachPanel } from "../../module/apps/CoachPanel.js";
import { spycraftDialog } from "../../module/dialogs.js";
import { startProgress } from "../../module/rules/tutorial.js";
import { SETTINGS } from "../../module/settings.js";
import { NIGHT_DESK_GROUP, nightDeskGroupWords } from "../../module/tutorial/night-desk-group.js";

const OFF = "spycraft-coach-ring--off";
const title = (coach) => coach.element.querySelector(".spycraft-coach__title").textContent;
const button = (coach, action) => coach.element.querySelector(`[data-action=${action}]`);
/** Whether a press on the middle of an element would land on it. */
const pressable = (element) => {
	const box = element.getBoundingClientRect();
	return element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
};

/** Press one of the panel's buttons and wait for the card it leads to. */
async function press(coach, action, wanted) {
	button(coach, action).click();
	await waitFor(() => title(coach) === wanted, { message: `the card "${wanted}"` });
	await frames();
}

/** An NPC's sheet with a button of the practice script's put at its top, and a coach over it, closed again at the end. */
async function withCoach(body, options = {}) {
	await setSetting(SETTINGS.coachPlace, {});
	const sheet = await renderSheet(await makeActor("npc", { name: "Coached" }));
	const target = Object.assign(document.createElement("button"), { type: "button", textContent: "Roll" });
	target.dataset.practice = "roll";
	sheet.element.querySelector(".window-content").prepend(target);
	const coach = practiceCoach({ sheet: { element: () => sheet.element, front: () => sheet.bringToFront() }, list: { element: () => null } }, options);
	try {
		await coach.open();
		await body({ coach, sheet, target });
	} finally {
		coach.close();
		await setSetting(SETTINGS.coachPlace, {});
		await sheet.close({ animate: false });
	}
}

describe("coach", () => {
	it("stands over the windows, and rings what a step is about without taking its presses", async () => {
		await withCoach(async ({ coach, sheet, target }) => {
			expect(coach.ring.classList.contains(OFF), "no ring with nothing to point at").toBe(true);
			sheet.setPosition({ left: 0, top: 80 });
			sheet.bringToFront();
			await frames();
			expect(pressable(button(coach, "next")), "Next can be pressed over the sheet").toBe(true);
			await press(coach, "next", "Make a check");
			expect(coach.ring.classList.contains(OFF), "the ring is up").toBe(false);
			const [ring, box, panel] = [coach.ring, target, coach.element].map((element) => element.getBoundingClientRect());
			expect(ring.left < box.left && ring.right > box.right && ring.top < box.top && ring.bottom > box.bottom, "the ring is round the button").toBe(true);
			expect(panel.right <= ring.left || panel.left >= ring.right || panel.bottom <= ring.top || panel.top >= ring.bottom, "the panel is clear of the ring").toBe(true);
			expect(pressable(target), "a press goes through the ring").toBe(true);
			await coach.signal({ signal: "check", threat: true });
			expect(title(coach)).toBe("That's a threat");
			await press(coach, "dismiss", "Open the list");
		});
	});

	it("shows itself in the system's look, in the applications' scheme", async () => {
		await withCoach(async ({ coach }) => {
			const style = getComputedStyle(coach.element);
			expect(style.position).toBe("fixed");
			expect(Math.round(parseFloat(style.width) / parseFloat(getComputedStyle(document.documentElement).fontSize) * 10) / 10, "its width in rem").toBe(22.5);
			expect(coach.element.matches(":popover-open"), "in the top layer").toBe(true);
			expect(parseFloat(style.left) >= 0 && parseFloat(style.top) >= 0, "on the screen").toBe(true);
		});
	});

	it("moves into a modal dialog and out again, and the dialog doesn't take its buttons", async () => {
		await withCoach(async ({ coach }) => {
			let dialog = null;
			const answer = spycraftDialog.wait({
				window: { title: "Modal" }, modal: true, content: "<p>Modal</p>", rejectClose: false, buttons: [{ action: "ok", label: "OK" }],
				render: (_event, shown) => {
					dialog = shown;
				}
			});
			await waitFor(() => dialog?.element?.isConnected && dialog.element.contains(coach.element), { message: "the coach inside the dialog" });
			await frames();
			expect(pressable(button(coach, "next")), "Next can be pressed").toBe(true);
			await press(coach, "next", "Make a check");
			expect(dialog.element.isConnected, "the dialog is still open").toBe(true);
			await dialog.close({ animate: false });
			await answer;
			await waitFor(() => coach.element.parentElement === document.body && coach.element.matches(":popover-open"), { message: "the coach back on the page" });
		});
	});

	it("keeps a fold the GC is reading open, and its place, as the players move", async () => {
		const rows = groupRows().read().rows;
		const progress = { ...startProgress(NIGHT_DESK_GROUP, { seats: ["gc"], gated: true }), chapter: "out", step: "not-seen" };
		const coach = new CoachPanel({ script: NIGHT_DESK_GROUP, words: nightDeskGroupWords, progress, table: { ...groupRows(), read: () => ({ rows, moveOn: false }) } });
		try {
			await coach.open();
			const fold = coach.element.querySelector("details");
			fold.open = true;
			fold.querySelector("summary").focus();
			rows[0].where = "Somewhere else";
			await coach.refresh();
			expect(coach.element.querySelector("[data-part=table]").textContent).toContain("Somewhere else");
			expect(coach.element.querySelector("details"), "the same words, not drawn again").toBe(fold);
			expect(fold.open).toBe(true);
			expect(document.activeElement).toBe(fold.querySelector("summary"));
		} finally {
			coach.close();
		}
	});

	it("isn't shut by Escape, and leaves nothing behind when it's paused", async () => {
		let kept = null;
		await withCoach(async ({ coach }) => {
			document.activeElement?.blur();
			document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
			await frames();
			expect(coach.element?.isConnected, "still open").toBe(true);
			button(coach, "close").click();
			expect(document.querySelectorAll(".spycraft-coach, .spycraft-coach-ring").length).toBe(0);
			expect(kept?.step, "its place handed on").toBe("hello");
		}, { onClose: (progress) => {
			kept = progress;
		} });
	});
});
