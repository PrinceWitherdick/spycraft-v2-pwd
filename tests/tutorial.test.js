/**
 * The tutorial's mission (module/tutorial/night-desk.js, M214): a sound script, words for every card and none too long, a
 * page for every card that teaches a rule, and nothing pointed at that the windows and templates don't have.
 */
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { advance, appsWaitedFor, dismissMoment, goBack, goOn, missedMoments, scriptProblems, skipStep, startProgress, takeOffer } from "../module/rules/tutorial.js";
import { groupGate, openNext, readerPlace, settleFor, shareResults, startGroup } from "../module/rules/tutorial-group.js";
import { NIGHT_DESK } from "../module/tutorial/night-desk.js";
import { NIGHT_DESK_GROUP } from "../module/tutorial/night-desk-group.js";
import { CAST, GUARD_WEAPON, MAX_PLAYERS, PLAN, SQUARE, STAGES, TEAM, groupPlaces, isAlarmed, planWalls, stageFor, stagePlaces, wentRound } from "../module/tutorial/scene.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const WORDS = JSON.parse(read("languages/en.json")).spycraft.tutorial;
const words = WORDS.nightDesk;
const stepsOf = (script) => script.chapters.flatMap((chapter) => chapter.steps);
const steps = stepsOf(NIGHT_DESK);
/** Every card of a script with the list its words are in: a group's own, or the solo script's where they do for both. */
const cardsOf = (script, own = {}) => [["steps", stepsOf(script)], ["moments", script.moments]]
	.flatMap(([kind, list]) => list.map((card) => [own[kind]?.[card.id] ? own[kind] : words[kind], card]));
const cards = [...cardsOf(NIGHT_DESK), ...cardsOf(NIGHT_DESK_GROUP, words.group)];
const count = (text) => text.trim().split(/\s+/).length;

describe("the Night Desk's script", () => {
	it("is sound", () => {
		expect(scriptProblems(NIGHT_DESK)).toEqual([]);
		expect(scriptProblems(NIGHT_DESK_GROUP)).toEqual([]);
	});

	it("has words for each of a group's cards, and none of its own left over", () => {
		for (const [from, { id }] of cards) expect(from[id], id).toMatchObject({ title: expect.any(String), text: expect.any(String) });
		const ids = { chapters: NIGHT_DESK_GROUP.chapters, steps: stepsOf(NIGHT_DESK_GROUP), moments: NIGHT_DESK_GROUP.moments };
		for (const [kind, own] of Object.entries(words.group)) expect(ids[kind].map(({ id }) => id), kind).toEqual(expect.arrayContaining(Object.keys(own)));
		for (const { id } of NIGHT_DESK_GROUP.chapters) expect((words.group.chapters[id] ?? words.chapters[id])?.title, id).toBeTruthy();
	});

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
		for (const step of [...steps, ...stepsOf(NIGHT_DESK_GROUP)].filter(({ until }) => rolls.includes(until?.signal))) expect(step.page, step.id).toBeGreaterThan(0);
		for (const moment of NIGHT_DESK_GROUP.moments) expect(moment.page, moment.id).toBeGreaterThan(0);
	});

	it("points only at windows the run knows", () => {
		const known = read("module/tutorial/windows.js").split("const windows = {")[1];
		const apps = new Set(cards.flatMap(([, { point, open }]) => [...[point ?? []].flat().map(({ app }) => app), ...(open ? [open] : [])]));
		for (const app of apps) expect(known, app).toMatch(new RegExp(`\\b${app}: `));
	});

	it("waits for the opening or shutting of only a few of them", () => {
		expect(appsWaitedFor(NIGHT_DESK)).toEqual(["briefing", "sheet"]);
		expect(appsWaitedFor(NIGHT_DESK_GROUP)).toEqual(["briefing", "sheet"]);
	});

	it("goes by what a button does, never by its look", () => {
		for (const [, { id, point }] of cards) for (const { at = "" } of [point ?? []].flat()) expect(at.replace(/\[[^\]]*\]/g, ""), id).not.toMatch(/[.#]/);
	});

	it("sets only stages the scene has, and offers only what the run can do", () => {
		for (const { id, stage } of steps.filter((step) => step.stage)) expect(STAGES, id).toHaveProperty(stageFor(stage));
		expect([...new Set(cards.map(([, { offer }]) => offer).filter(Boolean))].sort()).toEqual(Object.keys(WORDS.offers).sort());
		const does = read("module/actions/tutorial-group.js").match(/offers: \{(.*)\}/)[1];
		for (const offer of Object.keys(WORDS.offers)) expect(does, offer).toContain(`${offer}: `);
		// A group's map is set and its fight made as each chapter opens, not by its steps.
		expect(stepsOf(NIGHT_DESK_GROUP).filter(({ stage, fight }) => stage || fight)).toEqual([]);
	});

	it("makes the fight once, as the desk comes up", () => {
		expect(steps.filter(({ fight }) => fight).map(({ stage }) => stage)).toEqual(["desk"]);
		expect(NIGHT_DESK_GROUP.chapters.filter(({ fight }) => fight).map(({ id }) => id)).toEqual(["desk"]);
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

/** The signal a step waits for, the first of each where it takes several. */
const signalFor = ({ until }) => Object.fromEntries(Object.entries(until).map(([key, value]) => [key, [value].flat()[0]]));

/** Do what a step asks, and skip it when that isn't enough to end it, as a boost that falls short isn't. */
const tried = (progress, script, signal) => {
	const after = advance(progress, script, signal);
	return after.step === progress.step && after.chapter === progress.chapter ? skipStep(after, script) : after;
};

/** Play the script with a reader who does each thing asked, with the outcomes given for the steps that have one. */
function play(outcomes = {}, before = () => null) {
	let progress = startProgress(NIGHT_DESK);
	const shown = [];
	for (let guard = 0; !progress.finished && guard < 200; guard++) {
		const step = steps.find(({ id }) => id === progress.step);
		shown.push(step.id);
		const early = before(step);
		if (early) progress = advance(progress, NIGHT_DESK, early);
		else if (step.until) progress = tried(progress, NIGHT_DESK, { ...signalFor(step), outcome: outcomes[step.id] ?? "success" });
		else progress = goOn(progress, NIGHT_DESK);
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

	it("lets a boost that falls short be followed by another", () => {
		for (const script of [NIGHT_DESK, NIGHT_DESK_GROUP]) {
			const boosting = { ...startProgress(script, { seats: ["agent"], gated: true }), chapter: "wall", step: "boost", results: { climb: "failure" } };
			const boost = (outcome) => ({ signal: "boost", who: "agent", skill: "athletics", check: "climb", outcome });
			const short = advance(boosting, script, boost("failure"));
			expect(short.step).toBe("boost");
			expect(advance(short, script, boost("success"))).toMatchObject({ step: "over", results: { boost: "success" } });
			expect(skipStep(short, script).step).toBe("short");
		}
	});

	it("tells nobody they fell short who skipped the climb, or rolled it with no DC", () => {
		const climbing = { ...startProgress(NIGHT_DESK), chapter: "wall", step: "climb" };
		expect(skipStep(climbing, NIGHT_DESK).step).toBe("over");
		expect(advance(climbing, NIGHT_DESK, { signal: "check", who: "agent", skill: "athletics", check: "climb", outcome: undefined }).step).toBe("climb");
		const asking = { ...climbing, step: "ask" };
		const request = (dc) => advance(asking, NIGHT_DESK, { signal: "request", target: "agent", skill: "athletics", check: "climb", dc }).step;
		expect([null, 15, 20].map(request)).toEqual(["ask", "ask", "climb"]);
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
});

/* -------------------------------------------- */

/**
 * Play a group through to the end as their browsers would (module/actions/tutorial-group.js): each stores a place, the
 * GC's results are shared, and a chapter opens once everyone's through the last.
 * @param {(user: string, step: object) => string} outcome How each roll goes, by whose it is.
 */
function playGroup(outcome = () => "success", { talker = "ann" } = {}) {
	const script = NIGHT_DESK_GROUP;
	const run = "run1";
	const players = ["ann", "bob"];
	let group = startGroup(script, players);
	const stored = {};
	const shown = { gc: [], ann: [], bob: [] };
	const placeOf = (user) => readerPlace(script, { run, user, gc: user === "gc", group, stored: stored[user] ?? null });
	const members = () => ["gc", ...players].map((id) => ({ id, here: true, gc: id === "gc", progress: stored[id]?.progress ?? null }));
	const done = () => Object.keys(shown).every((user) => placeOf(user).finished);
	for (let round = 0; round < 400 && !done(); round++) {
		for (const user of Object.keys(shown)) {
			let progress = placeOf(user);
			const step = stepsOf(script).find(({ id }) => id === progress.step);
			if (step && shown[user].at(-1) !== step.id) shown[user].push(step.id);
			if (step?.until?.signal === "settled" && user !== "gc") {
				// Only the GC's browser can say, once the GC has seen to it.
				const signal = { signal: "settled", who: "agent", skill: "sneak", check: "hide", outcome: outcome(user, step) };
				group = settleFor(group, script, { user, progress, signal });
				progress = placeOf(user);
			} else if (step?.until) progress = tried(progress, script, { ...signalFor(step), outcome: outcome(user, step) });
			else if (step) progress = step.offer === "talk" && user === talker ? takeOffer(progress, script) : goOn(progress, script);
			stored[user] = { run, progress };
			if (user === "gc") group = shareResults(group, script, progress);
			const { open, next } = groupGate(group, script, members());
			if (open && next) group = openNext(group, script);
		}
	}
	return { finished: done(), shown, group, stored };
}

describe("a group's run of the Night Desk", () => {
	it("ends for everyone, each on their own cards", () => {
		const { finished, shown, group, stored } = playGroup();
		expect(finished).toBe(true);
		const seatOf = new Map(stepsOf(NIGHT_DESK_GROUP).map(({ id, seat }) => [id, seat]));
		for (const [user, ids] of Object.entries(shown)) {
			for (const id of ids) expect(["both", user === "gc" ? "gc" : "agent"], `${user}: ${id}`).toContain(seatOf.get(id));
		}
		expect(shown.ann).toEqual(expect.arrayContaining(["target-porter", "lie", "secret", "believed", "over", "unseen", "damage", "watch-fight"]));
		expect(shown.ann).not.toContain("listen");
		expect(shown.bob).toContain("listen");
		for (const id of ["target-porter", "lie", "secret"]) expect(shown.bob).not.toContain(id);
		expect(shown.gc).toEqual(expect.arrayContaining(["send-briefing", "ask", "gc-notice", "porter-answer", "guard-attack", "fight-on", "onward"]));
		expect(isAlarmed(group, ["ann", "bob"].map((id) => stored[id].progress.results))).toBe(false);
	});

	it("tells each player what became of their own rolls, and all of them what became of the lie", () => {
		const { finished, shown, group, stored } = playGroup((user, { id }) => (user === "bob" || id === "porter-answer" ? "failure" : "success"));
		expect(finished).toBe(true);
		expect(shown.ann).toEqual(expect.arrayContaining(["over", "unseen", "doubted"]));
		expect(shown.bob).toEqual(expect.arrayContaining(["boost", "short", "hide-heard", "seen", "doubted", "missed"]));
		expect([shown.ann, shown.bob].flat()).not.toContain("believed");
		expect(["ann", "bob"].map((id) => wentRound(stored[id].progress.results))).toEqual([false, true]);
		expect(isAlarmed(group, ["ann", "bob"].map((id) => stored[id].progress.results))).toBe(true);
	});

	it("lets a player change their mind about doing the talking", () => {
		const asked = { ...startProgress(NIGHT_DESK_GROUP, { seats: ["agent"], gated: true }), chapter: "porter", step: "who-talks" };
		const listening = goOn(asked, NIGHT_DESK_GROUP);
		expect(listening.step).toBe("listen");
		const talking = takeOffer(goBack(listening), NIGHT_DESK_GROUP);
		expect(talking).toMatchObject({ step: "target-porter", results: { "who-talks": "offered" } });
		expect(goOn(goBack(talking), NIGHT_DESK_GROUP).step).toBe("listen");
	});

	it("goes on when nobody does the talking", () => {
		expect(playGroup(undefined, { talker: "nobody" }).finished).toBe(true);
	});

	it("sends the GC to end the fight when the last guard falls, and the players to what comes after it", () => {
		const down = { signal: "down", who: "guard" };
		const at = (seat, step) => ({ ...startProgress(NIGHT_DESK_GROUP, { seats: [seat], gated: true }), chapter: "desk", step });
		for (const step of ["players-turns", "guard-damage", "fight-on"]) expect(advance(at("gc", step), NIGHT_DESK_GROUP, down).step, step).toBe("end-fight");
		for (const step of ["wait-turn", "attack", "watch-fight"]) expect(advance(at("agent", step), NIGHT_DESK_GROUP, down).step, step).toBe("over-now");
	});

	it("brings the way back up each time an agent falls", () => {
		let progress = startProgress(NIGHT_DESK_GROUP, { seats: ["agent"], gated: true });
		for (let fall = 0; fall < 2; fall++) {
			progress = advance(progress, NIGHT_DESK_GROUP, { signal: "down", who: "agent" });
			progress = advance(progress, NIGHT_DESK_GROUP, { signal: "down", who: "agent" });
			expect(progress.due, `fall ${fall + 1}`).toEqual(["fallen"]);
			progress = dismissMoment(progress);
		}
		expect(progress.seen).toEqual(["fallen"]);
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

	it("has room for a group of any size, on whole squares, inside and off one another", () => {
		for (let count = 1; count <= MAX_PLAYERS; count++) {
			for (const mask of [0, 1, 2 ** count - 1]) {
				const agents = Array.from({ length: count }, (_each, index) => ({ round: Boolean(mask & (1 << index)) }));
				for (const alarmed of [false, true]) {
					for (const { id } of NIGHT_DESK_GROUP.chapters) {
						const places = groupPlaces(id, { agents, alarmed });
						for (const place of places) expect(inside(place) && place.x % SQUARE === 0 && place.y % SQUARE === 0, `${id}: ${place.part}`).toBe(true);
						expect(new Set(places.map(({ x, y }) => `${x},${y}`)).size, `${id} with ${count}`).toBe(places.length);
						if (places.length) expect(places.filter(({ part }) => part === "agent"), id).toHaveLength(count);
					}
				}
			}
		}
		expect(groupPlaces("wall", { agents: [{ round: false }] })).toEqual([]);
	});

	it("starts a group's fight with each guard 30 ft. from his agent, or 15 if they were expected", () => {
		const agents = Array.from({ length: MAX_PLAYERS }, () => ({ round: false }));
		for (const [alarmed, feet] of [[false, 30], [true, 15]]) {
			const places = groupPlaces("desk", { agents, alarmed });
			for (const guard of places.filter(({ part }) => part === "guard")) {
				const agent = places.find(({ part, index }) => part === "agent" && index === guard.index);
				expect(guard).toMatchObject({ y: agent.y, hidden: false });
				expect(((agent.x - guard.x) / SQUARE) * 5).toBe(feet);
			}
		}
	});

	it("is drawn to its walls", () => {
		const drawn = read(PLAN.picture);
		for (const [x1, y1, x2, y2] of planWalls()) expect(drawn).toContain(`M${x1} ${y1}L${x2} ${y2}`);
		expect(drawn).toContain(`viewBox="0 0 ${PLAN.width} ${PLAN.height}"`);
	});

	it("casts characters the compendiums have", () => {
		const names = { agent: "impossible-operative", guard: "security-guard", porter: "clerk" };
		for (const [part, file] of Object.entries(names)) expect(JSON.parse(read(`packs/src/${CAST[part].pack}/${file}.json`))._id, part).toBe(CAST[part].id);
		const agents = new Map(readdirSync(new URL("../packs/src/agents", import.meta.url)).map((file) => JSON.parse(read(`packs/src/agents/${file}`))).map((agent) => [agent._id, agent]));
		expect(new Set(TEAM).size).toBe(TEAM.length);
		expect(TEAM.length).toBeGreaterThanOrEqual(MAX_PLAYERS);
		for (const id of TEAM) expect(agents.get(id)?.items.some(({ type, system }) => type === "weapon" && system.range), agents.get(id)?.name ?? id).toBe(true);
		expect(JSON.parse(read("packs/src/weapons/sig-sauer-p220-32-acp-cal1.json")).name).toBe(GUARD_WEAPON.name);
	});
});
