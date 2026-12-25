/**
 * The tutorial's mission (module/tutorial/night-desk.js, M214): a sound script, words for every card and none too long, a
 * page for every card that teaches a rule, and nothing pointed at that the windows and templates don't have.
 */
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { advance, chapterGate, goOn, missedMoments, scriptProblems, skipStep, startProgress } from "../module/rules/tutorial.js";
import { NIGHT_DESK } from "../module/tutorial/night-desk.js";
import { CAST, GUARD_WEAPON, PLAN, SQUARE, STAGES, planWalls, stageFor, stagePlaces } from "../module/tutorial/scene.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const WORDS = JSON.parse(read("languages/en.json")).spycraft.tutorial;
const words = WORDS.nightDesk;
const steps = NIGHT_DESK.chapters.flatMap((chapter) => chapter.steps);
const cards = [...steps.map((step) => [words.steps, step]), ...NIGHT_DESK.moments.map((moment) => [words.moments, moment])];
const count = (text) => text.trim().split(/\s+/).length;

describe("the Night Desk's script", () => {
	it("is sound", () => expect(scriptProblems(NIGHT_DESK)).toEqual([]));

	it("has words for each of its cards, and for no others", () => {
		expect(Object.keys(words.chapters)).toEqual(NIGHT_DESK.chapters.map(({ id }) => id));
		expect(Object.keys(words.steps).sort()).toEqual(steps.map(({ id }) => id).sort());
		expect(Object.keys(words.moments).sort()).toEqual(NIGHT_DESK.moments.map(({ id }) => id).sort());
	});

	it("says each thing in 60 words or fewer, with the rest behind Why?", () => {
		for (const [from, { id }] of cards) {
			expect(from[id].title.length, `${id}'s title`).toBeLessThanOrEqual(32);
			expect(count(from[id].text), `${id}'s text`).toBeLessThanOrEqual(60);
			expect(count(from[id].why ?? ""), `${id}'s why`).toBeLessThanOrEqual(60);
		}
	});

	it("cites a page wherever a roll is made or its result read", () => {
		const rolls = ["check", "settled", "boost", "attack", "initiative", "damage", "damageApplied", "healed", "request", "fightStart"];
		for (const step of steps.filter(({ until }) => rolls.includes(until?.signal))) expect(step.page, step.id).toBeGreaterThan(0);
		for (const moment of NIGHT_DESK.moments) expect(moment.page, moment.id).toBeGreaterThan(0);
	});

	it("points only at windows the run knows", () => {
		const known = read("module/tutorial/windows.js").split("const windows = {")[1];
		const apps = new Set(cards.flatMap(([, { point, open }]) => [...[point ?? []].flat().map(({ app }) => app), ...(open ? [open] : [])]));
		for (const app of apps) expect(known, app).toMatch(new RegExp(`\\b${app}: `));
	});

	it("goes by what a button does, never by its look", () => {
		for (const [, { id, point }] of cards) for (const { at = "" } of [point ?? []].flat()) expect(at.replace(/\[[^\]]*\]/g, ""), id).not.toMatch(/[.#]/);
	});

	it("sets only stages the scene has, and offers only what the run can do", () => {
		for (const { id, stage } of steps.filter((step) => step.stage)) expect(STAGES, id).toHaveProperty(stageFor(stage));
		expect(steps.map(({ offer }) => offer).filter(Boolean).sort()).toEqual(Object.keys(WORDS.offers).sort());
	});

	it("names buttons the sheets have", () => {
		const under = (dir) => readdirSync(new URL(`../templates/actor/${dir}`, import.meta.url)).map((file) => read(`templates/actor/${dir}/${file}`)).join("\n");
		const [agent, guard] = [under("agent/modern"), under("npc/modern")];
		for (const [, { point }] of cards) {
			for (const { app, at = "" } of [point ?? []].flat()) {
				const action = at.match(/^\[data-action=(\w+)\]/)?.[1];
				if (app === "sheet" && action) expect(agent, at).toContain(`data-action="${action}"`);
				if (app === "guardSheet" && action) expect(guard, at).toContain(`data-action="${action}"`);
			}
		}
	});
});

/* -------------------------------------------- */

/** Play the script with a reader who does each thing asked, with the outcomes given for the steps that have one. */
function play(outcomes = {}, before = () => null) {
	let progress = startProgress(NIGHT_DESK);
	const shown = [];
	for (let guard = 0; !progress.finished && guard < 200; guard++) {
		const step = steps.find(({ id }) => id === progress.step);
		shown.push(step.id);
		const early = before(step);
		if (early) progress = advance(progress, NIGHT_DESK, early);
		else if (step.until) {
			const signal = Object.fromEntries(Object.entries(step.until).map(([key, value]) => [key, [value].flat()[0]]));
			progress = advance(progress, NIGHT_DESK, { ...signal, outcome: outcomes[step.id] ?? "success" });
		} else progress = goOn(progress, NIGHT_DESK);
	}
	return { progress, shown };
}

describe("a run of the Night Desk", () => {
	it("ends when everything goes well, without the cards for when it doesn't", () => {
		const { progress, shown } = play();
		expect(progress.finished).toBe(true);
		for (const id of ["boost", "short", "hide-heard", "seen", "doubted", "missed", "dropped"]) expect(shown).not.toContain(id);
	});

	it("ends when everything goes badly", () => {
		const { progress, shown } = play(Object.fromEntries(steps.map(({ id }) => [id, "failure"])));
		expect(progress.finished).toBe(true);
		for (const id of ["boost", "short", "hide-heard", "seen", "doubted", "missed"]) expect(shown).toContain(id);
		for (const id of ["made-it", "over", "hide", "unseen", "believed", "damage"]) expect(shown).not.toContain(id);
	});

	it("goes on when a boost turns the climb round", () => {
		const { shown } = play({ climb: "failure" });
		expect(shown).toEqual(expect.arrayContaining(["boost", "over", "hide"]));
		expect(shown).not.toContain("made-it");
	});

	it("goes to the fight's end if the guard falls to the first shot, and lets a fallen agent up", () => {
		const quick = play({}, (step) => (step.id === "apply" ? { signal: "down", who: "guard" } : null)).shown;
		expect(quick.slice(quick.indexOf("apply"))).toEqual(expect.arrayContaining(["apply", "end-fight", "over-now"]));
		expect(quick).not.toContain("guard-attack");
		const fallen = play({}, (step) => (step.id === "guard-damage" ? { signal: "down", who: "agent" } : null)).shown;
		expect(fallen).toEqual(expect.arrayContaining(["dropped", "end-fight", "over-now", "heal"]));
	});

	it("can be skipped through from start to end", () => {
		let progress = startProgress(NIGHT_DESK);
		for (let guard = 0; !progress.finished && guard < 200; guard++) progress = skipStep(progress, NIGHT_DESK);
		expect(progress.finished).toBe(true);
		expect(missedMoments(progress, NIGHT_DESK)).toHaveLength(NIGHT_DESK.moments.length);
	});

	it("gives a player and the GC of a group a way through each chapter alone", () => {
		for (const seats of [["agent"], ["gc"]]) {
			for (const chapter of NIGHT_DESK.chapters) expect(chapter.steps.some(({ seat }) => seat === "both" || seats.includes(seat)), chapter.id).toBe(true);
		}
		expect(chapterGate).toBeTypeOf("function");
	});
});

/* -------------------------------------------- */

describe("the Night Desk's map", () => {
	const inside = ({ x, y }) => x >= 0 && y >= 0 && x + SQUARE <= PLAN.width && y + SQUARE <= PLAN.height;

	it("keeps everyone on it, on whole squares and off one another", () => {
		for (const key of Object.keys(STAGES)) {
			const places = stagePlaces(key);
			for (const place of places) expect(inside(place) && place.x % SQUARE === 0 && place.y % SQUARE === 0, `${key}: ${place.part}`).toBe(true);
			expect(new Set(places.map(({ x, y }) => `${x},${y}`)).size, key).toBe(places.length);
		}
	});

	it("starts the fight at 30 ft., or 15 if either check in the hall went wrong", () => {
		const feet = (key) => {
			const { agent, guard } = STAGES[key];
			// In a straight line, so the diagonals' 5 and 10 ft. don't come into it (p327).
			expect(agent.y).toBe(guard.y);
			return Math.abs(agent.x - guard.x) * 5;
		};
		expect(feet("deskFar")).toBe(30);
		expect(feet("deskNear")).toBe(15);
		expect(stageFor("desk", { "guard-notice": "success", "porter-answer": "success" })).toBe("deskFar");
		for (const results of [{}, { "guard-notice": "success", "porter-answer": "failure" }, { "guard-notice": "failure", "porter-answer": "success" }]) {
			expect(stageFor("desk", results)).toBe("deskNear");
		}
		expect(stageFor("yard")).toBe("yard");
	});

	it("is drawn to its walls", () => {
		const drawn = read(PLAN.picture);
		for (const [x1, y1, x2, y2] of planWalls()) expect(drawn).toContain(`M${x1} ${y1}L${x2} ${y2}`);
		expect(drawn).toContain(`viewBox="0 0 ${PLAN.width} ${PLAN.height}"`);
	});

	it("casts characters the compendiums have", () => {
		const names = { agent: "impossible-operative", guard: "security-guard", porter: "clerk" };
		for (const [part, file] of Object.entries(names)) expect(JSON.parse(read(`packs/src/${CAST[part].pack}/${file}.json`))._id, part).toBe(CAST[part].id);
		expect(JSON.parse(read("packs/src/weapons/sig-sauer-p220-32-acp-cal1.json")).name).toBe(GUARD_WEAPON.name);
	});
});
