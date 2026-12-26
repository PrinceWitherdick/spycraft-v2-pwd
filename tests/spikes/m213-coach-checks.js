/**
 * Step 0 of the tutorial's coach (docs/plans/m213-m215-tutorial.md, §7): four things about Foundry the coach rests on,
 * which a cloud session can't check. Paste this whole file into a Script macro and run it on Foundry 13 and on 14:
 *
 * 1. as a player first, in a second browser: it posts one blind roll and says what the player's browser gets of it;
 * 2. then as the GC: it opens a few windows, a throwaway scene and a Foundry tour, and asks two questions.
 *
 * Each run ends with a report to copy. The GC's run puts the view back, and deletes its scene and the player's roll.
 * It isn't one of the test macros (tests/macros), which every world is given and every release ships.
 */

const FLAG = "coachCheck";
const SYSTEM = game.system.id;
/** The system's own modules, so what's checked is the code the coach will use. */
const load = (path) => import(foundry.utils.getRoute(`systems/${SYSTEM}/module/${path}`));
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const yesNo = (value) => (value ? "yes" : "NO");

/** Wait until something is so, or give up. */
async function until(test, ms = 8000) {
	for (const end = Date.now() + ms; Date.now() < end; await pause(50)) {
		const found = test();
		if (found) return found;
	}
	return null;
}

/** The report's lines, and a check run so that one that breaks says so and the rest go on. */
const lines = [];
const say = (question, answer) => lines.push(`  ${question}: ${answer}`);
async function check(title, run) {
	lines.push("", title);
	try {
		await run();
	} catch (error) {
		console.error(error);
		say("BROKE", error?.message ?? String(error));
	}
}

/** Whether a press on the middle of an element would land on it, by the browser's own reckoning. */
function pressable(element) {
	const box = element.getBoundingClientRect();
	const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
	return element === top || element.contains(top);
}

/** A stand-in for the coach: a panel and a ring in the page's top layer, the ring following an element. */
function standInCoach() {
	const make = (style, text = "") => {
		const element = document.createElement("div");
		element.popover = "manual";
		element.textContent = text;
		element.style.cssText = `position: fixed; inset: auto; margin: 0; overflow: visible; box-sizing: border-box; ${style}`;
		document.body.append(element);
		element.showPopover();
		return element;
	};
	const panel = make("padding: 8px; width: 150px; background: #123a7a; color: #fff; border: 2px solid #fff; pointer-events: auto;", "THE COACH'S PANEL");
	const ring = make("padding: 0; background: none; border: 4px solid #e0218a; border-radius: 6px; pointer-events: none;");
	let target = null;
	let over = null;
	let frame = 0;
	const follow = () => {
		if (target?.isConnected) {
			const box = target.getBoundingClientRect();
			Object.assign(ring.style, { left: `${box.x - 6}px`, top: `${box.y - 6}px`, width: `${box.width + 12}px`, height: `${box.height + 12}px` });
		}
		if (over?.isConnected) {
			const box = over.getBoundingClientRect();
			// Half over the window's top left corner, so it's plain which is in front.
			Object.assign(panel.style, { left: `${Math.max(0, box.x - 75)}px`, top: `${Math.max(0, box.y - 18)}px` });
		}
		frame = requestAnimationFrame(follow);
	};
	follow();
	return {
		panel,
		point: (button, window) => {
			target = button;
			over = window;
		},
		/** Show both again, on top of whatever has opened since; inside a window, when one is given. */
		raise: (inside = null) => [panel, ring].forEach((element) => {
			element.hidePopover();
			if (inside) inside.append(element);
			element.showPopover();
		}),
		remove: () => {
			cancelAnimationFrame(frame);
			panel.remove();
			ring.remove();
		}
	};
}

/** What the coach manages over one window: its panel in front, and a press going through its ring. */
async function overWindow(name, coach, button, window) {
	coach.point(button, window);
	await pause(400);
	say(`${name}: the panel is in front and can be pressed`, yesNo(pressable(coach.panel)));
	say(`${name}: a press goes through the ring to the button`, yesNo(pressable(button)));
}

/* -------------------------------------------- */
/*  1. The panel and the ring                    */
/* -------------------------------------------- */

async function checkWindows(spycraftDialog) {
	// Shown before any window opens, as the coach will be.
	const coach = standInCoach();
	/** Open a dialog and work on it while it's up. */
	const during = async (options, work) => {
		let shown = null;
		const answer = spycraftDialog.wait({ rejectClose: false, ...options, render: (_event, dialog) => {
			shown = dialog;
		} });
		if (!(await until(() => shown?.element?.isConnected))) throw new Error("the dialog didn't open");
		try {
			await work(shown, (action) => shown.element.querySelector(`button[data-action="${action}"]`));
		} catch (error) {
			await shown.close();
			throw error;
		}
		return { answer, dialog: shown };
	};
	try {
		const modal = await during({
			window: { title: "Coach check: a modal dialog" }, modal: true, content: "<p>This one closes by itself.</p>", buttons: [{ action: "ok", label: "OK" }]
		}, async (dialog, button) => {
			await overWindow("Modal dialog", coach, button("ok"), dialog.element);
			coach.raise();
			await pause(100);
			say("Modal dialog: the panel can be pressed once shown again", yesNo(pressable(coach.panel)));
			coach.raise(dialog.element);
			await pause(100);
			say("Modal dialog: the panel can be pressed once moved inside it", yesNo(pressable(coach.panel)));
			coach.raise(document.body);
		});
		await modal.dialog.close();
		await modal.answer;

		const wasOut = Boolean(ui.combat.popout?.rendered);
		await ui.combat.renderPopout();
		const popout = await until(() => (ui.combat.popout?.element?.isConnected ? ui.combat.popout : null));
		if (!popout) say("Popped-out tracker", "didn't open");
		else {
			say("Popped-out tracker: it's in the same browser window", yesNo(popout.element.ownerDocument === document));
			// The last button showing in its title bar, clear of the panel over its other corner.
			const button = [...popout.element.querySelectorAll(".window-header button")].filter((each) => each.offsetWidth).at(-1);
			if (button) await overWindow("Popped-out tracker", coach, button, popout.element);
			else say("Popped-out tracker", "has no button in its title bar to point at");
			if (!wasOut) await popout.close();
		}

		const ordinary = await during({
			window: { title: "Coach check: press the ringed button" },
			content: "<p>There should be a <strong>blue panel</strong> over this window's corner and a <strong>pink ring</strong> round the first button. "
				+ "Drag this window about: both should keep up.</p><p>Then press the ringed button. If you can't see them, or the press does nothing, use the second.</p>",
			buttons: [{ action: "through", label: "Press me" }, { action: "wrong", label: "Something's wrong" }]
		}, (dialog, button) => overWindow("Ordinary dialog", coach, button("through"), dialog.element));
		const answer = await ordinary.answer;
		say("Ordinary dialog: your press", { through: "went through the ring", wrong: "SOMETHING WAS WRONG" }[answer] ?? "you closed the window instead");
	} finally {
		coach.remove();
	}
}

/* -------------------------------------------- */
/*  2. The scene                                 */
/* -------------------------------------------- */

async function checkScene(spycraftDialog) {
	const { moveWalled } = await load("actions/map-reading.js");
	const before = canvas.scene;
	const scene = await CONFIG.Scene.documentClass.create({
		name: "Coach check (deletes itself)", width: 1200, height: 800, padding: 0, grid: { size: 100 }, tokenVision: false
	});
	try {
		const wall = (c) => ({
			c, move: CONST.WALL_MOVEMENT_TYPES.NORMAL, sight: CONST.WALL_SENSE_TYPES.NORMAL,
			light: CONST.WALL_SENSE_TYPES.NORMAL, sound: CONST.WALL_SENSE_TYPES.NORMAL
		});
		const wanted = { x: 300, y: 100, width: 600, height: 600 };
		// One of the system's own SVGs, standing in for the floor plan.
		await scene.createEmbeddedDocuments("Tile", [{ ...wanted, texture: { src: `systems/${SYSTEM}/assets/icons/actors/agent.svg` } }]);
		await scene.createEmbeddedDocuments("Wall", [wall([200, 0, 200, 800]), wall([1000, 0, 1000, 800]), wall([0, 750, 1200, 750])]);
		await scene.view();
		const tile = await until(() => canvas.ready && canvas.scene?.id === scene.id && canvas.tiles.placeables[0]?.mesh && canvas.tiles.placeables[0]);
		await pause(500);
		if (!tile) say("The tile", "NEVER DREW");
		else {
			const { x, y, width, height } = tile.bounds;
			const placed = [[x, wanted.x], [y, wanted.y], [width, wanted.width], [height, wanted.height]].every(([got, want]) => Math.abs(got - want) <= 1);
			say("The tile is where it was put", placed ? "yes" : `NO, at ${[x, y, width, height].map(Math.round).join(", ")} for ${Object.values(wanted).join(", ")}`);
		}
		say("Walls made (3)", canvas.walls.placeables.length);
		say("A wall stops a move across it", yesNo(moveWalled(scene, { x: 150, y: 350 }, { x: 250, y: 350 })));
		say("A move clear of the walls isn't stopped", yesNo(!moveWalled(scene, { x: 450, y: 350 }, { x: 550, y: 350 })));
		say("Levels on the scene", scene.levels ? [...scene.levels].length : "none in this core");
		const looks = await spycraftDialog.wait({
			window: { title: "Coach check: the scene" }, rejectClose: false,
			content: "<p>The map behind this should be empty but for <strong>one large, sharp picture</strong> of a figure in a hat, in the middle. Is it?</p>",
			buttons: [{ action: "yes", label: "Yes" }, { action: "no", label: "No" }]
		});
		say("It looks right to you", { yes: "yes", no: "NO" }[looks] ?? "you closed the window instead");
	} finally {
		if (before) await before.view();
		await scene.delete();
	}
}

/* -------------------------------------------- */
/*  4. Foundry's own tour                        */
/* -------------------------------------------- */

async function checkTour() {
	const kept = foundry.utils.deepClone(game.settings.get("core", "tourProgress"));
	const button = document.createElement("button");
	button.id = "coach-check-target";
	button.textContent = "Tour target";
	button.style.cssText = "position: fixed; left: 45vw; top: 45vh; width: 160px; height: 40px; z-index: 50;";
	document.body.append(button);
	const step = (id) => ({ id, title: "Coach check", content: "This closes by itself.", selector: "#coach-check-target" });
	const tour = new foundry.nue.Tour({ title: "Coach check", steps: [step("one"), step("two")] }, { namespace: SYSTEM, id: "coach-check" });
	try {
		await tour.start();
		await pause(700);
		say("The tour started, on step", tour.stepIndex);
		say("A press reaches the button the tour points at", pressable(button) ? "yes" : "no, the tour's overlay takes it");
		button.click();
		await pause(300);
		say("Using that button moves the tour on by itself", tour.stepIndex === 0 ? "no" : "YES");
	} finally {
		await tour.exit();
		button.remove();
		await game.settings.set("core", "tourProgress", kept);
	}
}

/* -------------------------------------------- */
/*  3. A player's blind roll                     */
/* -------------------------------------------- */

async function checkBlindRoll() {
	const { postCard } = await load("chat/cards.js");
	const heard = { create: false, update: false };
	const ours = (message) => Boolean(message.flags?.[SYSTEM]?.[FLAG]);
	const hooks = [
		["createChatMessage", Hooks.on("createChatMessage", (message) => {
			if (ours(message)) heard.create = true;
		})],
		["updateChatMessage", Hooks.on("updateChatMessage", (message) => {
			if (ours(message)) heard.update = true;
		})]
	];
	try {
		const roll = await new Roll("1d20").evaluate();
		const made = await postCard(null, "<p>Coach check: a blind roll. Safe to delete.</p>", { rolls: [roll], mode: "blind", flags: { [FLAG]: { count: 1 } } });
		await pause(1000);
		const message = game.messages.get(made?.id);
		say("The message is in this browser's chat log", yesNo(message));
		say("It really is blind", yesNo((message ?? made)?.blind));
		say("The hook for a new message ran here", yesNo(heard.create));
		if (message) {
			say("The system's flag on it can be read here", yesNo(message.flags?.[SYSTEM]?.[FLAG]?.count === 1));
			say("The die can be read here", message.rolls?.[0]?.total === roll.total ? "yes" : "no");
			say("Foundry shows it to the player", message.visible ? "yes" : "no");
			say("Foundry shows them its content", message.isContentVisible ? "yes" : "no");
			await message.update({ [`flags.${SYSTEM}.${FLAG}.count`]: 2 });
			await pause(700);
			say("The hook for a change to it ran here", yesNo(heard.update));
		}
	} finally {
		for (const [name, id] of hooks) Hooks.off(name, id);
	}
	await game.user.setFlag(SYSTEM, FLAG, { step: "climb" });
	say("A player can keep their place on their own user", yesNo(game.user.getFlag(SYSTEM, FLAG)?.step === "climb"));
	await game.user.unsetFlag(SYSTEM, FLAG);
}

/** What reached the GC of the players' blind rolls, which are then deleted. */
async function readBlindRolls() {
	const found = game.messages.filter((message) => message.flags?.[SYSTEM]?.[FLAG] && !message.author?.isGM);
	if (!found.length) return say("A player's check", "not run yet: run this macro in a player's browser too");
	say("Players' blind rolls that reached the GC", found.length);
	say("The GC can read the flag and the die", yesNo(found.every((message) => message.flags[SYSTEM][FLAG].count && message.rolls[0])));
	await ChatMessage.implementation.deleteDocuments(found.map((message) => message.id));
}

/* -------------------------------------------- */

async function runCoachChecks() {
	const { spycraftDialog } = await load("dialogs.js");
	lines.push(`Coach checks: Foundry ${game.version ?? game.release?.version}, run as ${game.user.isGM ? "the GC" : "a player"}`);
	if (game.user.isGM) {
		await check("1. The panel and the ring", () => checkWindows(spycraftDialog));
		await check("2. The scene", () => checkScene(spycraftDialog));
		await check("3. A player's blind roll, from the GC's side", readBlindRolls);
		await check("4. Foundry's own tour", checkTour);
	} else {
		await check("3. A player's blind roll, from the player's side", checkBlindRoll);
	}
	const report = lines.join("\n");
	console.log(report);
	await spycraftDialog.wait({
		window: { title: "Coach checks: the report" }, position: { width: 620 }, rejectClose: false,
		content: `<textarea readonly rows="22" style="width: 100%; font-family: monospace; font-size: 12px;">${foundry.utils.escapeHTML(report)}</textarea>`,
		buttons: [{ action: "copy", label: "Copy and close", callback: () => game.clipboard.copyPlainText(report) }, { action: "close", label: "Close" }]
	});
}

await runCoachChecks();
