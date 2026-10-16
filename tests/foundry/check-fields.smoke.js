/**
 * The skill checks table's fields in play (M31, p103–104): a failed check that can't be retried, a retry that
 * grows harder, a Cross-Check made actively, a Project Investment's Size and time and money, and a Bribe in place
 * of a Bribe-tagged check.
 */
import { rollSkillCheck } from "../../module/actions/check.js";
import { cardState } from "../../module/chat/check-card.js";
import { describe, expect, it, makeActor } from "./harness.js";
import { fillNext, loc, rendered, rollGcCheck, withDice } from "./helpers.js";
import { expectClean } from "./sheet-checks.js";

/** Aim at no one, so no social check or crowd reads a target left from another test. */
function releaseTargets() {
	for (const token of [...game.user.targets]) token.setTarget(false, { releaseOthers: false });
}

describe("check-fields", () => {
	it("refuses a retry of a check that allows none once failed (p104)", async () => {
		releaseTargets();
		const agent = await makeActor("agent");
		const first = await rollGcCheck(agent, "streetwise", "blackMarket", { values: { dc: 60 }, natural: 2 });
		expect(cardState(first).dc).toBe(60);
		const count = game.messages.size;
		// The dialog ticks the retry box, as the last failure was this check.
		fillNext({});
		const again = await withDice([[15, 20]], () => rollSkillCheck(agent, "streetwise", { check: "blackMarket" }));
		expect(again, "no second Black Market check").toBeFalsy();
		expect(game.messages.size).toBe(count);
		// A different task with the same check: untick the box.
		const other = await rollGcCheck(agent, "streetwise", "blackMarket", { values: { dc: 10, retry: false } });
		expect(cardState(other).retry ?? null).toBe(null);
	});

	it("widens a retry's error range by 2 a failed try, and says so on the card (p104)", async () => {
		releaseTargets();
		const agent = await makeActor("agent");
		const first = await rollGcCheck(agent, "impress", "influence", { values: { dc: 60 }, natural: 2 });
		const second = await rollGcCheck(agent, "impress", "influence", { values: { dc: 60 }, natural: 2 });
		expect(cardState(second).retry.count).toBe(1);
		expect(cardState(second).retry.error).toBe(2);
		expect(cardState(second).error).toBe(cardState(first).error + 2);
		const third = await rollGcCheck(agent, "impress", "influence", { values: { dc: 60 } });
		expect(cardState(third).retry.count).toBe(2);
		expect(cardState(third).retry.error).toBe(4);
		const element = await rendered(third);
		expect(element.innerText).toContain(loc("spycraft.check.retry.line", { count: 2 }));
		expectClean(element, "the retry's card");
	});

	it("makes a Cross-Check active by taking triple the time (p103)", async () => {
		releaseTargets();
		const agent = await makeActor("agent");
		// The mode select's "active" alone leaves it secret.
		const secret = await rollGcCheck(agent, "falsify", "disguise", { values: { mode: "active" } });
		const active = await rollGcCheck(agent, "falsify", "disguise", { values: { crossCheck: true } });
		expect(cardState(secret).mode).toBe("secret");
		expect(cardState(active).mode).toBe("active");
		expect(cardState(active).crossCheck).toBe(true);
		expect(cardState(active).time.multiplier).toBe(3 * cardState(secret).time.multiplier);
	});

	it("multiplies a Project Investment's DC for a Large item, and gives its time and money (Table 2.8)", async () => {
		releaseTargets();
		const agent = await makeActor("agent");
		const card = await rollGcCheck(agent, "mechanics", "build", { values: { dc: 20, buildSize: "L", gearGrade: "1" } });
		expect(cardState(card).dc).toBe(40);
		expect(cardState(card).investment).toEqual({ level: "medium", size: "L", base: 20, complex: true });
		const element = await rendered(card);
		// Build is a Complex Task, so it's spent for each Challenge.
		expect(element.innerText).toContain(loc("spycraft.investment.linePerChallenge", {
			time: `(1d4) * 2 ${loc("spycraft.investment.units.hour")}`, cost: "$500"
		}));
	});

	it("makes a Bribe check in place of a Bribe-tagged check (p103)", async () => {
		releaseTargets();
		const agent = await makeActor("agent");
		const card = await rollGcCheck(agent, "impress", "persuasion", { values: { bribeInstead: "streetwise", dc: 20 }, more: [{}] });
		expect(cardState(card).skill).toBe("streetwise");
		expect(cardState(card).check).toBe("bribe");
		expect(cardState(card).insteadOf).toEqual({ skill: "impress", check: "persuasion" });
		const element = await rendered(card);
		expect(element.innerText).toContain(loc("spycraft.check.bribeInsteadLine", { check: `${loc("spycraft.skills.impress")} / ${loc("spycraft.checks.persuasion")}` }));
	});
});
