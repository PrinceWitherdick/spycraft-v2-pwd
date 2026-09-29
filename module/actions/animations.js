import { diceSoNice } from "../chat/cards.js";
import { t } from "../i18n.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { PRESET_VERSION, animationNames, presetMenu } from "../rules/animation-preset.js";
import { actorToken } from "./scene.js";

/**
 * Weapon animations through Automated Animations, which plays JB2A's effects
 * with Sequencer. The attack code says who fired what at whom; A-A's menus
 * pick the animation: first by the weapon's own A-A settings or name, then by
 * the kind of weapon it is (module/rules/animation-preset.js), whose entries
 * the system adds to A-A's menus. Without the module, nothing happens.
 */

const MODULE = "autoanimations";

/** Marks a workflow the system started, so the fallback below leaves it alone. */
const SYSTEM_WORKFLOW = `${SYSTEM_ID}Workflow`;

/** The most rounds a burst or Autofire animates; more only stretches the animation out. */
const MAX_ROUNDS = 6;

/** A Medium character's Reach in feet (p329), which A-A already allows for. */
const SQUARE = 5;

/** @returns {object|null} A-A's API, while the module is active. */
function animations() {
	return game.modules.get(MODULE)?.active ? globalThis.AutomatedAnimations ?? null : null;
}

/** @returns {boolean} Whether A-A plays on the damage roll rather than the attack (its "Play on damage" setting). */
function playsOnDamage() {
	try {
		return Boolean(game.settings.get(MODULE, "playonDamage"));
	} catch {
		return false;
	}
}

/**
 * The token on the canvas that stands for an actor; none when it's on another scene.
 * @param {Actor|null|undefined} actor
 * @returns {Token|null}
 */
const tokenOf = (actor) => actorToken(actor)?.object ?? null;

/**
 * What A-A matches an animation to: the weapon, or for unarmed attacks an
 * unsaved weapon named as the dialog names them.
 * @param {Item|null} weapon
 * @returns {Item}
 */
const animatedItem = (weapon) => weapon ?? new Item.implementation({ name: t("spycraft.attack.unarmed"), type: "weapon" });

/**
 * Play a weapon's animation from the attacker's token to the targets', once
 * any Dice So Nice roll on the card has landed. A failure is logged, never
 * thrown, so it can't break the attack.
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @param {Token[]} targets
 * @param {object} options
 * @param {ChatMessage|null} options.message The card whose dice to wait for.
 * @param {number} [options.rounds=1] Rounds fired at each target, which a ranged animation repeats.
 * @param {number} [options.reach=SQUARE] The attacker's reach in feet, within which a melee animation doesn't switch to ranged.
 */
async function play(actor, weapon, targets, { message, rounds = 1, reach = SQUARE }) {
	const api = animations();
	const source = tokenOf(actor);
	if (!api || !source) return;
	try {
		if (message?.rolls.length) await diceSoNice()?.waitFor3DAnimationByMessageID?.(message.id);
		await api.playAnimation(source, animatedItem(weapon), {
			targets,
			playOnMiss: false,
			extraNames: animationNames(weapon ? weapon.system ?? {} : null),
			// A-A reads a count of 1 as none, and falls back to the entry's own repeat (a machine gun's 3).
			...(rounds > 1 ? { overrideRepeat: Math.min(rounds, MAX_ROUNDS) } : {}),
			// Reach past the first square, in grid squares.
			reach: Math.max(0, reach - SQUARE) / (canvas.dimensions?.distance || SQUARE),
			[SYSTEM_WORKFLOW]: true
		});
	} catch (error) {
		console.error(`${SYSTEM_ID} | Automated Animations failed for ${weapon?.name ?? "unarmed"}`, error);
	}
}

/**
 * Animate an attack as it's made. One whose hit rolls damage waits for that
 * roll instead when A-A is set to play on damage.
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @param {Token[]} targets
 * @param {object} [options]
 * @param {ChatMessage|null} [options.message]
 * @param {boolean} [options.damage=true] Whether a hit rolls damage from the card.
 * @param {number} [options.rounds=1]     As for play.
 * @param {number} [options.reach]        As for play.
 */
export function animateAttack(actor, weapon, targets, { message = null, damage = true, rounds = 1, reach = SQUARE } = {}) {
	if (damage && playsOnDamage()) return;
	void play(actor, weapon, targets.filter(Boolean), { message, rounds, reach });
}

/**
 * Animate an attack's hits as their damage is rolled, when A-A is set to play
 * on damage.
 * @param {Actor|null} actor
 * @param {Item|null} weapon
 * @param {string[]} targets The uuids of the actors hit.
 * @param {ChatMessage|null} message The first damage card.
 */
export function animateHits(actor, weapon, targets, message) {
	if (!actor || !playsOnDamage()) return;
	const tokens = targets.map((uuid) => tokenOf(fromUuidSync(uuid))).filter(Boolean);
	void play(actor, weapon, tokens, { message });
}

/**
 * Add the system's entries to A-A's menus, once a world and again when the
 * set grows. Entries whose labels the menus already have are left as the GM
 * made them, and one the GM deletes stays deleted until the next set.
 */
export async function installAnimationPreset() {
	const manager = animations()?.AutorecManager;
	if (!manager || game.users.activeGM !== game.user || getSetting(SETTINGS.animationPreset) >= PRESET_VERSION) return;
	try {
		const menu = presetMenu({ patreon: Boolean(game.modules.get("jb2a_patreon")?.active), version: manager.getAutorecEntries().version });
		await manager.mergeMenus(menu, { melee: true, range: true, ontoken: true });
		await setSetting(SETTINGS.animationPreset, PRESET_VERSION);
	} catch (error) {
		console.error(`${SYSTEM_ID} | Couldn't add the weapon animations to Automated Animations' menus`, error);
	}
}

/** Called during init. */
export function registerAnimations() {
	// For a system it doesn't know, A-A guesses an item from every chat message, reading any "Item." uuid in its
	// flags: an ammo record or a card's weapon, animated a second time or wrongly. The attack code calls it instead.
	Hooks.on("AutomatedAnimations-WorkflowStart", (data) => {
		if (!data[SYSTEM_WORKFLOW] && data.workflow?.flags?.[SYSTEM_ID]) data.stopWorkflow = true;
	});
	// A-A calls this at the end of its own ready, with its menus migrated.
	Hooks.once("aa.initialize", () => installAnimationPreset());
}
