import { packEntries } from "../apps/pack-entries.js";
import { postCard, postNote, renderCard } from "../chat/cards.js";
import { SKILLS } from "../config.js";
import { t, warn } from "../i18n.js";
import { REPLACEMENT, arrivalTime, backupFriend, replacementDc, summonedIn, withGearPick, withSkill } from "../rules/friends.js";
import { DOWN_STATUSES } from "../rules/hit-triggers.js";
import { calledInDispositions } from "../rules/standing.js";
import { caliberNumeral } from "../rules/wealth.js";
import { SYSTEM_ID } from "../system-id.js";
import { askFields, confirm } from "./check.js";
import { refuse } from "./check-results.js";
import { abilityClass, callInRequest, comingTo, companions, dismiss, dueCardFlag, sendLater } from "./companions.js";
import { actorRules, epochs, registerActionPart, usesLeftFor } from "./feat-rules.js";
import { plainRequestRoll } from "./gear.js";

/**
 * M87: friends on call, the Foundry side (module/rules/friends.js). The people come and go through
 * module/actions/companions.js.
 * - Backup (Faceman p37, Guide p75), an action rule's `backup` ({stage}): the player picks the friend's type from the
 *   npcs compendium's standard NPCs, their Grade VIII skill, and names their gear pick and the friend if they like. The
 *   hours are rolled (1d6, or Old Debts' 1d4, p36) and the friend is sent for later: a Tier of the stage with 1 more
 *   gear pick of the stage's Caliber, Supportive toward the caller (Old Debts: Helpful), leaving as the scene they
 *   arrive in ends.
 * - Security Detail's new detail (p79), an action rule's `replaceDetail` ({of}: the key of the action that brought the
 *   first): once that detail was taken this mission, and none is on its way, any bodyguards still standing are
 *   dismissed (the player is asked first) and a Request check is rolled against DC 15, +10 for each new detail
 *   summoned this mission (the caller's `detailsSummoned` flag: {mission, count}). Success sends for an identical one,
 *   2d6 hours away.
 */

/** The caller's count of new details summoned this mission. */
const SUMMONED_FLAG = "detailsSummoned";

/** @returns {Promise<{uuid: string, name: string}[]>} The npcs compendium's standard NPCs, by name. */
async function standardSamples() {
	return (await packEntries("npcs", ["system.category"], ["npc"])).filter((entry) => entry.system.category === "standard");
}

/** @returns {{value: string, label: string}[]} Every skill, by its name. */
const skillOptions = () => Object.keys(SKILLS).map((key) => ({ value: key, label: t(`spycraft.skills.${key}`) }))
	.sort((a, b) => a.label.localeCompare(b.label, game.i18n.lang));

/* -------------------------------------------- */
/*  Backup                                       */
/* -------------------------------------------- */

/**
 * Ask who the friend is (p37, p75). Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<object|false>}
 */
async function prepareBackup(actor, rule) {
	const cls = abilityClass(actor, rule);
	if (!cls) return false;
	const samples = await standardSamples();
	if (!samples.length) return refuse("spycraft.friends.noSamples");
	const oldDebts = Boolean(actor.system.featEffects?.oldDebts);
	const friend = backupFriend(rule.backup?.stage, { oldDebts });
	const skills = skillOptions();
	const form = await askFields({
		title: t("spycraft.friends.backupTitle", { name: actor.name }),
		icon: "fa-solid fa-phone",
		hint: t(oldDebts ? "spycraft.friends.backupHintOldDebts" : "spycraft.friends.backupHint", {
			tier: caliberNumeral(friend.tier), caliber: caliberNumeral(friend.caliber), hours: friend.hours
		}),
		fields: [
			{ name: "npc", label: t("spycraft.friends.type"), options: samples.map((sample) => ({ value: sample.uuid, label: sample.name })), value: samples[0].uuid },
			{ name: "skill", label: t("spycraft.friends.skill"), options: skills, value: skills[0]?.value ?? "" },
			{ name: "gear", label: t("spycraft.friends.gear", { caliber: caliberNumeral(friend.caliber) }), text: true, value: "" },
			{ name: "name", label: t("spycraft.friends.name"), text: true, value: "" }
		],
		ok: t("spycraft.friends.call")
	});
	if (!form) return false;
	const sample = samples.find((entry) => entry.uuid === form.npc);
	if (!sample || !(form.skill in SKILLS)) return false;
	return { cls, friend, oldDebts, sample, skill: String(form.skill), gear: String(form.gear ?? "").trim(), name: String(form.name ?? "").trim() };
}

/**
 * Call the friend: roll the hours, send for them later, and post the card the GC can bring them in from.
 * @param {Actor} actor
 * @param {object} rule
 * @param {object} state prepareBackup's.
 * @returns {Promise<boolean>}
 */
async function runBackup(actor, rule, { cls, friend, oldDebts, sample, skill, gear, name }) {
	const system = (await fromUuid(sample.uuid))?.toObject()?.system ?? {};
	const request = {
		kind: "ability", resource: cls.uuid, owner: actor.uuid, npc: sample.uuid, name, tier: friend.tier, lasts: "scene", key: rule.key ?? "",
		system: {
			skilled: withSkill(system.skilled, skill),
			equipment: withGearPick(system.equipment, friend.caliber),
			dispositions: calledInDispositions(actor.id, [], { owner: friend.disposition })
		}
	};
	const roll = await new Roll(friend.hours).evaluate();
	const id = foundry.utils.randomID();
	const label = name || sample.name;
	if (!(await sendLater(request, { id, at: arrivalTime(game.time.worldTime, roll.total), label }))) {
		warn("spycraft.friends.notSent", { name: label });
		return false;
	}
	const lines = [
		t("spycraft.friends.backupCalled", {
			name: actor.name, friend: label, type: sample.name, tier: caliberNumeral(friend.tier), hours: roll.total,
			skill: t(`spycraft.skills.${skill}`)
		}),
		gear ? t("spycraft.friends.backupGearNamed", { gear, caliber: caliberNumeral(friend.caliber) })
			: t("spycraft.friends.backupGear", { caliber: caliberNumeral(friend.caliber) }),
		t(oldDebts ? "spycraft.friends.backupHelpful" : "spycraft.friends.backupSupportive", { name: actor.name })
	];
	await postNote(actor, lines.join(" "), { rolls: [roll], flags: dueCardFlag(actor, id) });
	return true;
}

/* -------------------------------------------- */
/*  Security Detail's new detail                 */
/* -------------------------------------------- */

/** @param {Actor} actor @returns {boolean} It's down: unconscious, dying or dead. */
const isDown = (actor) => DOWN_STATUSES.some((status) => actor.statuses?.has(status));

/**
 * Whether a new detail may be asked for (p79), and the player's yes to dismissing one still standing. Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<object|false>}
 */
async function prepareReplace(actor, rule) {
	const cls = abilityClass(actor, rule);
	const original = cls ? actorRules(actor).find((entry) => entry.kind === "action" && entry.callIn
		&& entry.key === rule.replaceDetail?.of && abilityClass(actor, entry) === cls) : null;
	if (!original) return false;
	// The first detail comes with the mission; a new one replaces it.
	if (original.uses && usesLeftFor(actor)(original) > 0) return refuse("spycraft.friends.detailFirst", { name: original.label ?? original.name });
	if (comingTo(actor).some((entry) => entry.request?.resource === cls.uuid && entry.request?.key === original.key)) {
		return refuse("spycraft.friends.detailComing");
	}
	const old = companions((flag) => flag.resource === cls.uuid && flag.key === original.key);
	const standing = old.filter((companion) => !isDown(companion));
	if (standing.length && !(await confirm(t("spycraft.friends.replaceTitle", { name: actor.name }), t("spycraft.friends.dismissFirst", {
		names: standing.map((companion) => companion.name).join(", ")
	})))) return false;
	return { cls, original, old };
}

/**
 * Dismiss the old detail, roll the Request check, and on a success send for an identical detail 2d6 hours away (p79).
 * @param {Actor} actor
 * @param {object} rule
 * @param {object} state prepareReplace's.
 * @returns {Promise<boolean>}
 */
async function runReplace(actor, rule, { cls, original, old }) {
	for (const companion of old) await dismiss(companion);
	const mission = epochs().mission;
	const summoned = summonedIn(actor.getFlag(SYSTEM_ID, SUMMONED_FLAG), mission);
	const dc = replacementDc(summoned);
	// A Request check with the feats' and abilities' part, as gear.js rolls one (p221).
	const { roll: check, lines } = await plainRequestRoll(actor);
	const success = check.total >= dc;
	const rolls = [check];
	let outcome = t("spycraft.friends.replaceDenied");
	let flags;
	if (success) {
		await actor.setFlag(SYSTEM_ID, SUMMONED_FLAG, { mission, count: summoned + 1 });
		const hours = await new Roll(rule.replaceDetail?.hours ?? REPLACEMENT.hours).evaluate();
		rolls.push(hours);
		const request = callInRequest(actor, original, cls);
		const id = foundry.utils.randomID();
		const label = t("spycraft.friends.detailLabel", { name: actor.name });
		if (await sendLater(request, { id, at: arrivalTime(game.time.worldTime, hours.total), label })) {
			outcome = t("spycraft.friends.replaceGranted", { count: request.crowd, hours: hours.total });
			flags = dueCardFlag(actor, id);
		} else outcome = t("spycraft.friends.notSent", { name: label });
	}
	const content = await renderCard("gear-card", {
		title: t("spycraft.friends.replaceCard", { name: actor.name, source: original.name }),
		result: t("spycraft.request.result", { total: check.total, dc }),
		outcome: [outcome, ...lines].join(" "),
		success
	});
	await postCard(actor, content, { rolls, ...(flags ? { flags } : {}) });
	return success;
}

/* -------------------------------------------- */
/*  Registration                                 */
/* -------------------------------------------- */

/** Hook up Backup's and the new detail's actions. Called during init. */
export function registerFriends() {
	registerActionPart({ field: "backup", posts: true, prepare: prepareBackup, run: runBackup });
	registerActionPart({ field: "replaceDetail", posts: true, prepare: prepareReplace, run: runReplace });
}
