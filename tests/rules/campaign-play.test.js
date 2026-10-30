/**
 * The campaign qualities that used to be reminders (p408–410), the ledger's
 * XP distributions (p442) and the disposition rules for player characters,
 * villains and Triumphs (p99, p460), with made-up numbers.
 */
import { describe, expect, it } from "vitest";
import { deriveAgent } from "../../module/rules/agent.js";
import {
	CAMPAIGN_QUALITIES,
	NO_CAMPAIGN,
	bottomlessClip,
	cakewalkError,
	cakewalkLimit,
	campaignCheck,
	campaignEffects,
	campaignHit,
	catchPhrase,
	complexChallenges,
	cqbRange,
	featFitsChoice,
	featPurchase,
	historicalCaliber,
	leadAdvantage,
	levelsLeft,
	modularTrade,
	moveDc,
	natureBonus,
	paranoidModifier,
	rangeBand,
	rangedDefenseBonus,
	revivalCost,
	stockpileShots
} from "../../module/rules/campaign-qualities.js";
import { allowedActions, cardOutcome, changeCard } from "../../module/rules/check-card.js";
import { checkTime } from "../../module/rules/checks.js";
import {
	endSceneDisposition,
	newMissionDisposition,
	personalDispositionCheck,
	shiftPersonal,
	triumphShift
} from "../../module/rules/disposition.js";
import { bigBudgetPicks, deriveLoadout } from "../../module/rules/gear.js";
import { distributedXp, missionXp, xpShares } from "../../module/rules/mission.js";

const effects = (...keys) => campaignEffects(keys);

describe("every quality applies itself", () => {
	it("marks all 60 as applied", () => {
		for (const [key, quality] of Object.entries(CAMPAIGN_QUALITIES)) expect(quality.applied, key).toBe(true);
	});
});

describe("combat qualities (p408–410)", () => {
	it("gives black and white's +2 only against the other nature", () => {
		expect(natureBonus(effects("blackAndWhite"), "good", "evil")).toBe(2);
		expect(natureBonus(effects("blackAndWhite"), "good", "good")).toBe(0);
		expect(natureBonus(effects("blackAndWhite"), "good", "")).toBe(0);
		expect(natureBonus(NO_CAMPAIGN, "good", "evil")).toBe(0);
	});

	it("moves CQB Range's edge and reads the band", () => {
		expect(cqbRange(NO_CAMPAIGN)).toBe(30);
		expect(cqbRange(effects("gunmen"))).toBe(60);
		expect(cqbRange(effects("gladiators"))).toBe(20);
		expect(rangeBand(5, { reach: 5 })).toBe("melee");
		expect(rangeBand(25, { reach: 5 })).toBe("cqb");
		expect(rangeBand(45, { reach: 5, cqb: 60 })).toBe("cqb");
		expect(rangeBand(45, { reach: 5 })).toBe("long");
		expect(rangeBand(null, { reach: 5 })).toBeNull();
	});

	it("counts gladiators' feats against ranged attacks", () => {
		const trees = ["meleeCombat", "unarmedCombat", "rangedCombat", "meleeCombat"];
		expect(rangedDefenseBonus(effects("gladiators"), trees)).toBe(3);
		expect(rangedDefenseBonus(NO_CAMPAIGN, trees)).toBe(0);
		expect(effects("gladiators").noStandOffJoin).toBe(true);
	});

	it("spares weapons with a stockpile of 5 shots or more under bottomless clip", () => {
		expect(stockpileShots({ shots: 20, reloads: 8, type: "magazine" })).toBe(180);
		expect(stockpileShots({ shots: 1, reloads: 3, type: "supply" })).toBe(4);
		expect(bottomlessClip(effects("bottomlessClip"), { shots: 20, reloads: 8, type: "magazine" })).toBe(true);
		expect(bottomlessClip(effects("bottomlessClip"), { shots: 1, reloads: 3, type: "supply" })).toBe(false);
		expect(bottomlessClip(NO_CAMPAIGN, { shots: 20, reloads: 8, type: "magazine" })).toBe(false);
	});

	it("works out a catch phrase's bonus and rounds", () => {
		expect(catchPhrase(2, 5)).toEqual({ bonus: 4, rounds: 3 });
		expect(catchPhrase(-1, 1)).toEqual({ bonus: 1, rounds: 1 });
	});

	it("lets blockbuster resist a halved hit and wire fu halve falls", () => {
		const blast = { amounts: [12], types: ["explosive"], half: true };
		expect(campaignHit(effects("blockbuster"), blast, { player: true })).toBeNull();
		expect(campaignHit(effects("blockbuster"), blast, { special: true })).toBe(blast);
		const fall = { amounts: [9, 5], types: ["falling"] };
		expect(campaignHit(effects("wireFu"), fall, { special: true }).amounts).toEqual([4, 2]);
		expect(campaignHit(effects("wireFu"), fall, {})).toBe(fall);
		expect(effects("blockbuster").interruptedBlasts).toBe(false);
	});
});

describe("check qualities (p408–410)", () => {
	it("gives paranoid's surprise bonus and persuasion penalty", () => {
		const paranoid = effects("paranoid");
		expect(paranoidModifier(paranoid, { skill: "sneak", check: "hide", surprise: true, player: true })).toBe(4);
		expect(paranoidModifier(paranoid, { skill: "sneak", check: "hide", surprise: true, player: false })).toBe(0);
		expect(paranoidModifier(paranoid, { skill: "impress", check: "persuasion" })).toBe(-4);
		expect(paranoidModifier(NO_CAMPAIGN, { skill: "impress", check: "persuasion" })).toBe(0);
	});

	it("cuts a cakewalk pick's error range and time", () => {
		expect(cakewalkError(3)).toBe(1);
		expect(cakewalkError(2)).toBe(1);
		expect(cakewalkError(1)).toBe(1);
		expect(cakewalkLimit(effects("cakewalk"), 3)).toBe(3);
		expect(cakewalkLimit(NO_CAMPAIGN, 3)).toBe(0);
		const scores = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
		expect(campaignCheck(effects("cakewalk"), { skill: "notice", attribute: "wis", scores, picked: true })).toMatchObject({ cakewalk: true, take10Time: 1 });
		expect(campaignCheck(effects("comedyOfErrors"), { skill: "notice", attribute: "wis", scores })).toMatchObject({ cakewalk: false, take10Time: 4 });
	});

	it("works out a check's time", () => {
		expect(checkTime({ count: 1, unit: "minute" }, { take: 10, take10Time: 4 })).toEqual({ count: 4, unit: "minute", multiplier: 4 });
		// A cut is worked out in rounds (module/rules/check-time.js), a Priority's rounded up (p460).
		expect(checkTime({ count: 3, unit: "hour" }, { priority: 1 / 4 })).toEqual({ count: 45, unit: "minute", multiplier: 0.25 });
		expect(checkTime({ count: 1, unit: "minute" }, { priority: 1 / 4 })).toEqual({ count: 3, unit: "full", multiplier: 0.25 });
		expect(checkTime({ count: null, unit: "varies" }, { take: 20 })).toEqual({ count: null, unit: "varies", multiplier: 20 });
		expect(checkTime(undefined)).toBeNull();
	});

	it("moves a DC set on the card as the dialog's", () => {
		expect(moveDc(20, { change: -5, minimum: 10 })).toBe(15);
		expect(moveDc(12, { change: -5, minimum: 10 })).toBe(10);
		expect(moveDc(20, { change: 5, minimum: null })).toBe(25);
		expect(moveDc(20, null)).toBe(20);
		expect(moveDc(null, { change: 5 })).toBeNull();
	});

	it("changes Complex Tasks and Lead Advantages", () => {
		expect(complexChallenges(effects("speedFrame"), 1)).toBe(1);
		expect(complexChallenges(effects("thriller"), 10)).toBe(11);
		expect(leadAdvantage(effects("speedFrame"), 1)).toBe(2);
		expect(leadAdvantage(effects("thriller"), 1)).toBe(0);
	});
});

describe("the check card", () => {
	const card = (state = {}) => ({
		natural: 20, bonus: 5, cap: null, threat: 19, error: 1, dc: 15, take: 0, mode: "active",
		boostable: true, threatCost: 1, boosts: [], threatDice: 0, errorDice: 0, ...state
	});
	const user = { isGM: false, ownsRoller: true, hasOpponent: false, seesCard: true };

	it("makes bloodbath's threat a critical unless the attacker pays", () => {
		const state = card({ attack: { action: "standardAttack" }, autoCritical: true });
		expect(cardOutcome(state)).toMatchObject({ critical: true, criticalDice: 1, autoCritical: true, canDecline: true });
		expect(allowedActions(cardOutcome(state), user, state)).toContain("declineCritical");
		const declined = changeCard(state, { type: "declineCritical" });
		expect(cardOutcome(declined)).toMatchObject({ critical: false, autoCritical: false, canActivateThreat: true });
		expect(changeCard(declined, { type: "declineCritical" })).toBeNull();
		// No threat, or a miss, brings nothing.
		expect(cardOutcome(card({ natural: 12, attack: {}, autoCritical: true })).autoCritical).toBe(false);
		expect(cardOutcome(card({ dc: 40, attack: {}, autoCritical: true })).autoCritical).toBe(false);
	});

	it("applies the campaign's DC shift to a DC the GC sets, after the Image", () => {
		const state = card({ dcShift: { change: 5, minimum: null }, imageDc: 2 });
		expect(changeCard(state, { type: "dc", dc: 20 })).toMatchObject({ dc: 27, dcTyped: 20 });
		expect(changeCard(card({ dcShift: { change: -5, minimum: 10 } }), { type: "dc", dc: 12 }).dc).toBe(10);
		expect(changeCard(state, { type: "dc", dc: null }).dc).toBeNull();
	});

	it("uses a catch phrase once, on a threat", () => {
		const state = card({ catchPhrase: { bonus: 4, rounds: 2 } });
		expect(allowedActions(cardOutcome(state), user, state)).toContain("catchPhrase");
		const used = changeCard(state, { type: "catchPhrase" });
		expect(used.catchPhrase.used).toBe(true);
		expect(allowedActions(cardOutcome(used), user, used)).not.toContain("catchPhrase");
		expect(changeCard(card({ natural: 10, catchPhrase: { bonus: 4, rounds: 2 } }), { type: "catchPhrase" })).toBeNull();
	});

	it("makes a bribe's target honorable for the GM", () => {
		const state = card({ natural: 10, honorable: { dice: 2 } });
		expect(allowedActions(cardOutcome(state), { ...user, isGM: true }, state)).toContain("honorable");
		expect(changeCard(state, { type: "honorable" })).toMatchObject({ dc: 30, error: 3, honorable: { applied: true } });
	});

	it("offers the GM a Triumph's and a check's disposition shifts", () => {
		const gm = { ...user, isGM: true };
		const triumph = card({ natural: 20, bonus: 60, target: { uuid: "x", name: "X" } });
		expect(allowedActions(cardOutcome(triumph), gm, triumph)).toEqual(expect.arrayContaining(["shiftDisposition", "triumphDispositions"]));
		expect(changeCard(triumph, { type: "triumphDispositions" }).triumphShared).toBe(true);
	});
});

describe("disposition for player characters and villains (p99, p460)", () => {
	it("steps a standing up and down, cancelling by degrees", () => {
		expect(shiftPersonal(0, 1)).toBe(1);
		expect(shiftPersonal(2, 1)).toBe(2);
		expect(shiftPersonal(2, -3)).toBe(1);
		expect(shiftPersonal(-2, -1)).toBe(-2);
	});

	it("gives ±2, then ±4 with a range change, to Intimacy and Fondness checks", () => {
		expect(personalDispositionCheck("impress", "persuasion", 1)).toMatchObject({ modifier: 2, threat: 0, time: 0.5 });
		expect(personalDispositionCheck("impress", "persuasion", 2)).toMatchObject({ modifier: 4, threat: 1, time: 0.25 });
		expect(personalDispositionCheck("bluff", "deception", -2)).toMatchObject({ modifier: -4, error: 1, time: 4 });
		expect(personalDispositionCheck("bluff", "deception", 0)).toBeNull();
		expect(personalDispositionCheck("notice", "awareness", 2)).toBeNull();
	});

	it("moves Triumph witnesses by kind", () => {
		expect(triumphShift({ special: false, villain: false })).toEqual({ kind: "grades", steps: 2 });
		expect(triumphShift({ special: false, villain: true })).toEqual({ kind: "personal", steps: 1 });
		expect(triumphShift({ special: true, villain: false })).toEqual({ kind: "grades", steps: 1 });
		expect(triumphShift({ special: true, villain: false, shiftedThisSession: true })).toBeNull();
		expect(triumphShift({ special: true, villain: true })).toBeNull();
	});

	it("undoes a mission-long shift when the next mission starts", () => {
		expect(newMissionDisposition({ grade: "friendly", start: "neutral", temporary: 2 })).toMatchObject({ grade: "neutral", start: "", temporary: 0 });
		expect(newMissionDisposition({ grade: "aloof", start: "neutral" })).toMatchObject({ grade: "aloof", start: "" });
		expect(newMissionDisposition({ grade: "friendly", start: "neutral", scene: 1, temporary: 1 })).toMatchObject({ grade: "neutral", scene: 0, temporary: 0 });
	});

	it("undoes a scene-long shift, such as an interrogation's Charm, as the scene ends (p382)", () => {
		expect(endSceneDisposition({ grade: "friendly", start: "neutral", scene: 1 })).toMatchObject({ grade: "intrigued", start: "neutral", scene: 0 });
		expect(endSceneDisposition({ grade: "friendly", start: "neutral", temporary: 1 })).toMatchObject({ grade: "friendly", temporary: 1 });
	});
});

describe("the ledger's XP distributions (p442)", () => {
	const npcs = [{ xp: 100 }, { xp: 50, done: true }];
	const objectives = [{ grade: 2, done: true }, { grade: 4 }];
	const xp = missionXp({ npcs, objectives, dramaticScenes: 1 });

	it("splits the reward in proportion unless the GC sets a share", () => {
		expect(xpShares(100, [{ xp: 1 }, { xp: 1 }, { xp: 1 }])).toEqual([34, 33, 33]);
		expect(xpShares(100, [{ xp: 1, share: 70 }, { xp: 1 }, { xp: 3 }])).toEqual([70, 8, 22]);
		expect(xpShares(10, [{ xp: 0 }, { xp: 0 }])).toEqual([5, 5]);
	});

	it("pays what's been beaten or met", () => {
		expect(distributedXp(xp, { distribution: "lump", npcs, objectives }).earned).toBe(xp.total);
		const split = distributedXp(xp, { distribution: "split", npcs, objectives });
		expect(split.shares.npcs.reduce((a, b) => a + b, 0) + split.shares.objectives.reduce((a, b) => a + b, 0)).toBe(xp.total);
		expect(split.earned).toBe(split.shares.npcs[1] + split.shares.objectives[0]);
		const defeated = distributedXp(xp, { distribution: "defeated", npcs, objectives });
		expect(defeated.earned).toBe(50 + 50 + xp.complicationTotal + xp.bundle);
	});
});

describe("agent qualities (p408–410)", () => {
	const operator = {
		name: "Operator", tier: "base", vitalityDie: 10, skillPoints: 6, proficiencies: 2, classSkills: [],
		table: Array.from({ length: 20 }, () => ({ bab: 1, fortitude: 1, reflex: 1, will: 1, defense: 1, initiative: 1, wealth: 1, gear: "", abilities: "" }))
	};
	const agent = (level, campaign, extra = {}) => deriveAgent({
		attributes: Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map((key) => [key, { base: 10, bonus: 0 }])),
		advancement: Array.from({ length: level }, () => ({ class: "operator", vitality: 5, attribute: "" })),
		classes: { operator },
		grants: [],
		skills: {},
		wealth: { lifestyle: 1, possessions: 1, spendingCash: 1 },
		interestsTaken: 0,
		xp: 0,
		campaign,
		...extra
	});
	const keys = (derived) => derived.warnings.map((warning) => warning.key);

	it("trades feats for attribute points under modular", () => {
		expect(modularTrade(effects("modular"), 2)).toEqual({ feats: 2, points: -4 });
		expect(modularTrade(NO_CAMPAIGN, 2)).toEqual({ feats: 0, points: 0 });
		const base = agent(1, effects("modular"));
		expect(agent(1, effects("modular"), { modularFeats: 1 }).allowances.feats.allowed).toBe(base.allowances.feats.allowed + 1);
		expect(agent(1, effects("modular"), { modularFeats: 1 }).pointBuy.remaining).toBe(base.pointBuy.remaining - 2);
	});

	it("prices feat purchase and counts the feats bought", () => {
		expect(featPurchase(effects("featPurchase"), { xp: 20000, careerLevel: 5, levelXp: 10000 })).toEqual({ cost: 5000, allowed: true });
		expect(featPurchase(effects("featPurchase"), { xp: 12000, careerLevel: 5, levelXp: 10000 }).allowed).toBe(false);
		expect(featPurchase(NO_CAMPAIGN, { xp: 99999, careerLevel: 5, levelXp: 0 }).allowed).toBe(false);
		expect(agent(3, NO_CAMPAIGN, { purchasedFeats: 2 }).allowances.feats.allowed).toBe(agent(3).allowances.feats.allowed + 2);
	});

	it("holds levels between missions to 1, or 2 under fast growth", () => {
		expect(levelsLeft(NO_CAMPAIGN, 3, 3)).toBe(1);
		expect(levelsLeft(effects("fastGrowth"), 4, 3)).toBe(1);
		expect(levelsLeft(NO_CAMPAIGN, 4, 3)).toBe(0);
		expect(levelsLeft(NO_CAMPAIGN, 4, null)).toBe(Infinity);
		expect(keys(agent(5, NO_CAMPAIGN, { missionLevel: 3 }))).toContain("spycraft.warnings.levelsBetweenMissions");
		expect(keys(agent(5, effects("fastGrowth"), { missionLevel: 3 }))).not.toContain("spycraft.warnings.levelsBetweenMissions");
	});

	it("drops Crossroads Titles under routine", () => {
		const routine = agent(1, effects("routine"), { crossroads: "hardened" });
		expect(routine.actionDice.count).toBe(agent(1).actionDice.count);
		expect(keys(routine)).toContain("spycraft.warnings.noCrossroads");
	});

	it("opens feat trees to limited choices", () => {
		expect(featFitsChoice(NO_CAMPAIGN, "chase", "style")).toBe(false);
		expect(featFitsChoice(effects("theCircuit"), "chase", "style")).toBe(true);
		expect(featFitsChoice(NO_CAMPAIGN, "chase", "")).toBe(true);
		const feats = [{ id: "a", name: "A", tree: "chase", requirements: [], waived: false, choiceTree: "style" }];
		expect(keys(agent(1, NO_CAMPAIGN, { feats }))).toContain("spycraft.warnings.featOutsideTree");
		expect(keys(agent(1, effects("theCircuit"), { feats }))).not.toContain("spycraft.warnings.featOutsideTree");
	});

	it("warns about too many cakewalk picks", () => {
		expect(keys(agent(1, effects("cakewalk"), { cakewalkChecks: 1 }))).toContain("spycraft.warnings.cakewalkOver");
	});

	it("prices revolving door and raises anachronistic gear", () => {
		expect(revivalCost(effects("revolvingDoor"), "reputation")).toBe(200);
		expect(revivalCost(campaignEffects(["revolvingDoor", "historical"], { year: 1935 }), "netWorth")).toBe(600000);
		expect(revivalCost(NO_CAMPAIGN, "reputation")).toBeNull();
		const historical = campaignEffects(["historical"], { year: 1960 });
		expect(historicalCaliber(historical, 2, 1985)).toBe(3);
		expect(historicalCaliber(historical, 5, 1985)).toBe(5);
		expect(historicalCaliber(historical, 2, 1950)).toBe(2);
		expect(historicalCaliber(NO_CAMPAIGN, 2, 1985)).toBe(2);
	});
});

describe("big budget and shoe string past the Calibers (p408, p410)", () => {
	const stored = { reserve: { picks: {}, items: 0, bonusPicks: 0, bonusItems: 0 }, teamPick: "", upgradeTrades: {}, commonItems: 0, missionItems: 0 };
	const item = (overrides) => ({ id: overrides.name, type: "gear", caliber: 1, category: "T", source: "mission", weight: 0, quantity: 1, carried: true, ...overrides });
	const base = { stored, classPicks: { T: 2 }, strength: 10, wisdom: 10, wisMod: 0, chaMod: 0, allegiance: "faction", missionCaliber: 5, possessions: 1 };
	const inventory = [item({ name: "a", caliber: 5 }), item({ name: "b", caliber: 5 }), item({ name: "c" }), item({ name: "d" })];

	it("gives each pick past Caliber V a Caliber I item too", () => {
		expect(bigBudgetPicks(4, 2)).toBe(2);
		expect(bigBudgetPicks(3, 0)).toBe(2);
		expect(deriveLoadout({ ...base, inventory, pickCaliber: 6 }).picks.over).toBe(false);
		expect(deriveLoadout({ ...base, inventory, pickCaliber: 5 }).picks.over).toBe(true);
	});

	it("loses the picks below Caliber I", () => {
		const lost = deriveLoadout({ ...base, missionCaliber: 1, inventory: [item({ name: "c" })], pickCaliber: 0 });
		expect(lost.picks.total.allowed).toBe(0);
		expect(lost.warnings.map((warning) => warning.key)).toContain("spycraft.warnings.picksLost");
	});
});
