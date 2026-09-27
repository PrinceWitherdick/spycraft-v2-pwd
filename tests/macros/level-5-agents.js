/**
 * A test macro: one Level 5 agent for each base class, built from the
 * compendiums and filled in the way a player would: a point buy, a random
 * Talent and Specialty with their open choices made, five Career Levels in
 * the class, skill ranks bought level by level, proficiencies, Interests,
 * feats whose prerequisites are met, contacts and the Wealth split.
 *
 * Paste it into a script macro and run it as the GM. The agents go in the
 * "Level 5 test agents" folder, and a run first deletes the ones it made
 * last time. A whisper lists what each agent's sheet still warns about.
 */

const LEVEL = 5;
const FOLDER = "Level 5 test agents";

/** The system's own modules, so the rules match what the sheets use. */
const load = (path) => import(foundry.utils.getRoute(`systems/${game.system.id}/module/${path}`));
const [{ ATTRIBUTES, FOCUS_OPTIONS, PROFICIENCIES, SKILLS }, { maxSkillRank }, { activeCampaign }, { isOpenGrant }, { grantChoiceOptions }, { originFeatTree, startingXp }, { checkPrerequisites }] = await Promise.all([
	load("config.js"), load("rules/core-tables.js"), load("actions/campaign.js"), load("rules/grants.js"),
	load("sheets/grant-labels.js"), load("rules/creation.js"), load("rules/prerequisites.js")
]);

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

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const shuffled = (list) => [...list].sort(() => Math.random() - 0.5);
const pack = (name) => game.packs.get(`${game.system.id}.${name}`).getDocuments();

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

async function buildAgent(cls, { talents, specialties, feats, folder, campaign }) {
	const notes = [];
	const priority = PRIORITIES[cls.name] ?? [...ATTRIBUTES];
	const attributes = Object.fromEntries(priority.map((key, index) => [key, { base: SPREAD[index] }]));
	const talent = pick(talents);
	const specialty = pick(specialties);

	const actor = await Actor.create({
		name: `L${LEVEL} ${cls.name}`,
		type: "agent",
		folder: folder.id,
		system: { attributes, xp: startingXp(LEVEL, campaign.xpScale) },
		items: [cls.toObject(), withChoices(talent, priority[0]), withChoices(specialty, priority[0])]
	});
	const classId = actor.items.find((item) => item.type === "class").id;

	// Career Level 1 takes the vitality die's maximum; later ones take its average, rounded up (p61).
	const die = cls.system.vitalityDie;
	const advancement = Array.from({ length: LEVEL }, (_, index) => ({
		class: classId,
		vitality: index === 0 ? 0 : Math.ceil((die + 1) / 2),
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

	// The origin's contacts, then Networking's (p20, p146).
	const contacts = [];
	for (let index = 0; index < actor.system.originContacts.granted; index++) {
		contacts.push({ type: "contact", name: `${actor.name} origin contact ${index + 1}`, system: { gainedFrom: "origin", base: "acquaintance" } });
	}
	const networking = actor.system.contactAllowance.allowed - actor.system.contactAllowance.spent;
	for (let index = 0; index < networking; index++) {
		contacts.push({ type: "contact", name: `${actor.name} contact ${index + 1}`, system: { gainedFrom: "networking", base: "acquaintance" } });
	}
	if (contacts.length) await actor.createEmbeddedDocuments("Item", contacts);

	const warnings = actor.system.warnings.map(({ key, data }) => game.i18n.format(key, data ?? {}));
	return { actor, origin: `${talent.name} ${specialty.name}`, warnings, notes };
}

async function main() {
	if (!game.user.isGM) {
		ui.notifications.warn("Only the GM can run the Level 5 test agents macro.");
		return;
	}
	const FolderClass = CONFIG.Folder.documentClass;
	const folder = game.folders.find((entry) => entry.type === "Actor" && entry.name === FOLDER)
		?? await FolderClass.create({ name: FOLDER, type: "Actor" });
	const stale = folder.contents.filter((actor) => actor.type === "agent" && actor.name.startsWith(`L${LEVEL} `));
	if (stale.length) await Actor.implementation.deleteDocuments(stale.map((actor) => actor.id));

	const [classes, talents, specialties, feats] = await Promise.all([pack("classes"), pack("talents"), pack("specialties"), pack("feats")]);
	const bases = classes.filter((cls) => cls.system.tier === "base").sort((a, b) => a.name.localeCompare(b.name));
	const campaign = activeCampaign();
	ui.notifications.info(`Building ${bases.length} Level ${LEVEL} agents…`);

	const results = [];
	for (const cls of bases) {
		try {
			results.push(await buildAgent(cls, { talents, specialties, feats, folder, campaign }));
		} catch (error) {
			console.error(`Level ${LEVEL} test agents | ${cls.name}`, error);
			results.push({ actor: null, name: cls.name, warnings: [], notes: [`failed: ${error.message}`] });
		}
	}

	const rows = results.map(({ actor, name, origin, warnings, notes }) => {
		const title = actor ? `@UUID[${actor.uuid}]{${actor.name}} <em>(${origin})</em>` : `<strong>${name}</strong>`;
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
