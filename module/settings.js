import { CALIBERS } from "./config.js";
import { MAX_THREAT_LEVEL, THREAT_LEVEL_ADJUSTMENT } from "./rules/action-dice.js";
import { MAX_LEVEL } from "./rules/core-tables.js";
import { setInventedContagions } from "./rules/contagions.js";
import { INITIATIVE_MODES } from "./rules/initiative.js";
import { keyedQueue } from "./queries.js";
import { SYSTEM_ID } from "./system-id.js";
import { STORE_DEFAULTS, getStored, isStoreKey, registerStoreHooks, setStored } from "./world-store.js";

/**
 * World settings. All but the last the GC changes from Game Control's Action dice and
 * Mission pages rather than the settings menu.
 */
export const SETTINGS = Object.freeze({
	gcActionDice: "gcActionDice",
	// The GC's dice held apart from the pool, {entries} as an agent's `extra` (Fortunate's d4 for the scene, p191; F-131).
	gcHeldDice: "gcHeldDice",
	missionCaliber: "missionCaliber",
	// How the Caliber moved this mission: {mission, peak, roseScene} (module/actions/caliber.js). Gear picked at the
	// highest Caliber stays when it falls (p223), and a scene it rose in ends with a gear swap (p224).
	caliberChanges: "caliberChanges",
	// The GC's move of the team's default Threat Level, −2 to +2 (Table 7.5, p425), from Game Control's banner.
	threatAdjustment: "threatAdjustment",
	// A fixed Threat Level for tests and macros, which the adjustment's controls clear; 0 means none.
	threatLevel: "threatLevel",
	dramaticScene: "dramaticScene",
	// Fluid Initiative, or the static variant (p327).
	initiativeMode: "initiativeMode",
	// The Career Level new agents start at: 1, 0 for initial training, or higher if the GC chooses (p29).
	startingLevel: "startingLevel",
	// Dramatic Conflicts by id (module/actions/conflict.js), kept by the active GM.
	conflicts: "conflicts",
	// Strategies picked but not yet revealed: the GM's record of every side's, a player's of their own. It's per client, so no player can read another's.
	conflictPicks: "conflictPicks",
	// Which view the builder's Feats step opens on, "list" or "tree" (M164), remembered per player.
	featView: "featView",
	// Whether the skill check dialog's Advanced fold opens, as the player last left it (M184).
	checkAdvancedOpen: "checkAdvancedOpen",
	// The attack dialog's own (M185): its fold holds the attack's options, not a check's.
	attackAdvancedOpen: "attackAdvancedOpen",
	// Whether the roll dialogs' modifier guide opens, as the player last left it (M187); every roll dialog shares it.
	modifierGuideOpen: "modifierGuideOpen",
	// Where this reader last dragged the tutorial's coach (M213): {left, bottom} from the screen's edges; empty until then.
	coachPlace: "coachPlace",
	// The tutorial run under way (M214, module/rules/tutorial-run.js TutorialRun); empty when there's none.
	tutorialRun: "tutorialRun",
	// Whether a conflict outside combat reveals and resolves by itself (M160), and whether its nudges make a sound.
	conflictAutoAdvance: "conflictAutoAdvance",
	conflictSound: "conflictSound",
	// The new-conflict dialog's memory, by type: the sides' labels and the setup it asked for (M161).
	conflictLastStart: "conflictLastStart",
	// What sides learned and what outlasts a conflict: {log, effects} (module/actions/intel.js), kept by the GC.
	intel: "intel",
	// The season's campaign qualities and the historical year (module/actions/campaign.js).
	campaign: "campaign",
	// The mission ledger: objectives, complications, NPCs and rewards (module/apps/MissionLedger.js).
	mission: "mission",
	// Missions already rewarded, newest last.
	missionLog: "missionLog",
	// The team's review, if it's under one: {dice, streak, mission} (p406, module/actions/events.js).
	review: "review",
	// Counts sessions started, for what's allowed once a session (catch phrase, a Triumph's shift; p99, p408).
	session: "session",
	// Count missions and scenes started, for feats and abilities used so many times each (module/rules/feat-uses.js).
	missionCount: "missionCount",
	sceneCount: "sceneCount",
	// Where the book text the importer read was saved (module/importer/).
	bookText: "bookText",
	// Where the text read from each Bag Full of Guns supplement was saved, by book key (module/rules/books.js).
	bookTexts: "bookTexts",
	// Where the record sheet's logo the importer drew was saved, for the agent sheet's header (module/importer/).
	recordLogo: "recordLogo",
	// The named pictures the importer saved, by BOOK_ART key (module/importer/book-art.js), apart from the text so a
	// picture never fetches the whole file.
	bookArt: "bookArt",
	// Where the world's copy of the rulebook PDF is, for the GM Toolkit's reader (module/rulebook/).
	rulebookPdf: "rulebookPdf",
	// Where the world's copies of the supplements' PDFs are, by book key (module/rulebook/store.js).
	bookPdfs: "bookPdfs",
	// Set once the world has been given the Import Book macro (module/importer/macro.js).
	bookMacroSeeded: "bookMacroSeeded",
	// Set once the world has been given Game Control macro (module/actions/toolkit-macro.js).
	toolkitMacroSeeded: "toolkitMacroSeeded",
	// Set once the world has been given the Request a Roll macro (module/actions/toolkit-macro.js).
	requestMacroSeeded: "requestMacroSeeded",
	// Set once the world has been given the players' New Agent macro (module/apps/new-agent-macro.js).
	newAgentMacroSeeded: "newAgentMacroSeeded",
	// The GC's campaign setup, {done, organization, campaign} (module/actions/campaign-setup.js).
	campaignSetup: "campaignSetup",
	// The classes and feats the GC leaves out, {classes, trees, feats} (module/actions/campaign-bans.js).
	campaignBans: "campaignBans",
	// What players see of an NPC's health: none, a word or bars (module/actions/crowd.js, which registers it).
	npcHealth: "npcHealth",
	// The test macros the world has been given, by key (module/test-macros.js).
	testMacrosSeeded: "testMacrosSeeded",
	// Set once the world's agents have had their tokens linked (module/actions/link-agents.js).
	agentsLinked: "agentsLinked",
	// Set once the world's agents' tokens have been given sight and Friendly (module/actions/link-agents.js).
	agentsSighted: "agentsSighted",
	// Version 1's record of the weapon animations added to Automated Animations' menus: its number. Read once to build
	// animationEntries below (module/rules/animation-preset.js installedPreset).
	animationPreset: "animationPreset",
	// What the system has put in Automated Animations' menus since version 2: {version, labels} (module/actions/animations.js).
	animationEntries: "animationEntries",
	// Whether weapons animate as the attack is made or as its damage is rolled (module/actions/animations.js).
	animateOn: "animateOn",
	// Whether a blast shakes this user's screen and a flash/bang flashes on it (module/actions/effects.js, M157).
	effectsMotion: "effectsMotion",
	// Whether fire, smoke and gas on the map show a looping effect while they last (module/actions/effects.js, M157).
	lingeringEffects: "lingeringEffects",
	// Whether an activated critical hit or error marks the token on the map (module/actions/attack-marks.js, M158).
	effectMarks: "effectMarks",
	// Whether a stunned or burning token shows it on the map while it lasts (module/actions/table-effects.js, M162).
	conditionEffects: "conditionEffects",
	// Set once the GCs have been whispered the welcome card naming the recommended modules (module/chat/welcome-card.js).
	welcomePosted: "welcomePosted",
	// What the agents have invented (Tables 2.40–2.41, module/actions/inventions.js): {contagions: {key: record}}.
	inventions: "inventions",
	// The codes made with Science (Mathematics) checks (module/actions/codes.js): {id: record}.
	codes: "codes",
	// The optional Linguistics rule: languages tracked apart from cultures, and gained with Linguistics checks (p126).
	linguistics: "linguistics",
	// The optional Long-Term Gear rule, for Freelance agents (p224, module/rules/long-term-gear.js).
	longTermGear: "longTermGear",
	// Whether a Dramatic Conflict's rounds move the game clock on when no combat runs alongside (p367–389; M123).
	conflictAdvancesTime: "conflictAdvancesTime",
	// The GC's smaller Net Worth scale (p442; M125): 1, 100 or 1000, dividing every Net Worth reward, cost and penalty.
	netWorthScale: "netWorthScale",
	// Whether NPCs count their shots and reloads (p447; M125), on by default.
	npcAmmo: "npcAmmo",
	// The team's Wanted manhunt this mission (p406; M125): {active, escapes, attackedPolice, custody}, kept by the GC.
	wanted: "wanted",
	// What GC events' triggers read later (p405–406; M125): {blasts: [{scene, mission, damage}], escapes: [{scene, mission, name}],
	// prizes: [{scene, mission, name, caliber, price}]} (M137).
	eventLog: "eventLog",
	// The Intel Phase's shared board (module/actions/intel-phase.js): {mission, transmissions, ready}, kept by the GC.
	intelPhaseBoard: "intelPhaseBoard",
	// The GC's Intel files (module/actions/briefing.js): {files: {pageUuid: {shown, sent: [...]}}}, kept across missions.
	intelFiles: "intelFiles",
	// Per client: whether briefings make their sounds, how much they move, and the transmissions this browser has seen.
	briefingSound: "briefingSound",
	briefingMotion: "briefingMotion",
	briefingsSeen: "briefingsSeen",
	// Per client: receipts for briefings this browser played while no GC was logged in, to send when one is.
	briefingReceiptsPending: "briefingReceiptsPending"
});

/** Hook fired on every client when the Intel Phase board changes: briefings sent, agents ready (module/actions/intel-phase.js). */
export const INTEL_PHASE_HOOK = `${SYSTEM_ID}.intelPhase`;

/** Hook fired on every client when the GC's Intel files change: a briefing sent, marked shown, or opened by a player. */
export const INTEL_FILES_HOOK = `${SYSTEM_ID}.intelFiles`;

/** Hook fired on every client when a tutorial run starts, moves on or is cleared up (module/actions/tutorial.js). */
export const TUTORIAL_RUN_HOOK = `${SYSTEM_ID}.tutorialRun`;

/** How much a briefing moves: "auto" follows the browser's reduced-motion choice, "off" shows it finished. */
export const BRIEFING_MOTIONS = Object.freeze(["auto", "full", "reduced", "off"]);

/** Hook fired when the conflicts or their linked cards change (module/actions/conflict.js). */
export const CONFLICT_HOOK = `${SYSTEM_ID}.conflicts`;

/** Hook fired when the intel log, the lasting effects or what's known of an organization change (module/actions/intel.js). */
export const INTEL_HOOK = `${SYSTEM_ID}.intel`;

/** Hook fired when the campaign qualities in play change, the season's or the mission's. */
export const CAMPAIGN_HOOK = `${SYSTEM_ID}.campaign`;

/** Hook fired when the mission ledger changes. */
export const MISSION_HOOK = `${SYSTEM_ID}.mission`;

/** Hook fired on every client when the world's book text or record logo changes (module/importer/). */
export const BOOK_TEXT_HOOK = `${SYSTEM_ID}.bookText`;

/** Hook fired on every client when the world's copy of the rulebook changes (module/rulebook/). */
export const RULEBOOK_HOOK = `${SYSTEM_ID}.rulebook`;

/** Hook fired on every client when a session, mission or scene ends, so what lasted it runs out (module/actions/feat-rules.js epochs). */
export const PERIOD_HOOK = `${SYSTEM_ID}.period`;

/** Put the map's lasting effects right, as a setting they follow changes. */
const refreshTable = () => import("./actions/table-effects.js").then(({ refreshTableEffects }) => refreshTableEffects());

/** Called during init. */
export function registerSettings() {
	const { BooleanField, NumberField } = foundry.data.fields;
	const whole = (options) => new NumberField({ required: true, nullable: false, integer: true, ...options });
	const types = {
		[SETTINGS.gcActionDice]: whole({ min: 0, initial: 0 }),
		[SETTINGS.missionCaliber]: whole({ min: Math.min(...CALIBERS), max: Math.max(...CALIBERS), initial: Math.min(...CALIBERS) }),
		[SETTINGS.threatAdjustment]: whole({ min: -THREAT_LEVEL_ADJUSTMENT, max: THREAT_LEVEL_ADJUSTMENT, initial: 0 }),
		[SETTINGS.threatLevel]: whole({ min: 0, max: MAX_THREAT_LEVEL, initial: 0 }),
		[SETTINGS.dramaticScene]: new BooleanField({ initial: false })
	};
	for (const [key, type] of Object.entries(types)) {
		// All of them show on Game Control's Action dice and Mission pages, which redraw on this hook.
		// Agents check their mission gear against the Caliber, so it has a hook of its own too.
		const onChange = () => {
			Hooks.callAll(`${SYSTEM_ID}.gcActionDice`);
			if (key === SETTINGS.missionCaliber) Hooks.callAll(`${SYSTEM_ID}.missionCaliber`);
		};
		game.settings.register(SYSTEM_ID, key, { scope: "world", config: false, type, onChange });
	}
	game.settings.register(SYSTEM_ID, SETTINGS.initiativeMode, {
		name: "spycraft.settings.initiativeMode.name",
		hint: "spycraft.settings.initiativeMode.hint",
		scope: "world",
		config: true,
		type: new foundry.data.fields.StringField({
			required: true,
			initial: INITIATIVE_MODES[0],
			choices: Object.fromEntries(INITIATIVE_MODES.map((mode) => [mode, `spycraft.settings.initiativeMode.${mode}`]))
		}),
		onChange: () => ui.combat?.render()
	});
	// The builder makes Level 0 or 1 (p29); a game started higher reaches its level one level at a time in level mode.
	game.settings.register(SYSTEM_ID, SETTINGS.startingLevel, {
		name: "spycraft.settings.startingLevel.name",
		hint: "spycraft.settings.startingLevel.hint",
		scope: "world",
		config: true,
		type: whole({ min: 0, max: MAX_LEVEL, initial: 1 })
	});
	// Conflicts, intel, the mission ledger and log, codes and inventions live in the world store (module/world-store.js),
	// which sends only what changed. Their settings stay registered so a world from before can move what they held.
	for (const [key, value] of Object.entries(STORE_DEFAULTS)) {
		game.settings.register(SYSTEM_ID, key, { scope: "world", config: false, type: Array.isArray(value) ? Array : Object, default: value });
	}
	registerStoreHooks({
		[SETTINGS.conflicts]: () => Hooks.callAll(CONFLICT_HOOK),
		[SETTINGS.intel]: () => Hooks.callAll(INTEL_HOOK),
		[SETTINGS.mission]: () => {
			Hooks.callAll(MISSION_HOOK);
			// The mission's own qualities are in play too.
			Hooks.callAll(CAMPAIGN_HOOK);
		},
		[SETTINGS.inventions]: (value) => setInventedContagions(value?.contagions),
		[SETTINGS.intelPhaseBoard]: () => Hooks.callAll(INTEL_PHASE_HOOK),
		[SETTINGS.intelFiles]: () => Hooks.callAll(INTEL_FILES_HOOK)
	});
	game.settings.register(SYSTEM_ID, SETTINGS.briefingSound, {
		name: "spycraft.settings.briefingSound.name",
		hint: "spycraft.settings.briefingSound.hint",
		scope: "client",
		config: true,
		type: new BooleanField({ initial: true })
	});
	game.settings.register(SYSTEM_ID, SETTINGS.briefingMotion, {
		name: "spycraft.settings.briefingMotion.name",
		hint: "spycraft.settings.briefingMotion.hint",
		scope: "client",
		config: true,
		type: new foundry.data.fields.StringField({
			required: true,
			initial: BRIEFING_MOTIONS[0],
			choices: Object.fromEntries(BRIEFING_MOTIONS.map((motion) => [motion, `spycraft.settings.briefingMotion.${motion}`]))
		})
	});
	game.settings.register(SYSTEM_ID, SETTINGS.briefingsSeen, { scope: "client", config: false, type: Array, default: [] });
	game.settings.register(SYSTEM_ID, SETTINGS.briefingReceiptsPending, { scope: "client", config: false, type: Array, default: [] });
	game.settings.register(SYSTEM_ID, SETTINGS.conflictPicks, { scope: "client", config: false, type: Object, default: {} });
	game.settings.register(SYSTEM_ID, SETTINGS.featView, { scope: "client", config: false, type: String, default: "list" });
	game.settings.register(SYSTEM_ID, SETTINGS.checkAdvancedOpen, { scope: "client", config: false, type: Boolean, default: false });
	game.settings.register(SYSTEM_ID, SETTINGS.attackAdvancedOpen, { scope: "client", config: false, type: Boolean, default: false });
	game.settings.register(SYSTEM_ID, SETTINGS.modifierGuideOpen, { scope: "client", config: false, type: Boolean, default: false });
	game.settings.register(SYSTEM_ID, SETTINGS.tutorialRun, {
		// Game Control's Mission page has the buttons to resume it and clear it up.
		scope: "world", config: false, type: Object, default: {}, onChange: () => Hooks.callAll(TUTORIAL_RUN_HOOK)
	});
	game.settings.register(SYSTEM_ID, SETTINGS.coachPlace, { scope: "client", config: false, type: Object, default: {} });
	game.settings.register(SYSTEM_ID, SETTINGS.conflictLastStart, { scope: "client", config: false, type: Object, default: {} });
	game.settings.register(SYSTEM_ID, SETTINGS.campaign, {
		scope: "world",
		config: false,
		type: Object,
		default: { qualities: [], year: null },
		onChange: () => Hooks.callAll(CAMPAIGN_HOOK)
	});

	// Written only with the mission's Caliber, just before it (module/actions/field-picks.js moveCaliber), so the
	// Caliber's hook covers both.
	game.settings.register(SYSTEM_ID, SETTINGS.caliberChanges, { scope: "world", config: false, type: Object, default: {} });

	// A review outlasts the mission, so it isn't in the ledger; the ledger shows it, and agents' picks read it.
	game.settings.register(SYSTEM_ID, SETTINGS.gcHeldDice, {
		scope: "world", config: false, type: Object, default: {}, onChange: () => Hooks.callAll(`${SYSTEM_ID}.gcActionDice`)
	});
	game.settings.register(SYSTEM_ID, SETTINGS.review, {
		scope: "world", config: false, type: Object, default: {}, onChange: () => Hooks.callAll(MISSION_HOOK)
	});
	for (const key of [SETTINGS.session, SETTINGS.missionCount, SETTINGS.sceneCount]) {
		game.settings.register(SYSTEM_ID, key, { scope: "world", config: false, type: Number, default: 1, onChange: () => Hooks.callAll(PERIOD_HOOK) });
	}
	game.settings.register(SYSTEM_ID, SETTINGS.bookText, {
		scope: "world",
		config: false,
		type: String,
		default: "",
		onChange: () => Hooks.callAll(BOOK_TEXT_HOOK)
	});
	game.settings.register(SYSTEM_ID, SETTINGS.bookTexts, {
		scope: "world",
		config: false,
		type: Object,
		default: {},
		onChange: () => Hooks.callAll(BOOK_TEXT_HOOK)
	});
	game.settings.register(SYSTEM_ID, SETTINGS.recordLogo, {
		scope: "world",
		config: false,
		type: String,
		default: "",
		// Imported with the text, and drawn by the agent sheets that show it.
		onChange: () => Hooks.callAll(BOOK_TEXT_HOOK)
	});
	game.settings.register(SYSTEM_ID, SETTINGS.bookArt, {
		scope: "world",
		config: false,
		type: Object,
		default: {},
		// Imported with the text, and drawn by the windows and cards that show them.
		onChange: () => Hooks.callAll(BOOK_TEXT_HOOK)
	});
	game.settings.register(SYSTEM_ID, SETTINGS.rulebookPdf, {
		scope: "world",
		config: false,
		type: String,
		default: "",
		onChange: () => Hooks.callAll(RULEBOOK_HOOK)
	});
	game.settings.register(SYSTEM_ID, SETTINGS.bookPdfs, {
		scope: "world",
		config: false,
		type: Object,
		default: {},
		onChange: () => Hooks.callAll(RULEBOOK_HOOK)
	});
	game.settings.register(SYSTEM_ID, SETTINGS.bookMacroSeeded, { scope: "world", config: false, type: Boolean, default: false });
	game.settings.register(SYSTEM_ID, SETTINGS.toolkitMacroSeeded, { scope: "world", config: false, type: Boolean, default: false });
	game.settings.register(SYSTEM_ID, SETTINGS.requestMacroSeeded, { scope: "world", config: false, type: Boolean, default: false });
	game.settings.register(SYSTEM_ID, SETTINGS.newAgentMacroSeeded, { scope: "world", config: false, type: Boolean, default: false });
	game.settings.register(SYSTEM_ID, SETTINGS.testMacrosSeeded, { scope: "world", config: false, type: Array, default: [] });
	game.settings.register(SYSTEM_ID, SETTINGS.agentsLinked, { scope: "world", config: false, type: Boolean, default: false });
	game.settings.register(SYSTEM_ID, SETTINGS.agentsSighted, { scope: "world", config: false, type: Boolean, default: false });
	game.settings.register(SYSTEM_ID, SETTINGS.animationPreset, { scope: "world", config: false, type: Number, default: 0 });
	game.settings.register(SYSTEM_ID, SETTINGS.animationEntries, { scope: "world", config: false, type: Object, default: {} });
	game.settings.register(SYSTEM_ID, SETTINGS.animateOn, {
		name: "spycraft.settings.animateOn.name",
		hint: "spycraft.settings.animateOn.hint",
		scope: "world",
		config: true,
		type: new foundry.data.fields.StringField({
			required: true,
			initial: "attack",
			choices: { attack: "spycraft.settings.animateOn.attack", damage: "spycraft.settings.animateOn.damage" }
		})
	});
	game.settings.register(SYSTEM_ID, SETTINGS.effectsMotion, {
		name: "spycraft.settings.effectsMotion.name",
		hint: "spycraft.settings.effectsMotion.hint",
		scope: "client",
		config: true,
		type: Boolean,
		default: true
	});
	game.settings.register(SYSTEM_ID, SETTINGS.lingeringEffects, {
		name: "spycraft.settings.lingeringEffects.name",
		hint: "spycraft.settings.lingeringEffects.hint",
		scope: "world",
		config: true,
		type: Boolean,
		default: true,
		// Turned off, what's showing goes too; turned on, what's on the map starts again: the hazards' and a wreck's smoke.
		onChange: () => Promise.all([
			import("./actions/effects.js").then(({ refreshLingering }) => refreshLingering()),
			refreshTable()
		])
	});
	game.settings.register(SYSTEM_ID, SETTINGS.effectMarks, {
		name: "spycraft.settings.effectMarks.name",
		hint: "spycraft.settings.effectMarks.hint",
		scope: "world",
		config: true,
		type: Boolean,
		default: true,
		// A set charge's blinking light is a mark too (M162).
		onChange: refreshTable
	});
	game.settings.register(SYSTEM_ID, SETTINGS.conditionEffects, {
		name: "spycraft.settings.conditionEffects.name",
		hint: "spycraft.settings.conditionEffects.hint",
		scope: "world",
		config: true,
		type: Boolean,
		default: true,
		onChange: refreshTable
	});
	game.settings.register(SYSTEM_ID, SETTINGS.welcomePosted, { scope: "world", config: false, type: Boolean, default: false });

	game.settings.register(SYSTEM_ID, SETTINGS.wanted, { scope: "world", config: false, type: Object, default: {} });
	game.settings.register(SYSTEM_ID, SETTINGS.eventLog, { scope: "world", config: false, type: Object, default: {} });

	game.settings.register(SYSTEM_ID, SETTINGS.npcAmmo, {
		name: "spycraft.settings.npcAmmo.name",
		hint: "spycraft.settings.npcAmmo.hint",
		scope: "world",
		config: true,
		type: new BooleanField({ initial: true })
	});

	game.settings.register(SYSTEM_ID, SETTINGS.netWorthScale, {
		name: "spycraft.settings.netWorthScale.name",
		hint: "spycraft.settings.netWorthScale.hint",
		scope: "world",
		config: true,
		type: Number,
		choices: {
			1: "spycraft.settings.netWorthScale.standard",
			// The divisors the book names (p223: 5, 10, 100 or 1,000; p442: 100 or 1,000).
			5: "spycraft.settings.netWorthScale.fifth",
			10: "spycraft.settings.netWorthScale.tenth",
			100: "spycraft.settings.netWorthScale.hundredth",
			1000: "spycraft.settings.netWorthScale.thousandth"
		},
		default: 1,
		onChange: () => Hooks.callAll(CAMPAIGN_HOOK)
	});

	game.settings.register(SYSTEM_ID, SETTINGS.conflictAdvancesTime, {
		name: "spycraft.settings.conflictAdvancesTime.name",
		hint: "spycraft.settings.conflictAdvancesTime.hint",
		scope: "world",
		config: true,
		type: new BooleanField({ initial: true })
	});

	// A conflict outside a combat reveals once both sides have picked and resolves once every roll is in, after a short
	// count the GC can stop (M160 item 2; the plan's Q6 default: on).
	game.settings.register(SYSTEM_ID, SETTINGS.conflictAutoAdvance, {
		name: "spycraft.settings.conflictAutoAdvance.name",
		hint: "spycraft.settings.conflictAutoAdvance.hint",
		scope: "world",
		config: true,
		type: new BooleanField({ initial: true })
	});
	// A sound when a conflict asks something of this player (M160 item 1).
	game.settings.register(SYSTEM_ID, SETTINGS.conflictSound, {
		name: "spycraft.settings.conflictSound.name",
		hint: "spycraft.settings.conflictSound.hint",
		scope: "client",
		config: true,
		type: new BooleanField({ initial: true })
	});

	game.settings.register(SYSTEM_ID, SETTINGS.longTermGear, {
		name: "spycraft.settings.longTermGear.name",
		hint: "spycraft.settings.longTermGear.hint",
		scope: "world",
		config: true,
		type: new BooleanField({ initial: false }),
		// Every agent's picks, Common Items and cash read it.
		onChange: () => {
			for (const actor of game.actors) {
				if (actor.type !== "agent") continue;
				actor.reset();
				actor.render();
			}
		}
	});
	game.settings.register(SYSTEM_ID, SETTINGS.linguistics, {
		name: "spycraft.settings.linguistics.name",
		hint: "spycraft.settings.linguistics.hint",
		scope: "world",
		config: true,
		type: new BooleanField({ initial: false }),
		// The sheets show the languages only under the rule.
		onChange: () => {
			for (const actor of game.actors) if (actor.sheet?.rendered) actor.sheet.render();
		}
	});
}

/**
 * @param {string} key One of SETTINGS.
 * @returns {*}
 */
export const getSetting = (key) => (isStoreKey(key) ? getStored(key) : game.settings.get(SYSTEM_ID, key));

/**
 * @template T
 * @param {string} key One of SETTINGS.
 * @param {T} fallback
 * @returns {T} The setting, or the fallback before settings are ready.
 */
export function safeSetting(key, fallback) {
	try {
		return getSetting(key) ?? fallback;
	} catch {
		return fallback;
	}
}

/**
 * @param {string} key One of SETTINGS.
 * @param {*} value
 * @param {object} [options] As for game.settings.set: `document: true` returns the Setting document.
 */
export const setSetting = (key, value, options) => (isStoreKey(key) ? setStored(key, value) : options
	? game.settings.set(SYSTEM_ID, key, value, options) : game.settings.set(SYSTEM_ID, key, value));

/** Read-modify-writes of a setting, one after another for each key (patchSetting). */
const settingPatches = keyedQueue();

/**
 * Change part of an object setting, after any change to the same setting already on its way: two changes in quick
 * succession (two fields of one form) would otherwise both read it before either was saved, and the second put the
 * first back. Only the read and the write go in the queue.
 * @template T
 * @param {string} key One of SETTINGS.
 * @param {(stored: T|undefined) => T|null|undefined} patch The value to store, from the one stored (undefined before
 *   settings are ready); null or undefined to leave it.
 * @returns {Promise<T|null>} The value stored, or null when it was left.
 */
export function patchSetting(key, patch) {
	return settingPatches(key, async () => {
		const next = patch(safeSetting(key, undefined));
		if (next === null || next === undefined) return null;
		await setSetting(key, next);
		return next;
	});
}
