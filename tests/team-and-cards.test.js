/**
 * Who counts as an agent of the campaign's team (module/actions/action-dice.js), and the mark every card carries
 * (module/chat/cards.js), which clearing the tutorial's chat goes by.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { playedInCampaign, playerAgents } from "../module/actions/action-dice.js";
import { cardData } from "../module/chat/cards.js";
import { isSystemCard } from "../module/rules/tutorial-run.js";
import { SYSTEM_ID } from "../module/system-id.js";

// What the modules reach for as they load: anything under `foundry` is a class, or a mixin that
// gives back the class it's handed, and holds anything.
vi.hoisted(() => {
	const anything = () => new Proxy(function (Base) { return new.target ? undefined : Base; }, { get: (target, key) => (key in target ? target[key] : (target[key] = anything())) });
	globalThis.foundry = anything();
});

const actor = (name, { type = "agent", owned = true, flags = {} } = {}) => ({ name, type, hasPlayerOwner: owned, flags: { [SYSTEM_ID]: flags } });
const own = actor("own");
const copy = actor("copy", { flags: { doppelganger: { of: "Actor.own" } } });
const practice = actor("practice", { flags: { tutorial: { run: "run1", part: "agent" } } });
const others = [actor("the GC's", { owned: false }), actor("pet", { type: "npc" })];

beforeEach(() => {
	const Message = { applyMode: vi.fn(), applyRollMode: vi.fn(), getSpeaker: () => ({ actor: "a1" }) };
	vi.stubGlobal("ChatMessage", { implementation: Message });
	vi.stubGlobal("CONFIG", { sounds: { dice: "dice.wav" } });
	vi.stubGlobal("game", { actors: [own, copy, practice, ...others], user: { name: "GC" }, release: { generation: 13 }, settings: { get: () => "publicroll" } });
});
afterEach(() => vi.unstubAllGlobals());

describe("the campaign's agents", () => {
	it("are the players' own when the team is counted, with no copies", () => {
		expect(playerAgents()).toEqual([own]);
	});

	it("are those played in it: a Doppelganger copy is the Faceman still (p37), the tutorial's never", () => {
		expect([own, copy, practice, ...others, null, undefined].map((each) => Boolean(playedInCampaign(each))))
			.toEqual([true, true, false, false, false, false, false]);
	});
});

describe("a card's mark", () => {
	const flagsOf = (options) => cardData(null, "<p>A note</p>", { mode: "gm", ...options }).flags[SYSTEM_ID];

	it("is on every card, a plain note among them, beside the card's own flags", () => {
		expect(flagsOf()).toEqual({ card: true });
		expect(flagsOf({ flags: { contest: { round: 1 } } })).toEqual({ card: true, contest: { round: 1 } });
		expect(isSystemCard(flagsOf())).toBe(true);
	});
});
