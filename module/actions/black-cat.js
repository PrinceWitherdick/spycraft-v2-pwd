import { postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { askOrRun } from "../queries.js";
import { SYSTEM_ID } from "../system-id.js";
import { addStatuses, statusEffectsOf } from "./conditions.js";
import { registerActionPart } from "./feat-rules.js";
import { currentTargets, shownName } from "./scene.js";

/**
 * Black Cat's curse (p191; M68): once a scene, the opponents the player targets, up to their Chance feats, take 2 more
 * error range with every check until the scene ends (the blackCat status, module/rules/conditions.js). Nobody bears 2
 * Black Cats at once, so a target another character has cursed is spared. With Tough Luck, the curse also makes each of
 * their threats cost 1 more action die (p193), carried in the status's `adds`. Whether the targets are in sight is the
 * GC's call.
 */

/** The query a player's client sends the GC to curse characters it doesn't own. */
const QUERY = `${SYSTEM_ID}.blackCat`;

/** The status a curse gives. */
const STATUS = "blackCat";

/**
 * The characters the user targets, other than the curser, if there are some and no more than the curse allows.
 * @param {Actor} actor
 * @param {{curse: number}} rule
 * @returns {string[]|false} Their UUIDs, or false to refuse the action.
 */
function curseTargets(actor, rule) {
	const targets = [...new Set(currentTargets().map((target) => target.actor).filter((target) => target !== actor))];
	const most = Math.max(0, Number(rule.curse) || 0);
	if (!targets.length) {
		warn("spycraft.blackCat.noTargets");
		return false;
	}
	if (targets.length > most) {
		warn("spycraft.blackCat.tooMany", { count: targets.length, most });
		return false;
	}
	// Every target already bears another's curse: refused before the use is spent (F-136).
	if (targets.every((target) => cursedByAnother(target, actor.uuid))) {
		warn("spycraft.blackCat.spared", { name: shownName(actor), targets: targets.map((target) => shownName(target)).join(", ") });
		return false;
	}
	return targets.map((target) => target.uuid);
}

/**
 * Whether someone other than the curser has a Black Cat on a character.
 * @param {Actor} target
 * @param {string} by The curser's UUID.
 * @returns {boolean}
 */
function cursedByAnother(target, by) {
	const holder = statusEffectsOf(target, STATUS).find((effect) => effect.active)?.flags?.[SYSTEM_ID]?.by;
	return Boolean(holder && holder !== by);
}

/**
 * The GC's side: curse each target no one else has cursed, and say who was spared.
 * @param {{by: string, targets: string[], threatCost: number}} data
 * @returns {Promise<{cursed: string[], spared: string[]}>}
 */
async function onCurseQuery({ by, targets, threatCost }) {
	const curser = fromUuidSync(by);
	const cursed = [];
	const spared = [];
	const flags = { by, ...(threatCost > 0 ? { adds: { threatCost } } : {}) };
	for (const uuid of targets ?? []) {
		const target = fromUuidSync(uuid);
		if (!target || target === curser) continue;
		const held = statusEffectsOf(target, STATUS).find((effect) => effect.active);
		if (cursedByAnother(target, by)) {
			spared.push(shownName(target));
			continue;
		}
		// The same curser's curse from earlier stays, brought up to what the curser holds now.
		if (held) await held.update({ [`flags.${SYSTEM_ID}`]: { by, adds: flags.adds ?? null } });
		else await addStatuses(target, [STATUS], { swap: false, flags });
		cursed.push(shownName(target));
	}
	const name = curser ? shownName(curser) : "";
	if (cursed.length) {
		await postNote(curser ?? null, t(threatCost > 0 ? "spycraft.blackCat.cursedToughLuck" : "spycraft.blackCat.cursed", {
			name, targets: cursed.join(", "), threatCost
		}));
	}
	if (spared.length) await postNote(curser ?? null, t("spycraft.blackCat.spared", { name, targets: spared.join(", ") }));
	return { cursed, spared };
}

/** Called during init. */
export function registerBlackCat() {
	CONFIG.queries[QUERY] = onCurseQuery;
	// The action's targets, picked before its use is spent; the GC's client puts the curse on them.
	registerActionPart({
		field: "curse",
		applies: (rule) => rule.curse !== undefined,
		posts: true,
		prepare: (actor, rule) => curseTargets(actor, rule),
		run: (actor, _rule, targets) => askOrRun(QUERY, onCurseQuery, {
			by: actor.uuid, targets, threatCost: Math.max(0, Number(actor.system.featEffects?.curseThreatCost) || 0)
		})
	});
}
