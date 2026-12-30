/**
 * A test macro: one Level 5 agent for each base class, built from the
 * compendiums and filled in the way a player would: a point buy, a random
 * Talent and Specialty with their open choices made, five Career Levels led
 * by the class and multiclassed into one or two other base classes (p66),
 * skill ranks bought level by level, proficiencies, Interests, feats whose
 * prerequisites are met, contacts, the Wealth split and gear: Possessions,
 * the Lifestyle's vehicle, mission picks and Common Items. Each agent and
 * contact gets a made-up name, each agent a code name, and each agent is
 * owned by one of a few test players, whose names fill its Player Name.
 *
 * Then an example of each other actor sheet, tied to the agents: a sample
 * Agency from the compendium that the agents join (the first one leading it
 * and holding its goal dice), a subsidiary cell under it, NPCs who join the
 * cell, and vehicles with agents at the wheel and aboard.
 *
 * Then McGunz, a Level 5 Soldier carrying one weapon of every kind that animates differently (the rows of
 * module/rules/effect-catalogue.js, M155–M157), proficient in all of them, for trying the weapon animations out:
 * a pistol, a slug and a shot shotgun, each kind of grenade, a rocket launcher, a set charge, a whip and so on.
 * Unarmed needs no weapon. The chat card lists what each weapon animates as.
 *
 * Then a test mission for the Intel Phase (M127–M136), in the mission ledger: its name, a place on the mission globe,
 * objectives (some told to the team, one kept back), the example NPCs, a gear restriction, security, a time limit and a
 * draft bundle, with the Intel Phase started. Four briefings go with it, one in each look, in the "Level 5 test
 * briefings" Journal folder and one unfiled, so Game Control's Intel files have two drawers. Two are transmitted to
 * the test players, quietly so they don't play on the GC's screen, with read receipts as if some had read them; one is marked shown
 * by hand, as if read aloud; the last isn't shown yet. A ledger holding some other mission is replaced only if the GC
 * says so.
 *
 * The GM's "(TEST ONLY) Level 5 Agents" macro runs this file, which the system
 * copies into it when the world loads (module/test-macros.js). Everything goes in
 * the "Level 5 test agents" folder, and a run first deletes what it made
 * last time. The test players are made on the first run and kept for later
 * ones. A whisper lists what each agent's sheet still warns about.
 *
 * Run with a `scope` of `{ classes: ["Soldier"] }` (Macro#execute's scope) it builds only those base classes' agents;
 * the smoke test's second run does, to check that a run replaces the last one's actors. `{ replaceMission: true }`
 * replaces the ledger's mission and the last run's actors without asking.
 */
/* global scope */

const LEVEL = 5;
const FOLDER = "Level 5 test agents";
/**
 * Class levels for each agent, its own base class first, then one or two
 * others: Career Levels are taken in that order.
 */
const SPLITS = [[3, 2], [4, 1], [2, 3], [3, 1, 1], [2, 2, 1]];

/** The system's own modules, so the rules match what the sheets use. */
const load = (path) => import(foundry.utils.getRoute(`systems/${game.system.id}/module/${path}`));
const [
	{ ATTRIBUTES, FOCUS_OPTIONS, PROFICIENCIES, SKILLS }, { maxSkillRank }, { activeCampaign, currentMission }, { isOpenGrant }, { grantChoiceOptions },
	{ originFeatTree, startingXp }, { checkPrerequisites }, { defaultPickCategory, isPickable }, { WEAPON_CATEGORIES }, { goalDiceGrant, toolLimit },
	{ boostedFacts },
	{ BRIEFING_TYPE, changeIntelFiles, setBriefingShown, transmitBriefing }, { addReceipt }, { bundleEntryFor, changeBoard },
	{ addNpc, saveMission }, { emptyMission }, { normalizeEntry }, { normalizeLocation }, { SETTINGS, getSetting },
	{ weaponKind }, { EFFECT_KINDS, EFFECT_ROWS },
	{ classPickInput, heldPickGroups, openAbilityPicks, picksFromForm }, { focusLimitMatches }, { namedFeatOption }
] = await Promise.all([
	load("config.js"), load("rules/core-tables.js"), load("actions/campaign.js"), load("rules/grants.js"),
	load("sheets/grant-labels.js"), load("rules/creation.js"), load("rules/prerequisites.js"), load("rules/gear.js"),
	load("rules/weapons.js"), load("rules/organizations.js"), load("rules/feat-picks.js"),
	load("actions/briefing.js"), load("rules/intel-files.js"), load("actions/intel-phase.js"),
	load("actions/mission.js"), load("rules/mission.js"), load("rules/intel-phase.js"), load("rules/locator.js"), load("settings.js"),
	load("rules/animation-preset.js"), load("rules/effect-catalogue.js"),
	load("rules/ability-picks.js"), load("rules/grants.js"), load("rules/agent.js")
]);

/** Marks the actors a run makes, so the next run can replace them. */
const FLAG = "testAgent";
/** Marks the test players, so later runs reuse them. */
const PLAYER_FLAG = "testPlayer";

/** Scores that spend the 36 points exactly (Table 1.1, p17), best first. */
const SPREAD = [16, 14, 13, 12, 10, 10];

/** Each base class's attributes, most wanted first; the third is raised at Level 4. */
const PRIORITIES = {
	Advocate: ["cha", "int", "wis", "dex", "con", "str"],
	Explorer: ["wis", "con", "dex", "int", "str", "cha"],
	Faceman: ["cha", "dex", "int", "wis", "con", "str"],
	Hacker: ["int", "dex", "wis", "con", "cha", "str"],
	Intruder: ["dex", "int", "wis", "con", "str", "cha"],
	Pointman: ["cha", "wis", "int", "dex", "con", "str"],
	Scientist: ["int", "wis", "dex", "con", "cha", "str"],
	Scout: ["wis", "dex", "con", "str", "int", "cha"],
	Sleuth: ["int", "wis", "cha", "dex", "con", "str"],
	Snoop: ["int", "cha", "wis", "dex", "con", "str"],
	Soldier: ["str", "con", "dex", "wis", "int", "cha"],
	Wheelman: ["dex", "con", "wis", "int", "str", "cha"]
};

const PROFESSIONS = ["Journalist", "Lawyer", "Accountant", "Pilot", "Photographer"];
const INTERESTS = ["Chess", "Jazz", "Mountaineering", "Wine", "Classic cars", "Poker", "Opera", "Fencing", "Birdwatching", "Sailing"];
const COMMON_PROFICIENCIES = ["handgun", "rifle", "unarmed", "edged", "blunt", "submachineGun", "shotgun", "tactical", "hurled", "explosives"];

/** Made-up names for agents and their contacts. */
const FIRST_NAMES = [
	"Adrian", "Beatrix", "Camille", "Dmitri", "Elena", "Farid", "Greta", "Hugo", "Ingrid", "Jonas", "Katya", "Luca", "Mara", "Nikolai",
	"Odette", "Pavel", "Rosa", "Sanjay", "Tamsin", "Viktor", "Wren", "Yara", "Anton", "Bianca", "Cyrus", "Delia", "Emil", "Freya",
	"Gideon", "Helena", "Isaac", "Jasmine", "Konrad", "Leila", "Marcus", "Nadia", "Oskar", "Priya", "Rafael", "Sofia", "Tobias", "Vera"
];
const LAST_NAMES = [
	"Albrecht", "Brennan", "Castillo", "Duval", "Eriksen", "Ferreira", "Galloway", "Hartmann", "Ibarra", "Jansen", "Kowalski",
	"Lindqvist", "Moreau", "Nakamura", "Okafor", "Petrov", "Quinlan", "Reyes", "Sorensen", "Thorne", "Varga", "Whitlock", "Abbott",
	"Bauer", "Carver", "Delacroix", "Esposito", "Fischer", "Grant", "Halloran", "Ivers", "Keane", "Laurent", "Mendez", "Novak",
	"Oyelaran", "Pryce", "Rossi", "Schaefer", "Tanaka", "Vance", "Weller"
];
/** Made-up code names. */
const CODE_NAMES = [
	"Nightjar", "Kestrel", "Bishop", "Cinder", "Tumbler", "Magpie", "Driftwood", "Lantern", "Quicksilver", "Harrier", "Juniper",
	"Flint", "Mistral", "Sparrowhawk", "Ember", "Gambit", "Longbow", "Riptide", "Halcyon", "Wicker", "Copperhead", "Solstice"
];
/** The test players' user names, marked so no one mistakes them for real players. */
const PLAYER_NAMES = ["Sam (test)", "Jordan (test)", "Riley (test)", "Casey (test)"];

/** Personal Common Items (p219): everyday things no pick buys. The Briefcase houses any Gadgets (p280). */
const HOUSING = { name: "Briefcase", size: "S" };
const COMMON_ITEMS = [
	"Flashlight", "Pocketknife", "Cell phone", "Wristwatch", "Sunglasses", "Notebook", "Pen", "Lighter", "Road map", "Umbrella",
	"Duct tape", "Rope", "Change of clothes", "Toiletries", "Wallet", "Keys", "Water bottle", "Paperback novel", "Chewing gum",
	"Deck of cards", "Raincoat", "Matches", "Sewing kit", "Pocket mirror"
];

/** Vehicles an agent would drive every day: cars other than race cars and cruisers, bikes, SUVs and light trucks. */
const EVERYDAY_VEHICLES = /^(Car, (?!race|police)|Motorcycle|Moped|SUV|Jeep|Pickup truck, (light|full-size|sport)|Van, mini)/;
/** Weapons no one keeps at home or carries about. */
const HEAVY_WEAPONS = ["explosive", "flamethrower", "gpmg", "grenadeLauncher", "hmg", "missileLauncher", "mortar", "rocketLauncher", "saw"];

/** The example organizations, from the compendium: the Agency the agents join, and a cell under it. */
const AGENCY = "Transnational Intelligence Service";
const CELL = "Isolated Cell";
/** Example NPCs from the compendium; the first leads the cell and the next two join it. */
const NPCS = ["Crime Lord", "Hitman", "Bodyguard", "Cyborg", "Dog, Work"];
/**
 * Example vehicles from the compendium, each crewed by agents (by index): the first drives, the
 * rest ride along. A drone's driver is its operator.
 */
const VEHICLES = [
	{ name: "Car, mid-size sedan", crew: [0, 1, 2] },
	{ name: "Helicopter, light transport", crew: [3, 4] },
	{ name: "Drone, recon", crew: [5] },
	{ name: "Motorcycle, touring", crew: [] }
];
/** The Journal folder the test briefings go in, one of the Intel files' drawers. */
const BRIEFING_FOLDER = "Level 5 test briefings";
/** The test mission, made up for testing: none of it is from the book. */
const MISSION = {
	name: "Operation Glass Harbor",
	location: { name: "Lisbon", region: "Portugal", country: "Portugal", lat: 38.7223, lon: -9.1393, images: [] },
	// Table 7.6's types (p433–435). `briefed`: told to the team, so the Intel Phase window shows it to the players.
	objectives: [
		{ type: "infiltrate", grade: 2, scene: 1, critical: true, label: "Get into the harbour authority's records room", briefed: true },
		{ type: "acquire", grade: 2, scene: 2, label: "Copy the last ninety days of shipping manifests", briefed: true },
		{ type: "observe", grade: 1, scene: 2, secondary: true, label: "Photograph whoever the shipping agent meets", briefed: true },
		{ type: "neutralize", grade: 3, scene: 3, label: "Stop the buyer leaving by sea", briefed: false }
	],
	// The example NPCs by name, with the scene each turns up in.
	npcs: [["Bodyguard", 1], ["Hitman", 2], ["Crime Lord", 3]],
	commonItems: ["Tourist map of Lisbon", "Spare SIM card"]
};
/**
 * The test briefings, one in each look (module/rules/briefing.js). `send`: who it's transmitted to, by test player
 * index, with `reader` reading it aloud, and the receipts it gets back; `shown`: marked shown by hand, unsent. One is
 * neither, so the Intel Phase window has a briefing on file not yet shown. `filed: false` leaves it out of the folder.
 */
const BRIEFINGS = [
	{
		name: "Glass Harbor: Tasking",
		system: {
			style: "terminal", classification: "secret", stamps: ["classified"], from: "CONTROL", subject: "Operation Glass Harbor",
			preamble: "LOGIN: FIELD-7 // SECURE CHANNEL OPEN", speed: 1.5
		},
		text: (team) => [
			"<h2>Operation Glass Harbor</h2>",
			`<p>${team}: you fly to Lisbon tonight. A shipping agent at the harbour, known to us only as @Redact[Teodoro Vaz],`
				+ " has been selling berth schedules to a buyer we have not yet named.</p>",
			"<h3>Your tasking</h3>",
			"<ul><li>Get into the harbour authority's records room.</li><li>Copy the last ninety days of shipping manifests.</li>"
				+ "<li>Photograph whoever the shipping agent meets.</li></ul>",
			"<p>Your cover is a marine insurance audit. Your papers are waiting at @Redact[the Hotel Miradouro, room 412].</p>",
			"<section class=\"secret\" id=\"secret-glass-harbor\"><p>Control thinks the buyer means to leave by sea on the third night."
				+ " Keep it back until the team asks about the way out.</p></section>"
		].join(""),
		send: { to: [0, 1, 2, 3], reader: 0, receipts: [[0, "finished"], [1, "opened"]] }
	},
	{
		name: "Glass Harbor: Intercept",
		system: {
			style: "cipher", classification: "topSecret", stamps: ["urgent"], from: "SIGINT RELAY", subject: "Intercept 7-Alpha",
			preamble: "CHANNEL 7 // KEY ROTATED 0300", speed: 1
		},
		text: () => [
			"<p>INTERCEPT 7-ALPHA // RELAYED 0340 LOCAL</p>",
			"<p>THE CRATES MOVE ON THE THIRD TIDE. BERTH @Redact[NINE] IS PAID FOR. NO PHONES AFTER MIDNIGHT.</p>",
			"<p>THE BUYER WANTS PROOF BEFORE PAYMENT. BRING THE SCHEDULES IN PERSON.</p>",
			"<p>END OF MESSAGE</p>"
		].join(""),
		send: { to: [1, 2], receipts: [[2, "finished"]] }
	},
	{
		name: "Glass Harbor: Field Memo",
		system: {
			style: "typewriter", classification: "confidential", stamps: ["approved"], from: "Station Chief, Lisbon",
			subject: "Arrangements on the ground", preamble: "Ref. GH/114", speed: 1.5
		},
		text: () => [
			"<p>A car will meet you at the airport's south rank. The driver will ask whether you have come for the fado; say you"
				+ " prefer the football.</p>",
			"<p>The safe flat is above a bakery in the old town. The key is with @Redact[the woman who runs the bakery].</p>",
			"<ol><li>Check in by telephone every evening at nine.</li><li>No contact with the embassy.</li>"
				+ "<li>If the flat is blown, go to the cathedral and wait.</li></ol>"
		].join(""),
		shown: true
	},
	{
		name: "Glass Harbor: Target Dossier",
		system: {
			style: "dossier", classification: "eyesOnly", stamps: ["topSecret", "eyesOnly", "burnAfterReading"], from: "Analysis Desk",
			subject: "The buyer", preamble: "File 88-K", speed: 1
		},
		text: (_team, image) => [
			"<h2>The buyer</h2>",
			image ? `<p><img src="${image}" width="96" height="96"></p>` : "",
			"<p>Known as @Redact[Anselm Kreutz]. Travels with a bodyguard and a hired gun, and never sleeps two nights in the"
				+ " same place.</p>",
			"<h3>What we know</h3>",
			"<ul><li>Pays in bearer bonds.</li><li>Keeps a yacht off the coast.</li><li>Has bought from the shipping agent twice before.</li></ul>"
		].join(""),
		filed: false
	}
];

/** A vehicle pick's statistics, which a vehicle actor copies. */
const VEHICLE_STATS = [
	"vehicleType", "size", "occupancy", "accelerationTurning", "mph", "defenseSave", "upgrades", "cargo", "rangeFuel", "qualities", "complexity"
];

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const shuffled = (list) => [...list].sort(() => Math.random() - 0.5);
const pack = (name) => game.packs.get(`${game.system.id}.${name}`).getDocuments();

/** Draws from the list at random, each entry once until the list runs out. */
function drawer(list) {
	const left = [];
	return () => {
		if (!left.length) left.push(...shuffled(list));
		return left.pop();
	};
}

/** "First Last" names, each first and last name used once until the lists run out. */
function nameMaker() {
	const first = drawer(FIRST_NAMES);
	const last = drawer(LAST_NAMES);
	return () => `${first()} ${last()}`;
}

/** The test players, made the first time and reused after. */
async function testPlayers() {
	const players = game.users.filter((user) => user.getFlag(game.system.id, PLAYER_FLAG));
	const missing = PLAYER_NAMES.filter((name) => !players.some((user) => user.name === name));
	if (missing.length) {
		players.push(...await CONFIG.User.documentClass.createDocuments(missing.map((name) => ({
			name,
			role: CONST.USER_ROLES.PLAYER,
			flags: { [game.system.id]: { [PLAYER_FLAG]: true } }
		}))));
	}
	return players.sort((a, b) => PLAYER_NAMES.indexOf(a.name) - PLAYER_NAMES.indexOf(b.name));
}

/** A compendium item's data with every open "any" choice made (p19–28). */
function withChoices(document, primary) {
	const data = document.toObject();
	for (const grant of data.system.grants ?? []) {
		if (!isOpenGrant(grant) || grant.key !== "any" || grant.choice) continue;
		grant.choice = grant.type === "attribute" ? primary : pick(grantChoiceOptions(grant.type)).value;
	}
	return data;
}

/**
 * Ranks for each Career Level at that level's class prices: class skills in
 * a random order, each to its maximum, then cross-class ones at 2 a rank (p66, p89).
 * @returns {Record<string, number[]>}
 */
function buyRanks(levels) {
	const classOrder = shuffled([...new Set(levels.flatMap((row) => row.classSkills))]);
	const crossOrder = shuffled(Object.keys(SKILLS).filter((key) => !classOrder.includes(key)));
	const held = {};
	const bought = {};
	levels.forEach((row, index) => {
		let budget = row.skillPoints;
		const classSkills = new Set(row.classSkills);
		const max = (key) => maxSkillRank(index + 1) + (row.maxBonus?.[key] ?? 0);
		const buy = (key, cost) => {
			while (budget >= cost && (held[key] ?? 0) < max(key)) {
				held[key] = (held[key] ?? 0) + 1;
				(bought[key] ??= Array(levels.length).fill(0))[index]++;
				budget -= cost;
			}
		};
		for (const key of classOrder) if (classSkills.has(key)) buy(key, 1);
		for (const key of crossOrder) if (!classSkills.has(key)) buy(key, 2);
	});
	return bought;
}

/**
 * Feats the agent may take now: not held, in the tree if one is given (or one of a class bonus feat's), prerequisites
 * met, with the trees' boosts and a bonus feat's higher career level (Magic Touch, Intense Study).
 */
function eligibleFeats(actor, feats, tree, slot = null) {
	const owned = new Set(actor.items.filter((item) => item.type === "feat").map((item) => item.name.toLowerCase()));
	const trees = [tree, ...(slot?.trees ?? [])].filter(Boolean);
	return feats.filter((feat) => {
		if (owned.has(feat.name.toLowerCase()) || (trees.length && !trees.includes(feat.system.tree))) return false;
		const facts = boostedFacts(actor.system.prerequisiteFacts, feat.system.tree, actor.system.prerequisiteBoosts);
		const check = checkPrerequisites(feat.system.requirements, { ...facts, careerLevel: facts.careerLevel + (slot?.careerLevel ?? 0) });
		return check.met && !check.unknown.length;
	});
}

/** A class bonus feat still open once the free choices are used, whose trees the next feat must come from (p38). */
function openBonusFeat(actor) {
	const { taken, free, bonus = [] } = actor.system.allowances.feats;
	const freeTaken = taken - bonus.reduce((sum, slot) => sum + slot.taken, 0);
	return freeTaken >= free ? bonus.find((slot) => slot.taken < slot.count) ?? null : null;
}

async function takeFeat(actor, feat, choiceTree = "") {
	const data = feat.toObject();
	data.system.choiceTree = choiceTree;
	await actor.createEmbeddedDocuments("Item", [data]);
}

/**
 * Every class ability choice still open (Fight On, Crash Course, Versatility, Networks…; M209), made at random, in
 * each class held, as the class sheet's form saves them, so the sheet doesn't ask for them (F-018). A choice may open
 * another (a cross-class pick's own options), so it goes round until none is left.
 */
async function choosePicks(actor) {
	for (let pass = 0; pass < 4; pass++) {
		let changed = false;
		for (const cls of actor.system.classes ?? []) {
			if (!(cls.level > 0) || cls.lapsed) continue;
			const item = actor.items.get(cls.id);
			const { abilities, rows, classSkills } = item.system;
			const picks = item.system._source.picks ?? [];
			const input = classPickInput({ abilities, rows, classSkills, picks }, cls.level, actor.system.proficiencies ?? null);
			if (!openAbilityPicks(heldPickGroups(input, cls.abilities.map((ability) => ability.key))).open) continue;
			// Every slot of the class, as its form holds them, the empty ones filled.
			const fill = (slots) => {
				const chosen = new Set(slots.map((slot) => slot.selected).filter(Boolean));
				return Object.fromEntries(slots.map((slot) => {
					if (slot.selected) return [slot.slot, slot.selected];
					const value = pick(slot.options.map((option) => option.value).filter((option) => !chosen.has(option))) ?? "";
					if (value) chosen.add(value);
					return [slot.slot, value];
				}));
			};
			const values = { abilityPicks: {}, crossPicks: {}, optionPicks: {}, ownPicks: {} };
			for (const group of heldPickGroups(input)) {
				values.abilityPicks[group.index] = fill(group.picks);
				for (const cross of group.crossPicks) values.crossPicks[cross.crossIndex] = fill(cross.picks);
				for (const option of group.optionPicks) (values.optionPicks[group.index] ??= {})[option.optionKey] = fill(option.picks);
				if (group.ownPicks.length) values.ownPicks[group.index] = fill(group.ownPicks);
			}
			const next = picksFromForm(abilities, values);
			if (JSON.stringify(next) === JSON.stringify(picks)) continue;
			await item.update({ "system.picks": next });
			changed = true;
		}
		if (!changed) return;
	}
}

/**
 * The Specialty's feats first, then those the class abilities name (Flawless Identity, Daredevil; p31), then free
 * choices until the allowance is used (p22–28, p29).
 */
async function chooseFeats(actor, feats, notes) {
	for (const text of [...actor.system.origin.feats, ...(actor.system.allowances.feats.named ?? [])]) {
		const tree = originFeatTree(text);
		if (tree) {
			const choices = eligibleFeats(actor, feats, tree);
			if (choices.length) await takeFeat(actor, pick(choices), tree);
			else notes.push(`no ${tree} feat available for "${text}"`);
			continue;
		}
		const named = feats.find((feat) => feat.name.toLowerCase() === text.toLowerCase());
		if (!named) notes.push(`feat "${text}" not in the compendium`);
		else if (!actor.items.some((item) => item.type === "feat" && item.name === named.name)) {
			// A feat a class ability names for an option takes it, as the builder does (p31).
			const data = named.toObject();
			const option = namedFeatOption(actor.system.allowances.feats.options, data);
			if (option) Object.assign(data.system, { choice: option, waived: true });
			await actor.createEmbeddedDocuments("Item", [data]);
		}
	}
	while (actor.system.allowances.feats.taken < actor.system.allowances.feats.allowed) {
		const choices = eligibleFeats(actor, feats, "", openBonusFeat(actor));
		if (!choices.length) {
			notes.push("ran out of feats with met prerequisites");
			break;
		}
		await takeFeat(actor, pick(choices));
	}
}

/** Wealth points spread over the three statistics from 1 each, up to 10 (p217). */
function splitWealth(total) {
	const wealth = { lifestyle: 1, possessions: 1, spendingCash: 1 };
	const keys = Object.keys(wealth);
	for (let point = 0, index = 0; point < total; index++) {
		const key = keys[index % keys.length];
		if (keys.every((entry) => wealth[entry] >= 10)) break;
		if (wealth[key] >= 10) continue;
		wealth[key]++;
		point++;
	}
	return wealth;
}

/**
 * Everything a pick buys, from the gear compendiums, as the builder's gear
 * step offers it: Caliber I or more, no vehicle weapons (p301), and nothing
 * that only Reputation or Net Worth buys (p227).
 */
function gearCatalog(documents) {
	return documents
		.filter(isPickable)
		.filter((document) => !document.system.reputationOnly)
		.map((document) => {
			const { type, system } = document;
			const proficiency = type === "weapon" ? WEAPON_CATEGORIES[system.category]?.proficiency ?? "" : "";
			return {
				document,
				type,
				caliber: system.caliber,
				category: defaultPickCategory(type, system.category),
				// Vehicles aren't carried (p219).
				weight: type === "vehicle" ? 0 : system.weight * system.quantity,
				proficiency,
				sidearm: proficiency === "handgun",
				heavy: type === "weapon" && HEAVY_WEAPONS.includes(system.category),
				// Partial or moderate armor that takes a Notice check to spot: worn under or as clothes.
				bodyArmor: type === "armor" && system.slot === "armor" && ["P", "M"].includes(system.armorType) && /^\d/.test(system.noticeDc),
				everyday: type === "vehicle" && EVERYDAY_VEHICLES.test(document.name),
				// Services and favors (lodging, legal help, training) weigh nothing and can't be kept at home.
				tangible: !["gear", "kit"].includes(type) || system.weight > 0
			};
		});
}

/**
 * One entry at the highest Caliber the limit allows, from the first
 * preference that has any, skipping entries already taken.
 * @param {object[]} catalog As gearCatalog gives it.
 * @param {number} limit The highest Caliber allowed.
 * @param {Set<object>} taken
 * @param {((entry: object) => boolean)[]} preferences Best first.
 */
function chooseGear(catalog, limit, taken, preferences) {
	for (const preference of preferences) {
		const options = catalog.filter((entry) => entry.caliber <= limit && !taken.has(entry) && preference(entry));
		if (!options.length) continue;
		const best = Math.max(...options.map((entry) => entry.caliber));
		const choice = pick(options.filter((entry) => entry.caliber === best));
		taken.add(choice);
		return choice;
	}
	return null;
}

/** An entry's data as the agent owns it, noting its pick; a kit names the category it came from (p217). */
function gearData(entry, source, category = "") {
	const data = entry.document.toObject();
	data.system.pick = { ...data.system.pick, source, category: entry.type === "kit" ? category : "" };
	if (entry.type === "mechanism") Object.assign(data.system, { housing: HOUSING.name, housingSize: HOUSING.size });
	return data;
}

/**
 * Gear as the builder's gear step and the Intel Phase give it (p217–221):
 * Possessions in the Wealth's slots, the Lifestyle's personal vehicles, and
 * each mission pick at the mission's Caliber, a Charisma bonus adding picks
 * from its categories and a penalty taking some away. Weapons are ones the
 * agent is proficient with, and what would take the agent past a light
 * load is left behind, not carried (p219–220).
 */
async function equip(actor, catalog, notes) {
	const { loadout, proficiencies, toolLimits } = actor.system;
	const proficient = new Set(proficiencies);
	const taken = new Set();
	const items = [];
	let weight = loadout.carrying.weight;
	const fits = (entry) => weight + entry.weight <= loadout.carrying.capacity.light;
	const usable = (entry) => entry.type !== "weapon" || (proficient.has(entry.proficiency) && !entry.heavy);
	const handy = (entry) => fits(entry) && usable(entry);
	const take = (entry, source, category) => {
		const data = gearData(entry, source, category);
		if (fits(entry)) weight += entry.weight;
		else data.system.carried = false;
		items.push(data);
	};

	// Possessions: a sidearm, body armor, some gear, another weapon, then more gear.
	const weapon = (entry) => entry.type === "weapon" && handy(entry);
	const kit = (entry) => ["gear", "kit"].includes(entry.type) && entry.tangible && handy(entry);
	const wants = [(entry) => weapon(entry) && entry.sidearm, (entry) => entry.bodyArmor && fits(entry), kit, weapon];
	const anything = (entry) => !["armor", "vehicle"].includes(entry.type) && entry.tangible && usable(entry);
	const slots = loadout.possessions.slots.flatMap(({ caliber, count, used }) => Array(Math.max(0, count - used)).fill(caliber));
	slots.forEach((caliber, index) => {
		const entry = chooseGear(catalog, caliber, taken, [wants[index] ?? kit, weapon, kit, anything]);
		if (entry) take(entry, "possession");
		else notes.push(`no Possession for a Caliber ${caliber} slot`);
	});

	// Each of the Lifestyle's vehicles has a Caliber of its own (Table 4.1's note, p218), the best first.
	const { vehicles } = loadout;
	for (const caliber of (vehicles?.calibers ?? []).slice(vehicles.held)) {
		const vehicle = (entry) => entry.type === "vehicle";
		const entry = chooseGear(catalog, caliber, taken, [(other) => vehicle(other) && other.everyday, vehicle]);
		if (entry) take(entry, "lifestyle");
	}

	const { categories, charisma } = loadout.picks;
	const picks = categories.flatMap((category) => Array(Math.max(0, category.class - category.spent)).fill(category.key));
	for (let index = 0; index < charisma.penalty && picks.length; index++) picks.splice(Math.floor(Math.random() * picks.length), 1);
	// The test mission's gear restriction takes a pick from each agent (stageMission's onePickPlayer, Table 7.8), so
	// one is left unspent (F-018).
	if (picks.length) picks.splice(Math.floor(Math.random() * picks.length), 1);
	for (let index = 0; index < charisma.bonus - charisma.used; index++) picks.push(pick(charisma.categories));
	for (const key of picks) {
		const limit = Math.min(loadout.missionCaliber, toolLimit(toolLimits, key));
		const own = (entry) => entry.category === key;
		const entry = chooseGear(catalog, limit, taken, [
			(other) => own(other) && handy(other) && (other.type !== "armor" || other.bodyArmor) && (other.type !== "vehicle" || other.everyday),
			(other) => own(other) && usable(other),
			own,
			(other) => other.type === "kit" && handy(other)
		]);
		if (entry) take(entry, "mission", key);
		else notes.push(`no ${key} mission gear at Caliber ${limit} or below`);
	}

	if (items.length) await actor.createEmbeddedDocuments("Item", items);
}

async function buildAgent(cls, { bases, talents, specialties, feats, gear, folder, campaign, makeName, codeName, player, split }) {
	const notes = [];
	const priority = PRIORITIES[cls.name] ?? [...ATTRIBUTES];
	const attributes = Object.fromEntries(priority.map((key, index) => [key, { base: SPREAD[index] }]));
	const talent = pick(talents);
	const specialty = pick(specialties);
	const classes = [cls, ...shuffled(bases.filter((other) => other !== cls)).slice(0, split.length - 1)];

	const actor = await Actor.create({
		name: makeName(),
		type: "agent",
		folder: folder.id,
		ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE, [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER },
		flags: { [game.system.id]: { [FLAG]: true } },
		system: { attributes, xp: startingXp(LEVEL, campaign.xpScale), details: { codeName } },
		items: [...classes.map((entry) => entry.toObject()), withChoices(talent, priority[0]), withChoices(specialty, priority[0])]
	});
	const held = classes.map((entry) => actor.items.find((item) => item.type === "class" && item.name === entry.name));

	// Each class's levels in turn (p66). Career Level 1 takes the vitality die's maximum; every
	// later level, a new class's first among them, takes its own class's average, rounded up (p61).
	const rows = split.flatMap((count, index) => Array(count).fill(held[index]));
	const advancement = rows.map((item, index) => ({
		class: item.id,
		vitality: index === 0 ? 0 : Math.ceil((item.system.vitalityDie + 1) / 2),
		attribute: campaign.levels.attributes.includes(index + 1) ? priority[2] : ""
	}));
	await actor.update({ "system.advancement": advancement });

	// Skills, with a focus for each focus skill that has ranks (p100).
	const bought = buyRanks(actor.system.levels);
	const skillUpdate = {};
	for (const [key, perLevel] of Object.entries(bought)) {
		skillUpdate[`system.skills.${key}.bought`] = perLevel;
		if (SKILLS[key].focus) skillUpdate[`system.skills.${key}.focuses`] = [pick(FOCUS_OPTIONS[key]?.length ? FOCUS_OPTIONS[key] : PROFESSIONS)];
	}
	// A focus the origin names, or the kind it must be (Financier's Science (Economy), Pilot's air vehicles, p24–28), is
	// the one taken, so the sheet doesn't ask for it (F-018).
	for (const origin of actor.items.filter((item) => ["talent", "specialty"].includes(item.type))) {
		for (const grant of origin.system.grants ?? []) {
			if (grant.type !== "focus" || !grant.text || !(grant.key in FOCUS_OPTIONS)) continue;
			const focus = FOCUS_OPTIONS[grant.key].find((option) => focusLimitMatches(grant.text, option));
			if (focus) skillUpdate[`system.skills.${grant.key}.focuses`] = [focus];
		}
	}
	await actor.update(skillUpdate);

	// Proficiencies and Interests up to their allowances (Table 1.3, p29).
	const { proficiencies, interests } = actor.system.allowances;
	const proficiencyChoices = [...shuffled(COMMON_PROFICIENCIES), ...shuffled(PROFICIENCIES.filter((key) => !COMMON_PROFICIENCIES.includes(key)))];
	await actor.update({
		"system.proficiencies": proficiencyChoices.slice(0, Math.max(0, proficiencies.allowed)),
		"system.interests": shuffled(INTERESTS).slice(0, Math.max(0, interests.allowed)),
		"system.wealth": splitWealth(actor.system.wealth.total)
	});

	await choosePicks(actor);
	await chooseFeats(actor, feats, notes);

	// Personal Common Items, as many as the Wisdom score (p219), then the picked gear.
	const commonItems = [HOUSING.name, ...shuffled(COMMON_ITEMS)].slice(0, Math.max(0, actor.system.loadout.commonItems.allowed.creation));
	await actor.update({ "system.gear.commonItems": commonItems });
	await equip(actor, gear, notes);

	// The origin's contacts, then Networking's (p20, p146).
	const contacts = [];
	for (let index = 0; index < actor.system.originContacts.granted; index++) {
		contacts.push({ type: "contact", name: makeName(), system: { gainedFrom: "origin", base: "acquaintance" } });
	}
	const networking = actor.system.contactAllowance.allowed - actor.system.contactAllowance.spent;
	for (let index = 0; index < networking; index++) {
		contacts.push({ type: "contact", name: makeName(), system: { gainedFrom: "networking", base: "acquaintance" } });
	}
	if (contacts.length) await actor.createEmbeddedDocuments("Item", contacts);

	const warnings = actor.system.warnings.map(({ key, data }) => game.i18n.format(key, data ?? {}));
	const classLine = classes.map((entry, index) => `${entry.name} ${split[index]}`).join(" / ");
	return { actor, name: classLine, origin: `${talent.name} ${specialty.name}`, player: player.name, warnings, notes };
}

/** The agent who carries a weapon of every animated kind. */
const ARSENAL = { name: "McGunz", codeName: "Arsenal", class: "Soldier" };
/** Marks McGunz among the test agents. */
const ARSENAL_FLAG = "testArsenal";
/** The weapon McGunz carries for a kind, where the first by name isn't the clearest example. */
const ARSENAL_PICKS = {
	pistol: "Beretta 92, 9mm P",
	rifle: "Colt M4A1, 5.56x45mm NATO",
	// The M203 and the other underbarrel launchers fire only mounted on a rifle (p272); the M79 fires alone.
	grenadeLauncher: "Colt M79, 40mm",
	javelin: "Javelin (×2)",
	grenade: "Grenade, fragmentation (×3)",
	incendiaryGrenade: "Grenade, thermite (×2)",
	explosive: "Charge, satchel",
	knife: "Knife, survival (dagger)",
	sword: "Machete",
	thrown: "Knife, throwing"
};

/**
 * A weapon's kind as it animates: its kind, or for a shotgun loaded with shot, the spray of shot (module/rules/ammo.js).
 * @param {Item} weapon
 * @returns {string|null}
 */
const animatedKind = (weapon) => {
	const kind = weaponKind(weapon.system);
	return kind === "shotgun" && /\(shot\)/i.test(weapon.name) ? "shotgunShot" : kind;
};

/**
 * McGunz: a Level 5 Soldier with one weapon of every kind that animates differently, proficient in all of them, so
 * each animation can be tried from one sheet. A kind's weapon is its ARSENAL_PICKS entry, else the first personal
 * weapon by name, else a vehicle weapon.
 * @returns {Promise<{actor: Actor, carried: {kind: string, weapon: string}[], missing: string[]}>}
 */
async function buildArsenal({ classes, weapons, gadgets = [], folder, campaign }) {
	const soldier = classes.find((cls) => cls.name === ARSENAL.class) ?? classes.find((cls) => cls.system.tier === "base");
	const byKind = new Map();
	const sorted = [...weapons].sort((a, b) => (a.system.category === "vehicle") - (b.system.category === "vehicle") || a.name.localeCompare(b.name));
	for (const weapon of sorted) {
		const kind = animatedKind(weapon);
		if (!kind) continue;
		if (!byKind.has(kind) || ARSENAL_PICKS[kind] === weapon.name) byKind.set(kind, weapon);
	}
	// A gadget's Attack Mechanism fires its damage type (p281; M162). No compendium weapon is one, so he carries an Attack
	// Mechanism of each in a pen, with the weapon it fires as made as module/actions/gadgets.js makes it (F-084).
	const attackMechanism = gadgets.find((item) => item.name === "Attack");
	const mechanisms = [];
	for (const [kind, type] of [["laser", "laser"], ["electric", "electric"]]) {
		if (byKind.has(kind) || !attackMechanism) continue;
		const data = { name: `Attack Mechanism (${type})`, type: "weapon", system: { category: "gadget", damage: `4d6 ${type}`, range: "20 ft.", caliber: 3, carried: true, sizeHands: "", ready: "drawn" } };
		byKind.set(kind, { name: data.name, toObject: () => data });
		mechanisms.push({ weapon: data.name, type });
	}
	// Unarmed attacks animate without a weapon in hand, and a round's look (a tracer's) goes with any gun (M159).
	const kinds = EFFECT_KINDS.filter((kind) => kind !== "unarmed" && !EFFECT_ROWS[kind].round);
	const carried = kinds.filter((kind) => byKind.has(kind)).map((kind) => ({ kind, weapon: byKind.get(kind) }));
	const priority = PRIORITIES[soldier.name] ?? [...ATTRIBUTES];
	const actor = await Actor.create({
		name: ARSENAL.name,
		type: "agent",
		folder: folder.id,
		ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
		flags: { [game.system.id]: { [FLAG]: true, [ARSENAL_FLAG]: true } },
		system: {
			attributes: Object.fromEntries(priority.map((key, index) => [key, { base: SPREAD[index] }])),
			xp: startingXp(LEVEL, campaign.xpScale),
			details: { codeName: ARSENAL.codeName },
			// Trained in everything, so no weapon is refused or penalized for want of a proficiency.
			proficiencies: [...PROFICIENCIES]
		},
		items: [soldier.toObject(), ...carried.map(({ weapon }) => weapon.toObject())]
	});
	// Each gadget weapon's Mechanism behind it: Caliber III, Power Rating 4, in a pen he carries (p280–281).
	for (const { weapon, type } of mechanisms) {
		const source = attackMechanism.toObject();
		const [mechanism] = await actor.createEmbeddedDocuments("Item", [{
			...source, name: `Attack (${type})`,
			system: { ...source.system, housing: "Pen", choice: type, caliber: 3, powerRating: "4", range: "20 ft./10 ft." }
		}]);
		await actor.items.getName(weapon)?.setFlag(game.system.id, "gadget", { mechanism: mechanism.id, mode: "direct" });
	}
	const held = actor.items.find((item) => item.type === "class");
	await actor.update({
		"system.advancement": Array.from({ length: LEVEL }, (_, index) => ({
			class: held.id,
			vitality: index === 0 ? 0 : Math.ceil((held.system.vitalityDie + 1) / 2),
			attribute: campaign.levels.attributes.includes(index + 1) ? priority[2] : ""
		}))
	});
	return {
		actor,
		carried: carried.map(({ kind, weapon }) => ({ kind, weapon: weapon.name })),
		missing: kinds.filter((kind) => !byKind.has(kind))
	};
}

/** A compendium document by name. */
async function fromPack(name, entry) {
	const source = game.packs.get(`${game.system.id}.${name}`);
	const row = source.index.find((other) => other.name === entry);
	if (!row) throw new Error(`no "${entry}" in the ${name} compendium`);
	return source.getDocument(row._id);
}

/** A compendium actor as a world actor in the folder, marked so the next run replaces it. */
const exampleData = (document, folder, changes = {}) => foundry.utils.mergeObject(
	{ ...game.actors.fromCompendium(document), folder: folder.id, flags: { [game.system.id]: { [FLAG]: true } } },
	changes
);

/**
 * An example of each other actor sheet, tied to the agents: the Agency they join, a cell under it
 * that NPCs join, and vehicles they drive and ride in (p289, p391–396).
 * @param {Actor[]} agents
 * @param {Folder} folder
 * @returns {Promise<{actor: Actor|null, label: string, notes: string[]}[]>}
 */
async function buildExamples(agents, folder) {
	const examples = [];
	const attempt = async (label, build) => {
		try {
			examples.push({ actor: await build(), label, notes: [] });
		} catch (error) {
			console.error(`Level ${LEVEL} test agents | ${label}`, error);
			examples.push({ actor: null, label, notes: [`failed: ${error.message}`] });
		}
	};

	// The Agency: every agent joins, the first leads it and holds the goal dice it grants (p391).
	let agency = null;
	await attempt("organization", async () => {
		agency = await Actor.implementation.create(exampleData(await fromPack("organizations", AGENCY), folder));
		await Actor.implementation.updateDocuments(agents.map((actor, index) => ({
			_id: actor.id,
			"system.organization": { id: agency.id, leader: index === 0 }
		})));
		// An update that changes the organization drops the goal dice held (module/actions/organization.js),
		// so they're granted in one of their own.
		const goalDice = goalDiceGrant(agency.system.goals, agency.system.ratings.goals);
		const [leader] = agents;
		if (leader && goalDice.length) {
			await leader.update({ "system.organization.goalDice": goalDice });
			await agency.update({ "system.goalDiceGranted": true });
		}
		return agency;
	});

	// A cell under the Agency, so its sheet lists a subsidiary, which the first NPCs join.
	let cell = null;
	await attempt("subsidiary", async () => {
		cell = await Actor.implementation.create(exampleData(await fromPack("organizations", CELL), folder, {
			system: { parent: agency?.id ?? "" }
		}));
		return cell;
	});

	for (const [index, name] of NPCS.entries()) {
		await attempt("NPC", async () => {
			const membership = cell && index < 3 ? { organization: { id: cell.id, leader: index === 0 } } : {};
			return Actor.implementation.create(exampleData(await fromPack("npcs", name), folder, { system: membership }));
		});
	}

	// Vehicles with agents at the wheel and aboard, owned as the driver is.
	for (const { name, crew } of VEHICLES) {
		await attempt("vehicle", async () => {
			const source = (await fromPack("vehicles", name)).toObject();
			const [driver, ...occupants] = crew.map((index) => agents[index]).filter(Boolean);
			return Actor.implementation.create({
				name: source.name,
				type: "vehicle",
				img: source.img,
				folder: folder.id,
				ownership: driver ? { ...driver.ownership } : { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
				flags: { [game.system.id]: { [FLAG]: true } },
				system: {
					...Object.fromEntries(VEHICLE_STATS.map((key) => [key, source.system[key]])),
					driver: driver?.uuid ?? "",
					occupants: occupants.map((actor) => actor.uuid)
				}
			});
		});
	}
	return examples;
}

/**
 * @param {import("../../module/rules/mission.js").Ledger} ledger
 * @returns {boolean} Whether it holds a mission someone has started on, other than this macro's.
 */
const ledgerInUse = (ledger) => ledger.name !== MISSION.name
	&& Boolean(ledger.name || ledger.npcs.length || ledger.objectives.length || ledger.bundle.items.length || ledger.location);

/**
 * The test mission in the ledger, in its Intel Phase (p219, p400, p428–442): objectives, the example NPCs, a gear
 * restriction (Table 7.8), security, a time limit, and a draft bundle (p431) of two pieces of gear, a pick to choose
 * later and Common Items. It replaces whatever the ledger held.
 * @param {{actor: Actor|null}[]} examples As buildExamples gives them.
 * @param {object[]} gear As gearCatalog gives it.
 * @param {string[]} notes
 * @returns {Promise<import("../../module/rules/mission.js").Ledger>}
 */
async function stageMission(examples, gear, notes) {
	const id = () => foundry.utils.randomID();
	const caliber = getSetting(SETTINGS.missionCaliber) ?? 1;
	const taken = new Set();
	const tangible = (type) => (entry) => entry.type === type && entry.tangible;
	const chosen = [
		chooseGear(gear, caliber, taken, [tangible("kit"), tangible("gear")]),
		chooseGear(gear, caliber, taken, [(entry) => entry.sidearm, (entry) => entry.type === "weapon" && !entry.heavy])
	].filter(Boolean);
	await saveMission({
		...emptyMission(),
		name: MISSION.name,
		location: normalizeLocation(MISSION.location),
		objectives: MISSION.objectives.map((objective) => ({ id: id(), critical: false, secondary: false, ...objective })),
		gearRestrictions: [{ id: id(), key: "onePickPlayer", ignored: false }],
		security: [{ id: id(), key: "deadBolt", pr: 2, dice: 1, scene: 1, ignored: false }],
		timeLimit: { scene: 3, ignored: false },
		bundle: {
			items: [
				...chosen.map((entry) => bundleEntryFor(entry.document)).filter(Boolean),
				normalizeEntry({ kind: "pick", caliber: Math.min(2, caliber), category: chosen[0]?.category ?? "" }, id()),
				...MISSION.commonItems.map((name) => normalizeEntry({ kind: "common", name }, id()))
			],
			status: "draft",
			votes: {}
		},
		intelPhase: true
	});
	for (const [name, scene] of MISSION.npcs) {
		const actor = examples.find((example) => example.actor?.type === "npc" && example.actor.name === name)?.actor;
		if (actor) await addNpc(actor, scene);
		else notes.push(`no ${name} to put in the ledger`);
	}
	return currentMission();
}

/**
 * The test briefings (module/actions/briefing.js), each in a journal entry of its own, with what becomes of each: sent
 * to test players with some read receipts back (module/rules/intel-files.js), marked shown by hand, or left unshown.
 * Only test players are sent any, so no one else's screen opens one, and quietly, so the GC's doesn't either.
 * @param {Actor[]} agents
 * @param {{actor: Actor|null}[]} examples
 * @param {User[]} players The test players.
 * @param {string[]} notes
 * @returns {Promise<{page: JournalEntryPage, state: string}[]>}
 */
async function writeBriefings(agents, examples, players, notes) {
	const folder = game.folders.find((entry) => entry.type === "JournalEntry" && entry.name === BRIEFING_FOLDER)
		?? await CONFIG.Folder.documentClass.create({ name: BRIEFING_FOLDER, type: "JournalEntry" });
	const team = agents.map((actor) => actor.system.details.codeName).filter(Boolean).join(", ") || "Team";
	const image = examples.find((example) => example.actor?.name === "Crime Lord")?.actor.img ?? "";
	const results = [];
	// One at a time, so the Journal lists them in this order.
	for (const briefing of BRIEFINGS) {
		const entry = await CONFIG.JournalEntry.documentClass.create({
			name: briefing.name,
			folder: briefing.filed === false ? null : folder.id,
			flags: { [game.system.id]: { [FLAG]: true } },
			pages: [{ name: briefing.name, type: BRIEFING_TYPE, text: { content: briefing.text(team, image) }, system: { to: team, ...briefing.system } }]
		});
		const page = entry.pages.contents[0];
		let state = "not shown yet";
		if (briefing.send) {
			const userId = (index) => players[index]?.id ?? "";
			const to = briefing.send.to.map(userId).filter(Boolean);
			// Quiet, so they don't play on the GC's screen as the macro runs.
			const record = to.length ? await transmitBriefing(page, { to, reader: userId(briefing.send.reader), quiet: true }) : null;
			if (record) {
				// As if the players' browsers had told the GC's they opened it, or read it to the end.
				await changeIntelFiles((files) => briefing.send.receipts
					.reduce((next, [index, stage]) => addReceipt(next, record.id, userId(index), stage, game.time.serverTime), files));
				const read = briefing.send.receipts.filter(([, stage]) => stage === "finished").length;
				state = `sent to ${to.length} test players, ${briefing.send.receipts.length} opened it, ${read} read it all`;
			} else {
				notes.push(`${briefing.name} wasn't sent`);
			}
		} else if (briefing.shown) {
			await setBriefingShown(page, true);
			state = "marked shown by hand";
		}
		results.push({ page, state });
	}
	return results;
}

async function main() {
	if (!game.user.isGM) {
		ui.notifications.warn("Only the GM can run the Level 5 test agents macro.");
		return;
	}
	const forced = typeof scope === "object" && scope?.replaceMission === true;
	// What this deletes is asked first: a GC may have played on with an agent it made (M217).
	const made = game.actors.filter((actor) => actor.getFlag(game.system.id, FLAG));
	if (made.length && !forced && !(await foundry.applications.api.DialogV2.confirm({
		window: { title: `Level ${LEVEL} test agents` },
		content: `<p>This deletes the ${made.length} actors its last run made, with everything changed on them since, and builds new ones. Go on?</p>`,
		rejectClose: false
	}))) return;
	// The test mission replaces the ledger's, so a mission the GC has started on is replaced only if they say so.
	const replaceMission = forced || !ledgerInUse(currentMission())
		|| Boolean(await foundry.applications.api.DialogV2.confirm({
			window: { title: `Level ${LEVEL} test agents` },
			content: `<p>The mission ledger holds another mission. Replace it with the test mission, ${MISSION.name}?`
				+ " Its objectives, NPCs and bundle will be lost. Say no to leave the ledger as it is.</p>",
			rejectClose: false
		}));
	const FolderClass = CONFIG.Folder.documentClass;
	const folder = game.folders.find((entry) => entry.type === "Actor" && entry.name === FOLDER)
		?? await FolderClass.create({ name: FOLDER, type: "Actor" });
	// Earlier runs named their agents "L5 <class>" and didn't flag them.
	const stale = game.actors.filter((actor) => actor.getFlag(game.system.id, FLAG)
		|| (actor.folder?.id === folder.id && actor.type === "agent" && actor.name.startsWith(`L${LEVEL} `)));
	if (stale.length) await Actor.implementation.deleteDocuments(stale.map((actor) => actor.id));
	// The last run's briefings, and their transmissions on the Intel Phase board.
	const staleBriefings = game.journal.filter((entry) => entry.getFlag(game.system.id, FLAG));
	const stalePages = new Set(staleBriefings.flatMap((entry) => entry.pages.map((page) => page.uuid)));
	if (staleBriefings.length) await CONFIG.JournalEntry.documentClass.deleteDocuments(staleBriefings.map((entry) => entry.id));
	if (stalePages.size) {
		await changeBoard((board) => {
			board.transmissions = board.transmissions.filter((record) => !stalePages.has(record.page));
		});
	}

	const [classes, talents, specialties, feats, ...gearPacks] = await Promise.all(
		["classes", "talents", "specialties", "feats", "gear", "gadgets", "armor", "weapons", "vehicles"].map(pack)
	);
	const gear = gearCatalog(gearPacks.flat());
	const makeName = nameMaker();
	const makeCodeName = drawer(CODE_NAMES);
	const players = await testPlayers();
	// A script macro runs with its `scope` in reach; the macro run from the hotbar has none of these.
	const only = typeof scope === "object" && Array.isArray(scope?.classes) ? scope.classes : null;
	const bases = classes.filter((cls) => cls.system.tier === "base").sort((a, b) => a.name.localeCompare(b.name));
	// Every agent multiclasses, so `bases` stays whole for their other classes.
	const building = only ? bases.filter((cls) => only.includes(cls.name)) : bases;
	const campaign = activeCampaign();
	ui.notifications.info(`Building ${building.length} Level ${LEVEL} agents…`);

	const results = [];
	for (const [index, cls] of building.entries()) {
		const context = {
			bases, talents, specialties, feats, gear, folder, campaign, makeName,
			codeName: makeCodeName(),
			player: players[index % players.length],
			split: SPLITS[index % SPLITS.length]
		};
		try {
			results.push(await buildAgent(cls, context));
		} catch (error) {
			console.error(`Level ${LEVEL} test agents | ${cls.name}`, error);
			results.push({ actor: null, name: cls.name, warnings: [], notes: [`failed: ${error.message}`] });
		}
	}

	const rows = results.map(({ actor, name, origin, player, warnings, notes }) => {
		const title = actor
			? `@UUID[${actor.uuid}]{${actor.name}} "${actor.system.details.codeName}", ${name} <em>(${origin}; ${player})</em>`
			: `<strong>${name}</strong>`;
		const issues = [...warnings, ...notes.map((note) => `<em>${note}</em>`)];
		return `<li>${title}${issues.length ? `<ul>${issues.map((issue) => `<li>${issue}</li>`).join("")}</ul>` : " ✔"}</li>`;
	});

	ui.notifications.info(`Arming ${ARSENAL.name} with a weapon of every animated kind…`);
	let arsenalHtml;
	try {
		const arsenal = await buildArsenal({ classes, weapons: gearPacks[3].filter((item) => item.type === "weapon"), gadgets: gearPacks[1], folder, campaign });
		const lines = arsenal.carried.map(({ kind, weapon }) => `<li>${EFFECT_ROWS[kind].label}: ${weapon}</li>`);
		arsenalHtml = `<h3>Animation test agent</h3><p>@UUID[${arsenal.actor.uuid}]{${arsenal.actor.name}} carries ${arsenal.carried.length}`
			+ ` weapons, one of each kind that animates differently (unarmed needs none). Put the token on a scene with a target.</p>`
			+ `<ul>${lines.join("")}</ul>`
			+ (arsenal.missing.length ? `<p><em>No weapon in the compendium for: ${arsenal.missing.join(", ")}</em></p>` : "");
	} catch (error) {
		console.error(`Level ${LEVEL} test agents | ${ARSENAL.name}`, error);
		arsenalHtml = `<h3>Animation test agent</h3><p><em>${ARSENAL.name} failed: ${error.message}</em></p>`;
	}

	ui.notifications.info("Building the example organizations, NPCs and vehicles…");
	// McGunz stays out of the Agency and the vehicles: he's for trying weapons, not one of the team.
	const examples = await buildExamples(results.map((result) => result.actor).filter(Boolean), folder);
	const exampleRows = examples.map(({ actor, label, notes }) => (actor
		? `<li>@UUID[${actor.uuid}]{${actor.name}} <em>(${label})</em></li>`
		: `<li><strong>${label}</strong>: <em>${notes.join("; ")}</em></li>`));

	ui.notifications.info("Staging the test mission and its briefings…");
	const agents = results.map((result) => result.actor).filter(Boolean);
	const missionNotes = [];
	let missionLine = "<em>left as it was</em>";
	if (replaceMission) {
		try {
			const ledger = await stageMission(examples, gear, missionNotes);
			const briefed = ledger.objectives.filter((objective) => objective.briefed).length;
			missionLine = `${ledger.name}, ${ledger.location?.name}, ${ledger.location?.region}: ${ledger.objectives.length} objectives`
				+ ` (${briefed} told to the team), ${ledger.npcs.length} NPCs, a draft bundle of ${ledger.bundle.items.length}, in its Intel Phase`;
		} catch (error) {
			console.error(`Level ${LEVEL} test agents | mission`, error);
			missionNotes.push(`the mission failed: ${error.message}`);
		}
	}
	let briefings = [];
	try {
		briefings = await writeBriefings(agents, examples, players, missionNotes);
	} catch (error) {
		console.error(`Level ${LEVEL} test agents | briefings`, error);
		missionNotes.push(`the briefings failed: ${error.message}`);
	}
	const briefingRows = briefings.map(({ page, state }) => `<li>@UUID[${page.uuid}]{${page.name}} <em>(${page.system.style}; ${state})</em></li>`);
	const missionHtml = `<h3>Test mission</h3><p>${missionLine}</p>`
		+ `${missionNotes.length ? `<ul>${missionNotes.map((note) => `<li><em>${note}</em></li>`).join("")}</ul>` : ""}`
		+ `<ul>${briefingRows.join("")}</ul>`
		+ "<p>The Intel Phase window offers the bundle, shows the team the globe and starts the countdown."
		+ " Game Control's Intel files hold the briefings.</p>";

	await ChatMessage.create({
		content: `<h3>Level ${LEVEL} test agents</h3><ul>${rows.join("")}</ul>${arsenalHtml}<h3>Example sheets</h3><ul>${exampleRows.join("")}</ul>${missionHtml}`,
		whisper: [game.user.id]
	});
	ui.notifications.info(`Built ${results.filter((result) => result.actor).length} of ${building.length} Level ${LEVEL} agents,`
		+ ` ${examples.filter((example) => example.actor).length} of ${examples.length} examples and ${briefings.length} of ${BRIEFINGS.length} briefings.`);
}

await main();
