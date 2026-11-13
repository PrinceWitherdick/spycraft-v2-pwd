/**
 * M100: the nose knows. A keen nose (p352: Night Training's 3 × Wis, p209; Keen Senses' 20 ft. more, p45) detects
 * someone within its scent range by smell alone: a hidden character isn't hidden from it (p344), and a blinded,
 * deafened character still perceives a teammate in range. A wall that stops sound stops it too.
 */
import { addStatus, hiddenFrom } from "../../module/actions/conditions.js";
import { perceivesToken, smellsActor } from "../../module/actions/senses.js";
import { describe, expect, it, makeActor, waitFor } from "./harness.js";
import { BUY, boughtAttributes, giveFeats, releaseTargets, tokenOf, tokensDrawn, viewScene } from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
const linked = { prototypeToken: { actorLink: true } };
/** Wis 10: a 10 ft. scent range, 30 ft. with Night Training. */
const wis10 = { system: { attributes: boughtAttributes({ ...BUY, wis: 10 }) } };

/** A wall from one point to another (in pixels) that blocks movement, light, sight and sound. */
const wall = (c) => ({
	c, move: CONST.WALL_MOVEMENT_TYPES.NORMAL, sight: CONST.WALL_SENSE_TYPES.NORMAL, light: CONST.WALL_SENSE_TYPES.NORMAL,
	sound: CONST.WALL_SENSE_TYPES.NORMAL
});

describe("m100 the sense of smell", () => {
	it("Night Training smells out a hidden opponent within 3 × Wis ft., not past it or through a wall (p209, p344, p352)", async () => {
		releaseTargets();
		const night = await makeActor("agent", foundry.utils.mergeObject({ ...linked }, wis10));
		await giveFeats(night, ["Night Training"]);
		await waitFor(() => night.system.senses?.keenScent, { message: "a keen nose" });
		expect(night.system.senses.scent).toBe(night.system.attributes.wis.value * 3);
		const plain = await makeActor("agent", foundry.utils.mergeObject({ ...linked }, wis10));
		expect(plain.system.senses.scent).toBe(plain.system.attributes.wis.value);
		expect(plain.system.senses.keenScent).toBe(false);
		const [near, far] = await Promise.all([makeActor("agent", linked), makeActor("agent", linked)]);
		// 20 ft. and 45 ft. off.
		await viewScene([{ actor: night, x: 2, y: 2, disposition: FRIENDLY }, { actor: plain, x: 2, y: 3, disposition: FRIENDLY },
			{ actor: near, x: 6, y: 2, disposition: HOSTILE }, { actor: far, x: 11, y: 2, disposition: HOSTILE }]);
		await tokensDrawn(night, plain, near, far);
		await Promise.all([addStatus(near, "hidden"), addStatus(far, "hidden")]);
		await waitFor(() => near.statuses.has("hidden") && far.statuses.has("hidden"), { message: "both hidden" });
		expect(hiddenFrom(near, night), "20 ft. off, smelled").toBe(false);
		expect(smellsActor(night, near)).toBe(true);
		expect(hiddenFrom(near, plain), "no keen nose").toBe(true);
		expect(hiddenFrom(far, night), "45 ft. off").toBe(true);
		await canvas.scene.createEmbeddedDocuments("Wall", [wall([450, 0, 450, 2000])]);
		await waitFor(() => hiddenFrom(near, night), { message: "hidden again behind a wall" });
	});

	it("Keen Senses' 20 ft. lets a blinded, deafened agent perceive a teammate by smell (p45, p352)", async () => {
		releaseTargets();
		const scout = await makeActor("agent", foundry.utils.mergeObject({ ...linked }, wis10));
		await scout.createEmbeddedDocuments("Item", [{
			name: "Keen Senses", type: "feat", system: { rules: [{ id: "keenSenses", kind: "effect", key: "senseFeet", value: 20 }] }
		}]);
		await waitFor(() => scout.system.senses?.keenScent, { message: "a keen nose" });
		expect(scout.system.senses.scent).toBe(scout.system.attributes.wis.value + 20);
		const [close, away] = await Promise.all([makeActor("agent", linked), makeActor("agent", linked)]);
		// 15 ft. and 50 ft. off.
		await viewScene([{ actor: scout, x: 2, y: 2, disposition: FRIENDLY }, { actor: close, x: 2, y: 5, disposition: FRIENDLY },
			{ actor: away, x: 2, y: 12, disposition: FRIENDLY }]);
		await tokensDrawn(scout, close, away);
		await Promise.all([addStatus(scout, "blinded"), addStatus(scout, "deafened")]);
		await waitFor(() => scout.statuses.has("blinded") && scout.statuses.has("deafened"), { message: "blinded and deafened" });
		expect(perceivesToken(tokenOf(scout), tokenOf(close)), "15 ft. off, smelled").toBe(true);
		expect(perceivesToken(tokenOf(scout), tokenOf(away)), "50 ft. off").toBe(false);
	});
});
