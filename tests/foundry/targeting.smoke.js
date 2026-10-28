/**
 * The targeting readout (module/actions/targeting.js): a line and a distance to each token this user
 * targets, and beside it an estimate of a Standard Attack with each carried weapon, which must agree
 * with the attack the dialog's defaults make.
 */
import { addStatus, removeStatuses } from "../../module/actions/conditions.js";
import { refreshTargeting, targetReadouts, targetingOverlay } from "../../module/actions/targeting.js";
import { cardState } from "../../module/chat/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, importFromPack, it, stage, waitFor } from "./harness.js";
import { agentWithGear, attackFromSheet, fight, PISTOL, RIFLE, setSetting, tokenOf, tokensDrawn, viewScene } from "./helpers.js";
import { asPlayer, givePlayer } from "./player.js";

/**
 * The agent and a Thug 10 ft. apart, the agent's token controlled and the Thug targeted.
 * @param {number} [thugX=7] The Thug's square.
 */
async function aiming(thugX = 7) {
	stage("aiming: the agent and the Thug");
	const agent = await agentWithGear();
	const thug = await importFromPack("npcs", "Thug");
	await viewScene([
		{ actor: agent, x: 5, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY },
		{ actor: thug, x: thugX, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }
	]);
	const [agentToken, thugToken] = await tokensDrawn(agent, thug);
	agentToken.control({ releaseOthers: true });
	thugToken.setTarget(true, { releaseOthers: true });
	stage("aiming: waiting for the readout");
	await waitFor(() => targetReadouts().length === 1, { message: "the readout" });
	return {
		agent: agentToken.actor, thug: thugToken.actor, agentToken, thugToken,
		rifle: agentToken.actor.items.find((item) => item.name === RIFLE),
		pistol: agentToken.actor.items.find((item) => item.name === PISTOL)
	};
}

/** @returns {object|undefined} The readout's row for a weapon, or unarmed for null. */
const rowFor = (weapon) => targetReadouts()[0]?.rows.find((row) => row.id === (weapon?.id ?? ""));

/** @returns {string[]} The row's tag labels. */
const tagsOf = (row) => row?.tags.map((tag) => tag.label) ?? [];

/**
 * Release the targets before the scene goes, since core animates the arrows of every target each frame
 * and throws on a token deleted mid-animation.
 */
const release = () => canvas.tokens?.setTargets([]);

/** Move a token to a square and wait for the readout to catch up. */
async function moveTo(token, x, y) {
	await token.document.update({ x: x * 100, y: y * 100 }, { animate: false });
	await waitFor(() => token.document.x === x * 100, { message: "the token to move" });
	await refreshTargeting();
}

describe("targeting", () => {
	it("draws a line and lists each carried weapon and unarmed", async () => {
		const { rifle, pistol } = await aiming();
		const [entry] = targetReadouts();
		expect(entry.distance, "the distance").toBe(10);
		expect(entry.rows.length, "three rows").toBe(3);
		expect(Boolean(rowFor(rifle) && rowFor(pistol)), "the rifle and pistol").toBe(true);
		expect(entry.rows.at(-1).id, "unarmed last").toBe("");
		expect(entry.best, "a suggested weapon").not.toBe(-1);
		expect(rowFor(rifle).dc, "the rifle's DC").toBeFinite();
		await waitFor(() => document.querySelector("#hud .spycraft-target-readout"), { message: "the readout in the HUD" });
		expect(document.querySelector("#hud .spycraft-target-distance")?.textContent, "the distance chip").toContain("10");
		const lines = targetingOverlay()?.lines;
		expect(lines?.size, "one line").toBe(1);
		expect([...lines.values()][0].geometry.graphicsData.length, "the line drawn").toBeGreaterThan(0);
		release();
	});

	it("agrees with the attack the dialog's defaults make", async () => {
		const { agent, rifle, agentToken, thugToken } = await aiming();
		const estimate = rowFor(rifle);
		const card = cardState(await attackFromSheet(agent, rifle, {}));
		expect(card.bonus, "the rifle's bonus").toBe(estimate.bonus);
		expect(card.dc, "the rifle's DC").toBe(estimate.dc);
		stage("unarmed, next to the Thug");
		await moveTo(thugToken, 6, 5);
		const unarmed = rowFor(null);
		expect(unarmed.flags, "unarmed in reach").not.toContain("outOfReach");
		const punch = cardState(await attackFromSheet(agentToken.actor, null, {}));
		expect(punch.bonus, "the unarmed bonus").toBe(unarmed.bonus);
		expect(punch.dc, "the unarmed DC").toBe(unarmed.dc);
		release();
	});

	it("lists only carried weapons", async () => {
		const { rifle } = await aiming();
		await rifle.update({ "system.carried": false });
		await waitFor(() => targetReadouts()[0]?.rows.length === 2, { message: "the rifle to drop off the readout" });
		expect(rowFor(rifle), "the rifle").toBe(undefined);
		release();
	});

	it("tells the range penalty and when a target is out of range", async () => {
		const { pistol, thugToken } = await aiming();
		// A 5-ft. increment, so 10 ft. is the second increment and 60 ft. past the tenth (p227, p349).
		await pistol.update({ "system.range": "5 ft." });
		await refreshTargeting();
		const near = rowFor(pistol);
		expect(near.tags.find((tag) => tag.label === "range")?.increments, "the second increment").toBe(2);
		expect(near.usable, "in range").toBe(true);
		await moveTo(thugToken, 17, 5);
		const far = rowFor(pistol);
		expect(far.flags, "out of range").toContain("outOfRange");
		expect(targetReadouts()[0].rows[targetReadouts()[0].best]?.id, "not suggested").not.toBe(pistol.id);
		release();
	});

	it("shows firing into and out of melee, and a helpless target's +4", async () => {
		const { rifle, thug, thugToken } = await aiming();
		await moveTo(thugToken, 6, 5);
		expect(tagsOf(rowFor(rifle)), "the rifle's tags").toContain("intoMelee");
		expect(tagsOf(rowFor(rifle)), "the rifle's tags").toContain("outOfMelee");
		await addStatus(thug, "helpless");
		await refreshTargeting();
		expect(rowFor(null).tags.find((tag) => tag.label === "target")?.value, "helpless +4 within Melee Range").toBe(4);
		release();
	});

	it("counts a Large target next to the attacker as within Melee Range, as the attack does (p329)", async () => {
		const { agent, thug, thugToken } = await aiming();
		// 2×2 squares from (6, 5): next to the agent, though its center is 10 ft. off.
		await thugToken.document.update({ x: 600, y: 500, width: 2, height: 2 }, { animate: false });
		await waitFor(() => thugToken.document.width === 2 && thugToken.document.x === 600, { message: "the Thug to grow" });
		await addStatus(thug, "helpless");
		await refreshTargeting();
		const unarmed = rowFor(null);
		expect(unarmed.flags, "in reach").not.toContain("outOfReach");
		expect(unarmed.tags.find((tag) => tag.label === "target")?.value, "helpless +4 within Melee Range").toBe(4);
		const punch = cardState(await attackFromSheet(agent, null, {}));
		expect(punch.bonus, "the attack's bonus").toBe(unarmed.bonus);
		release();
	});

	it("catches up when someone else's condition changes who's in melee", async () => {
		const { rifle, thugToken } = await aiming();
		const other = await importFromPack("npcs", "Thug");
		const source = await other.getTokenDocument({ x: 500, y: 600, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE });
		const [created] = await canvas.scene.createEmbeddedDocuments("Token", [source.toObject()]);
		await waitFor(() => created.object, { message: "the second Thug on the map" });
		thugToken.setTarget(true, { releaseOthers: true });
		await refreshTargeting();
		expect(tagsOf(rowFor(rifle)), "out of melee beside the second Thug").toContain("outOfMelee");
		await addStatus(created.actor, "helpless");
		await waitFor(() => !tagsOf(rowFor(rifle)).includes("outOfMelee"), { message: "the readout to drop firing out of melee" });
		release();
	});

	it("says when the attacker can't attack, as the attack dialog would refuse", async () => {
		const { agent, agentToken, thugToken } = await aiming();
		expect(targetReadouts()[0].block, "free to attack").toBe(null);
		stage("terrified, then walled in (p344)");
		await addStatus(agent, "terrified");
		await refreshTargeting();
		expect(targetReadouts()[0].block, "terrified with room to run").toBe(null);
		await canvas.scene.createEmbeddedDocuments("Wall", [[480, 480, 620, 480], [620, 480, 620, 620], [620, 620, 480, 620], [480, 620, 480, 480]].map((c) => ({
			c, move: CONST.WALL_MOVEMENT_TYPES.NORMAL, sight: CONST.WALL_SENSE_TYPES.NONE
		})));
		await refreshTargeting();
		await waitFor(() => targetReadouts()[0]?.block?.key === "spycraft.combat.terrifiedTrapped", { message: "cornered" });
		await removeStatuses(agent, ["terrified"]);
		stage("a surprise round the agent didn't win (p325)");
		const combat = await fight([agentToken, thugToken], [10, 20]);
		await combat.setFlag(SYSTEM_ID, "surprise", [combat.combatants.find((entry) => entry.tokenId === thugToken.id).id]);
		await combat.startCombat();
		await refreshTargeting();
		await waitFor(() => targetReadouts()[0]?.block?.key === "spycraft.combat.notInSurprise", { message: "left out of the surprise round" });
		release();
	});

	it("clears when the targets go or the setting is off", async () => {
		const { thugToken } = await aiming();
		canvas.tokens.setTargets([]);
		await waitFor(() => !targetReadouts().length, { message: "the readout to clear" });
		expect(document.querySelector("#hud .spycraft-target"), "no labels").toBe(null);
		expect(targetingOverlay()?.lines.size, "no lines").toBe(0);
		thugToken.setTarget(true, { releaseOthers: true });
		await waitFor(() => targetReadouts().length === 1, { message: "the readout back" });
		await setSetting("targetReadout", false);
		await waitFor(() => !targetReadouts().length, { message: "the setting to clear it" });
		await setSetting("targetReadout", true);
		await waitFor(() => targetReadouts().length === 1, { message: "the setting to bring it back" });
		release();
	});

	it("hides targets' DC from players when the GC says so, but never from the GC", async () => {
		const agent = await agentWithGear();
		await givePlayer(agent);
		const thug = await importFromPack("npcs", "Thug");
		const scene = await viewScene([
			{ actor: agent, x: 5, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY },
			{ actor: thug, x: 7, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }
		]);
		// Without token vision the player sees the Thug; the readout leaves out tokens they can't see.
		await scene.update({ tokenVision: false });
		await scene.activate();
		await waitFor(() => asPlayer((id) => canvas.ready && canvas.scene?.id === id && canvas.tokens.placeables.length === 2, scene.id), {
			message: "the player's canvas", timeout: 30_000
		});
		const agentId = tokenOf(agent).id;
		const thugId = tokenOf(thug).id;
		// The player's readout, worked out now on their page: whether each row has a DC.
		const playerDcs = () => asPlayer(async ({ agent: from, thug: to }) => {
			const { refreshTargeting, targetReadouts, targetingOverlay } = await import(`/systems/${game.system.id}/module/actions/targeting.js`);
			canvas.tokens.get(from).control({ releaseOthers: true });
			canvas.tokens.get(to).setTarget(true, { releaseOthers: true });
			await refreshTargeting();
			const rows = targetReadouts()[0]?.rows ?? [];
			return {
				rows: rows.length, dcs: rows.map((row) => row.dc), bonuses: rows.map((row) => row.bonus),
				seen: { controlled: canvas.tokens.controlled.length, targets: game.user.targets.size, visible: canvas.tokens.get(to).isVisible, overlay: Boolean(targetingOverlay()) }
			};
		}, { agent: agentId, thug: thugId });
		const shown = await playerDcs();
		expect(shown.rows, `the player's rows (${JSON.stringify(shown.seen)})`).toBe(3);
		expect(shown.dcs.every((dc) => Number.isFinite(dc)), "DCs shown").toBe(true);
		await setSetting("targetReadoutDefense", false);
		await waitFor(async () => (await playerDcs()).dcs.every((dc) => dc === null), { message: "the player's DCs to go" });
		const hidden = await playerDcs();
		expect(hidden.bonuses, "the bonuses kept").toEqual(shown.bonuses);
		stage("the GC still sees the DC");
		tokenOf(agent).control({ releaseOthers: true });
		tokenOf(thug).setTarget(true, { releaseOthers: true });
		await refreshTargeting();
		expect(targetReadouts()[0].rows.every((row) => Number.isFinite(row.dc)), "the GC's DCs").toBe(true);
		await asPlayer(() => canvas.tokens.setTargets([]));
		release();
	});

	it("leaves nothing behind on another scene", async () => {
		await aiming();
		const before = targetingOverlay()?.container;
		const other = await importFromPack("npcs", "Thug");
		await viewScene([other]);
		expect(before?.destroyed, "the old layer taken down").toBe(true);
		expect(targetingOverlay()?.lines.size ?? 0, "no lines").toBe(0);
		expect(document.querySelector("#hud .spycraft-target"), "no labels").toBe(null);
	});
});
