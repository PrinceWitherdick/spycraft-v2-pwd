/**
 * The wiki's screenshots (wiki/shots.json), set up in a GC's page by scripts/wiki-shots.js. It isn't
 * a smoke batch (no .smoke.js), and it doesn't import harness.js, which answers every dialog the
 * moment it opens: a picture of a dialog needs it left open. Its waits and sheets come from dom.js,
 * which does nothing on import.
 *
 * prepare() fills the sandbox's world once: three premade agents a player owns, an NPC, an agency
 * and a scene with tokens. theme(scheme) picks light or dark. Then, for each picture, show(name)
 * leaves the screen ready and returns the part to take, and hide(name) closes what it opened.
 *
 * Only the system's API (game.system.api) and documents are used, so it works the same whether the
 * world runs the checkout or a release's bundle.
 */
import { openWindow, pressDefault, sheetOn, waitFor } from "./dom.js";

const ID = game.system.id;
const api = () => game.system.api;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const MARGIN = 16;
/** How long a picture waits for what it shows: a sandbox's first windows can be slow. */
const WAIT = 30_000;

const win = (id) => foundry.applications.instances.get(id);
/** Open a window and return its element once it's drawn. */
const windowOf = async (open, id) => {
	await open();
	return (await openWindow(id, { timeout: WAIT })).element;
};
const messageElement = (message) => document.querySelector(`#chat .chat-log [data-message-id="${message.id}"]`);
const dialogs = () => [...document.querySelectorAll(".application.dialog")].filter((element) => element.isConnected);

/** What prepare() made. */
const world = {};
/** Documents a picture made, deleted when it's hidden. */
let made = [];
/** The windows open before a picture, so hide() closes only the ones it opened. */
let before = new Set();
/** A roll left waiting on its dialog. */
let pending = null;

async function importFrom(pack, name) {
	const source = game.packs.get(`${ID}.${pack}`);
	const entry = source.index.find((row) => row.name === name);
	if (!entry) throw new Error(`No ${name} in ${pack}`);
	const doc = await source.getDocument(entry._id);
	return doc.constructor.implementation.create(game.collections.get(doc.documentName).fromCompendium(doc));
}

export async function prepare() {
	// The same rolls every run: a d20 lands on 15, never a threat or an error.
	CONFIG.Dice.randomUniform = () => 0.27;
	ui.sidebar?.expand?.();
	await ui.sidebar?.changeTab?.("chat", "primary");
	// The map and the bars along the top would show through the windows; the pictures are of the
	// windows, so they're hidden.
	for (const element of document.querySelectorAll("#board, #scene-navigation, #navigation, #players, #hotbar")) {
		element.style.setProperty("visibility", "hidden");
	}

	const player = game.users.find((user) => !user.isGM);
	const premades = await game.packs.get(`${ID}.agents`).getDocuments();
	const agent = async (archetype) => {
		const source = premades.find((doc) => doc.getFlag(ID, "archetype") === archetype);
		// The pictures are of the Classic sheets (their alt text says so); agents open the agent file by default (M207).
		const data = game.actors.fromCompendium(source);
		foundry.utils.setProperty(data, "flags.core.sheetClass", `${ID}.ClassicAgentSheet`);
		return Actor.implementation.create({ ...data, ownership: { default: 0, [player.id]: 3 } });
	};
	world.agent = await agent("gentlemanSpy");
	world.spymaster = await agent("spymaster");
	world.hitman = await agent("retiredHitman");
	world.npc = await importFrom("npcs", "Hitman");
	// Its picture is of the Classic sheet; NPCs open the NPC file by default (M207).
	await world.npc.update({ "flags.core.sheetClass": `${ID}.ClassicNpcSheet` });
	world.org = await importFrom("organizations", "Transnational Intelligence Service");

	// A new world draws core's welcome scene first; wait for that, then make ours the active scene
	// so the welcome scene can't take the canvas back.
	await waitFor(() => canvas.ready, { message: "the first scene", timeout: 90_000 });
	const scene = await CONFIG.Scene.documentClass.create({ name: "Safehouse", width: 2000, height: 1400, grid: { size: 100 } });
	await scene.activate();
	await waitFor(() => canvas.ready && canvas.scene?.id === scene.id, { message: "the scene", timeout: 90_000 })
		.catch((error) => {
			throw new Error(`${error.message} (canvas ready ${canvas.ready}, viewing ${canvas.scene?.id} not ${scene.id}, active ${game.scenes.active?.id})`);
		});
	const token = async (actor, x, y, disposition) => (await actor.getTokenDocument({ x, y, disposition })).toObject();
	await scene.createEmbeddedDocuments("Token", [
		await token(world.agent, 600, 600, CONST.TOKEN_DISPOSITIONS.FRIENDLY),
		await token(world.hitman, 600, 800, CONST.TOKEN_DISPOSITIONS.FRIENDLY),
		await token(world.npc, 1100, 700, CONST.TOKEN_DISPOSITIONS.HOSTILE)
	]);
	await sleep(1000);
}

/**
 * Draw the windows and the sidebar in Foundry's light or dark scheme (core's uiConfig, dark by default).
 * @param {"light"|"dark"} scheme
 */
export async function theme(scheme) {
	const config = foundry.utils.deepClone(game.settings.get("core", "uiConfig"));
	config.colorScheme = { ...config.colorScheme, applications: scheme, interface: scheme };
	await game.settings.set("core", "uiConfig", config);
	await waitFor(() => document.body.classList.contains(`theme-${scheme}`), { message: `the ${scheme} scheme`, timeout: WAIT });
	await sleep(300);
}

/** An agent's (or any actor's) sheet on a tab. */
const sheet = async (actor, tab) => (await sheetOn(actor, tab, { timeout: WAIT })).element;

/**
 * Run a roll through its dialogs with their default buttons, and return the card it posts.
 * @param {() => Promise<unknown>} start
 */
async function rollThrough(start) {
	const count = game.messages.size;
	const answer = Hooks.on("renderDialogV2", (dialog) => setTimeout(() => pressDefault(dialog), 300));
	try {
		await start();
	} finally {
		Hooks.off("renderDialogV2", answer);
	}
	const message = await waitFor(() => game.messages.contents.slice(count).at(-1), { message: "the card", timeout: WAIT });
	return waitFor(() => messageElement(message)?.querySelector(".spycraft-card") && messageElement(message), { message: "the card to draw", timeout: WAIT });
}

/** Each picture: set the screen up and return the element to take. */
const SHOTS = {
	"home-agent-sheet": () => sheet(world.spymaster, "front"),
	// The agent file, the sheet agents open on (M207); the image names are kept from the Classic sheet's shots.
	"agent-sheet-front": () => sheet(world.agent, "main"),
	"agent-sheet-back": () => sheet(world.agent, "dossier"),
	"agent-builder": async () => {
		const actor = await Actor.implementation.create({ name: "New Agent", type: "agent" });
		made.push(actor);
		await api().openBuilder(actor);
		const id = `${ID}-builder-${actor.id}`;
		await waitFor(() => win(id)?.element?.querySelector("[data-action=chooseArchetype]"), { message: "the archetypes", timeout: 60_000 });
		return win(id).element;
	},
	"gear-picks": async () => {
		const element = await sheet(world.agent, "back");
		element.querySelector("[data-action=openGearPicks]").click();
		const app = await waitFor(() => Object.values(world.agent.apps).find((other) => other.constructor.name === "GearPicksApp" && other.rendered), { message: "Gear Picks", timeout: WAIT });
		// The sheet would show through the window; hide() closes it.
		element.style.setProperty("visibility", "hidden");
		return app.element;
	},
	"check-dialog": async () => {
		pending = api().rollSkillCheck(world.agent, "athletics", { check: "climb", dc: 15 });
		return waitFor(() => document.querySelector(".application.spycraft-dialog"), { message: "the check dialog", timeout: WAIT });
	},
	"check-card": () => rollThrough(() => api().rollSkillCheck(world.agent, "athletics", { check: "climb", dc: 15 })),
	"attack-card": async () => {
		const weapon = world.hitman.items.find((item) => item.type === "weapon" && item.system.ranged)
			?? world.hitman.items.find((item) => item.type === "weapon");
		await weapon.update({ "system.ready": "drawn" });
		return rollThrough(() => api().rollAttack(world.hitman, { weapon: weapon.id }));
	},
	"conflict-board": async () => {
		const { id } = await api().startConflict({
			type: "chase", name: "Rooftop Chase",
			sides: { a: { actors: [world.agent.uuid, world.hitman.uuid] }, b: { actors: [world.npc.uuid], bonus: 0, label: "Pursuers" } }
		});
		const element = await windowOf(() => api().openConflicts(), `${ID}-conflicts`);
		const app = win(`${ID}-conflicts`);
		app.selected = id;
		await app.render({ force: true });
		await sleep(300);
		return element;
	},
	"token-tools": async () => {
		await ui.controls.render({ control: "tokens", force: true });
		await waitFor(() => document.querySelector("#scene-controls [data-tool=spycraftHazards]"), { message: "the Token tools", timeout: WAIT });
		// The controls are see-through, and the hidden map leaves black behind them: a light backdrop
		// keeps them as light as they are over a light map. hide() takes it away.
		document.body.style.setProperty("background", "#e8e4da");
		return around([...document.querySelectorAll("#scene-controls button")]);
	},
	"welcome-card": async () => {
		let message = game.messages.find((other) => other.flags?.[ID]?.welcome);
		if (!message) {
			await api().postWelcome();
			message = await waitFor(() => game.messages.find((other) => other.flags?.[ID]?.welcome), { message: "the welcome card", timeout: WAIT });
		}
		const element = await waitFor(() => messageElement(message)?.querySelector("[data-welcome-ready]") && messageElement(message), { message: "the welcome card to fill in", timeout: WAIT });
		element.scrollIntoView({ block: "end" });
		return element;
	},
	"tutorial-coach": async () => {
		// The tutorial (M214) at the step that finds Athletics, over its agent's file. hide() clears the run up.
		made.push({ delete: () => api().clearTutorial() });
		const opening = api().openTutorial();
		const ask = await waitFor(() => dialogs().at(-1), { message: "the tutorial's question", timeout: WAIT });
		ask.querySelector("[data-action=yes]").click();
		const coach = await opening;
		const at = (step) => waitFor(() => coach.progress.step === step, { message: `the coach's "${step}"`, timeout: WAIT });
		coach.element.querySelector("[data-action=next]").click();
		await at("open-briefing");
		await coach.signal({ signal: "open", app: "briefing" });
		await coach.signal({ signal: "close", app: "briefing" });
		await at("open-sheet");
		coach.element.querySelector("[data-action=showMe]").click();
		await at("find-skill");
		await waitFor(() => !coach.ring.classList.contains("spycraft-coach-ring--off"), { message: "the ring round Athletics", timeout: WAIT });
		await sleep(300);
		const agent = game.actors.find((actor) => actor.flags?.[ID]?.tutorial?.part === "agent");
		return around([agent.sheet.element, coach.element]);
	},
	"gc-toolkit-agents": async () => {
		const toolkit = await api().openGmToolkit("agents");
		await waitFor(() => toolkit.element?.querySelector("[data-agent-id]"), { message: "the Toolkit's agents", timeout: WAIT });
		return toolkit.element;
	},
	"gc-toolkit-settings": async () => {
		const toolkit = await api().openGmToolkit("settings");
		await waitFor(() => toolkit.element?.querySelector(".tab[data-tab=settings].active"), { message: "the Toolkit's settings", timeout: WAIT });
		return toolkit.element;
	},
	"action-dice": async () => {
		// Game Control's Action dice page, once the Action Dice window (M202).
		await game.settings.set(ID, "gcActionDice", 6);
		const toolkit = await api().openGcDice();
		await waitFor(() => toolkit.element?.querySelector(".tab[data-tab=dice].active [data-holder=gc]"), { message: "the Toolkit's Action dice", timeout: WAIT });
		return toolkit.element;
	},
	"mission-ledger": () => windowOf(() => api().openLedger(), `${ID}-mission-ledger`),
	"npc-sheet": () => sheet(world.npc),
	"organization-sheet": () => sheet(world.org),
	"group-check": () => windowOf(() => api().openGroupCheck(), `${ID}-group-check`),
	"roll-request": () => windowOf(() => api().openRollRequest({ agents: [world.agent, world.spymaster, world.hitman] }), `${ID}-roll-request`),
	"importer": () => windowOf(() => api().openBookImport(), `${ID}-book-import`),
	// The README's pictures (scripts/wiki-shots.js README_SHOTS), not the wiki's.
	"readme-sheets": async () => {
		// One agent in both sheets, side by side: the Classic record (its sheet here) and the agent file (Modern).
		const classic = await sheet(world.agent, "front");
		const Modern = CONFIG.Actor.sheetClasses.agent[`${ID}.ModernAgentSheet`].cls;
		const modern = new Modern({ document: world.agent });
		await modern.render({ force: true });
		await waitFor(() => modern.rendered && modern.element.querySelector(".tab.active"), { message: "the agent file", timeout: WAIT });
		const left = Math.ceil(document.querySelector("#scene-controls")?.getBoundingClientRect().right ?? 0) + MARGIN;
		const room = window.innerHeight - 2 * MARGIN;
		const app = win(classic.id);
		app.setPosition({ left, top: MARGIN, height: Math.min(app.element.offsetHeight, room) });
		// The Classic record settles its width once drawn; the agent file goes beside it after that.
		await sleep(600);
		const right = Math.ceil(app.element.getBoundingClientRect().right);
		modern.setPosition({ left: right + MARGIN, top: MARGIN, height: app.element.offsetHeight });
		await sleep(600);
		return around([app.element, modern.element], 0);
	},
	"readme-globe": async () => {
		// The globe turned to the place with its country lit, before it enhances down to the city: the show is played
		// and held there by stopping the page's animation frames, which hide() gives back.
		await game.settings.set(ID, "briefingMotion", "full");
		await api().setMissionLocation({ name: "Istanbul", lat: 41.0082, lon: 28.9784 });
		const frames = window.requestAnimationFrame;
		made.push({ delete: async () => {
			window.requestAnimationFrame = frames;
			await api().setMissionLocation(null);
			await game.settings.set(ID, "briefingMotion", "auto");
		} });
		await api().openLocator({ animate: true });
		const app = await waitFor(() => {
			const viewer = win(`${ID}-locator`);
			return viewer?.rendered && viewer.element.querySelector("[data-stage]")?.dataset.beat === "region" && viewer;
		}, { message: "the globe turned to the place", timeout: 60_000 });
		await sleep(900);
		window.requestAnimationFrame = () => 0;
		return app.element;
	},
	"catalog": async () => {
		const element = await windowOf(() => api().openCatalog("weapons"), `${ID}-catalog`);
		await waitFor(() => element.querySelector(".spycraft-catalog__row"), { message: "the catalog's rows", timeout: WAIT });
		return element;
	}
};

/**
 * The box around several elements (the ones drawn), with a little room, to take in place of one element.
 * @param {HTMLElement[]} elements
 */
function around(elements, room = 6) {
	const rects = elements.map((element) => element.getBoundingClientRect()).filter((rect) => rect.width && rect.height);
	const left = Math.min(...rects.map((rect) => rect.left)) - room;
	const top = Math.min(...rects.map((rect) => rect.top)) - room;
	const box = new DOMRect(left, top, Math.max(...rects.map((rect) => rect.right)) + room - left, Math.max(...rects.map((rect) => rect.bottom)) + room - top);
	return { getBoundingClientRect: () => box, closest: () => null };
}

/** Move a window to the top left, short enough to fit the screen, and wait for it to settle. */
async function place(element) {
	const frame = element.closest(".application");
	const app = frame && foundry.applications.instances.get(frame.id);
	if (app && !element.closest("#chat, #scene-controls")) {
		const height = Math.min(frame.offsetHeight, window.innerHeight - 2 * MARGIN);
		// Right of the Token controls, which would show through.
		const left = Math.ceil(document.querySelector("#scene-controls")?.getBoundingClientRect().right ?? 0) + MARGIN;
		app.setPosition({ left, top: MARGIN, height });
		app.bringToFront?.();
	}
	await sleep(600);
}

/** Notifications, tours, tooltips and the chat's jump-to-the-end arrow, which would sit over a picture. */
function clearClutter() {
	for (const element of document.querySelectorAll("#notifications > *, .tour-overlay, .tour, .tour-fadeout, #tooltip.active")) element.remove();
	for (const element of document.querySelectorAll("#chat .jump-to-bottom, #chat [class*=jump]")) element.style.setProperty("visibility", "hidden");
	document.activeElement?.blur?.();
}

/**
 * Set a picture up.
 * @param {string} name
 * @returns {Promise<{x: number, y: number, width: number, height: number}>} The part of the screen to take.
 */
export async function show(name) {
	const setUp = SHOTS[name];
	if (!setUp) throw new Error(`tests/foundry/wiki-shots.js has no picture called ${name}`);
	before = new Set([...foundry.applications.instances.values()].filter((app) => app.rendered).map((app) => app.id));
	made = [];
	const element = await setUp();
	await place(element);
	clearClutter();
	const rect = element.getBoundingClientRect();
	const x = Math.max(0, Math.floor(rect.left));
	const y = Math.max(0, Math.floor(rect.top));
	return {
		x, y,
		width: Math.min(window.innerWidth, Math.ceil(rect.right)) - x,
		height: Math.min(window.innerHeight, Math.ceil(rect.bottom)) - y
	};
}

/** Close what a picture opened and delete what it made. */
export async function hide() {
	for (const dialog of dialogs()) dialog.querySelector("header [data-action=close]")?.click();
	if (pending) {
		await pending.catch(() => null);
		pending = null;
	}
	for (const app of [...foundry.applications.instances.values()]) {
		if (app.rendered && !before.has(app.id)) await app.close({ animate: false });
	}
	for (const doc of made) await doc.delete();
	made = [];
	document.body.style.removeProperty("background");
	await sleep(200);
}
