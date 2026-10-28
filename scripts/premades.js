/**
 * Build the premade agents pack (packs/src/agents): one Level 1 agent for each archetype
 * (module/archetypes/), made by the system's own code rather than written by hand.
 *
 * It borrows the smoke suite's sandbox (scripts/smoke.js): a throwaway Foundry with the system and
 * a fresh world, joined as the Gamemaster in headless Chromium. In the page, each agent is created
 * with its name and looks, its builder is opened, the archetype is chosen on the Concept step and
 * Finish is pressed, as a GC would; then the archetype's mission kit takes the gear picks left
 * (p220–221), and what the builder leaves to the sheet is done as a player would (finishChoices,
 * lighten). Each agent's toObject() is written to packs/src/agents/<archetype>.json with ids
 * worked out from the archetype, so building again gives a clean diff. An agent whose build blocks
 * or whose sheet warns fails the run, and nothing is written.
 *
 *   npm run premades            build and write them
 *   npm run premades -- --check build them and report what would change, writing nothing
 *   npm run premades -- --allow-warnings  write them even when a sheet warns
 *
 * Names, code names and looks are our own invention (docs/LEGAL.md): none is from the book's setting.
 * Run with the smoke lock held (docs/testing.md), since it starts a sandbox like a smoke run.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { SYSTEM_ID } from "../module/system-id.js";
import { ARCHETYPES } from "../module/archetypes/index.js";
import { PACKS_SRC } from "./files.js";
import { GM_ID, SMOKE_ROOT, buildSandbox, freePort, joinGame, removeSandbox, startFoundry } from "./smoke.js";

const PACK = "agents";
const check = process.argv.includes("--check");
// Writes agents whose sheets warn, for a warning that's the sheet's to fix rather than the build's.
const allowWarnings = process.argv.includes("--allow-warnings");

/**
 * Each archetype's agent: a name, code name and looks of our own. Ages stay within the book's adult
 * band (16–40, Table 1.17, p62), which changes no attribute.
 */
const PREMADES = {
	gentlemanSpy: { name: "Julian Ashcombe", codeName: "Silverleaf", gender: "Male", age: "34", height: "6 ft. 1 in.", weight: "178 lb.", eyes: "Grey", hair: "Dark brown" },
	amnesiacOperative: { name: "Tomas Reyne", codeName: "Driftglass", gender: "Male", age: "31", height: "5 ft. 11 in.", weight: "172 lb.", eyes: "Hazel", hair: "Close-cropped brown" },
	impossibleOperative: { name: "Noor Castellane", codeName: "Highwire", gender: "Female", age: "29", height: "5 ft. 7 in.", weight: "128 lb.", eyes: "Brown", hair: "Black, tied back" },
	deepCoverAgent: { name: "Selene Marchetti", codeName: "Mosaic", gender: "Female", age: "30", height: "5 ft. 6 in.", weight: "124 lb.", eyes: "Green", hair: "Auburn" },
	retiredHitman: { name: "Anton Varek", codeName: "Stillwater", gender: "Male", age: "39", height: "6 ft. 0 in.", weight: "190 lb.", eyes: "Blue", hair: "Greying black" },
	digitalGhost: { name: "Kaia Brandt", codeName: "Static", gender: "Female", age: "24", height: "5 ft. 4 in.", weight: "110 lb.", eyes: "Pale blue", hair: "Bleached, shaved at the sides" },
	fieldGadgeteer: { name: "Desmond Okoye", codeName: "Spanner", gender: "Male", age: "33", height: "5 ft. 10 in.", weight: "165 lb.", eyes: "Dark brown", hair: "Black" },
	wheelmanCourier: { name: "Luka Moravec", codeName: "Redline", gender: "Male", age: "30", height: "5 ft. 10 in.", weight: "170 lb.", eyes: "Brown", hair: "Shaved" },
	spymaster: { name: "Eleanor Pryor", codeName: "Bookbinder", gender: "Female", age: "40", height: "5 ft. 8 in.", weight: "140 lb.", eyes: "Grey", hair: "Silver-streaked brown" },
	surveillanceExpert: { name: "Walter Imre", codeName: "Earshot", gender: "Male", age: "38", height: "5 ft. 9 in.", weight: "160 lb.", eyes: "Brown", hair: "Thinning brown" },
	teamLeader: { name: "Marcus Delane", codeName: "Keystone", gender: "Male", age: "37", height: "6 ft. 2 in.", weight: "205 lb.", eyes: "Dark brown", hair: "Black, cropped" },
	adventurerArchaeologist: { name: "Iris Tamaki", codeName: "Sextant", gender: "Female", age: "32", height: "5 ft. 5 in.", weight: "126 lb.", eyes: "Brown", hair: "Black, sun-streaked" },
	jungleCommando: { name: "Rafael Quintero", codeName: "Canopy", gender: "Male", age: "28", height: "5 ft. 11 in.", weight: "182 lb.", eyes: "Dark brown", hair: "Black" },
	crusadingAnalyst: { name: "Hannah Weiss", codeName: "Ledger", gender: "Female", age: "30", height: "5 ft. 6 in.", weight: "132 lb.", eyes: "Blue", hair: "Fair, shoulder-length" }
};

/** The file an archetype's agent is kept in, as module/archetypes/ names its plan: gentleman-spy.json. */
const fileOf = (key) => `${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}.json`;

/** A Foundry id (16 letters or digits) worked out from a seed, so the same agent always has the same ids. */
const stableId = (seed) => createHash("sha256").update(`${SYSTEM_ID}.${PACK}.${seed}`).digest("hex").slice(0, 16);

/**
 * Build every premade in the page, through the builder's own window and the mission kit button's action.
 * Runs in the browser: it can see only its argument and the page's globals.
 * @param {{id: string, premades: object[]}} input
 * @returns {Promise<object[]>} Each agent's data, warnings and what blocked its build.
 */
async function buildInPage({ id, premades }) {
	const load = (path) => import(`/systems/${id}/module/${path}`);
	const [{ AgentBuilder }, { applyMissionKit }, { SETTINGS }, { useFeatAction }, { contactsOwed }, { FOCUS_OPTIONS }, { nextWanted }, { archetypeByKey }] = await Promise.all([
		load("apps/AgentBuilder.js"), load("actions/archetypes.js"), load("settings.js"), load("actions/feat-rules.js"), load("rules/contacts.js"),
		load("config.js"), load("rules/archetypes.js"), load("archetypes/index.js")
	]);
	await game.settings.set(id, SETTINGS.startingLevel, 1);
	await game.settings.set(id, SETTINGS.missionCaliber, 1);
	const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
	const waitFor = async (predicate, message, timeout = 60_000) => {
		for (const deadline = Date.now() + timeout; Date.now() < deadline; await sleep(100)) {
			const value = predicate();
			if (value) return value;
		}
		throw new Error(`Timed out waiting for ${message}`);
	};
	const drawn = (app) => new Promise((resolve) => {
		const hook = Hooks.on("renderAgentBuilder", (other) => {
			if (other !== app) return;
			Hooks.off("renderAgentBuilder", hook);
			resolve();
		});
	});
	// Finish asks before leaving points unspent, as it would a GC; the premades take what's left as it is.
	Hooks.on("renderDialogV2", (dialog) => setTimeout(() => dialog.element?.querySelector("button[data-action=yes]")?.click(), 50));

	/**
	 * Wait for what new gear comes with (module/actions/gear-arrivals.js), which a hook adds after the gear: every
	 * host marked as given, then no more items arriving for a moment.
	 */
	const settle = async (actor) => {
		await waitFor(() => actor.items.every((item) => !item.system.includes?.length || item.system.includedWith
			|| item.getFlag(id, "includesGiven")), `${actor.name}'s included gear`);
		for (let count = -1; count !== actor.items.size;) {
			count = actor.items.size;
			await sleep(750);
		}
	};

	/**
	 * What the builder leaves for the player to do on the sheet, done as a player would:
	 * - a feat whose option is still open takes its first, as an ability's open option does in the builder (abilityPicks),
	 *   and the focuses and fortes that brings are filled from the archetype's wishlists, as the builder's own fill does;
	 * - a Contacts feat's contact is added with the feat's own button (p203–207).
	 */
	const finishChoices = async (actor) => {
		const archetype = archetypeByKey(actor.getFlag(id, "archetype"));
		const open = actor.items.filter((item) => item.type === "feat" && item.system.options?.length && !item.system.choice);
		if (open.length) {
			await actor.updateEmbeddedDocuments("Item", open.map((item) => ({ _id: item.id, "system.choice": item.system.options[0].key })));
			const order = Object.keys(FOCUS_OPTIONS);
			const wanted = (skill) => [...(archetype.focuses?.[skill] ?? []), ...FOCUS_OPTIONS[skill]];
			const held = () => Object.fromEntries(order.map((skill) => [skill, [...actor.system._source.skills[skill].focuses]]));
			let focuses = held();
			for (const skill of order) {
				const { focusesEarned = 0, focusesUsed = 0 } = actor.system.skills[skill];
				focuses[skill].push(...nextWanted(wanted(skill), focuses[skill], focusesEarned - focusesUsed));
			}
			await actor.update(Object.fromEntries(order.map((skill) => [`system.skills.${skill}.focuses`, focuses[skill]])));
			focuses = held();
			let pool = actor.system.focusPool?.remaining ?? 0;
			for (let round = 0; pool > 0 && round < 10; round++) {
				for (const skill of order) {
					const [focus] = pool > 0 ? nextWanted(wanted(skill), focuses[skill], 1) : [];
					if (!focus) continue;
					focuses[skill].push(focus);
					pool--;
				}
			}
			await actor.update(Object.fromEntries(order.map((skill) => [`system.skills.${skill}.focuses`, focuses[skill]])));
			const fortes = {};
			for (const skill of order) {
				const [focus] = actor.system._source.skills[skill].focuses;
				const count = focus ? actor.system.skills[skill].fortesOpen ?? 0 : 0;
				if (count) fortes[`system.skills.${skill}.fortes`] = [...actor.system._source.skills[skill].fortes, ...Array.from({ length: count }, () => ({ focus, detail: "" }))];
			}
			if (Object.keys(fortes).length) await actor.update(fortes);
		}
		const contacts = actor.items.filter((item) => item.type === "contact").map((item) => ({ grantedBy: item.getFlag(id, "grantedBy") }));
		for (const rule of contactsOwed(actor.system.rules, contacts)) await useFeatAction(actor, rule.ref);
		return open.map((item) => `${item.name} (${item.system.options[0].key})`);
	};

	/**
	 * Personal gear past a light load is left at home, not carried (p219–220): the heaviest Possession first, never a
	 * weapon in the record sheet's boxes, then mission gear the same way. Returns what was left behind.
	 */
	const lighten = async (actor) => {
		const left = [];
		const boxes = new Set([actor.system.gear.primaryWeapon, actor.system.gear.secondaryWeapon]);
		for (const source of ["possession", "mission"]) {
			while (actor.system.loadout.carrying.load !== "light") {
				const [heaviest] = actor.items.filter((item) => item.system.pick?.source === source && item.system.carried && !boxes.has(item.id)
					&& !item.system.includedWith && !item.system.worn && item.system.weight > 0)
					.sort((a, b) => b.system.weight * b.system.quantity - a.system.weight * a.system.quantity);
				if (!heaviest) break;
				await heaviest.update({ "system.carried": false });
				left.push(heaviest.name);
			}
		}
		return left;
	};

	const results = [];
	for (const premade of premades) {
		const { key, name, details } = premade;
		const actor = await Actor.implementation.create({ name, type: "agent", system: { details } });
		const builder = await AgentBuilder.open(actor);
		const filled = drawn(builder);
		builder.element.querySelector(`[data-action=chooseArchetype][data-archetype="${key}"]`).click();
		await filled;
		const status = builder.status();
		const blocking = Object.values(status.steps).flatMap((step) => step.issues).filter((issue) => issue.blocking).map((issue) => issue.key);
		builder.element.querySelector("[data-action=finish]").click();
		await waitFor(() => !builder.rendered && actor.system.careerLevel === 1, `${name}'s build to be written`);
		await settle(actor);
		const kit = await applyMissionKit(actor);
		await settle(actor);
		const chosen = await finishChoices(actor);
		const home = await lighten(actor);
		await settle(actor);
		await actor.sheet.close({ animate: false });
		for (const app of [...foundry.applications.instances.values()]) if (app.rendered && app.id.includes(actor.id)) await app.close({ animate: false });
		results.push({
			key,
			data: actor.toObject(),
			classes: actor.system.advancement.map((entry) => actor.items.get(entry.class)?.name),
			blocking,
			kit: kit.map((item) => item.name),
			chosen,
			home,
			warnings: actor.system.warnings.map((warning) => game.i18n.format(warning.key, warning.data ?? {}))
		});
	}
	return results;
}

/**
 * An agent's data as the pack keeps it: stable ids in place of the world's random ones (the Career
 * Levels and weapon boxes name items by id, so every mention is swapped), no world-specific
 * stats or ownership, and each item's compendium source kept.
 * @param {{key: string, data: object}} built
 * @returns {object}
 */
function packEntry({ key, data }) {
	const actorId = stableId(key);
	const ids = new Map([[data._id, actorId]]);
	const seen = new Map();
	for (const item of data.items) {
		const seed = `${key}.${item.type}.${item.name}`;
		const count = seen.get(seed) ?? 0;
		seen.set(seed, count + 1);
		ids.set(item._id, stableId(`${seed}.${count}`));
	}
	let text = JSON.stringify(data);
	for (const [from, to] of ids) text = text.replaceAll(from, to);
	const doc = JSON.parse(text);
	const flags = { [SYSTEM_ID]: { archetype: key } };
	const items = doc.items.map((item) => {
		const { _stats, ...rest } = item;
		const entry = { ...rest, ownership: { default: 0 }, folder: null, _key: `!actors.items!${actorId}.${item._id}` };
		if (_stats?.compendiumSource) entry._stats = { compendiumSource: _stats.compendiumSource };
		return entry;
	});
	const { _stats, ...actor } = doc;
	// The portrait is the first class's picture, so the pack shows at a glance who's who.
	const img = items.find((item) => item.type === "class" && item._id === doc.system.advancement[0]?.class)?.img ?? doc.img;
	return {
		...actor,
		img,
		_key: `!actors!${actorId}`,
		items,
		// The whole token, which the server validates field by field, with the portrait.
		prototypeToken: { ...doc.prototypeToken, name: doc.name, actorLink: true, texture: { ...doc.prototypeToken.texture, src: img } },
		folder: null,
		sort: 0,
		ownership: { default: 0 },
		flags
	};
}

/** Write the pack's sources, reporting what changed. Files for agents no longer made are removed. */
function writePack(entries) {
	const dir = join(PACKS_SRC, PACK);
	const before = existsSync(dir) ? readdirSync(dir).filter((file) => file.endsWith(".json")) : [];
	const changes = { added: [], changed: [], removed: [] };
	for (const [file, doc] of entries) {
		const text = `${JSON.stringify(doc, null, "\t")}\n`;
		const path = join(dir, file);
		if (!before.includes(file)) changes.added.push(file);
		else if (readFileSync(path, "utf8") !== text) changes.changed.push(file);
		if (!check) {
			mkdirSync(dir, { recursive: true });
			writeFileSync(path, text);
		}
	}
	for (const file of before.filter((file) => !entries.has(file))) {
		changes.removed.push(file);
		if (!check) rmSync(join(dir, file));
	}
	const summary = Object.entries(changes).filter(([, files]) => files.length).map(([kind, files]) => `${files.length} ${kind}: ${files.join(", ")}`);
	console.log(`${PACK}: ${entries.size} agents${summary.length ? ` (${summary.join("; ")})` : ", unchanged"}${check ? " [check only]" : ""}`);
}

async function main() {
	const missing = ARCHETYPES.filter(({ key }) => !PREMADES[key]).map(({ key }) => key);
	if (missing.length) throw new Error(`No premade name for ${missing.join(", ")}: add one to PREMADES.`);
	// The sandbox compiles every pack in system.json, this one included.
	mkdirSync(join(PACKS_SRC, PACK), { recursive: true });
	const premades = ARCHETYPES.map(({ key }) => {
		const { name, ...details } = PREMADES[key];
		return { key, name, details };
	});

	const port = await freePort(30100 + (process.pid % 400) * 2);
	const dataPath = join(SMOKE_ROOT, `p${port}`).replaceAll("\\", "/");
	console.log(`Building the sandbox in ${dataPath}`);
	await buildSandbox(dataPath, port);
	const { server, log } = await startFoundry(dataPath, port);
	const browser = await chromium.launch({ headless: true });
	let ok = false;
	try {
		const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
		const errors = [];
		page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
		page.on("console", (message) => {
			if (message.type() === "error") errors.push(message.text());
		});
		await joinGame(page, port, GM_ID);
		errors.length = 0;
		const results = await page.evaluate(buildInPage, { id: SYSTEM_ID, premades });
		let clean = true;
		for (const { key, data, classes, blocking, kit, chosen, home, warnings } of results) {
			console.log(`${PREMADES[key].name} "${PREMADES[key].codeName}": ${key}, ${classes.join(" / ")}; ${data.items.length} items; mission kit: ${kit.join(", ") || "none"}`);
			if (chosen.length) console.log(`  chose ${chosen.join(", ")}`);
			if (home.length) console.log(`  left at home: ${home.join(", ")}`);
			for (const issue of blocking) console.log(`  BLOCKING ${issue}`);
			for (const warning of warnings) console.log(`  WARNING ${warning}`);
			if (blocking.length || warnings.length) clean = false;
		}
		if (errors.length) console.log(`Page errors:\n${errors.join("\n")}`);
		if (errors.length || (!clean && !allowWarnings)) throw new Error("A premade didn't build cleanly; nothing was written (--allow-warnings writes anyway).");
		writePack(new Map(results.map((built) => [fileOf(built.key), packEntry(built)])));
		ok = true;
	} catch (error) {
		console.error(error);
		console.error(`\nFoundry's log:\n${log.join("").slice(-3000)}`);
	} finally {
		await browser.close();
		server.kill();
	}
	await new Promise((resolve) => setTimeout(resolve, 1000));
	removeSandbox(dataPath);
	process.exit(ok ? 0 : 1);
}

await main();
