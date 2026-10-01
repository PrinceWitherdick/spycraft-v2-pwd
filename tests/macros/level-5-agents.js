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
 * The GM's "(TEST ONLY) Level 5 Agents" macro runs this file, which the system
 * copies into it when the world loads (module/test-macros.js). The agents go in the
 * "Level 5 test agents" folder, and a run first deletes the ones it made
 * last time. The test players are made on the first run and kept for later
 * ones. A whisper lists what each agent's sheet still warns about.
 */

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
	{ ATTRIBUTES, FOCUS_OPTIONS, PROFICIENCIES, SKILLS }, { maxSkillRank }, { activeCampaign }, { isOpenGrant }, { grantChoiceOptions },
	{ originFeatTree, startingXp }, { checkPrerequisites }, { defaultPickCategory, isPickable }, { WEAPON_CATEGORIES }, { toolLimit }
] = await Promise.all([
	load("config.js"), load("rules/core-tables.js"), load("actions/campaign.js"), load("rules/grants.js"),
	load("sheets/grant-labels.js"), load("rules/creation.js"), load("rules/prerequisites.js"), load("rules/gear.js"),
	load("rules/weapons.js"), load("rules/organizations.js")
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

/** Feats the agent may take now: not held, in the tree if one is given, prerequisites met. */
function eligibleFeats(actor, feats, tree) {
	const owned = new Set(actor.items.filter((item) => item.type === "feat").map((item) => item.name.toLowerCase()));
	const facts = actor.system.prerequisiteFacts;
	return feats.filter((feat) => {
		if (owned.has(feat.name.toLowerCase()) || (tree && feat.system.tree !== tree)) return false;
		const check = checkPrerequisites(feat.system.requirements, facts);
		return check.met && !check.unknown.length;
	});
}

async function takeFeat(actor, feat, choiceTree = "") {
	const data = feat.toObject();
	data.system.choiceTree = choiceTree;
	await actor.createEmbeddedDocuments("Item", [data]);
}

/** The Specialty's feats first, then free choices until the allowance is used (p22–28, p29). */
async function chooseFeats(actor, feats, notes) {
	for (const text of actor.system.origin.feats) {
		const tree = originFeatTree(text);
		if (tree) {
			const choices = eligibleFeats(actor, feats, tree);
			if (choices.length) await takeFeat(actor, pick(choices), tree);
			else notes.push(`no ${tree} feat available for "${text}"`);
			continue;
		}
		const named = feats.find((feat) => feat.name.toLowerCase() === text.toLowerCase());
		if (!named) notes.push(`origin feat "${text}" not in the compendium`);
		else if (!actor.items.some((item) => item.type === "feat" && item.name === named.name)) await takeFeat(actor, named);
	}
	while (actor.system.allowances.feats.taken < actor.system.allowances.feats.allowed) {
		const choices = eligibleFeats(actor, feats);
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
 * step offers it: Caliber I or more, and no vehicle weapons (p301).
 */
function gearCatalog(documents) {
	return documents
		.filter(isPickable)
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

	const { vehicles } = loadout;
	for (let index = 0; vehicles && index < vehicles.allowed - vehicles.held; index++) {
		const vehicle = (entry) => entry.type === "vehicle";
		const entry = chooseGear(catalog, vehicles.caliber, taken, [(other) => vehicle(other) && other.everyday, vehicle]);
		if (entry) take(entry, "lifestyle");
	}

	const { categories, charisma } = loadout.picks;
	const picks = categories.flatMap((category) => Array(Math.max(0, category.class - category.spent)).fill(category.key));
	for (let index = 0; index < charisma.penalty && picks.length; index++) picks.splice(Math.floor(Math.random() * picks.length), 1);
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
	await actor.update(skillUpdate);

	// Proficiencies and Interests up to their allowances (Table 1.3, p29).
	const { proficiencies, interests } = actor.system.allowances;
	const proficiencyChoices = [...shuffled(COMMON_PROFICIENCIES), ...shuffled(PROFICIENCIES.filter((key) => !COMMON_PROFICIENCIES.includes(key)))];
	await actor.update({
		"system.proficiencies": proficiencyChoices.slice(0, Math.max(0, proficiencies.allowed)),
		"system.interests": shuffled(INTERESTS).slice(0, Math.max(0, interests.allowed)),
		"system.wealth": splitWealth(actor.system.wealth.total)
	});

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

async function main() {
	if (!game.user.isGM) {
		ui.notifications.warn("Only the GM can run the Level 5 test agents macro.");
		return;
	}
	const FolderClass = CONFIG.Folder.documentClass;
	const folder = game.folders.find((entry) => entry.type === "Actor" && entry.name === FOLDER)
		?? await FolderClass.create({ name: FOLDER, type: "Actor" });
	// Earlier runs named their agents "L5 <class>" and didn't flag them.
	const stale = folder.contents.filter((actor) => actor.type === "agent"
		&& (actor.getFlag(game.system.id, FLAG) || actor.name.startsWith(`L${LEVEL} `)));
	if (stale.length) await Actor.implementation.deleteDocuments(stale.map((actor) => actor.id));

	const [classes, talents, specialties, feats, ...gearPacks] = await Promise.all(
		["classes", "talents", "specialties", "feats", "gear", "gadgets", "armor", "weapons", "vehicles"].map(pack)
	);
	const gear = gearCatalog(gearPacks.flat());
	const makeName = nameMaker();
	const makeCodeName = drawer(CODE_NAMES);
	const players = await testPlayers();
	const bases = classes.filter((cls) => cls.system.tier === "base").sort((a, b) => a.name.localeCompare(b.name));
	const campaign = activeCampaign();
	ui.notifications.info(`Building ${bases.length} Level ${LEVEL} agents…`);

	const results = [];
	for (const [index, cls] of bases.entries()) {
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
	await ChatMessage.create({
		content: `<h3>Level ${LEVEL} test agents</h3><ul>${rows.join("")}</ul>`,
		whisper: [game.user.id]
	});
	ui.notifications.info(`Built ${results.filter((result) => result.actor).length} of ${bases.length} Level ${LEVEL} agents.`);
}

await main();
