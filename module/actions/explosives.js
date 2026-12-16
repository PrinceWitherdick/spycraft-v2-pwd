import { appendControls, flagState, flaggedMessages, postCard, postNote, renderCard, toneLine } from "../chat/cards.js";
import { cardState, cardsLinkedTo, watchLinkedChecks } from "../chat/check-card.js";
import { postTaskCard, registerTaskKind } from "../chat/task-card.js";
import { t, warn } from "../i18n.js";
import { askActiveGm } from "../queries.js";
import { cardOutcome } from "../rules/check-card.js";
import { SQUARE_FEET, blastArea, blastFeet, blastIncrement } from "../rules/areas.js";
import { parseDamage } from "../rules/damage.js";
import { bombRules } from "../rules/weapon-quirks.js";
import {
	CAP_SAVE, DEMOLITIONS_KIT, TRIGGERS, bombBlastFeet, bombBuild, bombDamage, capExposure, disarmDc, settingTime, susceptibleTypes, wiring
} from "../rules/explosives.js";
import { SYSTEM_ID } from "../system-id.js";
import { createRegion, pickPoint, placeArea, snapToZero, tokenCenter } from "./area.js";
import { blowUp } from "./building.js";
import { activeCampaign } from "./campaign.js";
import { askNumber, chooseMany, rollSkillCheck } from "./check.js";
import { postResult, rollAmount } from "./check-results.js";
import { onHitLanded } from "./damage.js";
import { damageCarriedItem } from "./item-damage.js";
import { actingActor, actorToken, panToPoint, regionHolds } from "./scene.js";

/**
 * Explosives in play (module/rules/explosives.js, p314–315): setting a charge,
 * mine or bomb with a 1-minute attack check, the charge card that follows it
 * (where it is, what sets it off, its disarm DC), detonating it, disarming it
 * with Security/Disable, timers, tripwires and pressure plates, building a
 * bomb from raw explosives, and the blasting caps and susceptible explosives
 * a character carries going off when hurt.
 */

/** Flag holding a charge card's state, and the part of a check card's state that names its charge. */
const FLAG = "charge";

/** GM query that changes a charge card for a user who doesn't own it. */
const CHARGE_QUERY = `${SYSTEM_ID}.charge`;

/** Region color for a charge. */
const CHARGE_COLOR = "#8b0000";

/** @param {ChatMessage|undefined} message @returns {object|null} */
export const chargeState = (message) => flagState(message, FLAG);

/**
 * Whether a character carries a demolitions kit, without which setting a charge takes −4 (p314).
 * @param {Actor} actor
 * @returns {boolean}
 */
function hasDemolitionsKit(actor) {
	if (actor.system.loadout?.kits?.[DEMOLITIONS_KIT]) return true;
	return actor.items.some((item) => item.type === "kit" && item.system.kit === DEMOLITIONS_KIT && item.system.carried !== false
		&& item.system.condition !== "destroyed");
}

/**
 * The detonators and blasting caps installed in an explosive, with what each is.
 * @param {Actor} actor
 * @param {Item} weapon
 * @returns {{item: Item, part: import("../rules/explosives.js").Detonator}[]}
 */
function installedParts(actor, weapon) {
	return actor.items.filter((item) => item.type === "upgrade" && item.system.installedIn === weapon.id && item.system.condition !== "destroyed")
		.map((item) => ({ item, part: item.system.detonator })).filter((entry) => entry.part);
}

/**
 * What can set an explosive off: a charge's or mine's own detonator, or the triggers of a bomb's detonators (p314).
 * @param {Actor} actor
 * @param {Item} weapon
 * @returns {string[]}
 */
function triggersOf(actor, weapon) {
	if (weapon.system.explosiveForm === "charge") return weapon.system.chargeTriggers;
	const parts = installedParts(actor, weapon).map((entry) => entry.part);
	if (!wiring(parts).ok) return [];
	return TRIGGERS.filter((trigger) => parts.some((part) => part.triggers.includes(trigger)));
}

/* -------------------------------------------- */
/*  Setting a charge                             */
/* -------------------------------------------- */

/**
 * Set an explosive (p314): a raw explosive is built into a bomb first; a charge,
 * mine or bomb is placed on the map and its setting check rolled. The charge
 * card follows the check.
 * @param {Actor} actor
 * @param {Item} weapon
 * @param {(actor: Actor, options: object) => Promise<ChatMessage|null>} rollAttack module/actions/attack.js's.
 * @param {object} [options]
 * @param {{x: number, y: number}|null} [options.point] Where it goes, in pixels, instead of asking; null for nowhere on the map.
 * @returns {Promise<ChatMessage|null>} The charge card.
 */
export async function setCharge(actor, weapon, rollAttack, { point: at } = {}) {
	if (!actor?.isOwner || weapon?.system.category !== "explosive") return null;
	if (weapon.system.explosiveForm === "raw") {
		ui.notifications.info(t("spycraft.explosives.buildFirst", { weapon: weapon.name }));
		return buildBomb(actor, weapon);
	}
	const triggers = triggersOf(actor, weapon);
	if (!triggers.length) return warn("spycraft.explosives.noDetonator", { weapon: weapon.name });
	let point = at === undefined ? null : at;
	if (canvas.ready && at === undefined) {
		point = await pickPoint(weapon.name, 0.5, "charge");
		if (!point) return null;
	}
	if (point && canvas.ready) point = snapToZero(canvas.scene, point, 1);
	const message = await rollAttack(actor, {
		weapon: weapon.id,
		charge: { triggers, directional: weapon.system.directional, kit: hasDemolitionsKit(actor) }
	});
	const setting = cardState(message)?.attack?.charge;
	if (!message || !setting) return message;
	const damage = cardState(message).attack.damage ?? {};
	const state = {
		actor: actor.uuid,
		weapon: { id: weapon.id, name: weapon.name },
		setting: message.id,
		scene: point ? canvas.scene.id : null,
		point,
		rotation: setting.direction ?? null,
		region: null,
		trigger: setting.trigger,
		timer: setting.trigger === "timer" && setting.rounds > 0 && game.combat?.started
			? { combat: game.combat.id, round: game.combat.round + setting.rounds } : null,
		timerRounds: setting.trigger === "timer" ? setting.rounds : 0,
		damage: { formula: damage.formula ?? "", types: damage.types ?? [], ap: damage.ap ?? null, qualities: damage.qualities ?? [], area: damage.area ?? null },
		status: "armed",
		noReflex: [],
		// Explosive Basics: 4 harder to locate (p176; M126). The book prints no locate DC of its own for a charge.
		locateHarder: Number(actor.system?.featEffects?.placedLocateDc) || 0
	};
	if (point) {
		state.region = await createRegion(canvas.scene, {
			name: t("spycraft.explosives.regionName", { weapon: weapon.name }),
			color: CHARGE_COLOR,
			shapes: [{ type: "circle", x: point.x, y: point.y, radius: canvas.scene.grid.size / 2 }],
			visibility: CONST.REGION_VISIBILITY.GAMEMASTER,
			flags: { [SYSTEM_ID]: { chargeRegion: true } }
		});
	}
	const card = await postChargeCard(actor, state);
	// The setting card names its charge card, so changing it changes the charge's DC and time.
	if (message.isOwner) await message.update({ [`flags.${SYSTEM_ID}.check.${FLAG}`]: { message: card.id, kind: "set" } });
	return card;
}

/**
 * Post a charge card: to the GC and its poster, until the GC shows it to everyone.
 * @param {Actor|null} actor
 * @param {object} state
 * @returns {Promise<ChatMessage>}
 */
async function postChargeCard(actor, state) {
	return postCard(actor, await renderChargeCard(state), { mode: "gm", flags: { [FLAG]: state } });
}

/**
 * What a charge's setting check says now: its disarm DC and how long the setting took (p314).
 * @param {object} state
 * @returns {{dc: number|null, rounds: number|null, detonates: boolean}}
 */
function settingOf(state) {
	const card = state.setting ? game.messages.get(state.setting) : null;
	const data = cardState(card);
	if (!data) return { dc: null, rounds: null, detonates: false };
	const outcome = cardOutcome(data);
	return { dc: disarmDc(outcome.result), ...settingTime(outcome) };
}

/**
 * The charge card's HTML.
 * @param {object} state
 * @returns {Promise<string>}
 */
async function renderChargeCard(state) {
	const setting = settingOf(state);
	const lines = [];
	const line = (text, tone) => lines.push(toneLine(text, tone));
	if (state.setting) {
		line(setting.detonates ? t("spycraft.explosives.criticalMiss") : t("spycraft.explosives.settingTime", { rounds: setting.rounds }), setting.detonates ? "bad" : null);
		if (setting.dc != null) line(t("spycraft.explosives.disarmDc", { dc: setting.dc }));
	}
	if (state.trigger) line(t(`spycraft.explosives.triggers.${state.trigger}`, { rounds: state.timerRounds ?? 0, round: state.timer?.round ?? "—" }));
	if (state.locateHarder) line(t("spycraft.explosives.locateHarder", { bonus: state.locateHarder }));
	if (state.cause) line(state.cause, "bad");
	line(t(`spycraft.explosives.status.${state.status}`), { disarmed: "good", detonated: "bad", triggered: "bad" }[state.status]);
	const who = (state.actor ? fromUuidSync(state.actor)?.name : null) ?? "—";
	const damage = state.damage?.formula ? `${state.damage.formula}${state.damage.ap ? ` (AP ${state.damage.ap})` : ""}` : "";
	return renderCard("tagged-card", {
		kind: "charge", icon: "fa-solid fa-bomb", title: state.weapon?.name ?? t("spycraft.explosives.charge"),
		tags: damage ? [who, damage] : [who],
		lines
	});
}

/**
 * Save changes to a charge card and redraw it, asking the active GC when this user doesn't own it.
 * @param {ChatMessage} message
 * @param {object} change
 */
async function updateCharge(message, change) {
	if (!message.isOwner) return askActiveGm(CHARGE_QUERY, { messageId: message.id, change });
	const state = { ...chargeState(message), ...change };
	await message.update({ content: await renderChargeCard(state), [`flags.${SYSTEM_ID}.${FLAG}`]: state });
	if (["disarmed", "detonated"].includes(state.status)) await removeRegion(state);
	return true;
}

/**
 * The GC's side of updateCharge: a player may mark their own charge disarmed (p315), or set off one they may detonate.
 * @param {{messageId: string, change: object}} data
 * @param {{user: User}} context
 * @returns {Promise<boolean>}
 */
async function onChargeQuery({ messageId, change }, { user }) {
	const message = game.messages.get(messageId);
	const state = chargeState(message);
	if (!state || !["disarmed", "detonated"].includes(change?.status)) return false;
	if (!mayDetonate(state, user) && !ownCharge(state, user)) return false;
	await updateCharge(message, { status: change.status });
	return true;
}

/**
 * Take a charge's Region off the map.
 * @param {object} state
 */
async function removeRegion(state) {
	const region = state.region ? fromUuidSync(state.region) : null;
	if (region && (game.user.isGM || region.isOwner)) await region.delete();
}

/** Whether a user set this charge, through a character they own. */
const ownCharge = (state, user = game.user) => Boolean(state.actor && fromUuidSync(state.actor)?.testUserPermission(user, "OWNER"));

/**
 * Whether a user may set a charge off now: the GC always (a booby trap lifted, a tripwire crossed); its setter when
 * it has a remote trigger, or once it's been triggered.
 * @param {object} state
 * @param {User} [user]
 * @returns {boolean}
 */
const mayDetonate = (state, user = game.user) => user.isGM
	|| (ownCharge(state, user) && (state.trigger === "remote" || state.status === "triggered"));

/* -------------------------------------------- */
/*  Keeping a charge up to date                  */
/* -------------------------------------------- */

/**
 * Bring a charge card up to date with its setting check and the checks to disarm it (p314): a critical miss sets it
 * off at once; a disarm check's critical failure sets it off; a success disarms it. Active GC's client.
 * @param {ChatMessage} message
 */
async function syncCharge(message) {
	const state = chargeState(message);
	if (!state || state.status === "detonated") return;
	const change = {};
	if (settingOf(state).detonates && state.status === "armed") {
		Object.assign(change, { status: "triggered", cause: t("spycraft.explosives.causes.criticalMiss"), atActor: true });
	}
	const disarms = cardsLinkedTo(message.id, FLAG).filter((card) => cardState(card)[FLAG].kind === "disarm").map((card) => cardOutcome(cardState(card)));
	const disarmedBy = disarms.some((outcome) => outcome.success === true && !outcome.criticalFailure);
	// A disarmed charge goes off again only when the check that disarmed it turns into a critical failure (its error
	// activated); the setter's own disarm, or another check's success, keeps it safe.
	const live = state.status === "armed" || (state.status === "disarmed" && !state.ownDisarm && !disarmedBy);
	if (live && disarms.some((outcome) => outcome.criticalFailure)) Object.assign(change, { status: "triggered", cause: t("spycraft.explosives.causes.disarmFailed") });
	else if (disarmedBy && state.status === "armed") change.status = "disarmed";
	const content = await renderChargeCard({ ...state, ...change });
	if (foundry.utils.isEmpty(change) && content === message.content) return;
	await updateCharge(message, change);
	if (change.status === "triggered") await whisperGc(state, change.cause);
}

/**
 * Tell the GC a charge has gone off and wants detonating.
 * @param {object} state
 * @param {string} cause
 */
async function whisperGc(state, cause) {
	await postNote(null, t("spycraft.explosives.triggeredNote", { weapon: state.weapon?.name ?? "", cause }), { mode: "gm" });
}

/* -------------------------------------------- */
/*  Detonating and disarming                     */
/* -------------------------------------------- */

/**
 * Set a charge off: its blast where it was set (or on its setter after a critical
 * miss, or on whoever carried it), with its damage rolled now (p314–315, p343).
 * @param {ChatMessage} message
 */
export async function detonateCharge(message) {
	const state = chargeState(message);
	if (!state || state.status === "detonated" || state.status === "disarmed") return null;
	if (!mayDetonate(state)) return warn("spycraft.explosives.cantDetonate");
	const actor = state.actor ? fromUuidSync(state.actor) : null;
	const carrier = state.carrier ? fromUuidSync(state.carrier) : null;
	const atToken = carrier ? actorToken(carrier) : state.atActor ? actorToken(actor) : null;
	const point = atToken ? tokenCenter(atToken) : state.point;
	const sceneId = atToken ? atToken.parent?.id : state.scene;
	if (!point || !canvas.ready || canvas.scene?.id !== sceneId) return warn("spycraft.explosives.wrongScene");
	const damage = state.damage ?? {};
	const rolls = [];
	const amount = damage.formula && Roll.validate(damage.formula) ? await rollAmount(damage.formula, rolls) : 0;
	const area = damage.area ?? blastArea(1);
	// A directional mine sprays one way from where it stands (p314).
	const cone = state.rotation != null && !atToken;
	const toward = cone ? { x: point.x + Math.cos((state.rotation * Math.PI) / 180) * 100, y: point.y + Math.sin((state.rotation * Math.PI) / 180) * 100 } : point;
	// Explosive Basics makes the Reflex saves against an explosive its holder placed 2 harder (p176), not one carried.
	const saveDcBonus = carrier ? 0 : Number(actor?.system?.featEffects?.placedSaveDc) || 0;
	const posted = await placeArea({
		actor: actor ?? carrier, area: cone ? { ...area, kind: "cone" } : area, damage, amount,
		name: state.weapon?.name ?? t("spycraft.explosives.charge"), point: toward, fixed: true, source: message.id, rolls,
		origin: cone ? point : null, noReflex: state.noReflex ?? [], saveDcBonus
	});
	if (posted) await updateCharge(message, { status: "detonated" });
	// An agent setting off an explosive in the public's sight or hearing makes noise (Table 7.7).
	if (posted && actor) {
		const { flagInfraction } = await import("./exposure-flags.js");
		await flagInfraction(actor, "noise", "attackExplosive", t("spycraft.exposureFlags.detonated", { name: actor.name, weapon: state.weapon?.name ?? "" }));
	}
	return posted;
}

/**
 * Disarm a charge: its setter needs no check (p315); anyone else makes a Security/Disable check against the setting
 * result + 4, which the watcher reads (p314). An error lets the setter spend 1 action die to make it a critical
 * failure, as the card's own error button does, and that sets the charge off.
 * @param {ChatMessage} message
 * @param {Actor} actor Who disarms it.
 */
export async function disarmCharge(message, actor) {
	const state = chargeState(message);
	if (!state || state.status !== "armed" || !actor?.isOwner) return null;
	if (state.actor === actor.uuid) {
		await updateCharge(message, { status: "disarmed", ownDisarm: true });
		return postNote(actor, t("spycraft.explosives.disarmedOwn", { name: actor.name, weapon: state.weapon?.name ?? "" }));
	}
	const { dc } = settingOf(state);
	return rollSkillCheck(actor, "security", { check: "disable", attribute: "int", dc, cardExtra: { [FLAG]: { message: message.id, kind: "disarm" } } });
}

/**
 * The character a user disarms with: their selected token's actor, or their own character.
 * @returns {Actor|null}
 */
const disarmer = () => actingActor();

/**
 * Add the charge card's buttons: Detonate, Disarm, Show on the map, and for the GC, show the card to everyone.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateChargeCard(message, html) {
	const state = chargeState(message);
	if (!state || ["detonated", "disarmed"].includes(state.status)) return;
	const controls = [];
	if (mayDetonate(state)) controls.push({ action: "detonate", icon: "fa-solid fa-burst", label: t("spycraft.explosives.detonate") });
	if (state.status === "armed" && state.setting) controls.push({ action: "disarm", icon: "fa-solid fa-scissors", label: t("spycraft.explosives.disarm") });
	if (state.point) controls.push({ action: "show", icon: "fa-solid fa-location-crosshairs", label: t("spycraft.explosives.show") });
	if (game.user.isGM && message.whisper?.length) controls.push({ action: "reveal", icon: "fa-solid fa-eye", label: t("spycraft.explosives.reveal") });
	if (!controls.length) return;
	appendControls(html, controls, "chargeAction", async (button) => {
		const current = game.messages.get(message.id) ?? message;
		switch (button.dataset.chargeAction) {
			case "detonate": return detonateCharge(current);
			case "disarm": {
				const actor = disarmer();
				if (!actor) return warn("spycraft.explosives.noDisarmer");
				return disarmCharge(current, actor);
			}
			case "show": return panToPoint(chargeState(current).scene, chargeState(current).point);
			case "reveal": return current.update({ whisper: [], blind: false });
			default: return null;
		}
	});
}

/* -------------------------------------------- */
/*  Timers and tripwires                         */
/* -------------------------------------------- */

/**
 * The charges still armed on a scene.
 * @param {string} sceneId
 * @returns {ChatMessage[]}
 */
const armedCharges = (sceneId) => flaggedMessages(FLAG).filter((message) => {
	const state = chargeState(message);
	return state?.status === "armed" && (!sceneId || state.scene === sceneId);
});

/**
 * A combat round ends: each timer that has run out goes off (p315). Active GC's client.
 * @param {Combat} combat
 * @param {object} change
 */
async function onCombatRound(combat, change) {
	if (game.user !== game.users.activeGM || !("round" in change)) return;
	for (const message of armedCharges()) {
		const state = chargeState(message);
		if (state.trigger !== "timer" || state.timer?.combat !== combat.id || combat.round < state.timer.round) continue;
		const cause = t("spycraft.explosives.causes.timer");
		await updateCharge(message, { status: "triggered", cause });
		await whisperGc(state, cause);
	}
}

/**
 * A token moved: crossing an armed contact charge's square (a pressure plate or a tripwire) sets it off, unless it's
 * the setter's, who knows where it is (p314–315). The Region may be redrawn to cover a tripwire's run. Active GC's client.
 * @param {TokenDocument} token
 * @param {object} movement
 */
async function onTokenMove(token, movement) {
	if (game.user !== game.users.activeGM || !movement?.passed?.waypoints?.length) return;
	const charges = armedCharges(token.parent?.id).filter((message) => chargeState(message).trigger === "contact");
	if (!charges.length) return;
	const { pathSteps } = await import("./suppression.js");
	const grid = token.parent.grid;
	const points = pathSteps(token, movement).map(({ i, j }) => grid.getCenterPoint({ i, j }));
	for (const message of charges) {
		const state = chargeState(message);
		if (state.actor === token.actor?.uuid) continue;
		const region = state.region ? fromUuidSync(state.region) : null;
		const near = (point) => Math.hypot(point.x - state.point.x, point.y - state.point.y) < grid.size / 2;
		const inside = (point) => (region ? regionHolds(region, point, token.elevation ?? 0) : null) ?? near(point);
		if (!points.some(inside)) continue;
		const cause = t("spycraft.explosives.causes.contact", { name: token.name });
		await updateCharge(message, { status: "triggered", cause });
		await whisperGc(state, cause);
	}
}

/* -------------------------------------------- */
/*  What a character carries                     */
/* -------------------------------------------- */

/**
 * A hit lands on a character: each blasting cap they carry saves against the electrical, fire, collision or falling
 * damage that can set it off, and each susceptible explosive against the types it's vulnerable to. One that fails
 * goes off with them at Ground Zero; one carrying a susceptible explosive gets no Reflex save (p304, p315). A charge
 * card goes to the GC to detonate it, and the item is gone, so it can't go off again.
 * @param {Actor} actor
 * @param {object} hit
 */
async function exposeCarried(actor, hit) {
	if (!actor?.items || !(game.user.isGM || actor.isOwner)) return;
	const types = hit.types?.length ? hit.types : ["lethal"];
	const amount = (hit.amounts ?? []).reduce((sum, value) => sum + Math.max(0, value), 0);
	const total = hit.half ? Math.floor(amount / 2) : amount;
	if (total <= 0) return;
	for (const item of [...actor.items]) {
		// The hit is an owner's half of the damage to this item, taken with Mother Hen: the item saves against the rest
		// where that damage was dealt, so this hit mustn't expose it again (p199; module/actions/own-gear.js answerShield).
		// A favored item set aside for the mission is out of reach, as if not carried (p199; the gear data model's setAside).
		if (item.system.carried === false || item.system.setAside || item.system.condition === "destroyed" || item.uuid === hit.spare) continue;
		const part = item.type === "upgrade" ? item.system.detonator : null;
		const susceptible = item.type === "weapon" && item.system.category === "explosive" ? susceptibleTypes(item.system.qualityList) : [];
		const against = part?.cap ? capExposure(part, types, total) : susceptible.some((type) => types.includes(type)) ? total : null;
		if (against == null) continue;
		// Its owner may take half the damage with Mother Hen, and the item saves against the rest (p199; M92).
		// The cap's or explosive's own rule calls for the save, so electrical damage reaches it whatever repairs it (p314, p338).
		// An explosive saves with its own bonus and Mother Hen's +4 for a Possession (repair.js saveBonusOf, p199).
		const save = await damageCarriedItem(item, against, { types, ...(part?.cap ? { bonus: CAP_SAVE } : {}), setOff: true });
		if (save.spared) {
			await postNote(actor, t("spycraft.ownGear.itemSpared", { name: item.name }), { mode: "gm" });
			continue;
		}
		const { dc, total: result } = save;
		const name = item.name;
		if (!save.failed) {
			await postNote(actor, t("spycraft.explosives.carriedHolds", { name: actor.name, item: name, result, dc }), { mode: "gm" });
			continue;
		}
		const spec = parseDamage(item.system.damage);
		const qualities = item.system.qualityList ?? [];
		const blast = qualities.find((quality) => quality.code === "BLS")?.param;
		const state = {
			actor: actor.uuid, carrier: actor.uuid, weapon: { id: item.id, name }, setting: null, scene: actorToken(actor)?.parent?.id ?? null,
			point: null, rotation: null, region: null, trigger: null, timer: null,
			damage: {
				formula: spec.formula, types: spec.types.includes("lethal") ? ["explosive"] : spec.types, ap: spec.ap, qualities: qualities.map((quality) => quality.code),
				area: blastArea(blastIncrement(blast, { scale: activeCampaign().blastIncrement ?? 1 }), blastFeet(blast) ?? SQUARE_FEET)
			},
			status: "triggered",
			cause: t("spycraft.explosives.causes.carried", { name: actor.name, item: name, result, dc }),
			noReflex: susceptible.length ? [actor.uuid] : []
		};
		await postChargeCard(actor, state);
		await item.delete();
	}
}

/* -------------------------------------------- */
/*  Building a bomb                              */
/* -------------------------------------------- */

/**
 * Build a bomb from a raw explosive (p315): the builder picks how many units, from every pick of it they carry, and which of their detonators and
 * blasting caps go in, each detonator with a cap of its kind. The Science/Chemistry Complex Task's card goes to
 * the GC's client to post; once complete, the bomb is made and the parts installed in it.
 * @param {Actor} actor
 * @param {Item} weapon The raw explosive.
 * @returns {Promise<ChatMessage|null>}
 */
export async function buildBomb(actor, weapon) {
	if (!actor?.isOwner || weapon?.system.explosiveForm !== "raw") return null;
	const parts = actor.items.filter((item) => item.type === "upgrade" && item.system.detonator && !item.system.installedIn);
	if (!parts.some((item) => !item.system.detonator.cap) || !parts.some((item) => item.system.detonator.cap)) {
		return warn("spycraft.explosives.needParts", { weapon: weapon.name });
	}
	const owned = unitsOf(rawStock(actor, weapon));
	const units = await askNumber({
		title: t("spycraft.explosives.buildTitle", { weapon: weapon.name }), label: t("spycraft.explosives.units"), hint: t("spycraft.explosives.buildHint"),
		value: 1, min: 1, max: owned, icon: "fa-solid fa-bomb"
	});
	if (units === null) return null;
	const count = Math.max(1, Math.trunc(units) || 1);
	if (count > owned) return warn("spycraft.explosives.notEnoughUnits", { weapon: weapon.name, units: owned });
	const picked = await chooseMany({
		title: t("spycraft.explosives.buildParts"), icon: "fa-solid fa-bomb", hint: t("spycraft.explosives.partsHint"),
		entries: parts.map((item) => ({ id: item.id, label: item.name })), ok: t("spycraft.explosives.build")
	});
	if (!picked?.size) return null;
	const chosen = parts.filter((item) => picked.has(item.id));
	const wired = wiring(chosen.map((item) => item.system.detonator));
	if (!wired.ok) return warn(wired.detonators ? "spycraft.explosives.unpaired" : "spycraft.explosives.needParts", { weapon: weapon.name });
	const build = bombBuild({
		explosive: { complexity: weapon.system.complexity, caliber: weapon.system.caliber },
		parts: chosen.map((item) => ({ complexity: item.system.complexity, caliber: item.system.caliber })),
		units: count
	});
	const bomb = { explosive: weapon.id, units: count, parts: chosen.map((item) => item.id), error: build.error, made: null };
	const task = {
		actor: actor.uuid, skill: "science", check: "chemistry", attribute: "int", dc: build.dc, challenges: build.challenges,
		name: t("spycraft.explosives.bombTask", { weapon: weapon.name, units: count }), bomb
	};
	return postTaskCard(task);
}

/** An item's name without the quantity a pick brings, "(×2)". */
const bareName = (name) => name.replace(/\s*\(×\d+\)\s*$/, "");

/** The units of raw explosive an owned item holds: its quantity, one 50-lb. bucket of ANFO a unit (p314). */
const quantityOf = (item) => Math.max(1, Math.trunc(item.system.quantity ?? 1) || 1);

/**
 * The owned items of a raw explosive a bomb may draw on: this one first, then the other picks of the same explosive.
 * @param {Actor} actor
 * @param {Item} weapon
 * @returns {Item[]}
 */
function rawStock(actor, weapon) {
	const bare = bareName(weapon.name);
	const others = actor.items.filter((item) => item.id !== weapon.id && item.type === "weapon" && item.system.explosiveForm === "raw"
		&& item.system.carried !== false && bareName(item.name) === bare);
	return [weapon, ...others];
}

/**
 * The units of raw explosive some items hold together.
 * @param {Item[]} stock
 * @returns {number}
 */
const unitsOf = (stock) => stock.reduce((sum, item) => sum + quantityOf(item), 0);

/**
 * Make the bomb a finished build calls for (p315): a weapon carrying the explosive's columns with its damage and
 * blast grown by the units, and the chosen detonators and caps installed in it. The units go into it, from the
 * explosive built with first, then its other picks: each keeps what's left, or is gone. Active GC's client.
 * @param {Actor} actor
 * @param {object} bomb The task card's `bomb`.
 * @returns {Promise<string|null>} The bomb's id.
 */
export async function makeBomb(actor, bomb) {
	const explosive = actor?.items.get(bomb.explosive);
	if (!explosive) return null;
	const stock = rawStock(actor, explosive);
	if (unitsOf(stock) < bomb.units) return warn("spycraft.explosives.notEnoughUnits", { weapon: explosive.name, units: unitsOf(stock) });
	const source = explosive.toObject();
	// The dice grow; whatever follows them, a damage type or armor-piercing, stays.
	const printed = String(explosive.system.damage ?? "");
	const dice = printed.match(/^\s*\d+d\d+(?:\s*\+\s*\d+)?/)?.[0] ?? "";
	const grown = dice ? bombDamage(dice.trim(), bomb.units) : "";
	const qualities = explosive.system.qualities.replace(/BLS \(([^)]*)\)/, (match, param) => {
		const feet = bombBlastFeet(param, bomb.units);
		return feet ? `BLS (${feet} ft.)` : match;
	});
	const bare = bareName(explosive.name);
	const name = t("spycraft.explosives.bombName", { weapon: bare, units: bomb.units });
	const [made] = await actor.createEmbeddedDocuments("Item", [{
		...source, _id: undefined, name,
		system: {
			...source.system, explosive: "bomb", damage: dice ? `${grown}${printed.slice(printed.indexOf(dice) + dice.length)}` : printed,
			// A thermite bomb's fire still lasts as thermite's does (p315; M81).
			qualities, quantity: 1, weight: (explosive.system.weight ?? 0) * bomb.units, rules: bombRules(source.system.rules), rulesVersion: 0,
			source: explosive.system.source
		}
	}]);
	if (!made) return null;
	const updates = bomb.parts.filter((id) => actor.items.get(id)).map((id) => ({ _id: id, "system.installedIn": made.id }));
	if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
	const used = [];
	const kept = [];
	let needed = bomb.units;
	for (const item of stock) {
		if (needed <= 0) break;
		const taken = Math.min(needed, quantityOf(item));
		needed -= taken;
		const left = quantityOf(item) - taken;
		if (left > 0) kept.push({ _id: item.id, name: left > 1 ? `${bare} (×${left})` : bare, "system.quantity": left });
		else used.push(item.id);
	}
	if (kept.length) await actor.updateEmbeddedDocuments("Item", kept);
	if (used.length) await actor.deleteEmbeddedDocuments("Item", used);
	return made.id;
}

/**
 * A bomb's build on its Complex Task card (module/chat/task-card.js, p315): its builder may post it, each Challenge
 * takes the components' highest complexity error range, and the bomb is made once it's complete, once.
 * @type {import("../chat/task-card.js").TaskKind}
 */
const BOMB_TASK = {
	lines: (state) => [
		...(state.bomb?.made ? [{ text: t("spycraft.explosives.bombMade"), tone: "good" }] : []),
		...(state.bomb?.error ? [{ text: t("spycraft.explosives.bombError", { error: state.bomb.error }) }] : [])
	],
	error: (state) => state.bomb?.error ?? 0,
	mayPost: (state, actor) => Boolean(actor?.isOwner),
	async onComplete(state, actor) {
		if (!state.bomb || state.bomb.made || !actor) return null;
		const made = await makeBomb(actor, state.bomb);
		return made ? { bomb: { ...state.bomb, made } } : null;
	},
	// A critical failure that takes the Challenges below 0 sets the explosive off on its builder, with its full effect
	// (p152): the bomb's damage and blast, grown by its units as a finished one's would be. Running out of time isn't one.
	async onFailed(state, progress) {
		if (progress?.late) return;
		const actor = fromUuidSync(state.actor);
		const explosive = actor?.items.get(state.bomb?.explosive ?? "");
		if (!explosive || state.bomb.made) return;
		const units = state.bomb.units ?? 1;
		const printed = String(explosive.system.damage ?? "").match(/^\s*\d+d\d+(?:\s*\+\s*\d+)?/)?.[0]?.trim() ?? "";
		const formula = printed ? bombDamage(printed, units) : "";
		const blast = (explosive.system.qualityList ?? []).find((quality) => quality.code === "BLS");
		const feet = blast ? bombBlastFeet(blast.param, units) : null;
		const rolls = [];
		const line = formula && Roll.validate(formula)
			? await blowUp(actor, formula, state.name || explosive.name, rolls, blastIncrement(feet ? `${feet} ft.` : blast?.param ?? ""))
			: t("spycraft.building.blastNothing");
		await postResult(actor, t("spycraft.explosives.bombFailed", { weapon: explosive.name }), [line], rolls);
	}
};

/** Called during init. */
export function registerExplosives() {
	registerTaskKind("bomb", BOMB_TASK);
	CONFIG.queries[CHARGE_QUERY] = onChargeQuery;
	Hooks.on("renderChatMessageHTML", activateChargeCard);
	watchLinkedChecks(FLAG, syncCharge);
	Hooks.on("updateCombat", onCombatRound);
	Hooks.on("moveToken", onTokenMove);
	onHitLanded(exposeCarried);
}
