import { readdirSync, readFileSync } from "node:fs";
import { extname, join, relative } from "node:path";
import Handlebars from "handlebars";
import { describe, expect, it } from "vitest";
import {
	AGENT_DETAILS,
	ARMOR_SLOTS,
	ATTRIBUTES,
	CLASS_TIERS,
	CONTACT_GRADES,
	GEAR_CATEGORIES,
	GEAR_TYPES,
	GRANT_TYPES,
	INSIGHT_TARGETS,
	PROFICIENCIES,
	SAVES,
	SKILLS,
	UPGRADE_TARGETS,
	VEHICLE_TYPES
} from "../module/config.js";
import { GC_DICE } from "../module/rules/action-dice.js";
import { CHECK_MODIFIER_LABELS, TAKE_REFUSALS } from "../module/rules/checks.js";
import { CHECK_MODES, CHECKS } from "../module/rules/checks-table.js";
import { CLASS_TABLE_NUMBERS } from "../module/rules/classes.js";
import { GROUP_MODES, GROUP_ROLES, TEAM_NEEDS } from "../module/rules/group-checks.js";
import { MODIFIER_TYPES } from "../module/rules/modifiers.js";
import { GUIDE_KINDS, GUIDE_WHO, modifierGuide } from "../module/rules/modifier-guide.js";
import { OPEN_KEYS } from "../module/rules/grants.js";
import { WEALTH_STATS } from "../module/rules/wealth.js";
import { GEAR_KINDS } from "../module/rules/gear-kinds.js";
import { EFFECTS } from "../module/rules/feat-rules.js";
import { WORK_GROUPS } from "../module/rules/resource-picks.js";
import { AMMO_PAYMENTS, ARMOR_TYPES, DELIVERY_TIMES, KIT_GRADES, LOADS, PICK_MODES, PICK_SOURCES } from "../module/rules/gear.js";
import { DAMAGE_TYPES, SIZES } from "../module/rules/gear-codes.js";
import { FIRE_MODES, VEHICLE_QUALITIES, WEAPON_CATEGORIES, WEAPON_QUALITIES } from "../module/rules/weapons.js";
import { GEAR_FLAGS, GEAR_LINKS, gearColumnLabels } from "../module/sheets/gear-columns.js";
import { ATTACK_ACTIONS, ATTACK_MODIFIER_LABELS, ATTACK_TRICKS, COVER_LEVELS, CRITICAL_MISSES, ENCOUNTER_DISTANCES, FINAL_ATTACK } from "../module/rules/combat.js";
import { AMMO_KINDS, AMMO_LOADS } from "../module/rules/ammo.js";
import { CONDITIONS } from "../module/rules/conditions.js";
import { MOVE_BANDS, PANEL_STANCES, TURN_FOLDS } from "../module/rules/turn-panel.js";
import { HEALTH_WORDS, NPC_HEALTH_MODES } from "../module/rules/crowd.js";
import { DIAL_LEVELS, NOTE_LEVELS } from "../module/rules/dials.js";
import { TIP_LINE_KEYS } from "../module/rules/condition-tips.js";
import { DAMAGE_KINDS, SUBDUAL_THRESHOLDS, TABLE_OF_OUCH } from "../module/rules/damage.js";
import { FLUID_EVENTS, INITIATIVE_MODES } from "../module/rules/initiative.js";
import { EQUIPMENT_KINDS, NPC_CATEGORIES, NPC_GRADES } from "../module/rules/npc.js";
import {
	ANIMAL_COMMANDS, NATURAL_ATTACKS, NPC_QUALITIES, QUALITY_RESTRICTIONS, SEEK_TARGETS, TERRAINS, VILLAIN_RANKS
} from "../module/rules/npc-qualities.js";
import { TIER_OFFSETS } from "../module/rules/npc-tables.js";
import { REQUIREMENT_STATS, SOFTWARE, STRATEGIES } from "../module/rules/conflict-strategies.js";
import { STAGES } from "../module/rules/conflict-view.js";
import { EFFECT_KINDS, FACT_KINDS, INTEL_NOTES } from "../module/rules/intel.js";
import { CORE_COMMANDS, ROUND_GRANTS, SEIZE_DEVICE, STOP_PROGRAM } from "../module/rules/core-commands.js";
import {
	ACCESS, ADVANTAGES, APPROACHES, CHASE_DISTANCE, CHASE_MODES, CONFLICT_KEYS, CONFLICT_TYPES, CRISIS, INTERROGATION_MODIFIERS,
	INTERROGATION_RISK, MANHUNT_MODIFIERS, MANHUNT_RADIUS, PUBLICITY, ROLES, ROOM_GRADES
} from "../module/rules/conflicts.js";
import { CAMPAIGN_QUALITIES, GENRES } from "../module/rules/campaign-qualities.js";
import { DISPOSITION_ORDER } from "../module/rules/disposition.js";
import {
	ACCOMPLISHMENT, CROSSROADS_ORDER, EXPOSURE, GEAR_RESTRICTIONS, OBJECTIVE_TYPES, SCRIPTED
} from "../module/rules/mission.js";
import { SECURITY_DEVICES } from "../module/rules/security.js";
import { EVENT_KEYS, FURY_KINDS, GC_EVENTS, HAZARD_KINDS, NATURES_FURY } from "../module/rules/events.js";
import { AGENCY_POOLS, GOALS, IMAGE_FACETS, IMAGE_LEVELS, RATINGS, SITES, TURNING_POINTS } from "../module/rules/organizations.js";
import { CONTACT_CIRCLES, CONTACT_SOURCES, PERSON_KINDS } from "../module/rules/contacts.js";
import { SUBPLOT_KINDS } from "../module/rules/subplots.js";
import { CATALOG_SOURCES } from "../module/rules/catalog.js";
import { UPGRADE_KINDS } from "../module/apps/catalog-sources.js";
import { DECEPTION, MORALE_ORDER, MORALE_TRIGGERS, REQUEST, SOCIAL_CHECKS, socialEffect } from "../module/rules/social.js";
import { AGE_CATEGORIES, CREATION_STEPS, HEIGHT_WEIGHT, LEVEL_REFUSALS, LEVEL_STEPS, RANDOM_AGE, STARTING_LEVELS } from "../module/rules/creation.js";
import { RECOMMENDED_FEATURES } from "../module/rules/recommended-modules.js";
import { TARGET_FLAGS } from "../module/rules/targeting.js";
import { DC_TABLES } from "../module/rules/dc-tables.js";
import { CHARACTER_DETECTION, ITEM_DETECTION, OBSERVER_CHECKS } from "../module/rules/detection.js";
import { GAMES, PLAYS } from "../module/rules/cash.js";
import { LINGERING_BARS, LINGERING_GROUPS } from "../module/rules/check-tags.js";
import { POSSESSION_KINDS, POSSESSION_ROWS } from "../module/rules/possessions.js";
import { CONDITION_DURATIONS, CONTAGION_CONDITIONS, PERMANENCE, STRUCTURE_MATERIALS } from "../module/rules/inventions.js";
import { COMMUNICATION_TIMES, REGIONS, mediationResult } from "../module/rules/talk.js";
import { BRIEFING_STYLES, CLASSIFICATIONS, STAMPS } from "../module/rules/briefing.js";

// The agent sheets' tabs; the sheets themselves need Foundry to import. Classic's Settings tab brings its own label.
// The agent file's tabs (ModernAgentSheet.TABS, labelPrefix spycraft.agent.fileTabs).
const AgentFileTabs = ["main", "abilities", "gear", "dossier", "wealth", "career", "notes"];
const ClassicAgentSheetTabs = ["front", "back", "notes"];
// The NPC file's tabs (ModernNpcSheet, M203).
const NpcFileTabs = ["combat", "build", "disposition", "notes"];
const ClassicNpcSheetTabs = ["record", "combat", "build", "disposition", "notes"];
const ClassicVehicleSheetTabs = ["record", "notes"];
// The Classic NPC sheet's Record: its category boxes, statistics and Wealth lines (module/sheets/ClassicNpcSheet.js).
const NPC_RECORD = ["standard", "special", "animal", "initiative", "defense", "damageSave", "competence", "attack", "resilience", "vitality"];
const OrganizationSheetTabs = ["power", "assets", "members", "notes"];
const ClassicOrganizationSheetTabs = ["worksheet", "members", "notes"];

// What deriveOrganization can warn about, and the membership panel's lines (module/sheets/membership-context.js).
const ORGANIZATION_WARNINGS = ["goals", "goalTwice", "history", "turningPointTwice", "triumphantCheck", "image", "sites", "tools"];
const MEMBERSHIP_LINES = ["goalsHeading", "boostLine", "siteLine", "toolsHeading", "picksLine"];

// The mission ledger's base XP parts and warnings (module/apps/MissionLedger.js).
const MISSION_PARTS = ["npcs", "objectives", "bundle", ...Object.keys(SCRIPTED), "exposure", "gear", "security", "timeLimit", "qualities"];
const MISSION_WARNINGS = ["overScene", "overAverage", "secondary", "gearRestrictions"];

// Warnings deriveNpc can give (module/rules/npc.js, module/rules/npc-qualities.js).
const NPC_WARNINGS = [
	"unknownQuality", "tooManyEntries", "overMax", "repeatedChoice", "sharedRow", "villainRanks", "attributeRange", "animalInt",
	"animalSkill", "animalOrigin", "animalGear", "tooManySkills", "tooManyFeats", "commanderQuality",
	...QUALITY_RESTRICTIONS.map((key) => `restriction.${key}`)
];

// What a failed save can do (module/actions/damage.js), and why Press may be refused (module/actions/initiative.js).
const SAVE_CONSEQUENCES = ["ouch", "knockout", "shaken", "takedown", "bleed", "stun", "blind", "coverFire", "presence", "condition"];

// Rules the ammunition leaves to the table, and loads it can't take (module/actions/ammo.js).
const AMMO_REMINDERS = [
	...new Set(Object.values(AMMO_KINDS).map((effects) => effects.reminder).filter(Boolean)), "hotUnavailable", "subsonicUnavailable"
];
const PRESS_REFUSALS = ["static", "pressed", "count"];

// Dramatic Conflicts (module/actions/conflict.js, module/apps/ConflictTracker.js): the round's steps, the
// checks an Advantage calls for, their results, the tracker's fields and the modifiers it names.
const CONFLICT_STEPS = ["choose", "roll", "advantages", "prompts", "outside", "paused"];
const CONFLICT_CTAS = [
	"pickStrategy", "waitingOther", "revealNow", "waitingReveal", "rollCheck", "rollHelp", "waitingRolls", "waitingResolve", "rollOffNow",
	"resolveNow", "chooseAdvantages", "waitingAdvantages", "makeCheck", "settleChecks", "waitingChecks", "nextRound", "passPause",
	"waitingNext", "useGroup", "ended"
];
const CONFLICT_PROMPTS = ["crisis", "trace", "probe", "conspiracy", "profile"];
const CONFLICT_FIELDS = [
	"room", "ships", "smashSide", "smashPoints", "approach", "access", "security", "priorBackDoor", "silhouettes", "backDoor",
	"contactMinutes", "force", "risk", "repeat", "situation", "hope", "duress", "incentive", "moneyDoublings", "clues", "radius",
	"authority", "notoriety", "publicity", "fakeOuts", "label", "roller", "bonus", "acceleration", "turning", "top", "chaseClass", "mode",
	"helpers", "reserve", "combat",
	"computer", "computerItem", "trace", "probe", "covers", "goals", "history", "image", "sites", "tools"
];
const CONFLICT_MODIFIERS = [
	"strategy", "topSpeed", "approach", "outsideContact", "silhouettes", "situation", "hope", "duress", "incentive", "clues", "pacedHalve", "pacedDouble",
	...Object.keys(MANHUNT_MODIFIERS)
];

const root = join(import.meta.dirname, "..");
const systemManifest = JSON.parse(readFileSync(join(root, "system.json"), "utf8"));
const lang = JSON.parse(readFileSync(join(root, "languages/en.json"), "utf8"));

/** @returns {string[]} Every file under `dir` with the given extension. */
function walk(dir, extension) {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return walk(path, extension);
		return extname(entry.name) === extension ? [path] : [];
	});
}

const lookup = (key) => key.split(".").reduce((node, part) => node?.[part], lang);
const templates = walk(join(root, "templates"), ".hbs");
const scripts = [...walk(join(root, "module"), ".js"), join(root, "spycraft.js")];

describe("templates", () => {
	it.each(templates.map((file) => [relative(root, file), file]))("%s compiles", (_name, file) => {
		expect(() => Handlebars.precompile(readFileSync(file, "utf8"))).not.toThrow();
	});
});

describe("localization", () => {
	const quoted = [...templates, ...scripts].flatMap((file) =>
		[...readFileSync(file, "utf8").matchAll(/["'](spycraft\.[\w.]+)["']/g)].map((match) => match[1]));

	// Keys built at runtime from the config lists.
	const under = (prefix, keys) => keys.map((key) => `spycraft.${prefix}.${key}`);
	const describedGrants = Object.keys(GRANT_TYPES).filter((type) => !GRANT_TYPES[type].text);
	// Every social check's outcome, for the options and notes they name.
	const SOCIAL_TIERS = ["criticalSuccess", "threat", "success", "failure", "error", "criticalFailure"];
	const socialOutcomes = [...new Set(Object.values(SOCIAL_CHECKS))].flatMap((kind) => SOCIAL_TIERS.flatMap((tier) => ["quick", "slow"]
		.flatMap((pace) => [true, false].map((honorable) => socialEffect(kind, tier, { pace, honorable })))));
	const built = [
		...under("attributes", ATTRIBUTES),
		...under("attributesAbbr", ATTRIBUTES),
		...under("skills", Object.keys(SKILLS)),
		...under("skillHints", Object.keys(SKILLS)),
		...under("saves", Object.keys(SAVES)),
		...under("proficiencies", PROFICIENCIES),
		...under("insightTargets", INSIGHT_TARGETS),
		...under("tiers", CLASS_TIERS),
		...under("wealth", WEALTH_STATS),
		...under("classTable", CLASS_TABLE_NUMBERS),
		...under("agent.classicTabs", ClassicAgentSheetTabs),
		...under("agent.fileTabs", AgentFileTabs),
		...under("agent.details", AGENT_DETAILS),
		...under("agent.contactGrades", CONTACT_GRADES),
		...under("agent", ["vitality", "wounds", "unarmed", "melee", "ranged"]),
		...under("grants.types", Object.keys(GRANT_TYPES)),
		...under("grants.describe", describedGrants),
		...under("grants.keys", OPEN_KEYS),
		...under("grants", ["unchosen", "rises", "risesEachLevel"]),
		...under("checks", [...new Set(CHECKS.map((check) => check.key))]),
		...under("check.modes", CHECK_MODES),
		...under("check.types", Object.keys(MODIFIER_TYPES)),
		...under("check.modifiers", CHECK_MODIFIER_LABELS),
		...under("check.cantTake", TAKE_REFUSALS),
		// The roll dialogs' modifier guide (M187): each row's words and what to do about it.
		...under("check.guide.rows", [...new Set(GUIDE_KINDS.flatMap((kind) => modifierGuide(kind).map((row) => row.key)))]),
		...under("check.guide", GUIDE_WHO),
		...under("dice.gcDie", Object.keys(GC_DICE)),
		...under("group.modes", GROUP_MODES),
		...under("group.roles", GROUP_ROLES),
		...under("group.needs", TEAM_NEEDS),
		...under("group.teamRoller", TEAM_NEEDS),
		...under("gearCategories", Object.keys(GEAR_CATEGORIES)),
		...under("pickSources", ["none", ...PICK_SOURCES]),
		// Every gear kind the "Works as" field offers, and the work groups (M43).
		...under("gearKinds", ["none", ...GEAR_KINDS]),
		...under("support.workGroups", Object.keys(WORK_GROUPS)),
		// Every rule effect, which describeRule (module/sheets/grant-labels.js) names on item sheets.
		...under("featRules.effects", Object.keys(EFFECTS)),
		...under("pickModes", PICK_MODES.map((mode) => mode || "whole")),
		...under("gear.payments", AMMO_PAYMENTS),
		...under("gear.paidIn", AMMO_PAYMENTS),
		...under("weaponCategories", Object.keys(WEAPON_CATEGORIES)),
		...under("fireModes", Object.keys(FIRE_MODES)),
		...under("vehicleTypes", VEHICLE_TYPES),
		...under("upgradeTargets", UPGRADE_TARGETS),
		...under("armorSlots", ARMOR_SLOTS),
		...under("armorTypes", Object.keys(ARMOR_TYPES)),
		...under("loads", LOADS),
		...under("sizes", Object.keys(SIZES)),
		...under("damageTypes", [...new Set(Object.values(DAMAGE_TYPES))]),
		...under("deliveryLocations", Object.keys(DELIVERY_TIMES)),
		...under("loadout.groups", GEAR_TYPES),
		...under("gear.kitEffects", Object.keys(KIT_GRADES)),
		...under("gearColumns", [...gearColumnLabels(), "caliber", "category", "weaponCategory", "slot", "armorType", "grade", "target",
			"vehicleType", "ground", "air", "water", "stockpiles", "ammoKind", "ammoLoad"]),
		...under("ammo.kinds", Object.keys(AMMO_KINDS)),
		...under("ammo.loads", ["none", ...AMMO_LOADS.filter(Boolean)]),
		...under("ammo.reminders", AMMO_REMINDERS),
		...under("attack.finalFrom", Object.keys(FINAL_ATTACK)),
		...under("gear", [...Object.values(GEAR_FLAGS).flat(), ...Object.values(GEAR_LINKS).flat().map((link) => link.label ?? link.key)]),
		...Object.keys(WEAPON_QUALITIES).flatMap((code) => under(`weaponQualities.${code}`, ["name", "hint"])),
		...Object.keys(VEHICLE_QUALITIES).flatMap((code) => under(`vehicleQualities.${code}`, ["name", "hint"])),
		...under("request", ["minutes", "hours"]),
		...RECOMMENDED_FEATURES.flatMap(({ key }) => under(`welcome.features.${key}`, ["name", "text"])),
		// Combat (M5).
		...under("check.modifiers", ATTACK_MODIFIER_LABELS),
		...under("conditions", Object.keys(CONDITIONS)),
		...under("combat", Object.values(CONDITIONS).flatMap((condition) => condition.effects?.attackLimits ?? []).map((limit) => limit.reason)),
		...under("cover", COVER_LEVELS),
		...under("attack.actions", ATTACK_ACTIONS),
		...under("attack.tricks", ATTACK_TRICKS),
		...under("attack.criticalMisses", Object.values(CRITICAL_MISSES).flat().map((row) => row.key)),
		...under("damageTypes", Object.keys(DAMAGE_KINDS)),
		...under("damage.item", ["intact", "broken", "destroyed"]),
		...under("injuries", TABLE_OF_OUCH.map((row) => row.key)),
		...under("time", SUBDUAL_THRESHOLDS.map((row) => row.knockout)),
		...under("combat.events", Object.keys(FLUID_EVENTS)),
		...under("combat.cantPress", PRESS_REFUSALS),
		...under("save.consequences", SAVE_CONSEQUENCES),
		...under("settings.initiativeMode", INITIATIVE_MODES),
		...under("npc.fileTabs", NpcFileTabs),
		...under("npc.classicTabs", ClassicNpcSheetTabs),
		...under("npc.record", NPC_RECORD),
		...under("wealth", ["spendingCash", "lifestyle", "possessions"]),
		...under("vehicle.classicTabs", ClassicVehicleSheetTabs),
		...under("npc.categories", NPC_CATEGORIES),
		...under("npc.gradeNames", NPC_GRADES),
		...under("npc.tiers", Object.keys(TIER_OFFSETS)),
		...under("npc.qualityNames", Object.keys(NPC_QUALITIES)),
		...under("npc.qualityHints", Object.keys(NPC_QUALITIES)),
		...under("npc.ranks", [...new Set(Object.values(NPC_QUALITIES).map((def) => def.rank).filter(Boolean))]),
		...under("npc.warnings", NPC_WARNINGS),
		...under("npc.terrains", TERRAINS),
		...under("npc.seekTargets", SEEK_TARGETS),
		...under("npc.naturalAttacks", Object.keys(NATURAL_ATTACKS)),
		...under("npc.villains", ["standard", ...VILLAIN_RANKS]),
		...under("npc.equipmentKinds", EQUIPMENT_KINDS),
		...under("npc.rewardParts", ["base", "gear", "qualities", "floored", "total", "mission", "reputation", "perScene"]),
		...under("npc.commands", Object.keys(ANIMAL_COMMANDS).filter((key) => ANIMAL_COMMANDS[key] === "task")),
		...under("npc.commands", [...new Set(Object.values(ANIMAL_COMMANDS).filter((command) => command !== "task"))]),
		...under("npc.derivedQualities", ["attributes", "limit", "overLimit", "goTo"]),
		...under("npc.derivedQualities.panels", ["items", "attributes", "skilled"]),
		// Dramatic Conflicts (M7).
		...under("conflict.types", CONFLICT_KEYS),
		...under("conflict.roles", ROLES),
		...under("conflict.steps", CONFLICT_STEPS),
		...under("conflict.strategies", STRATEGIES.map((row) => row.key)),
		...under("conflict.advantages", ADVANTAGES),
		...under("conflict.advantageText.any", ADVANTAGES),
		...CONFLICT_KEYS.flatMap((type) => under(`conflict.endings.${type}`, ROLES)),
		...Object.entries(CONFLICT_TYPES).filter(([, def]) => def.twist.length).map(([type]) => `spycraft.conflict.advantageText.${type}.twist`),
		...Object.keys(CRISIS).map((type) => `spycraft.conflict.advantageText.${type}.crisis`),
		...under("conflict.crisisFailed", Object.keys(CRISIS)),
		...under("conflict.promptFailed", ["trace", "probe"]),
		...under("conflict.prompts", CONFLICT_PROMPTS),
		...under("conflict.status", ["pass", "fail", "skip", "waiting"]),
		...under("conflict.conspiracy", ["pass", "fail", "skip"]),
		...under("conflict.profile", ["pass", "fail"]),
		...under("conflict.arrival", ["before", "same", "minutes", "tensOfMinutes", "hours", "manyHours", "days"]),
		...under("conflict.durations", ["days", "hours", "minutes", "rounds", "seconds"]),
		...under("conflict.notes", ["smashDefense", "coverBlown", "profileTooLate"]),
		...under("conflict.endReasons", ["extraction"]),
		...under("conflict.fields", CONFLICT_FIELDS),
		...under("conflict.modifiers", CONFLICT_MODIFIERS),
		...under("conflict.room", ROOM_GRADES),
		...under("conflict.approaches", Object.values(APPROACHES).flatMap((table) => Object.keys(table))),
		...under("conflict.access", ACCESS),
		...under("conflict.force", ["mental", "physical"]),
		...under("conflict.risk", Object.keys(INTERROGATION_RISK)),
		...["situation", "hope", "duress", "incentive"].flatMap((group) => under(`conflict.${group}`, Object.keys(INTERROGATION_MODIFIERS[group]))),
		...under("conflict.radius", Object.keys(MANHUNT_RADIUS)),
		...under("conflict.authority", Object.keys(PUBLICITY.authority)),
		...under("conflict.notoriety", Object.keys(PUBLICITY.notoriety)),
		...under("conflict.chaseClasses", Object.keys(CHASE_DISTANCE)),
		...under("conflict.modes", Object.keys(CHASE_MODES)),
		...under("conflict.stats", REQUIREMENT_STATS),
		...under("conflict.requires.software", SOFTWARE),
		...under("conflict.pursuits", ["single", "chain", "hunters"]),
		...under("conflict.pursuitOrder", ["chain", "hunters"]),
		...under("conflict.help", ["pass", "fail"]),
		...under("conflict.changes", ["cover", "coverBlown", "coverNew", "disposition", "memory", "brainwashed", "relocate", "raid"]),
		// What sides learn, and what outlasts a conflict (module/actions/intel.js, module/apps/IntelApp.js).
		...under("intel.facts", [...FACT_KINDS.filter((kind) => kind !== "location"), "located", "unlocated"]),
		...under("intel.effects", EFFECT_KINDS),
		// A computer's core commands (module/actions/core-commands.js, M45).
		...under("coreCommand.commands", [...Object.keys(CORE_COMMANDS), STOP_PROGRAM, SEIZE_DEVICE, "powerUp"]),
		...under("coreCommand.times", [...new Set(Object.values(CORE_COMMANDS).map((command) => command.time))]),
		...under("coreCommand.use", ROUND_GRANTS),
		...under("intel.note", Object.keys(INTEL_NOTES)),
		// The tracker's stages and calls to action (module/rules/conflict-view.js), and the Strategy cards.
		...under("conflict.stages", STAGES),
		...under("conflict.cta", CONFLICT_CTAS),
		...under("strategy.sides", ["general", "predator", "prey"]),
		...under("strategy.summary", ["general", "predator", "prey", "skill", "requires", "free", "time", "publicity", "advantages", "any"]),
		// Game Control tools (M8).
		...Object.keys(CAMPAIGN_QUALITIES).flatMap((key) => under(`campaign.qualities.${key}`, ["name", "text"])),
		...under("campaign.genres", Object.keys(GENRES)),
		...under("campaign.genreText", Object.keys(GENRES)),
		...under("disposition.grades", DISPOSITION_ORDER),
		...under("disposition", ["errorRange", "threatRange"]),
		...under("crossroads", CROSSROADS_ORDER),
		...under("mission.standing", ["burned", "targeted"]),
		...under("mission.objectiveTypes", OBJECTIVE_TYPES),
		...under("mission.gearRestrictions", Object.keys(GEAR_RESTRICTIONS)),
		...under("mission.deviceGroups", Object.keys(SECURITY_DEVICES)),
		...under("mission.devices", Object.values(SECURITY_DEVICES).flatMap((devices) => Object.keys(devices))),
		...under("mission.exposure", Object.keys(EXPOSURE)),
		...Object.entries(EXPOSURE).flatMap(([group, { infractions }]) => under(`mission.infractions.${group}`, Object.keys(infractions))),
		...under("mission.accomplishment", Object.keys(ACCOMPLISHMENT)),
		...under("mission.parts", MISSION_PARTS),
		...under("mission.warnings", MISSION_WARNINGS),
		// Mission tools for the GC (M32): events, Nature's Fury and security devices.
		...under("events.names", EVENT_KEYS),
		...under("events.hints", EVENT_KEYS),
		...under("events.triggerText", EVENT_KEYS.filter((key) => GC_EVENTS[key].triggers)),
		...under("events.hazards", HAZARD_KINDS),
		...under("events.controls", ["applyFury", "worsen", "expose", "placeDevice", "reveal"]),
		...under("events.fury", FURY_KINDS.map((kind) => `${kind}.name`)),
		...FURY_KINDS.flatMap((kind) => NATURES_FURY[kind].flatMap((entry) => under(`events.fury.${kind}.${entry.key}`, ["name", "text"]))),
		...under("security.tags", ["detect", "disable", "open", "save", "awareness", "reflex", "attack", "damage", "shots"]),
		...under("security.status", ["armed", "triggered", "disabled", "open", "broken"]),
		...under("security.trips", ["auto", "opposed", "save"]),
		...under("security.controls", ["trip", "spring", "open", "damage", "watch", "disable", "rearm", "show", "remove"]),
		...under("exposureFlags.status", ["charged", "half", "dismissed"]),
		...under("mission.became", ["burned", "targeted"]),
		// Organizations (M9).
		...under("organization.tabs", OrganizationSheetTabs),
		...under("organization.classicTabs", ClassicOrganizationSheetTabs),
		...under("organization.ratings", RATINGS),
		...under("organization.goals", Object.keys(GOALS)),
		...under("organization.activities", Object.values(GOALS).map((goal) => goal.activity)),
		...under("organization.turningPoints", Object.keys(TURNING_POINTS)),
		...under("organization.facets", IMAGE_FACETS),
		...under("organization.levels", Object.keys(IMAGE_LEVELS)),
		...under("organization.sites", Object.keys(SITES)),
		...under("organization.siteRequests", Object.keys(SITES)),
		...under("organization.pools", ["none", ...AGENCY_POOLS.map((pool) => pool.key)]),
		...under("organization.warnings", ORGANIZATION_WARNINGS),
		...under("organization", MEMBERSHIP_LINES),
		// Subplots, contacts and Interests (module/sheets/dossier-context.js, module/actions/contacts.js).
		...under("subplot.kinds", Object.keys(SUBPLOT_KINDS)),
		...under("subplot.hints", Object.keys(SUBPLOT_KINDS)),
		...under("contacts.sources", CONTACT_SOURCES),
		...under("contacts.circles", ["none", ...Object.keys(CONTACT_CIRCLES)]),
		...under("contacts.kinds", ["unchosen", ...PERSON_KINDS]),
		...under("contacts.availability", ["available", "scene", "mission"]),
		...under("contacts.unavailable", ["scene", "mission"]),
		...under("interests.uses", ["boost", "shared"]),
		// The character builder (module/apps/AgentBuilder.js).
		...CREATION_STEPS.flatMap((step) => under(`builder.steps.${step}`, ["title", "hint"])),
		...under("builder.status", ["done", "confirm", "blocked"]),
		...under("builder.startingLevels", STARTING_LEVELS),
		// Level mode (module/apps/AgentBuilder.js).
		...LEVEL_STEPS.flatMap((step) => under(`builder.levelSteps.${step}`, ["title", "hint"])),
		...under("builder.levelRefusals", LEVEL_REFUSALS),
		// canGainLevel's reasons, and the tier's entry rules (p29, p67).
		...under("builder.entry", ["careerLevel", "classLevel", "notFirst", "tooEarly"]),
		...under("settings.startingLevel", ["name", "hint"]),
		...under("builder.ageCategories", AGE_CATEGORIES.map((category) => category.key)),
		...under("builder.randomAge", Object.keys(RANDOM_AGE)),
		...under("builder.rollHeight", Object.keys(HEIGHT_WEIGHT)),
		// The catalog browser (module/apps/CatalogBrowser.js).
		...under("catalog.sources", CATALOG_SOURCES.map((source) => source.key)),
		...under("catalog.upgradeKinds", UPGRADE_KINDS),
		// The targeting readout's warnings (module/actions/targeting.js).
		...under("targeting.flags", TARGET_FLAGS),
		// Social checks, morale and Rally (module/actions/social.js, module/actions/morale.js).
		...under("social.request.actions", Object.keys(REQUEST.action)),
		...under("social.request.durations", Object.keys(REQUEST.duration)),
		...Object.entries(DECEPTION).flatMap(([part, rows]) => [`spycraft.social.deception.${part}`, ...under(`social.deception.${part}Rows`, Object.keys(rows))]),
		...under("social.tiers", SOCIAL_TIERS),
		...under("social.paces", ["quick", "slow"]),
		...under("social.shifted", ["scene", "mission", "good"]),
		...under("social.bars", ["scene", "mission", "slander"]),
		...under("social.reasons", [...new Set(Object.values(SOCIAL_CHECKS)), "recruit"]),
		...under("social.barred", [...new Set(Object.values(SOCIAL_CHECKS))]),
		...under("checks", [...new Set(Object.values(SOCIAL_CHECKS))]),
		...under("social.options", socialOutcomes.flatMap((effect) => effect.options.map((option) => option.key))),
		...under("social.notes", socialOutcomes.flatMap((effect) => [...effect.notes, ...effect.options.flatMap((option) => (option.note ? [option.note] : []))])),
		...under("morale.triggers", Object.keys(MORALE_TRIGGERS)),
		...under("morale.recent", ["none", "success", ...MORALE_ORDER]),
		...under("morale.effects", MORALE_ORDER),
		...under("morale.steady", ["success", "threat", "criticalSuccess"]),
		...under("social.time", ["fullActions", "minutes", "fullActionsUnit", "minutesUnit"]),
		// M34: Chapter 2's tables, hiding, money and inventions.
		...Object.entries(DC_TABLES).flatMap(([name, table]) => [
			`spycraft.dcTables.${name}.title`,
			...table.groups.flatMap((group) => [
				`spycraft.dcTables.${name}.groups.${group.key}.label`,
				// The quarry's Size reads Table 5.13's names.
				...(group.key === "size" ? group.rows.map((row) => `spycraft.sizes.${row.key}`)
					: group.rows.map((row) => `spycraft.dcTables.${name}.groups.${group.key}.rows.${row.key}`)),
				...group.rows.filter((row) => row.note).map((row) => `spycraft.dcTables.${name}.notes.${row.key}`),
				...group.rows.filter((row) => row.time).map((row) => `spycraft.dcTables.${name}.times.${row.key}`)
			])
		]),
		...[CHARACTER_DETECTION, ITEM_DETECTION].flatMap((table) => table.groups.flatMap((group) => [
			`spycraft.detection.groups.${group.key}`,
			...under(`detection.rows.${group.key}`, group.rows.map((row) => row.key))
		])),
		...under("detection.looks", Object.keys(OBSERVER_CHECKS)),
		...under("detection.auto", ["detect", "escape"]),
		...under("detection.tiers", ["threat", "criticalSuccess", "error", "criticalFailure"]),
		...under("blackMarket.tiers", ["threat", "criticalSuccess", "error", "criticalFailure"]),
		...["reason", "price", "deal", "ledger", "done"].flatMap((part) => under(`haggle.${part}`, ["buyer", "seller"])),
		...under("gambling.games", Object.keys(GAMES)),
		...under("gambling.plays", Object.keys(PLAYS)),
		...["spent", "widenHint", "reason"].flatMap((part) => under(`gambling.${part}`, ["bluff", "cheat"])),
		...under("gambling.streak", ["threat", "error"]),
		...Object.entries(LINGERING_GROUPS).filter(([, group]) => group.scope === "area")
			.flatMap(([name]) => under(`lingering.areas.${name}`, ["label", "hint", "line"])),
		...under("lingering.confirm", Object.values(LINGERING_BARS).map((bar) => bar.confirm).filter(Boolean)),
		...under("encounter.locations", Object.keys(ENCOUNTER_DISTANCES)),
		...under("invention.materials", Object.keys(STRUCTURE_MATERIALS)),
		...under("invention.offerTitles", ["engineering", "genetics", "pharmacology"]),
		...under("invention.offers", ["structure", "roll", "new.disease", "new.poison", "known.disease", "known.poison"]),
		...under("invention.titles", ["structure", "disease", "poison"]),
		...under("invention.knownTitles", ["disease", "poison"]),
		...under("invention.unnamed", ["structure", "disease", "poison"]),
		...under("invention.types", ["none", "attribute", "lethal", "condition"]),
		...under("invention.permanence", Object.keys(PERMANENCE)),
		...under("invention.durations", Object.keys(CONDITION_DURATIONS)),
		...under("invention.phases", ["primary", "secondary"]),
		...under("invention.done", ["structure", "contagion", "known"]),
		...under("invention.refused", ["kind", "grade", "effects", "effect", "tooMany", "slowOnly", "noSquares", "material"]),
		...under("conditions", Object.keys(CONTAGION_CONDITIONS)),
		// M39: building items, and codes.
		...under("building.offers", ["build", "fabrication", "programming", "superScience", "roll"]),
		...under("building.hints", ["build", "fabrication", "programming", "superScience"]),
		...under("building.refused", ["check", "noItem", "noMechanisms", "noComplexity", "tooMany"]),
		...under("building.unitOne", ["round", "minute", "hour", "day", "week", "month", "year"]),
		...under("investment", ["line", "linePerChallenge", "free", "freePerChallenge"]),
		...under("code.offers", ["code", "crack", "roll"]),
		...under("code.ended", ["low", "criticalFailure", "most", "closed"]),
		...under("time", ["round", "minute", "hour", "day", "week", "month", "year"]),
		...under("possessions.kinds", POSSESSION_KINDS),
		...under("possessions.rolls", [...new Set(Object.values(POSSESSION_ROWS).flat().flatMap((row) => Object.keys(row.rolls ?? {})))]),
		// M48: talking across lines.
		...under("talk.time", ["monologue", "monologueHalved", ...COMMUNICATION_TIMES]),
		...under("talk.garble", ["humorous", "insulting"]),
		...["gettingBy", "garbled"].flatMap((part) => under(`talk.languages.${part}`, ["scene", "mission"])),
		...under("talk.communication", ["conveyed", "lost"]),
		...under("talk.linguistics.refused", ["known", "tried", "unnamed"]),
		...under("talk.linguistics.speaks", ["scene", "mission", "forever"]),
		...under("talk.linguistics.garbled", ["scene", "mission"]),
		"spycraft.talk.linguistics.unfamiliar",
		...["lasts", "onlookersHint"].flatMap((part) => under(`talk.sports.${part}`, ["threat", "error"])),
		...under("talk.mediation", ["sideOne", "sideTwo"]),
		...under("talk.mediation.notes", [...new Set(["success", "error", "criticalFailure"].flatMap((tier) => mediationResult(tier, 15).notes))]),
		...under("talk.mediation.barred", ["scene", "mission"]),
		...under("talk.innuendo.sent", ["yes", "no"]),
		...under("talk.innuendo.readings", ["understood", "noticed", "missed"]),
		...under("talk.innuendo.keeps", ["threat", "criticalSuccess"]),
		...under("dcTables.communication.groups.region.rows", REGIONS),
		// M128: briefings.
		...under("briefing.styles", BRIEFING_STYLES),
		...under("briefing.classifications", CLASSIFICATIONS),
		...under("briefing.stamps", STAMPS),
		...under("briefing.memo", ["from", "to", "subject"]),
		...under("settings.briefingMotion", ["auto", "full", "reduced", "off"]),
		// The mission globe's readout (module/rules/locator.js statusKey).
		...under("locator.status", ["uplink", "acquiring", "region", "enhancing", "tracking", "locked"]),
		// M153: the turn panel (module/rules/turn-panel.js, module/actions/turn.js).
		...under("turnPanel.bands", MOVE_BANDS),
		...under("turnPanel.bars", ["noActions", "immobile", "crawl", "noRun", "attacksOnly", "attacksTrapped", "noAttacks", "barredActions"]),
		...under("turnPanel.reminders", ["mustPress", "splitCheck", "taunted", "readied", "aiming", "aimLost", "refreshing", "bleeding", "burning", "holdingBreath"]),
		...["undo", "undone"].flatMap((part) => under(`turnPanel.${part}`, ["press", "delay"])),
		...under("turnPanel.undoRefused", ["none", "moved", "acted"]),
		...under("turnPanel.folds", TURN_FOLDS),
		...under("turnPanel.actions", Object.keys(PANEL_STANCES)),
		...["turnPanel", "attackStarred", "endTurn", "attackUnarmed", "attackSecondary", "press", "reload"].flatMap((key) => under(`keybindings.${key}`, ["name", "hint"])),
		...["turnPanelOpens", "turnPanelSound"].flatMap((key) => under(`settings.${key}`, ["name", "hint"])),
		// M154: running a crowd (module/rules/crowd.js, module/actions/crowd.js).
		...under("squad.health", HEALTH_WORDS),
		...under("squad.results", ["hit", "miss", "open", "gone"]),
		...under("squad.surprisePicks", ["opponents", "agents"]),
		...under("settings.npcHealth", ["name", "hint", ...NPC_HEALTH_MODES]),
		...under("settings.passOverUnable", ["name", "hint"]),
		// M156: the bookends and the dials (module/rules/dials.js, module/actions/dials.js, module/rules/bookends.js).
		...under("bookends.levels", DIAL_LEVELS),
		...under("bookends.noteLevels", NOTE_LEVELS),
		...["budgetDial", "movementDial", "offTurnMovesFree", "npcCantActDial", "flatFootedDial", "actionNotes", "roundHeadline"].flatMap((key) => under(`bookends.settings.${key}`, ["name", "hint"])),
		...under("bookends.headline", ["round", "fell", "reeling"]),
		...under("bookends.veiled", ["beat", "met", "short", "critical", "turned", "strafeHit", "strafeMiss"]),
		// F-135: what moved a card's ranges (module/rules/check-feats.js ruleRangeNotes).
		...under("check.rangeNotes", ["threat", "error", "cap", "noCap", "naturalFloor"]),
		// F-144: a halved damage in words (module/rules/formula-words.js damageFormulaWords).
		...under("attack.damageWords", ["halfUp", "halfDown", "partUp", "partDown"]),
		// M155: conditions at a glance (module/rules/condition-tips.js, module/actions/condition-tips.js).
		...under("conditionTips.lines", TIP_LINE_KEYS),
		...under("conditionTips.ends", ["round", "scene", "fight"]),
		...under("conditionTips.numbers", ["line", "defense", "initiative", "unarmed", "melee", "ranged", "conditions"]),
		...under("conditionTips", ["noNumbers", "implies", "page", "roundsShort", "roundsFor", "roundsUnit", "forRoundsHint", "miscTip", "atRoll"])
	];

	// Quoted keys that name a group of keys, such as a tab label prefix.
	const prefixes = new Set([
		"spycraft.agent.classicTabs", "spycraft.agent.fileTabs", "spycraft.npc.fileTabs", "spycraft.npc.classicTabs", "spycraft.vehicle.classicTabs", "spycraft.damageTypes", "spycraft.npc.terrains", "spycraft.npc.seekTargets",
		"spycraft.npc.naturalAttacks", "spycraft.conflict.types", "spycraft.conflict.room", "spycraft.conflict.approaches",
		"spycraft.conflict.access", "spycraft.conflict.posting", "spycraft.conflict.force", "spycraft.conflict.risk", "spycraft.conflict.radius", "spycraft.conflict.authority",
		"spycraft.conflict.notoriety", "spycraft.conflict.chaseClasses", "spycraft.conflict.modes", "spycraft.conflict.pursuits", "spycraft.organization.tabs", "spycraft.organization.classicTabs",
		"spycraft.organization.goals", "spycraft.organization.turningPoints", "spycraft.organization.sites", "spycraft.conflict.cta",
		"spycraft.social.request.actions", "spycraft.social.request.durations", "spycraft.rest.healed", "spycraft.gadgets.healed",
		"spycraft.dcTables.communication.groups.message.rows", "spycraft.dcTables.communication.groups.region.rows",
		"spycraft.dcTables.linguistics.groups.commonality.rows",
		// Where describeRule names a condition's values and a formula's parts (module/sheets/grant-labels.js).
		"spycraft.gearKinds", "spycraft.gearCategories", "spycraft.featTrees", "spycraft.featRules.formula", "spycraft.skills",
		"spycraft.attributes", "spycraft.checks", "spycraft.conflict.roles", "spycraft.saves", "spycraft.featRules.when"
	]);

	it.each([...new Set([...quoted, ...built])].filter((key) => !prefixes.has(key)))("%s exists", (key) => {
		expect(typeof lookup(key)).toBe("string");
	});

	it.each([...prefixes])("%s is a group of keys", (key) => {
		expect(typeof lookup(key)).toBe("object");
	});

	it("names each key once in its object, since a later copy silently replaces an earlier one", () => {
		const stack = [];
		const twice = [];
		readFileSync(join(root, "languages/en.json"), "utf8").split("\n").forEach((line, index) => {
			const key = /^\s*"((?:[^"\\]|\\.)*)"\s*:/.exec(line);
			const seen = stack.at(-1);
			if (key && seen) {
				if (seen.has(key[1])) twice.push(`${key[1]} (lines ${seen.get(key[1])} and ${index + 1})`);
				else seen.set(key[1], index + 1);
			}
			for (const char of line.replace(/"(?:[^"\\]|\\.)*"/g, "")) {
				if (char === "{") stack.push(new Map());
				if (char === "}") stack.pop();
			}
		});
		expect(twice).toEqual([]);
	});

	it("names every save's consequence, so a save card never shows a raw key (F-089)", () => {
		const types = new Set();
		for (const file of scripts) {
			const text = readFileSync(file, "utf8");
			for (const [, type] of text.matchAll(/registerSaveConsequence\("(\w+)"/g)) types.add(type);
			for (const [, type] of text.matchAll(/consequence:\s*(?:\(\w*\)\s*=>\s*\(\s*)?\{\s*type:\s*"(\w+)"/g)) types.add(type);
		}
		types.add("cheapShot");
		expect(types.size).toBeGreaterThan(25);
		expect([...types].filter((type) => typeof lookup(`spycraft.save.consequences.${type}`) !== "string")).toEqual([]);
	});

	it("passes a value for every placeholder a template's string has", () => {
		for (const file of templates) {
			for (const [, key] of readFileSync(file, "utf8").matchAll(/\{\{localize ["'](spycraft\.[\w.]+)["']\s*\}\}/g)) {
				expect(lookup(key), `${relative(root, file)}: ${key}`).not.toMatch(/\{\w+\}/);
			}
		}
	});

	it("names every document type", () => {
		for (const [documentName, types] of Object.entries(systemManifest.documentTypes)) {
			for (const type of Object.keys(types)) {
				expect(lang.TYPES[documentName]?.[type], `${documentName}.${type}`).toBeTypeOf("string");
			}
		}
	});
});

/*
 * The Classic sheets' controls reach the keyboard and a screen reader (C3 of docs/plans/ui-style-audit.md): the agent
 * sheet and its Gear Picks, and the NPC, organization and vehicle worksheets. The agent and NPC files and Game Control
 * are left out (the files take the same rules below), and so are the Modern vehicle sheet and the Modern organization
 * sheet's header, which no Classic sheet draws.
 */
const MODERN_ONLY = new Set(["actor/vehicle-sheet.hbs", "actor/organization/header.hbs"]);
const CLASSIC_TEMPLATES = [
	...templates.filter((file) => {
		const path = relative(join(root, "templates"), file).replaceAll("\\", "/");
		return path.startsWith("actor/") && !/^actor\/(agent\/modern|npc\/modern|gm-toolkit)\//.test(path) && !MODERN_ONLY.has(path);
	}),
	join(root, "templates/apps/gear-picks.hbs")
];

/** Every opening tag in a template, with its line, its name, its attributes and what it holds up to its closing tag. */
function openingTags(source) {
	return [...source.matchAll(/<([a-z][\w-]*)\b((?:[^>{]|\{\{[^}]*\}\})*)>/g)].map((match) => {
		const [whole, tag, attrs] = match;
		const end = source.indexOf(`</${tag}>`, match.index + whole.length);
		return {
			tag, attrs,
			line: source.slice(0, match.index).split("\n").length,
			inner: end < 0 ? "" : source.slice(match.index + whole.length, end)
		};
	});
}

/**
 * Whether a tag's attributes hold one by this name (a regex source), after a blank or after a Handlebars expression's
 * close, as in `{{#if editable}}data-action="editImage"`.
 */
const hasAttr = (attrs, name) => new RegExp(String.raw`(?:\s|\}\})${name}=`).test(attrs);

/** Whether a control's contents are only icons: no words, no expression that prints any, nothing but `<i>` and blanks. */
const iconOnly = (inner) => !inner.replace(/<i\b[^>]*><\/i>/g, "").replace(/\{\{[#/!^][^}]*\}\}|\{\{else\}\}/g, "").trim();

/** Every control (anything with a `data-action`) in some templates, each with where it is. */
const controlsIn = (files) => files.flatMap((file) => openingTags(readFileSync(file, "utf8"))
	.filter(({ attrs }) => hasAttr(attrs, "data-action"))
	.map((control) => ({ ...control, where: `${relative(root, file)}:${control.line}` })));

/**
 * The agent file's templates (docs/plans/m148-m154-agent-file.md) that its milestones have rewritten, which take the
 * Classic sheets' keyboard and target rules too: every one but the focuses, which keep the Classic Back's markup (the
 * Wealth tab joined them when design A rewrote it). A new template is in unless it's named here. The NPC file's templates
 * (actor/npc/modern/, M203) take the same rules.
 */
const AGENT_FILE_RESTYLED_ONLY = new Set(["focuses.hbs"]);
const AGENT_FILE_TEMPLATES = templates.filter((file) => {
	const path = relative(join(root, "templates"), file).replaceAll("\\", "/");
	return path.startsWith("actor/npc/modern/") || (path.startsWith("actor/agent/modern/") && !AGENT_FILE_RESTYLED_ONLY.has(path.slice("actor/agent/modern/".length)));
});

/*
 * The same keyboard rules on both: the Classic sheets may also act from a link with an href, or a tab on the rail; the
 * agent file has neither.
 */
describe.each([
	{ name: "Agent file", files: AGENT_FILE_TEMPLATES, links: false, roles: "button", least: { files: 10, controls: 5 } },
	{ name: "Classic", files: CLASSIC_TEMPLATES, links: true, roles: "tab|button", least: { files: 60, controls: 150 } }
])("$name controls", ({ files, links, roles, least }) => {
	const controls = controlsIn(files);

	it("finds the controls", () => {
		expect(files.length).toBeGreaterThan(least.files);
		expect(controls.length).toBeGreaterThan(least.controls);
	});

	it("puts every action on a button, a keyboard widget (the portrait, a tab) or, on the Classic sheets, a link", () => {
		const bare = controls.filter(({ tag, attrs }) => {
			if (/^(button|input|select|textarea)$/.test(tag)) return false;
			if (links && tag === "a" && hasAttr(attrs, "href")) return false;
			// A tab on the rail, or the portrait core's editImage needs as an img: a role, and a Tab stop.
			return !(new RegExp(`role="(${roles})"`).test(attrs) && hasAttr(attrs, "tabindex"));
		});
		expect(bare.map(({ where, tag }) => `${where} <${tag}>`)).toEqual([]);
	});

	it("gives a button type=\"button\", so it can't submit the sheet's form", () => {
		const untyped = controls.filter(({ tag, attrs }) => tag === "button" && !(hasAttr(attrs, "type") && /type="button"/.test(attrs)));
		expect(untyped.map(({ where }) => where)).toEqual([]);
	});

	it("names every control drawn as an icon alone", () => {
		const unnamed = controls.filter(({ tag, attrs, inner }) => {
			if (hasAttr(attrs, "aria-label(?:ledby)?")) return false;
			return tag === "img" || (/^(a|button)$/.test(tag) && iconOnly(inner));
		});
		expect(unnamed.map(({ where }) => where)).toEqual([]);
	});
});

// The NPC and agent sheets' actions are buttons in the sheet; the title bar's menu keeps only core's and modules'
// entries (M189, M190).
describe("Actor sheet menus (M189, M190, M192)", () => {
	it("adds nothing to the NPC, agent or vehicle sheets' title-bar menu", () => {
		for (const name of ["NpcSheet.js", "ModernNpcSheet.js", "ClassicNpcSheet.js", "AgentSheet.js", "ModernAgentSheet.js", "ClassicAgentSheet.js", "VehicleSheet.js", "ClassicVehicleSheet.js"]) {
			const source = readFileSync(join(root, "module/sheets", name), "utf8");
			const message = `${name}: the NPC, agent and vehicle sheets add nothing to the title bar's menu; put it in the sheet`;
			expect(source, message).not.toMatch(/controls\s*:/);
			expect(source, message).not.toMatch(/_getHeaderControls/);
			expect(source, message).not.toMatch(/DICE_CONTROLS/);
		}
	});
});

describe("Item sheets (M194)", () => {
	it("opens an item to read from its name, and to edit only from a pencil", () => {
		const wrong = walk(join(root, "templates/actor"), ".hbs").flatMap((file) => openingTags(readFileSync(file, "utf8"))
			.filter(({ attrs }) => /data-action="(editItem|openItem|openFeat)"/.test(attrs) && !/spycraft-edit-only/.test(attrs))
			.map(({ line }) => `${relative(root, file)}:${line}`));
		expect(wrong, "a name's button is data-action=\"viewItem\"; editItem is the pencil's (spycraft-edit-only)").toEqual([]);
	});

	it("has fields to read only for what changes in play or is chosen on an agent", () => {
		const allowed = new Set([
			"system.quantity", "system.stockpiles", "system.ammoChoice", "system.shots", "system.reloads", "system.under", "system.carried", "system.worn",
			"system.standalone", "system.optics", "system.choice", "system.pick", "system.dodging", "system.unavailable", "system.progress",
			"system.completed", "system.failed", "tiePicks.{{index}}", "system.grants.{{index}}.choice", "{{name}}",
			"abilityPicks.{{../index}}.{{slot}}", "crossPicks.{{../crossIndex}}.{{slot}}", "optionPicks.{{../../index}}.{{../optionKey}}.{{slot}}",
			"ownPicks.{{../index}}.{{slot}}", "system.picks.{{slot}}.option", "system.picks.{{slot}}.pick"
		]);
		// With the parts it shares with the form.
		const names = ["read", "parts"].flatMap((folder) => walk(join(root, "templates/item", folder), ".hbs")).flatMap((file) =>
			[...readFileSync(file, "utf8").matchAll(/<(?:input|select|textarea|multi-checkbox|prose-mirror)[^>]*? name="([^"]*)"/g)].map((match) => match[1]));
		expect(names.length).toBeGreaterThan(10);
		expect(names.filter((name) => !allowed.has(name))).toEqual([]);
	});
});

describe("The turn panel and the targeting readout (M197)", () => {
	const source = (path) => readFileSync(join(root, "templates", path), "utf8");

	it("leaves the attack dialog's actions and the modifiers the system files out of the panel", () => {
		const panel = source("apps/fluid-initiative.hbs");
		for (const gone of ["data-action=\"attackAction\"", "data-action=\"event\"", "data-fold=\"attacks\""]) expect(panel).not.toContain(gone);
		expect(panel.match(/data-action="standOffAsk"/g)).toHaveLength(1);
	});

	it("greys a special attack without disabling it, so its reason can be read", () => {
		const [button] = source("hud/target-readout.hbs").match(/<button[^>]*data-target-action[\s\S]*?<\/button>/);
		expect(button).toContain("aria-disabled");
		expect(button).toContain("data-tooltip");
		expect(button).not.toMatch(/(?<!aria-)disabled\b/);
	});
});

describe("The attack dialog's trade-offs (F-115)", () => {
	it("hides their set when the action and trick leave none to show", () => {
		const source = readFileSync(join(root, "templates/dialogs/attack.hbs"), "utf8");
		const [set] = source.match(/<fieldset[^>]*>\s*<legend>\{\{localize "spycraft\.featRules\.tradeoffs"\}\}/);
		expect(set).toContain("data-toggled");
	});
});

describe("The turn panel's Move and stance (M193)", () => {
	it("draws its buttons three to a row, without icons", () => {
		const source = readFileSync(join(root, "templates/apps/fluid-initiative.hbs"), "utf8");
		const [, fold] = source.match(/\{\{#\*inline "foldMove"\}\}([\s\S]*?)\{\{\/inline\}\}/);
		expect(fold.match(/spycraft-fluid__buttons--thirds/g)).toHaveLength(2);
		expect(fold).not.toContain("<i ");
	});
});

describe("Agent file folds", () => {
	it("puts nothing pressable in a summary", () => {
		const pressable = AGENT_FILE_TEMPLATES.flatMap((file) => openingTags(readFileSync(file, "utf8"))
			.filter(({ tag, inner }) => tag === "summary" && /<(button|a|input|select)\b|data-action=/.test(inner))
			.map(({ line }) => `${relative(root, file)}:${line}`));
		expect(pressable).toEqual([]);
	});
});

/*
 * A hover hint sits on its title's words, not on a whole row, a field's label with its box, or a panel (CLAUDE.md,
 * "Layout"), so it shows over the words alone. The layout batch measures what it draws (layout-audit.js, `hint`); this
 * catches the markup in every template. A box that's its own title (a pill, a tag, a chip, a board's cell) may carry one.
 */
describe("Hover hints", () => {
	const OWN_TITLE = /class="[^"]*spycraft-(pill|tag|chip)\b/;
	const BOARD = new Set(["apps/conflict/board.hbs"]);
	const found = templates.flatMap((file) => {
		const path = relative(join(root, "templates"), file).replaceAll("\\", "/");
		return openingTags(readFileSync(file, "utf8"))
			.filter(({ attrs }) => hasAttr(attrs, "data-tooltip(?:-html)?"))
			.map((tag) => ({ ...tag, path, where: `${path}:${tag.line} <${tag.tag}>` }));
	});

	it("finds the hints", () => expect(found.length).toBeGreaterThan(300));

	it("puts none on a table row, a panel or a fold's whole line", () => {
		const wide = found.filter(({ tag }) => /^(tr|section|details|summary|fieldset|form|ul|ol|table|tbody)$/.test(tag));
		expect(wide.map(({ where }) => where)).toEqual([]);
	});

	it("puts none on a list's row, unless the entry is a pill, tag or chip", () => {
		const rows = found.filter(({ tag, attrs, path }) => tag === "li" && !OWN_TITLE.test(attrs) && !BOARD.has(path));
		expect(rows.map(({ where }) => where)).toEqual([]);
	});

	it("puts none on a label holding words and a field or tick: the hint goes on the words", () => {
		const labels = found.filter(({ tag, inner }) => {
			if (tag !== "label" || !/<(input|select|textarea|multi-select)\b/.test(inner)) return false;
			// A tick with only an icon beside it (Worn, Carried) has no words to take the hint.
			const words = inner.replace(/<[^>]*>/g, "").replace(/\{\{[#/!^>][^}]*\}\}|\{\{else\}\}/g, "").trim();
			return Boolean(words);
		});
		expect(labels.map(({ where }) => where)).toEqual([]);
	});
});
