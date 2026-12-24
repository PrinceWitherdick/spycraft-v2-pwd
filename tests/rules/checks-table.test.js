import { describe, expect, it } from "vitest";
import { ATTRIBUTES, SKILLS } from "../../module/config.js";
import {
	CHECK_MODES,
	CHECK_TAGS,
	CHECKS,
	checksFor,
	findCheck,
	improvisedAttributes,
	startingCheck,
	PJI_LEVELS,
	RETRY_PERIODS,
	RETRY_RULES,
	TIME_UNITS
} from "../../module/rules/checks-table.js";

const SKILL_KEYS = Object.keys(SKILLS);
const FIELDS = new Set([
	"key", "skill", "attributes", "modes", "time", "take10", "take20", "error", "errorFrom", "tags", "gear",
	"gearRequired", "gearBonus", "pji", "pjiFree", "cooperative", "cooperativeSize", "retry", "retryRules", "retryPeriod", "synergy",
	"synergyWhen", "synergyFocus", "complex", "focus", "optional", "criticalMinDice", "page"
]);
const label = check => `${check.skill}/${check.key}`;

describe("CHECK_TAGS (p103)", () => {
	it("lists the 17 skill tags once each", () => {
		expect(CHECK_TAGS).toHaveLength(17);
		expect(new Set(CHECK_TAGS).size).toBe(17);
	});
});

describe("CHECKS shape", () => {
	it("gives every skill at least one check", () => {
		for (const skill of SKILL_KEYS) expect(checksFor(skill).length, skill).toBeGreaterThan(0);
	});

	it("groups rows by skill in SKILLS order", () => {
		const order = CHECKS.map(check => SKILL_KEYS.indexOf(check.skill));
		expect(order).toEqual([...order].sort((a, b) => a - b));
	});

	it("never repeats a skill and key pair", () => {
		const pairs = CHECKS.map(label);
		expect(new Set(pairs).size).toBe(pairs.length);
	});

	it("uses only known fields and never stores undefined", () => {
		for (const check of CHECKS) {
			for (const [field, value] of Object.entries(check)) {
				expect(FIELDS.has(field), `${label(check)}.${field}`).toBe(true);
				expect(value, `${label(check)}.${field}`).not.toBeUndefined();
			}
		}
	});

	it("is frozen", () => {
		expect(Object.isFrozen(CHECKS)).toBe(true);
		expect(Object.isFrozen(CHECKS[0].tags)).toBe(true);
	});

	it("uses camelCase keys and PDF pages inside the chapter", () => {
		for (const check of CHECKS) {
			expect(check.key, label(check)).toMatch(/^[a-z][A-Za-z]*$/);
			expect(check.page, label(check)).toBeGreaterThanOrEqual(108);
			expect(check.page, label(check)).toBeLessThanOrEqual(171);
		}
	});
});

describe("CHECKS values", () => {
	it("keys each check to one or two of the skill's own attributes", () => {
		for (const check of CHECKS) {
			expect([1, 2], label(check)).toContain(check.attributes.length);
			for (const attribute of check.attributes) {
				expect(ATTRIBUTES, label(check)).toContain(attribute);
				expect(SKILLS[check.skill].attributes, label(check)).toContain(attribute);
			}
		}
	});

	it("uses known modes, time units and take 10/20 values", () => {
		for (const check of CHECKS) {
			expect(check.modes.length, label(check)).toBeGreaterThan(0);
			for (const mode of check.modes) expect(CHECK_MODES, label(check)).toContain(mode);
			expect(TIME_UNITS, label(check)).toContain(check.time.unit);
			if (check.time.unit === "varies") expect(check.time.count, label(check)).toBeNull();
			else expect(check.time.count, label(check)).toBeGreaterThan(0);
			expect([true, false, "gc"], label(check)).toContain(check.take10);
			expect([true, false, "gc"], label(check)).toContain(check.take20);
		}
	});

	it("sets the error range, or says where it comes from", () => {
		for (const check of CHECKS) {
			if (check.error === null) expect(check.errorFrom, label(check)).toMatch(/^[a-z][A-Za-z]*$/);
			else {
				expect(check.error, label(check)).toBeGreaterThanOrEqual(1);
				expect(check, label(check)).not.toHaveProperty("errorFrom");
			}
		}
	});

	it("uses known tags, with gear and investment only where tagged", () => {
		for (const check of CHECKS) {
			for (const tag of check.tags) expect(CHECK_TAGS, label(check)).toContain(tag);
			expect(new Set(check.tags).size, label(check)).toBe(check.tags.length);
			const gearTag = check.tags.includes("GER") || check.tags.includes("GRO");
			if (!gearTag) {
				expect(check, label(check)).not.toHaveProperty("gear");
				expect(check, label(check)).not.toHaveProperty("gearRequired");
			}
			if ("gearRequired" in check) {
				expect(check.tags, label(check)).toEqual(expect.arrayContaining(["GER", "GRO"]));
				expect(check, label(check)).not.toHaveProperty("gear");
			}
			expect(check.tags.includes("PJI"), label(check)).toBe("pji" in check);
			if ("pji" in check) expect(PJI_LEVELS, label(check)).toContain(check.pji);
		}
	});

	it("names the gear for every gear tag except Sports' per-sport kit", () => {
		for (const check of CHECKS) {
			const gearTag = check.tags.includes("GER") || check.tags.includes("GRO");
			if (gearTag && check.key !== "sports") {
				expect(("gear" in check) || ("gearRequired" in check), label(check)).toBe(true);
			}
		}
	});

	it("never lets a Concentration check take 10 or 20 (p103)", () => {
		for (const check of CHECKS.filter(c => c.tags.includes("CNC"))) {
			expect(check.take10, label(check)).toBe(false);
			expect(check.take20, label(check)).toBe(false);
		}
	});

	it("uses known cooperation and retry values", () => {
		for (const check of CHECKS) {
			const coop = check.cooperative;
			const coopOk = [true, false, "cha", "special"].includes(coop) || (Number.isInteger(coop) && coop > 0);
			expect(coopOk, label(check)).toBe(true);
			if ("cooperativeSize" in check) {
				expect(check.cooperativeSize, label(check)).toBe(true);
				expect(coop, label(check)).not.toBe(false);
			}
			expect([true, false, "gc", "special"], label(check)).toContain(check.retry);
			if ("retryRules" in check) {
				// Only `newEachTime` sits on a check with no retry: it's why the next one isn't a retry at all.
				if (check.retryRules.some((rule) => rule !== "newEachTime")) expect(check.retry, label(check)).not.toBe(false);
				expect(check.retryRules.length, label(check)).toBeGreaterThan(0);
				for (const rule of check.retryRules) expect(RETRY_RULES, label(check)).toContain(rule);
			}
			if ("retryPeriod" in check) {
				expect(RETRY_PERIODS, label(check)).toContain(check.retryPeriod);
				expect(check.retryRules, label(check)).toContain("errorGrows");
			}
		}
	});

	it("draws synergy only from skills, with conditions only on listed ones", () => {
		for (const check of CHECKS) {
			for (const skill of check.synergy) expect(SKILL_KEYS, label(check)).toContain(skill);
			expect(new Set(check.synergy).size, label(check)).toBe(check.synergy.length);
			for (const skill of Object.keys(check.synergyWhen ?? {})) {
				expect(check.synergy, label(check)).toContain(skill);
			}
			for (const [skill, focuses] of Object.entries(check.synergyFocus ?? {})) {
				expect(check.synergy, label(check)).toContain(skill);
				expect(SKILLS[skill].focus, label(check)).toBe(true);
				expect(focuses.length, label(check)).toBeGreaterThan(0);
			}
		}
	});

	it("marks exactly the CMT-tagged checks complex, and only they run per Challenge", () => {
		for (const check of CHECKS) {
			expect(check.complex === true, label(check)).toBe(check.tags.includes("CMT"));
			if (check.time.perChallenge) expect(check.complex, label(check)).toBe(true);
		}
	});

	it("ties every Science check to one Science focus", () => {
		for (const check of checksFor("science")) expect(check.focus, label(check)).toBeTruthy();
		for (const check of CHECKS.filter(c => c.skill !== "science")) {
			expect(check, label(check)).not.toHaveProperty("focus");
		}
	});
});

describe("lookups", () => {
	it("finds a check by skill and key", () => {
		expect(findCheck("mechanics", "repair").skill).toBe("mechanics");
		expect(findCheck("computers", "repair")).toBeUndefined();
	});

	it("shares one key between the skills that offer the same check", () => {
		const skillsWith = key => CHECKS.filter(check => check.key === key).map(check => check.skill);
		expect(skillsWith("disable")).toEqual(["electronics", "mechanics", "security"]);
		expect(skillsWith("bribe")).toEqual(["bureaucracy", "streetwise"]);
		expect(skillsWith("optimize")).toEqual(["computers", "electronics", "mechanics"]);
	});
});

describe("startingCheck", () => {
	const athletics = checksFor("athletics");

	it("starts on the check asked for by key", () => {
		expect(startingCheck(athletics, { check: "swim", attribute: "str" }).key).toBe("swim");
	});

	it("starts on the first check, asked for nothing", () => {
		expect(startingCheck(athletics).key).toBe("bind");
		expect(startingCheck(athletics, { check: "nope" }).key).toBe("bind");
	});

	it("starts on the first check made with the attribute asked for (p89)", () => {
		expect(startingCheck(athletics, { attribute: "str" }).key).toBe("bind");
		expect(startingCheck(athletics, { attribute: "con" }).key).toBe("climb");
		expect(startingCheck(checksFor("acrobatics"), { attribute: "str" }).key).toBe("jump");
	});

	it("starts on the untyped check when no check is made with the attribute", () => {
		expect(startingCheck(athletics, { attribute: "cha" })).toBe(null);
	});

	it("has nothing to start on with nothing offered", () => {
		expect(startingCheck([])).toBe(undefined);
	});
});

describe("improvised checks (p89–90)", () => {
	it("offers the skill's own attributes first, then every other", () => {
		expect(improvisedAttributes(SKILLS.athletics.attributes)).toEqual(["str", "con", "dex", "int", "wis", "cha"]);
		expect(improvisedAttributes(SKILLS.sneak.attributes).slice(0, SKILLS.sneak.attributes.length)).toEqual(SKILLS.sneak.attributes);
	});

	it("offers all six attributes with every skill, each once", () => {
		for (const [key, skill] of Object.entries(SKILLS)) {
			const offered = improvisedAttributes(skill.attributes);
			expect([...offered].sort(), key).toEqual([...ATTRIBUTES].sort());
			expect(offered[0], key).toBe(skill.attributes[0]);
		}
	});

	it("offers all six with no attribute of its own", () => {
		expect(improvisedAttributes(undefined)).toEqual(ATTRIBUTES);
	});
});

describe("spot checks against the book", () => {
	it("Acrobatics/Falling: Dex, free action, error 1–3, no take 10 (p108)", () => {
		const check = findCheck("acrobatics", "falling");
		expect(check.attributes).toEqual(["dex"]);
		expect(check.time).toEqual({ count: 1, unit: "free" });
		expect(check.error).toBe(3);
		expect(check.take10).toBe(false);
	});

	it("Acrobatics/Jump: Str, take 10 but not take 20, retry with GC approval (p109)", () => {
		const check = findCheck("acrobatics", "jump");
		expect(check.attributes).toEqual(["str"]);
		expect([check.take10, check.take20]).toEqual([true, false]);
		expect(check.retry).toBe("gc");
	});

	it("Analysis/Forensics: 1 hour per Challenge, up to 5 helpers (p114)", () => {
		const check = findCheck("analysis", "forensics");
		expect(check.time).toEqual({ count: 1, unit: "hour", perChallenge: true });
		expect(check.cooperative).toBe(5);
		expect(check.complex).toBe(true);
	});

	it("Athletics/Smash: up to 7 helpers, Small or bigger targets (p118)", () => {
		const check = findCheck("athletics", "smash");
		expect(check.cooperative).toBe(7);
		expect(check.cooperativeSize).toBe(true);
		expect(check.tags).toEqual(["GSP"]);
	});

	it("Athletics/Sports: Str or Con (p119)", () => {
		expect(findCheck("athletics", "sports").attributes).toEqual(["str", "con"]);
	});

	it("Bureaucracy/Bribe: error range set by the original check (p123)", () => {
		const check = findCheck("bureaucracy", "bribe");
		expect(check.error).toBeNull();
		expect(check.errorFrom).toBe("original");
	});

	it("Electronics/Modify: Wis, needs the upgrade, kit helps (p129)", () => {
		const check = findCheck("electronics", "modify");
		expect(check.attributes).toEqual(["wis"]);
		expect(check.gearRequired).toBe("Upgrade");
		expect(check.gearBonus).toBe("Electronics Kit");
		expect(check.pji).toBe("low");
	});

	it("Medicine/Surgery: 8 hours, error 1–4, one helper (p144)", () => {
		const check = findCheck("medicine", "surgery");
		expect(check.time).toEqual({ count: 8, unit: "hour" });
		expect(check.error).toBe(4);
		expect(check.cooperative).toBe(1);
	});

	it("Security/Hotwire: 4 full actions, error grows on retry (p159)", () => {
		const check = findCheck("security", "hotwire");
		expect(check.time).toEqual({ count: 4, unit: "full" });
		expect(check.retryRules).toEqual(["errorGrows"]);
		expect(check.retryPeriod).toBeUndefined();
	});

	it("the error ranges that grow on retry and reset only each mission (M137: p134–137, p139, p141, p147)", () => {
		const mission = CHECKS.filter((check) => check.retryPeriod === "mission").map(label).sort();
		expect(mission).toEqual([
			"impress/influence", "impress/performance", "impress/persuasion", "intimidate/coercion", "intimidate/domination",
			"investigation/detectSearch", "manipulate/slander", "networking/endorsement", "networking/mediation"
		]);
		// Therapy's and Hotwire's reset each scene (p145, p159).
		expect(findCheck("medicine", "therapy").retryPeriod).toBeUndefined();
	});

	it("Science/Chemistry: active or secret (p151)", () => {
		const check = findCheck("science", "chemistry");
		expect(check.modes).toEqual(["active", "secret"]);
		expect(check.focus).toBe("Chemistry");
	});

	it("Science/Economy: 1 month, take 10 and 20 (p152)", () => {
		const check = findCheck("science", "economy");
		expect(check.time).toEqual({ count: 1, unit: "month" });
		expect([check.take10, check.take20]).toEqual([true, true]);
	});

	it("Tactics/Rally: take 10 only (p171)", () => {
		const check = findCheck("tactics", "rally");
		expect([check.take10, check.take20]).toEqual([true, false]);
		expect(check.time).toEqual({ count: 1, unit: "full" });
	});
});

describe("Project Investments that spend no money", () => {
	it("are Disable, Sabotage, Mathematics and Programming (p128, p130, p141, p143, p156–158)", () => {
		const free = CHECKS.filter((check) => check.pjiFree).map((check) => `${check.skill}.${check.key}`).sort();
		expect(free).toEqual([
			"electronics.disable", "electronics.sabotage", "mechanics.disable", "mechanics.sabotage",
			"science.mathematics", "science.programming", "security.disable"
		]);
		for (const check of CHECKS.filter((row) => row.pjiFree)) expect(check.pji, label(check)).toBeTruthy();
	});
});
