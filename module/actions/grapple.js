import { postDamageCard } from "../chat/damage-card.js";
import { t, warn } from "../i18n.js";
import { DAMAGE_KINDS } from "../rules/damage.js";
import {
	GRAPPLE,
	availableBenefits,
	benefitCount,
	benefitEffect,
	benefitNeedsMet,
	canGrapple,
	grappleModifiers,
	grappleRecord,
	grapplingWith,
	inGrapple,
	releaseHold,
	startOutcome,
	takeHold,
	withModifier
} from "../rules/grapple.js";
import { SYSTEM_ID } from "../system-id.js";
import { standardDamage } from "./attack.js";
import { chooseOption } from "./check.js";
import { actorRules } from "./feat-rules.js";
import { hitSaves } from "../rules/feat-rules.js";
import { addStatuses, hasCondition, removeStatuses } from "./conditions.js";
import { contestsOf, postContest, registerContestKind } from "./contest.js";
import { actorToken } from "./scene.js";
import { spreadByTouch } from "./hazards.js";

/**
 * Grapples (p359–360). The attack dialog's Grapple action posts a contest
 * card (module/actions/contest.js) for the opposed Athletics (Str) checks.
 * The GM resolves it: starting a grapple holds the target or pushes the
 * grappler back; a later check wins its winner grapple benefits, which the GM
 * picks for them and the system applies (statuses, damage cards, releasing a
 * hold). Who holds whom is kept in a flag on each actor, and ends when the
 * held status goes.
 */

/** Actor flag holding a character's grapple record (module/rules/grapple.js). */
const RECORD_FLAG = "grapple";

/**
 * @param {Actor} actor
 * @returns {import("../rules/grapple.js").GrappleRecord}
 */
export const grappleOf = (actor) => grappleRecord(actor?.getFlag(SYSTEM_ID, RECORD_FLAG));

/**
 * Take off the vulnerable status that holding someone in a grapple (p359) or
 * standing off (p361) gave a character, once neither still does.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {string|null} [options.endingStandOff] The card of a stand off that's ending, which no longer counts.
 */
export async function dropVulnerable(actor, { endingStandOff = null } = {}) {
	if (grappleOf(actor).holding.length) return;
	if (contestsOf(actor.uuid, "standOff").some((message) => message.id !== endingStandOff)) return;
	await removeStatuses(actor, ["vulnerable"]);
}

/**
 * Save a character's grapple record.
 * @param {Actor} actor
 * @param {import("../rules/grapple.js").GrappleRecord} record
 */
function saveRecord(actor, record) {
	return actor.update({ [`flags.${SYSTEM_ID}.${RECORD_FLAG}`]: record });
}

/**
 * A character's Size letter.
 * @param {Actor} actor
 * @returns {string}
 */
export const actorSize = (actor) => actor.system.sizeCategory || actor.system.size || "M";

/**
 * Start a grapple, or make a grapple check in one already going, against the
 * user's target (p359): an unarmed character or one with a 1-handed weapon,
 * adjacent, and the target at most 1 Size category bigger.
 * @param {Actor} actor
 * @param {object} input
 * @param {{token: Token, actor: Actor}|null} input.target
 * @param {Item|null} input.weapon
 * @param {boolean} [input.convert=false] Converting Injure or Use Weapon damage (p347).
 * @param {number|null} [input.distance] Feet to the target.
 * @param {number} [input.reach=5]
 * @returns {Promise<ChatMessage|null>}
 */
export async function startGrapple(actor, { target, weapon, convert = false, distance = null, reach = 5 }) {
	if (!target) return warn("spycraft.grapple.noTarget");
	if (weapon && weapon.system.hands !== 1) return warn("spycraft.grapple.hands");
	if (distance != null && distance > reach) return warn("spycraft.grapple.notAdjacent", { name: target.token.name });
	const size = actorSize(actor);
	const targetSize = actorSize(target.actor);
	if (!canGrapple(size, targetSize)) return warn("spycraft.grapple.tooBig", { name: target.token.name });
	const record = grappleOf(actor);
	const theirs = grappleOf(target.actor);
	const ongoing = grapplingWith(record, target.actor.uuid);
	// No one holds more than 2; going for a second, or holding 2, costs −4 (p359).
	if (!ongoing && record.holding.length >= GRAPPLE.maxHeld) return warn("spycraft.grapple.holdingTwo");
	const second = ongoing ? record.holding.length >= GRAPPLE.maxHeld : record.holding.length > 0;
	const self = { uuid: actor.uuid, name: actorToken(actor)?.name ?? actor.name };
	return postContest({
		kind: "grapple",
		phase: ongoing ? "hold" : "start",
		weapon: weapon?.id ?? null,
		convert: Boolean(convert),
		sides: [
			{
				key: "a", name: self.name, members: [self],
				modifiers: grappleModifiers({ size, opponentSize: targetSize, second, muting: record.muting === target.actor.uuid, convert })
			},
			{
				key: "b", name: target.token.name, members: [{ uuid: target.actor.uuid, name: target.token.name }],
				modifiers: grappleModifiers({
					size: targetSize, opponentSize: size, second: theirs.holding.length >= GRAPPLE.maxHeld, muting: theirs.muting === actor.uuid
				})
			}
		]
	});
}

/**
 * The damage a benefit deals (p359–360), or null. Unarmed and weapon damage
 * is worked out as a Standard Attack's (module/actions/attack.js), so knuckles,
 * conditions, AP, keen and the weapon's qualities count as they do there.
 * @param {import("../rules/grapple.js").BenefitEffect} effect
 * @param {Actor} winner
 * @param {Actor} loser
 * @param {Item|null} weapon The winner's 1-handed weapon in the grapple, if any.
 * @returns {{formula: string, types: string[], label: string}|null} With the rest of standardDamage's fields for weapons.
 */
function benefitDamage(effect, winner, loser, weapon) {
	const dealt = (item, extra = 0) => {
		const damage = standardDamage(winner, item);
		if (!damage.formula) return null;
		return { ...damage, formula: withModifier(damage.formula, extra), label: item?.name ?? t("spycraft.attack.unarmed") };
	};
	const unarmed = () => dealt(null, effect.extra ?? 0);
	const withWeapon = (item) => dealt(item);
	switch (effect.damage) {
		case "flat":
			return { formula: withModifier(effect.flat, effect.strength ?? 0), types: effect.types ?? ["lethal"], label: t("spycraft.grapple.title.hold") };
		case "unarmed":
			return unarmed();
		case "weapon":
			return (weapon && withWeapon(weapon)) ?? unarmed();
		case "opponentWeapon": {
			const theirs = loser.items.find((item) => item.type === "weapon" && item.system.hands === 1);
			return theirs ? withWeapon(theirs) : null;
		}
		default:
			return null;
	}
}

/**
 * End a hold between two characters, and the holder's vulnerability once they
 * hold no one (p359).
 * @param {Actor} a
 * @param {Actor} b
 */
async function release(a, b) {
	const before = { a: grappleOf(a), b: grappleOf(b) };
	const freed = releaseHold(before.a, before.b, { a: a.uuid, b: b.uuid });
	await saveRecord(a, freed.a);
	await saveRecord(b, freed.b);
	for (const [actor, was, record] of [[a, before.a, freed.a], [b, before.b, freed.b]]) {
		if (was.holding.length && !record.holding.length) await dropVulnerable(actor);
		if (was.heldBy.length && !record.heldBy.length) await removeStatuses(actor, ["held", "pinned"]);
		if (was.muting && !record.muting) await removeStatuses(actor === a ? b : a, ["mute"]);
	}
}

/**
 * Ask which benefit the winner takes.
 * @param {string[]} options
 * @param {{name: string, count: number, of: number}} labels
 * @param {object[]} [tricks] Grapple trick rules the winner may use instead.
 * @returns {Promise<string|null>}
 */
async function askBenefit(options, { name, count, of }, tricks = []) {
	const choice = await chooseOption({
		title: t("spycraft.grapple.chooseBenefit", { name, count, of }),
		options: [
			{ value: "", label: t("spycraft.grapple.noBenefit") },
			...options.map((key) => ({ value: key, label: t(`spycraft.grapple.benefits.${key}`) })),
			// Feats' grapple tricks the winner's standing allows (p178).
			...tricks.map((rule) => ({ value: `trick:${rule.ref}`, label: `${rule.text} (${rule.name})` }))
		],
		hint: t("spycraft.grapple.benefitHint")
	});
	return choice || null;
}

/**
 * Let the winner take their benefits, one at a time (p359–360), and apply each.
 * @param {object} input
 * @param {Actor} input.winner
 * @param {Actor} input.loser
 * @param {string} input.winnerName
 * @param {string} input.loserName
 * @param {number} input.count
 * @param {Item|null} input.weapon
 * @param {boolean} input.convert
 * @param {string} input.source The contest card's id.
 * @returns {Promise<string[]>} Lines for the card.
 */
async function takeBenefits({ winner, loser, winnerName, loserName, count, weapon, convert, source }) {
	const lines = [];
	for (let index = 1; index <= count; index++) {
		const record = grappleOf(winner);
		const standing = {
			selfHeld: hasCondition(winner, "held"),
			selfPinned: winner.statuses.has("pinned"),
			opponentHeld: hasCondition(loser, "held"),
			opponentPinned: loser.statuses.has("pinned"),
			holding: record.holding.includes(loser.uuid)
		};
		const options = availableBenefits(standing);
		const met = benefitNeedsMet(standing);
		const tricks = actorRules(winner).filter((rule) => rule.kind === "trick" && rule.group === "grapple" && (!rule.needs || met[rule.needs]));
		const key = await askBenefit(options, { name: winnerName, count: index, of: count }, tricks);
		if (!key) continue;
		if (key.startsWith("trick:")) {
			const rule = tricks.find((entry) => `trick:${entry.ref}` === key);
			if (rule) lines.push(...(await useGrappleTrick(rule, { winner, loser, winnerName, loserName, weapon, source })));
			continue;
		}
		const effect = benefitEffect(key, { strMod: winner.system.attributes.str.mod });
		await changeStatuses(winner, loser, effect);
		if (effect.releases) await release(winner, loser);
		if (effect.mutes) await saveRecord(winner, { ...grappleOf(winner), muting: loser.uuid });
		lines.push(t(`spycraft.grapple.did.${key}`, { name: winnerName, target: loserName }));
		// Disarm drops a weapon in the grapple's square; Draw Weapon puts one in hand, dropping what was held (p359).
		if (key === "disarm") lines.push(...(await dropWeapon(loser, loserName)));
		if (key === "drawWeapon") lines.push(...(await drawWeapon(winner, winnerName)));
		const damage = benefitDamage(effect, winner, loser, weapon);
		if (effect.damage !== "none" && !damage) lines.push(t("spycraft.grapple.noWeapon", { target: loserName }));
		if (!damage) continue;
		// Converting Injure or Use Weapon damage took its penalty on the check (p360).
		let types = damage.types;
		if (convert && ["injure", "useWeapon"].includes(key) && types.length === 1 && DAMAGE_KINDS[types[0]]?.convert) {
			types = [types[0] === "subdual" ? "lethal" : "subdual"];
		}
		await postBenefitDamage({ winner, loser, winnerName, loserName, source }, { ...damage, types }, t(`spycraft.grapple.benefits.${key}`));
	}
	return lines;
}

/**
 * The statuses a benefit or grapple trick gives and takes away, on the winner (`self`) and the loser (`opponent`).
 * @param {Actor} winner
 * @param {Actor} loser
 * @param {{self?: {add?: string[], remove?: string[]}, opponent?: {add?: string[], remove?: string[]}}} effect
 */
async function changeStatuses(winner, loser, { self, opponent }) {
	await addStatuses(winner, self?.add ?? []);
	await removeStatuses(winner, self?.remove ?? []);
	await addStatuses(loser, opponent?.add ?? []);
	await removeStatuses(loser, opponent?.remove ?? []);
}

/**
 * Roll a benefit's or grapple trick's damage and post its card.
 * @param {{winner: Actor, loser: Actor, winnerName: string, loserName: string, source: string}} sides
 * @param {{formula: string, types: string[], label: string}} damage As benefitDamage gives it.
 * @param {string} title
 * @returns {Promise<number>} The damage rolled.
 */
async function postBenefitDamage({ winner, loser, winnerName, loserName, source }, damage, title) {
	const roll = await new Roll(damage.formula).evaluate();
	const total = Math.max(1, roll.total);
	await postDamageCard(winner, {
		attacker: winner.uuid, attackerName: winnerName, target: loser.uuid, targetName: loserName,
		weapon: `${title} (${damage.label})`,
		formula: damage.formula, hits: [{ total, boosted: false }], types: damage.types, against: damage.against ?? "melee",
		ap: damage.ap ?? null, qualities: damage.qualities ?? [], keen: damage.keen ?? 0, drMultiplier: damage.drMultiplier ?? 1,
		strength: winner.system.attributes.str.value, muscle: damage.muscle ?? true, source
	}, [roll]);
	return total;
}

/**
 * Use a feat's grapple trick in place of a benefit (p178): its statuses, its
 * damage (unarmed or the weapon's, so many times over, in its own types), and
 * the save it forces, with what it leaves to the table as a line.
 * @param {object} rule The trick's rule (module/rules/feat-rules.js).
 * @param {{winner: Actor, loser: Actor, winnerName: string, loserName: string, weapon: Item|null, source: string}} input
 * @returns {Promise<string[]>} Lines for the card.
 */
async function useGrappleTrick(rule, { winner, loser, winnerName, loserName, weapon, source }) {
	const lines = [t("spycraft.grapple.trickUsed", { name: winnerName, trick: rule.text, target: loserName })];
	if (rule.summary) lines.push(rule.summary);
	await changeStatuses(winner, loser, rule);
	if (rule.releases) await release(winner, loser);
	let dealt = 0;
	if (rule.damage) {
		const damage = benefitDamage({ damage: rule.damage.from ?? "unarmed" }, winner, loser, weapon);
		if (damage) {
			const times = Number(rule.damage.times) || 1;
			const formula = times > 1 ? `(${damage.formula}) * ${times}` : damage.formula;
			dealt = await postBenefitDamage({ winner, loser, winnerName, loserName, source }, {
				...damage, formula, types: rule.damage.types?.length ? [...rule.damage.types] : damage.types
			}, rule.text);
		}
	}
	if (rule.save) {
		const { rollSave } = await import("./save.js");
		for (const entry of hitSaves([rule], dealt)) await rollSave(loser, entry.save, { dc: entry.dc, reason: entry.name, consequence: entry.consequence });
	}
	return lines;
}

/**
 * Disarm (p359): the loser drops 1 weapon, which is no longer carried (it lies in the grapple's square). The GM
 * picks which when there's more than one.
 * @param {Actor} actor
 * @param {string} name
 * @returns {Promise<string[]>}
 */
async function dropWeapon(actor, name) {
	const weapons = actor.items.filter((item) => item.type === "weapon" && item.system.carried);
	if (!weapons.length) return [];
	const id = weapons.length === 1 ? weapons[0].id : await chooseOption({
		title: t("spycraft.grapple.dropWhich", { name }), options: weapons.map((item) => ({ value: item.id, label: item.name }))
	});
	const weapon = actor.items.get(id);
	if (!weapon) return [];
	await weapon.update({ "system.carried": false });
	return [t("spycraft.grapple.dropped", { name, weapon: weapon.name })];
}

/**
 * Draw Weapon/Item (p359): a 1-handed weapon the winner has with them but not in hand comes out; it's
 * carried again if it had been dropped. The player picks which.
 * @param {Actor} actor
 * @param {string} name
 * @returns {Promise<string[]>}
 */
async function drawWeapon(actor, name) {
	const weapons = actor.items.filter((item) => item.type === "weapon" && item.system.hands === 1 && !item.system.carried);
	if (!weapons.length) return [];
	const id = await chooseOption({ title: t("spycraft.grapple.drawWhich", { name }), options: weapons.map((item) => ({ value: item.id, label: item.name })) });
	const weapon = actor.items.get(id);
	if (!weapon) return [];
	await weapon.update({ "system.carried": true });
	return [t("spycraft.grapple.drew", { name, weapon: weapon.name })];
}

/**
 * Resolve a grapple check (p359), on the GM's client.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {{winner: string, critical: boolean}} summary
 * @returns {Promise<object>}
 */
async function resolveGrapple(message, state, summary) {
	const [first, second] = state.sides;
	const grappler = fromUuidSync(first.members[0].uuid);
	const target = fromUuidSync(second.members[0].uuid);
	if (!grappler || !target) {
		warn("spycraft.check.gone");
		return null;
	}
	const grapplerWon = summary.winner === first.key;
	const [winner, loser] = grapplerWon ? [grappler, target] : [target, grappler];
	const [winnerSide, loserSide] = grapplerWon ? [first, second] : [second, first];
	const lines = [t("spycraft.contest.won", { name: winnerSide.name })];
	let benefits;
	if (state.phase === "start") {
		const outcome = startOutcome({ grapplerWon, critical: summary.critical });
		await addStatuses(grappler, outcome.grappler);
		await addStatuses(target, outcome.target);
		if (outcome.holds) {
			const held = takeHold(grappleOf(grappler), grappleOf(target), { holder: grappler.uuid, held: target.uuid });
			// A hold is touch, which passes contagious diseases each way (p337).
			lines.push(...(await spreadByTouch(grappler, target)));
			await saveRecord(grappler, held.holder);
			await saveRecord(target, held.held);
			lines.push(t("spycraft.grapple.holds", { name: first.name, target: second.name }));
		} else {
			lines.push(t(summary.critical ? "spycraft.grapple.pushedSprawled" : "spycraft.grapple.pushedBack", { name: first.name }));
		}
		benefits = outcome.benefits;
	} else {
		benefits = benefitCount(summary.critical);
		// Winning a check ends the loser's hand over the winner's mouth (p360).
		const loserRecord = grappleOf(loser);
		if (loserRecord.muting === winner.uuid) {
			await saveRecord(loser, { ...loserRecord, muting: null });
			await removeStatuses(winner, ["mute"]);
			lines.push(t("spycraft.grapple.unmuted", { name: winnerSide.name }));
		}
	}
	if (benefits > 0) {
		const weapon = grapplerWon && state.weapon ? grappler.items.get(state.weapon) ?? null : null;
		lines.push(...(await takeBenefits({
			winner, loser, winnerName: winnerSide.name, loserName: loserSide.name, count: benefits, weapon,
			convert: grapplerWon && state.convert, source: message.id
		})));
	}
	return { over: true, lines: [...(state.lines ?? []), ...lines] };
}

/**
 * When a character stops being held, whoever held them lets go (p359): the
 * GM may end a grapple by taking the held status off. Runs on the active GM's client.
 * @param {ActiveEffect} effect
 */
async function onEffectDeleted(effect) {
	if (game.user !== game.users.activeGM) return;
	const actor = effect.parent;
	if (!(actor instanceof Actor) || !(effect.statuses.has("held") || effect.statuses.has("pinned"))) return;
	if (hasCondition(actor, "held")) return;
	const record = grappleOf(actor);
	for (const uuid of record.heldBy) {
		const holder = fromUuidSync(uuid);
		if (holder) await release(holder, actor);
	}
}

/**
 * Whether a character is in a grapple, when the only action they may take is
 * a grapple check (p359).
 * @param {Actor} actor
 * @returns {boolean}
 */
export const isGrappling = (actor) => inGrapple(grappleOf(actor));

/** Called during init. */
export function registerGrapples() {
	registerContestKind("grapple", {
		title: (state) => t(`spycraft.grapple.title.${state.phase}`),
		tags: (state) => [state.convert ? t("spycraft.attack.convert") : ""].filter(Boolean),
		roller: (_state, side) => side.members[0]?.uuid ?? null,
		check: (state, side) => ({
			skill: GRAPPLE.skill,
			attribute: GRAPPLE.attribute,
			tags: [...GRAPPLE.tags],
			// Feats about "skill checks made as part of a Grapple action" read it (module/rules/feat-conditions.js).
			action: "grapple",
			reason: t("spycraft.grapple.reason", { name: state.sides.find((entry) => entry.key !== side.key)?.name ?? "" })
		}),
		resolve: resolveGrapple
	});
	Hooks.on("deleteActiveEffect", onEffectDeleted);
}
