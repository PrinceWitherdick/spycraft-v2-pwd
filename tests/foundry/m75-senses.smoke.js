/**
 * M75: sight, hearing and the senses. Who can see or hear whom on the map (p352), for Stratagem and Ten Against Ten
 * Thousand (p83–84); Containment Supremacy's and Horde Supremacy's opponents in sight (p176) and Tac-Squad Supremacy's
 * line of sight (p177); Night Training, Wind Rider and Firefighter Training's senses (p195, p208–209).
 */
import { defenseFor, targetSituation } from "../../module/actions/attack.js";
import { addStatus } from "../../module/actions/conditions.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { applyDamage } from "../../module/actions/damage.js";
import { setFluid } from "../../module/actions/initiative.js";
import { rangeIncrements, senseModifier } from "../../module/actions/map-reading.js";
import { perceivesToken, speedInSight } from "../../module/actions/senses.js";
import { describe, expect, it, makeActor, stage, waitFor } from "./harness.js";
import {
	BUY, boughtAttributes, cardElement, everyDie, fight, fillNext, giveFeats, releaseTargets, tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
const linked = { prototypeToken: { actorLink: true } };

/** A wall from one point to another (in pixels) that blocks movement, light and sight, and sound unless told. */
const wall = (c, { sound = true } = {}) => ({
	c, move: CONST.WALL_MOVEMENT_TYPES.NORMAL, sight: CONST.WALL_SENSE_TYPES.NORMAL, light: CONST.WALL_SENSE_TYPES.NORMAL,
	sound: sound ? CONST.WALL_SENSE_TYPES.NORMAL : CONST.WALL_SENSE_TYPES.NONE
});

/** A vertical wall down the whole scene at a pixel column. */
const column = (x, options) => wall([x, 0, x, 2000], options);

/** An agent holding feats from the packs, once their rules hold an effect. */
async function agentWith(feats, key, data = {}) {
	const agent = await makeActor("agent", foundry.utils.mergeObject({ ...linked }, data));
	if (feats.length) await giveFeats(agent, feats);
	if (key) await waitFor(() => agent.system.rules?.some((rule) => rule.key === key), { message: `the ${key} rule` });
	return agent;
}

/** A hand-made feat item on an actor, holding the rules given. */
async function smokeFeat(actor, name, rules) {
	await actor.createEmbeddedDocuments("Item", [{ name, type: "feat", system: { rules } }]);
}

/** The combatant of an actor in a combat. */
const combatantOf = (combat, actor) => combat.combatants.find((entry) => entry.actorId === actor.id);

describe("m75 sight, hearing and the senses", () => {
	it("a teammate behind a wall that blocks sight still hears; one behind a wall that blocks both doesn't (p352)", async () => {
		releaseTargets();
		const [one, two, three] = await Promise.all([makeActor("agent", linked), makeActor("agent", linked), makeActor("agent", linked)]);
		await viewScene([{ actor: one, x: 2, y: 2, disposition: FRIENDLY }, { actor: two, x: 6, y: 2, disposition: FRIENDLY },
			{ actor: three, x: 2, y: 12, disposition: FRIENDLY }]);
		await tokensDrawn(one, two, three);
		expect(perceivesToken(tokenOf(two), tokenOf(one))).toBe(true);
		await canvas.scene.createEmbeddedDocuments("Wall", [column(450, { sound: false }), wall([0, 950, 2000, 950])]);
		await waitFor(() => !perceivesToken(tokenOf(three), tokenOf(one)), { message: "nothing through a wall that blocks both" });
		expect(perceivesToken(tokenOf(two), tokenOf(one)), "heard through a wall that blocks sight").toBe(true);
		await addStatus(two, "deafened");
		await waitFor(() => two.statuses.has("deafened"), { message: "deafened" });
		expect(perceivesToken(tokenOf(two), tokenOf(one)), "deafened behind the wall").toBe(false);
	});

	it("Stratagem raises only the counts of teammates who can see or hear the holder (p83)", async () => {
		releaseTargets();
		const holder = await makeActor("agent", linked);
		await smokeFeat(holder, "Smoke Stratagem", [{ id: "count", kind: "effect", key: "roundInitiative", value: 2 }]);
		await waitFor(() => holder.system.featEffects?.roundInitiative === 2, { message: "the effect" });
		const [near, far] = await Promise.all([makeActor("agent", linked), makeActor("agent", linked)]);
		const foe = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: holder, x: 2, y: 2, disposition: FRIENDLY }, { actor: near, x: 2, y: 4, disposition: FRIENDLY },
			{ actor: far, x: 12, y: 2, disposition: FRIENDLY }, { actor: foe, x: 20, y: 15, disposition: HOSTILE }]);
		await tokensDrawn(holder, near, far, foe);
		await canvas.scene.createEmbeddedDocuments("Wall", [column(1050)]);
		await waitFor(() => !perceivesToken(tokenOf(far), tokenOf(holder)), { message: "the far teammate cut off" });
		const tokens = [holder, near, far, foe].map(tokenOf);
		const combat = await fight(tokens, [20, 15, 12, 10]);
		await combat.startCombat();
		const count = (actor) => combatantOf(combat, actor).initiative;
		await waitFor(() => count(holder) === 22 && count(near) === 17, { message: `the counts (${count(holder)}, ${count(near)})` });
		expect(count(far), "out of touch").toBe(12);
		expect(count(foe)).toBe(10);
	});

	it("Ten Against Ten Thousand keeps from flanking only the teammates who can see or hear the holder (p84)", async () => {
		releaseTargets();
		const holder = await makeActor("agent", linked);
		await smokeFeat(holder, "Smoke Phalanx", [{ id: "flank", kind: "effect", key: "sideNeverFlanked", value: true }]);
		await waitFor(() => holder.system.featEffects?.sideNeverFlanked, { message: "the effect" });
		const [near, far] = await Promise.all([makeActor("agent", linked), makeActor("agent", linked)]);
		const foe = await makeActor("agent", linked);
		await viewScene([{ actor: holder, x: 2, y: 2, disposition: FRIENDLY }, { actor: near, x: 2, y: 4, disposition: FRIENDLY },
			{ actor: far, x: 14, y: 2, disposition: FRIENDLY }, { actor: foe, x: 14, y: 4, disposition: HOSTILE }]);
		await tokensDrawn(holder, near, far, foe);
		const unflankable = (actor) => targetSituation(foe, { token: tokenOf(actor), actor }, tokenOf(foe)).unflankable;
		expect(unflankable(far), "in touch before the wall").toBe(true);
		await canvas.scene.createEmbeddedDocuments("Wall", [column(1050)]);
		await waitFor(() => !unflankable(far), { message: "the far teammate flankable" });
		expect(unflankable(near)).toBe(true);
		expect(unflankable(holder)).toBe(true);
	});

	it("Generous is offered only while the teammate who rolled can see or hear the Pointman (p41)", async () => {
		releaseTargets();
		const helper = await makeActor("agent", linked);
		await smokeFeat(helper, "Smoke Generous", [{ id: "boost", kind: "effect", key: "boostOthers", value: true }]);
		await waitFor(() => helper.system.featEffects?.boostOthers, { message: "the effect" });
		const roller = await makeActor("agent", linked);
		await viewScene([{ actor: roller, x: 2, y: 2, disposition: FRIENDLY }, { actor: helper, x: 6, y: 2, disposition: FRIENDLY }]);
		await tokensDrawn(roller, helper);
		const was = game.user.character?.id ?? null;
		await game.user.update({ character: helper.id });
		try {
			const roll = async () => {
				fillNext({});
				const card = await withDice(everyDie(10), () => rollSkillCheck(roller, "athletics", { check: "climb" }));
				// The extra buttons, Generous's among them, go on in the same pass as these (module/chat/check-card.js).
				await waitFor(() => cardElement(card)?.querySelector("[data-check-action]"), { message: "the card's buttons" });
				return cardElement(card).querySelector("[data-card-extra=generous]");
			};
			expect(Boolean(await roll()), "in touch").toBe(true);
			await canvas.scene.createEmbeddedDocuments("Wall", [column(450)]);
			await waitFor(() => !perceivesToken(tokenOf(roller), tokenOf(helper)), { message: "the wall" });
			expect(await roll(), "behind a wall that blocks sight and sound").toBe(null);
		} finally {
			await game.user.update({ character: was });
		}
	});

	it("Containment Supremacy halves the Speed of an opponent it sees, 2 to 1, for the moves counted (p176)", async () => {
		releaseTargets();
		const holder = await agentWith(["Containment Supremacy"], "slowInSight");
		const ally = await makeActor("agent", linked);
		const foe = await makeActor("agent");
		await viewScene([{ actor: holder, x: 2, y: 2, disposition: FRIENDLY }, { actor: ally, x: 2, y: 4, disposition: FRIENDLY },
			{ actor: foe, x: 6, y: 2, disposition: HOSTILE }]);
		await tokensDrawn(holder, ally, foe);
		const foeToken = tokenOf(foe);
		const speed = foeToken.actor.system.speed;
		expect(speedInSight(foeToken.document, speed)).toBe(Math.ceil(speed / 10) * 5);
		const combat = await fight([foeToken, tokenOf(holder), tokenOf(ally)], [30, 20, 10]);
		await combat.startCombat();
		const combatant = combat.combatants.find((entry) => entry.tokenId === foeToken.id);
		stage("a move past half the Speed");
		// 20 ft. is a half action at the full Speed, a full one at half.
		await foeToken.document.move([{ x: foeToken.document.x + 4 * canvas.grid.size, y: foeToken.document.y }]);
		await waitFor(() => combatant.system.travelled === 20, { message: "the move recorded" });
		await waitFor(() => combatant.system.movedHalves === 2, { message: `a full action (${combatant.system.movedHalves})` });
		stage("out of sight");
		await canvas.scene.createEmbeddedDocuments("Wall", [column(650)]);
		await waitFor(() => speedInSight(foeToken.document, speed) === speed, { message: "the full Speed out of sight" });
	});

	it("Horde Supremacy halves the rise of an opponent's count while it sees them, 2 to 1 (p176)", async () => {
		releaseTargets();
		const holder = await agentWith(["Horde Supremacy"], "halfRiseInSight");
		const allies = await Promise.all([1, 2, 3].map(() => makeActor("agent", linked)));
		const [seen, hidden] = await Promise.all([makeActor("agent", linked), makeActor("agent", linked)]);
		await viewScene([{ actor: holder, x: 2, y: 2, disposition: FRIENDLY },
			...allies.map((actor, index) => ({ actor, x: 2, y: 4 + index * 2, disposition: FRIENDLY })),
			{ actor: seen, x: 6, y: 2, disposition: HOSTILE }, { actor: hidden, x: 14, y: 2, disposition: HOSTILE }]);
		await tokensDrawn(holder, ...allies, seen, hidden);
		await canvas.scene.createEmbeddedDocuments("Wall", [column(1050)]);
		const tokens = [seen, hidden, holder, ...allies].map(tokenOf);
		const combat = await fight(tokens, [30, 28, 20, 15, 12, 10]);
		await combat.startCombat();
		for (const actor of [seen, hidden]) await setFluid(actor, "m75-smoke", [{ event: "other", value: 8 }], { combatant: combatantOf(combat, actor) });
		await waitFor(() => [seen, hidden].every((actor) => combatantOf(combat, actor).system.pendingEntries.length), { message: "the pending rises" });
		await combat.nextRound();
		await waitFor(() => combat.round === 2 && combatantOf(combat, hidden).initiative !== 28, { message: "the round to end" });
		const rise = combatantOf(combat, hidden).initiative - 28;
		expect(rise > 0, `the unseen one's rise (${rise})`).toBe(true);
		expect(combatantOf(combat, seen).initiative - 30).toBe(Math.floor(rise / 2));
	});

	it("Horde Supremacy halves a Stratagem rise as the fight starts, and the note says so (p83, p176)", async () => {
		releaseTargets();
		const holder = await agentWith(["Horde Supremacy"], "halfRiseInSight");
		const allies = await Promise.all([1, 2].map(() => makeActor("agent", linked)));
		const foe = await makeActor("agent", linked);
		await smokeFeat(foe, "Smoke Stratagem", [{ id: "count", kind: "effect", key: "roundInitiative", value: 2 }]);
		await waitFor(() => foe.system.featEffects?.roundInitiative === 2, { message: "the effect" });
		await viewScene([{ actor: holder, x: 2, y: 2, disposition: FRIENDLY },
			...allies.map((actor, index) => ({ actor, x: 2, y: 4 + index * 2, disposition: FRIENDLY })),
			{ actor: foe, x: 6, y: 2, disposition: HOSTILE }]);
		await tokensDrawn(holder, ...allies, foe);
		const count = game.messages.size;
		const combat = await fight([foe, holder, ...allies].map(tokenOf), [20, 15, 12, 10]);
		await combat.startCombat();
		// +2 from Stratagem, halved to +1 while the Horde Supremacy holder sees the foe 3 to 1.
		await waitFor(() => combatantOf(combat, foe).initiative === 21, { message: `the foe's count (${combatantOf(combat, foe).initiative})` });
		expect(combatantOf(combat, holder).initiative).toBe(15);
		await waitFor(() => game.messages.contents.slice(count).some((message) => message.content.includes("halves the rise, to 21")),
			{ message: "the note" });
	});

	it("Tac-Squad Supremacy flanks only opponents in CQB Range and its line of sight (p177)", async () => {
		releaseTargets();
		const holder = await agentWith(["Tac-Squad Supremacy"], "flankInCqb");
		const ally = await makeActor("agent", linked);
		const foe = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: holder, x: 2, y: 2, disposition: FRIENDLY }, { actor: ally, x: 2, y: 4, disposition: FRIENDLY },
			{ actor: foe, x: 5, y: 2, disposition: HOSTILE }]);
		await tokensDrawn(holder, ally, foe);
		const flanks = () => targetSituation(holder, { token: tokenOf(foe), actor: tokenOf(foe).actor }, tokenOf(holder)).flanksWith({ melee: false, reach: 5 });
		expect(flanks(), "in sight, 2 to 1").toBe(true);
		await canvas.scene.createEmbeddedDocuments("Wall", [column(450, { sound: false })]);
		await waitFor(() => !flanks(), { message: "no flanking out of sight" });
	});

	it("Night Training isn't blinded by pitch black against a target within 10 ft., unless deafened (p209)", async () => {
		releaseTargets();
		const night = await agentWith(["Night Training"], "closeSight");
		const plain = await makeActor("agent", linked);
		const [near, far] = await Promise.all([makeActor("agent", linked), makeActor("agent", linked)]);
		await viewScene([{ actor: night, x: 2, y: 2, disposition: FRIENDLY }, { actor: plain, x: 4, y: 2, disposition: FRIENDLY },
			{ actor: near, x: 3, y: 2, disposition: HOSTILE }, { actor: far, x: 2, y: 6, disposition: HOSTILE }]);
		await tokensDrawn(night, plain, near, far);
		const defense = (target, attacker) => defenseFor(target, attacker, { ignoreDodge: false, effects: {}, ranged: false, rules: { modifiers: [] } });
		const lit = defense(near, plain);
		await canvas.scene.update({ "environment.darknessLevel": 1 });
		await waitFor(() => defense(near, plain) === lit + 8, { message: "+8 Defense in pitch black" });
		expect(defense(near, night), "within 10 ft.").toBe(lit);
		expect(defense(far, night), "20 ft. off").toBe(defense(far, plain));
		await addStatus(night, "deafened");
		await waitFor(() => defense(near, night) === lit + 8, { message: "deafened, blinded again" });
	});

	it("Night Training halves the dim light's visual range penalty, and Wind Rider a Notice check's (p195, p209)", async () => {
		releaseTargets();
		const data = { system: { attributes: boughtAttributes({ ...BUY, wis: 6 }) } };
		const night = await agentWith(["Night Training"], "senseHalved", data);
		const rider = await agentWith(["Wind Rider"], "senseHalved", data);
		const plain = await makeActor("agent", foundry.utils.mergeObject({ ...linked }, data));
		const far = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: night, x: 1, y: 1 }, { actor: rider, x: 1, y: 3 }, { actor: plain, x: 1, y: 5 }, { actor: far, x: 28, y: 3 }]);
		await tokensDrawn(night, rider, plain, far);
		const wis = plain.system.attributes.wis.value;
		await waitFor(() => rangeIncrements(plain)?.visual === wis * 10, { message: `the daylight increment (${rangeIncrements(plain)?.visual})` });
		const aimed = tokenOf(far).actor;
		const notice = (actor) => senseModifier(actor, { tags: ["VIS"], aimedAt: aimed, skill: "notice" }).modifier;
		const plainNotice = notice(plain);
		expect(plainNotice < 0, `a range penalty (${plainNotice})`).toBe(true);
		expect(notice(rider)).toBe(Math.ceil(plainNotice / 2));
		expect(senseModifier(rider, { tags: ["VIS"], aimedAt: aimed, skill: "search" }).modifier, "only Notice").toBe(plainNotice);
		stage("dusk");
		await canvas.scene.update({ "environment.darknessLevel": 0.5 });
		await waitFor(() => rangeIncrements(plain)?.visual === wis * 10 - 30, { message: `dim light's −30 ft. (${rangeIncrements(plain)?.visual})` });
		expect(rangeIncrements(night).visual).toBe(wis * 10 - 15);
	});

	it("Firefighter Training halves smoke's visual range penalty and fire's stress (p208, p339, p353)", async () => {
		releaseTargets();
		const fighter = await agentWith(["Firefighter Training"], "halfStressFrom");
		const plain = await makeActor("agent", linked);
		await Promise.all([fighter, plain].map((actor) => addStatus(actor, "smokeModerate")));
		await viewScene([{ actor: fighter, x: 2, y: 2 }, { actor: plain, x: 2, y: 4 }]);
		await tokensDrawn(fighter, plain);
		const wis = plain.system.attributes.wis.value;
		await waitFor(() => rangeIncrements(plain)?.visual === wis * 10 - 20, { message: `moderate smoke's −20 ft. (${rangeIncrements(plain)?.visual})` });
		expect(rangeIncrements(fighter).visual).toBe(fighter.system.attributes.wis.value * 10 - 10);
		stage("fire's stress");
		const before = { fighter: fighter.system.stress ?? 0, plain: plain.system.stress ?? 0 };
		for (const actor of [fighter, plain]) await applyDamage(actor, { amounts: [6], types: ["fire"], ignoreDr: true, silent: true });
		await waitFor(() => (plain.system.stress ?? 0) === before.plain + 6, { message: `the plain agent's 6 stress (${plain.system.stress})` });
		await waitFor(() => (fighter.system.stress ?? 0) === before.fighter + 3, { message: `half for the firefighter (${fighter.system.stress})` });
	});
});
