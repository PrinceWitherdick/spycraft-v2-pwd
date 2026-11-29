import { postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { qualityValue } from "../rules/gear-codes.js";
import {
	CLOCKWORK, GUN_PROFICIENCIES, LAST_FIRED_FLAG, SPRING, SWITCH_TIME, clockworkHolds, isSuppressor, manualActionCost, singleShot, singleShotBarred,
	subsonicRound, suppressorBurns, windActions, windProgress, wrongAmmo
} from "../rules/weapon-quirks.js";
import { parseDamage } from "../rules/damage.js";
import { CYLINDER_TURN, cylinderRuns, magazineSwitchTime, turnCylinder } from "../rules/ammo.js";
import { button, registerGearPlay } from "../sheets/gear-play.js";
import { SYSTEM_ID } from "../system-id.js";
import { postResult } from "./check-results.js";
import { combatantOf, shotClock } from "./initiative.js";
import { readyToUse } from "./readiness.js";
import { destroyedUpdate } from "./repair.js";
import { registerItemDefense } from "./item-defense.js";
import { registerAttackStep } from "./attack-steps.js";

/**
 * M81: one-off weapon rules, the Foundry side (module/rules/weapon-quirks.js).
 * - A Striker's spring (p312): a reload leaves it unwound (module/actions/ammo.js), the attack is refused until it's
 *   wound, and the gear sheet's button winds it a full action at a time in a fight.
 * - A SPAS-12's or SPAS-15's pump action (p312): the gear sheet's button switches it, a half action with it held ready.
 *   Switched, its own rules give it manual action (−2) and 1 less error range (module/data-models/gear.js).
 * - An M2hB's slow Single-Shot fire (p313): the round it last fired that way is kept on the weapon, and a Single-Shot
 *   attack the next round is refused. Burst and Full Auto aren't limited.
 * - A Hecate II's suppressor (p310): a round that isn't subsonic fired through a fitted suppressor destroys it.
 * - Manual action (p304): the first attack since a reload costs no Initiative. The magazine of each attack is kept on
 *   the weapon; a reload gives it a new one.
 * Thermite's and white phosphorus' lasting fire is module/actions/hazards.js's.
 */

/** Weapon flags: the magazine its last attack was fired from, and the fight and round it last fired Single-Shot. */
export const FIRED_FLAG = "firedMagazine";
export const SINGLE_FLAG = "singleShot";

/**
 * The fight and round a character is in, or null outside a started fight.
 * @param {Actor} actor
 * @returns {{combat: string, round: number}|null}
 */
function roundOf(actor) {
	const combat = combatantOf(actor)?.combat;
	return combat?.started ? { combat: combat.id, round: combat.round } : null;
}

/**
 * Count an action against a character's round, in a started fight only.
 * @param {Actor} actor
 * @param {"half"|"full"} time
 * @returns {Promise<boolean>} Whether it was counted.
 */
async function spend(actor, time) {
	if (!combatantOf(actor)?.combat?.started) return false;
	const { takeAction } = await import("./combat-actions.js");
	await takeAction(actor, time);
	return true;
}

/**
 * Why a weapon can't fire this attack now, if it can't: a spring not wound since the reload (p312), or Single-Shot fire
 * the round after it last fired that way (p313).
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @param {{mode: string, action: string}} attack
 * @returns {{key: string, data: object}|null} A warning's key and data.
 */
export function quirkBlock(actor, weapon, { mode, action }) {
	const quirks = weapon?.system?.quirks;
	if (!quirks) return null;
	if (quirks.spring && weapon.system.unwound) return { key: "spycraft.quirks.unwound", data: { weapon: weapon.name } };
	if (singleShotBarred({ slowSingle: quirks.slowSingle, mode, action, now: roundOf(actor), last: weapon.getFlag(SYSTEM_ID, SINGLE_FLAG) })) {
		return { key: "spycraft.quirks.slowSingle", data: { weapon: weapon.name } };
	}
	return null;
}

/**
 * What manual action costs this attack's count (p304): nothing on the first attack since a reload.
 * @param {Item|null} weapon
 * @returns {number} The MAC value to charge, 0 for none.
 */
export function manualCost(weapon) {
	const manual = qualityValue(weapon?.system?.qualityList ?? [], "MAC");
	if (!manual) return 0;
	return manualActionCost(manual, { magazine: weapon.system.magazine ?? "", firedFrom: weapon.getFlag(SYSTEM_ID, FIRED_FLAG) });
}

/**
 * What a reload does to a weapon's quirks (p312): a spring weapon's spring needs winding again.
 * @param {Item} weapon
 * @returns {object} More for the reload's own update of the weapon.
 */
export const reloadQuirks = (weapon) => (weapon?.system?.quirks?.spring ? { "system.unwound": true, "system.windSpent": 0 } : {});

/**
 * Whether a gun is fired through a suppressor: one built in (its `suppressed` quirk), or an intact one fitted (p303).
 * @param {Actor|null} actor
 * @param {Item|null} weapon
 * @returns {boolean}
 */
export function suppressorFitted(actor, weapon) {
	if (!weapon || weapon.type !== "weapon") return false;
	if (weapon.system?.quirks?.suppressed) return true;
	return (actor?.items ?? []).some((item) => item.type === "upgrade" && item.system.installedIn === weapon.id
		&& item.system.condition === "intact" && isSuppressor(item.name));
}

/**
 * After an attack is made with a weapon: the magazine it was fired from, for manual action (p304); the round of a slow
 * weapon's Single-Shot fire (p313); and a suppressor a round that isn't subsonic destroys (p310).
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @param {object} attack
 * @param {string} attack.mode
 * @param {string} attack.action
 * @param {string} [attack.load] The round loaded's load (module/actions/ammo.js ammoProfile).
 */
export async function afterQuirkAttack(actor, weapon, { mode, action, load = "", kind = "" }) {
	if (!weapon?.isOwner || weapon.type !== "weapon") return;
	const quirks = weapon.system.quirks ?? {};
	const flags = {};
	if (qualityValue(weapon.system.qualityList ?? [], "MAC") && weapon.getFlag(SYSTEM_ID, FIRED_FLAG) !== (weapon.system.magazine ?? "")) {
		flags[FIRED_FLAG] = weapon.system.magazine ?? "";
	}
	const now = roundOf(actor);
	if (quirks.slowSingle && now && singleShot(mode, action)) flags[SINGLE_FLAG] = now;
	// A gun's shot, for how loud it was and whether its tracers gave the shooter away (p121, p303, p321, p323; M119).
	const subsonic = subsonicRound({ load, weaponName: weapon.name });
	if (GUN_PROFICIENCIES.includes(weapon.system.proficiency)) {
		flags[LAST_FIRED_FLAG] = {
			...shotClock(actor), subsonic,
			suppressed: suppressorFitted(actor, weapon), burst: mode === "B" || ["autofire", "strafe"].includes(action), tracer: kind === "tracer"
		};
	}
	if (Object.keys(flags).length) await weapon.update({ [`flags.${SYSTEM_ID}`]: flags });
	if (!quirks.subsonicSuppressor) return;
	const fitted = (actor.items ?? []).filter((item) => item.type === "upgrade" && item.system.installedIn === weapon.id
		&& item.system.condition === "intact" && isSuppressor(item.name));
	if (!suppressorBurns({ subsonicSuppressor: true, suppressed: fitted.length > 0, subsonic })) return;
	await actor.updateEmbeddedDocuments("Item", fitted.map((item) => ({ _id: item.id, ...destroyedUpdate(item) })));
	await postNote(actor, t("spycraft.quirks.suppressorDestroyed", { weapon: weapon.name, suppressor: fitted.map((item) => item.name).join(", ") }));
}

/* -------------------------------------------- */
/*  M119: Clockwork Action and the duckbill      */
/* -------------------------------------------- */

/**
 * Clockwork Action's die on an error (p318): 1d6, whose even result keeps the error from being activated as a critical
 * failure. The card keeps it (`errorGuard`), which module/rules/check-card.js reads.
 * @returns {Promise<{roll: number, held: boolean}>}
 */
export async function clockworkRoll() {
	const roll = await new Roll(CLOCKWORK.die).evaluate();
	return { roll: roll.total, held: clockworkHolds(roll.total) };
}

/**
 * A round a duckbill can't take fired through it (p318): the attack fails, the duckbill is destroyed, and the shotgun
 * makes a Damage save against the round's most damage. The round fired isn't counted off here.
 * @param {Actor} actor
 * @param {Item} weapon
 * @param {{damage?: string|null, kind: string, item?: Item|null}} profile module/actions/ammo.js ammoProfile's.
 * @returns {Promise<null>} No attack card.
 */
export async function duckbillMisfire(actor, weapon, profile) {
	const lines = [t("spycraft.quirks.duckbill.misfire", { name: actor.name, weapon: weapon.name, ammo: profile.item?.name ?? t(`spycraft.ammo.kinds.${profile.kind}`) })];
	if (weapon.isOwner) {
		const bills = (actor.items ?? []).filter((item) => item.type === "upgrade" && item.system.installedIn === weapon.id && item.system.condition === "intact"
			&& [item.system.rules ?? []].flat().some((rule) => rule.kind === "effect" && rule.key === "ammoOnly"));
		if (bills.length) await actor.updateEmbeddedDocuments("Item", bills.map((item) => ({ _id: item.id, ...destroyedUpdate(item) })));
		// The round's own damage when it prints one, otherwise the gun's.
		const own = parseDamage(profile.damage ?? "");
		const formula = own.formula && !own.modifier ? own.formula : parseDamage(weapon.system.damageText ?? weapon.system.damage ?? "").formula;
		const most = formula && Roll.validate(formula) ? (await new Roll(formula).evaluate({ maximize: true })).total : 0;
		const { damageCarriedItem } = await import("./item-damage.js");
		const saved = await damageCarriedItem(weapon, most);
		if (saved.failures) await weapon.update({ "system.failedSaves": (weapon.system.failedSaves ?? 0) + saved.failures });
		lines.push(t(saved.failed ? "spycraft.quirks.duckbill.failed" : "spycraft.quirks.duckbill.saved", { weapon: weapon.name, damage: most, dc: saved.dc, total: saved.total ?? "—" }));
	}
	await postResult(actor, weapon.name, lines);
	return null;
}

/* -------------------------------------------- */
/*  The gear sheet                               */
/* -------------------------------------------- */

/**
 * Wind a weapon's spring (p312): a full action at a time in a fight, 2 of them below Strength 11; outside a fight all
 * at once.
 * @param {Item} weapon
 */
async function windSpring(weapon) {
	const actor = weapon.parent;
	if (!actor?.isOwner || !weapon.system.quirks?.spring) return;
	if (!weapon.system.unwound) return warn("spycraft.quirks.alreadyWound", { weapon: weapon.name });
	const needed = windActions(actor.system.attributes?.str?.value);
	const fighting = await spend(actor, "full");
	const progress = windProgress(needed, fighting ? (weapon.system.windSpent ?? 0) + 1 : needed);
	if (progress.done) {
		await weapon.update({ "system.unwound": false, "system.windSpent": 0 });
		return postResult(actor, weapon.name, [t("spycraft.quirks.wound", { name: actor.name, weapon: weapon.name })]);
	}
	await weapon.update({ "system.windSpent": progress.spent });
	return postResult(actor, weapon.name, [t("spycraft.quirks.winding", { name: actor.name, weapon: weapon.name, spent: progress.spent, needed })]);
}

/**
 * Switch a weapon to its other way of working, or back (p312): a half action, with the weapon held ready.
 * @param {Item} weapon
 */
async function switchOperation(weapon) {
	const actor = weapon.parent;
	const way = weapon.system.quirks?.switchTo;
	if (!actor?.isOwner || !way) return;
	// A choice made as it's bought (the G36's sight, p310; M119) is changed outside a fight, for no action.
	// A way of working the book gives no time for (the ranged stun gun, melee or fired, p252; M137) is free.
	if (weapon.system.quirks.switchFree) {
		// Nothing to spend.
	} else if (weapon.system.quirks.switchChoice) {
		if (combatantOf(actor)?.combat?.started) return warn("spycraft.quirks.choiceInFight", { weapon: weapon.name });
	} else {
		if (!readyToUse(weapon)) return warn("spycraft.quirks.switchReady", { weapon: weapon.name });
		// A day/night sight's eyepieces take 2 half actions to swap, spent together (p318; M146).
		await spend(actor, weapon.system.quirks.switchHalves > 1 ? "full" : SWITCH_TIME);
	}
	const switched = !weapon.system.switched;
	await weapon.update({ "system.switched": switched });
	return postResult(actor, weapon.name, [t(switched ? `spycraft.quirks.switched.${way}` : `spycraft.quirks.switchedBack.${way}`, { name: actor.name, weapon: weapon.name })]);
}

/**
 * What a stockpile of a weapon is called on its sheet: the ammunition item, or the one it came with (M146).
 * @param {Actor} actor
 * @param {Item} weapon
 * @param {string} id "" for the stockpile it came with.
 * @returns {string}
 */
function stockpileName(actor, weapon, id) {
	const item = actor?.items?.get(id || weapon.system.stockpileAmmo);
	return item?.type === "ammunition" ? item.name : t("spycraft.ammo.included");
}

/**
 * Switch a twin-magazine weapon to its other magazine (p312; M146): a free action with its proficiency, a half action
 * without. The two magazines' shots, rounds and ids swap places, so the attack and the Reload read the one switched to.
 * @param {Item} weapon
 */
async function switchMagazine(weapon) {
	const actor = weapon.parent;
	const system = weapon.system;
	if (!actor?.isOwner || !system.quirks?.twin || !system.otherMagazine) return;
	const { basicsFor } = await import("./attack/weapons.js");
	const time = magazineSwitchTime(basicsFor(actor, weapon).trained);
	if (time !== "free") await spend(actor, time);
	await weapon.update({
		"system.shots": system.otherMagazine.loaded, "system.loadedAmmo": system.secondAmmo, "system.magazine": system.secondMagazine,
		"system.secondShots": system.ammoState.loaded, "system.secondAmmo": system.loadedAmmo, "system.secondMagazine": system.magazine
	});
	return postResult(actor, weapon.name, [t(`spycraft.quirks.magazines.switched${time === "free" ? "Free" : ""}`, {
		name: actor.name, weapon: weapon.name, ammo: stockpileName(actor, weapon, system.secondAmmo), loaded: system.otherMagazine.loaded
	})]);
}

/**
 * Turn a revolving launcher's cylinder so a round of another kind fires next (p316; M146): a half action in a fight.
 * With more than one other kind loaded, the user picks it.
 * @param {Item} weapon
 */
async function turnWeaponCylinder(weapon) {
	const actor = weapon.parent;
	const rounds = weapon.system.cylinder;
	if (!actor?.isOwner || !rounds?.length) return;
	const kinds = [...new Set(rounds)].filter((id) => id !== rounds[0]);
	if (!kinds.length) return warn("spycraft.quirks.cylinder.oneKind", { weapon: weapon.name });
	let id = kinds[0];
	if (kinds.length > 1) {
		const { formDialog } = await import("./check.js");
		const form = await formDialog("turn-cylinder", {
			options: kinds.map((value) => ({ value, label: t("spycraft.quirks.cylinder.option", { ammo: stockpileName(actor, weapon, value), count: rounds.filter((round) => round === value).length }) }))
		}, t("spycraft.quirks.cylinder.title", { weapon: weapon.name }), { label: t("spycraft.quirks.cylinder.turn"), icon: "fa-solid fa-arrows-spin", okIcon: "fa-solid fa-arrows-spin", width: 360 });
		if (!form) return;
		id = kinds.includes(form.next ?? "") ? form.next : kinds[0];
	}
	const turned = turnCylinder(rounds, id);
	if (!turned) return;
	await spend(actor, CYLINDER_TURN);
	// A new magazine id: shots given back by a card deleted from before the turn would go in the wrong chambers.
	await weapon.update({ "system.chambers": turned, "system.magazine": foundry.utils.randomID() });
	return postResult(actor, weapon.name, [t("spycraft.quirks.cylinder.turned", { name: actor.name, weapon: weapon.name, ammo: stockpileName(actor, weapon, id) })]);
}

/**
 * The gear sheet's lines and buttons for a weapon's quirks.
 * @param {Item} item
 * @param {import("../sheets/gear-play.js").GearPlayHelpers} helpers
 */
function quirksPlay(item, { actor, editable }) {
	const quirks = item.type === "weapon" ? item.system.quirks : null;
	if (!quirks) return null;
	const lines = [];
	const buttons = [];
	if (quirks.spring) {
		const needed = windActions(actor?.system?.attributes?.str?.value);
		lines.push(t(item.system.unwound ? "spycraft.quirks.unwoundLine" : "spycraft.quirks.woundLine", { needed, strength: SPRING.strength }));
		if (item.system.unwound && item.system.windSpent) lines.push(t("spycraft.quirks.windingLine", { spent: item.system.windSpent, needed }));
		if (editable && item.system.unwound) buttons.push(button("windSpring", "spycraft.quirks.wind", "fa-solid fa-arrows-spin"));
	}
	if (quirks.switchTo) {
		const way = quirks.switchTo;
		lines.push(t(item.system.switched ? `spycraft.quirks.switchedLine.${way}` : `spycraft.quirks.unswitchedLine.${way}`));
		if (editable) buttons.push(button("switchOperation", item.system.switched ? `spycraft.quirks.switchBack.${way}` : `spycraft.quirks.switchTo.${way}`, "fa-solid fa-right-left"));
	}
	if (quirks.slowSingle) lines.push(t("spycraft.quirks.slowLine"));
	if (quirks.subsonicSuppressor) lines.push(t("spycraft.quirks.suppressorLine"));
	if (quirks.lastingFire) lines.push(t(`spycraft.quirks.lastingLine.${quirks.lastingFire}`));
	// M119: Clockwork Action, a duckbill, and an underbarrel launcher and the rifle it's mounted on (p272, p318).
	if (quirks.errorGuard) lines.push(t("spycraft.quirks.clockworkLine"));
	if (quirks.ammoOnly?.length) lines.push(t("spycraft.quirks.duckbill.line"));
	if (item.system.launcher) {
		const host = item.system.mountedHost ? actor?.items?.get(item.system.mountedHost) : null;
		lines.push(host ? t("spycraft.quirks.launcher.mounted", { host: host.name })
			: t(item.system.mayFire ? "spycraft.quirks.launcher.standalone" : "spycraft.quirks.launcher.unmounted"));
	}
	if (item.system.launcherRecoilCut) lines.push(t("spycraft.quirks.launcher.recoil", { cut: item.system.launcherRecoilCut }));
	// M146: the other magazine, and the cylinder's rounds in the order they fire (p312, p316).
	const other = item.system.otherMagazine;
	if (quirks.twin && other) {
		lines.push(t("spycraft.quirks.magazines.line", {
			ammo: stockpileName(actor, item, item.system.loadedAmmo), loaded: item.system.ammoState.loaded,
			other: stockpileName(actor, item, other.ammo), otherLoaded: other.loaded, capacity: other.capacity
		}));
		if (editable) buttons.push(button("switchMagazine", "spycraft.quirks.magazines.switch", "fa-solid fa-right-left"));
	}
	const rounds = item.system.cylinder;
	if (quirks.cylinder && rounds) {
		const runs = cylinderRuns(rounds).map((run) => t("spycraft.quirks.cylinder.run", { ammo: stockpileName(actor, item, run.id), count: run.count }));
		lines.push(runs.length ? t("spycraft.quirks.cylinder.line", { rounds: runs.join(", ") }) : t("spycraft.quirks.cylinder.empty"));
		if (editable && new Set(rounds).size > 1) buttons.push(button("turnCylinder", "spycraft.quirks.cylinder.turn", "fa-solid fa-arrows-spin"));
	}
	return lines.length || buttons.length ? { lines, buttons } : null;
}

/** Called during init. */
export function registerWeaponQuirks() {
	registerGearPlay("weaponQuirks", { order: 85, context: quirksPlay, actions: { windSpring, switchOperation, switchMagazine, turnCylinder: turnWeaponCylinder } });
	// A threat may strike a target's flamethrower instead (p316; M119).
	registerItemDefense();
	// The attack's steps (module/actions/attack-steps.js). A duckbill fed anything but shot, flechette or rock salt: the
	// attack fails, it's destroyed and the gun saves (p318; M119). Before Gladiators' Stand Off.
	registerAttackStep("duckbill", {
		order: 10,
		open: async ({ actor, weapon, profile }) => (wrongAmmo(weapon?.system?.quirks?.ammoOnly, profile.kind, weapon?.name)
			? { stop: true, result: await duckbillMisfire(actor, weapon, profile) } : undefined)
	});
	// A Striker's spring wound since its reload, and an M2hB's Single-Shot fire every other round (p312–313; M81). After
	// Vitalize's teammate. The attack is refused with no result, so a caller that paid for it (a gadget's charge) refunds.
	registerAttackStep("quirkBlock", {
		order: 20,
		chosen: ({ actor, weapon, untargeted, mode, action }) => {
			const quirk = untargeted ? null : quirkBlock(actor, weapon, { mode, action });
			if (!quirk) return undefined;
			warn(quirk.key, quirk.data);
			return { stop: true, result: null };
		}
	});
	// Clockwork Action: an error rolls 1d6, and an even result keeps it from becoming a critical failure (p318; M119). Its
	// note goes on the card's own list, which a flurry's further cards share.
	registerAttackStep("clockwork", {
		rolled: async ({ weapon, card, natural }) => {
			if (!(weapon?.system?.quirks?.errorGuard && natural <= card.error)) return undefined;
			const guard = await clockworkRoll();
			card.attack.notes.push(t(guard.held ? "spycraft.quirks.clockworkHeld" : "spycraft.quirks.clockworkOpen", { roll: guard.roll }));
			return { errorGuard: guard };
		}
	});
	// The magazine fired from, for manual action, an M2hB's Single-Shot round, and a Hecate II's suppressor (p304, p310,
	// p313; M81). After the Feint and the stance, before tracers and a thrown grenade, which may take the weapon away.
	registerAttackStep("quirkRecord", {
		order: 30,
		after: async ({ actor, weapon, purpose, mode, action, profile }) => {
			if (purpose === "attack" && weapon) await afterQuirkAttack(actor, weapon, { mode, action, load: profile.load, kind: profile.kind });
		}
	});
}
