import { diceSoNice } from "../chat/cards.js";
import { t } from "../i18n.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import {
	AA_SCHEMA_VERSION, PRESET_MENUS, PRESET_VERSION, animationNames, entryHash as entryHashOf, installedPreset, planPresetUpdate, presetEntries, stampEntry,
	weaponKind
} from "../rules/animation-preset.js";
import { EFFECT_ROWS, ZONE_ROUNDS, projectilePath, scatter, strafeGaps } from "../rules/effect-catalogue.js";
import { projectile } from "./effects.js";
import { v1Entries } from "../rules/animation-preset-v1.js";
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

/**
 * @returns {boolean} Whether attacks animate as their damage is rolled rather than as they're made (the system's
 *   "Animate weapons on" setting; A-A's own "Play on damage" is registered for other systems only).
 */
const playsOnDamage = () => getSetting(SETTINGS.animateOn) === "damage";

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
 * @param {string[]|null} [options.hits=null] The uuids of the actors hit; a target whose actor isn't one is missed.
 *   null when every target counts as hit.
 * @param {boolean} [options.shot=false] Whether the round fired is shot, which a shotgun sprays.
 */
async function play(actor, weapon, targets, { message, rounds = 1, reach = SQUARE, hits = null, shot = false }) {
	const api = animations();
	const source = tokenOf(actor);
	if (!api || !source) return;
	try {
		if (message?.rolls.length) await diceSoNice()?.waitFor3DAnimationByMessageID?.(message.id);
		await api.playAnimation(source, animatedItem(weapon), {
			targets,
			// A target not among those hit sees the shot go past it (Sequencer's missed()).
			playOnMiss: true,
			hitTargets: hits ? targets.filter((token) => hits.includes(token.actor?.uuid)) : targets,
			extraNames: animationNames(weapon ? weapon.system ?? {} : null, { shot }),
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
 * roll instead when the system's setting says to animate on damage.
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @param {Token[]} targets
 * @param {object} [options]
 * @param {ChatMessage|null} [options.message]
 * @param {boolean} [options.damage=true] Whether a hit rolls damage from the card.
 * @param {number} [options.rounds=1]     As for play.
 * @param {number} [options.reach]        As for play.
 * @param {string[]|null} [options.hits]   As for play.
 * @param {boolean} [options.shot]         As for play.
 */
export function animateAttack(actor, weapon, targets, { message = null, damage = true, rounds = 1, reach = SQUARE, hits = null, shot = false } = {}) {
	if (damage && playsOnDamage()) return;
	void play(actor, weapon, targets.filter(Boolean), { message, rounds, reach, hits, shot });
}

/**
 * Animate an attack's hits as their damage is rolled, when the system's
 * setting says to animate on damage.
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

/* -------------------------------------------- */
/*  What A-A can't aim at (M157)                 */
/* -------------------------------------------- */

/** What flies into a square when the weapon has no projectile of its own (a melee weapon's Strafe). */
const ROUND_PATH = EFFECT_ROWS.pistol.path;

/**
 * The projectile the system flies for a weapon itself, through module/actions/effects.js.
 * @param {Item|null} weapon
 * @returns {string}
 */
const projectileOf = (weapon) => projectilePath(weaponKind(weapon?.system ?? null)) ?? ROUND_PATH;

/**
 * Fly from the attacker's token to points on the map, once any Dice So Nice roll on the card has landed.
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @param {{x: number, y: number}[]} points In pixels.
 * @param {ChatMessage|null} message
 */
async function flyTo(actor, weapon, points, message) {
	const source = tokenOf(actor);
	if (!source || !points.length) return;
	try {
		if (message?.rolls.length) await diceSoNice()?.waitFor3DAnimationByMessageID?.(message.id);
	} catch {
		// The animation doesn't wait for dice that can't be waited for.
	}
	await projectile(source.center, points, projectileOf(weapon));
}

/**
 * A charge thrown or launched at a spot on the map (aimArea), which A-A can't aim at: it flies to where it was
 * aimed. A hit goes off there and a miss bounces on from there when its Region goes down (module/actions/effects.js).
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @param {{x: number, y: number, scene: string}} spot
 * @param {ChatMessage|null} [message]
 */
export function animateThrow(actor, weapon, spot, message = null) {
	if (!spot || spot.scene !== canvas?.scene?.id) return;
	void flyTo(actor, weapon, [{ x: spot.x, y: spot.y }], message);
}

/**
 * Suppressive Fire's rounds going into its square (p363), spread over it.
 * @param {Actor} actor
 * @param {Item} weapon
 * @param {{i: number, j: number}} square
 * @param {number} rounds
 */
export function animateZone(actor, weapon, square, rounds) {
	if (!square || !canvas?.ready) return;
	const center = canvas.grid.getCenterPoint(square);
	void flyTo(actor, weapon, scatter(center, canvas.grid.size * 0.35, Math.min(Math.max(1, rounds), ZONE_ROUNDS)), null);
}

/**
 * A Strafe's rounds into the squares between its targets (p363); A-A animates those at the targets.
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @param {{token: Token, square: number}[]} strafed
 * @param {ChatMessage|null} [message]
 */
export function animateSweep(actor, weapon, strafed, message = null) {
	const gaps = strafeGaps(strafed.filter((entry) => entry.token?.center).map((entry) => ({ point: entry.token.center, square: entry.square })));
	if (gaps.length) void flyTo(actor, weapon, gaps, message);
}

/**
 * Bring A-A's menus up to the system's entries, once a world and again each time they change: new entries are
 * added, the system's older ones a GC hasn't edited are replaced, and one a GC edited or deleted is left as it is
 * (planPresetUpdate). Nothing is done, or recorded, when A-A's menus are of a version the entries weren't written for.
 */
export async function installAnimationPreset() {
	const api = animations();
	const manager = api?.AutorecManager;
	if (!manager || game.users.activeGM !== game.user) return;
	const installed = installedPreset(getSetting(SETTINGS.animationPreset), getSetting(SETTINGS.animationEntries), v1Entries(false).map((entry) => entry.label));
	if (installed.version >= PRESET_VERSION) return;
	try {
		const version = manager.getAutorecEntries().version;
		if (version !== AA_SCHEMA_VERSION) {
			console.warn(`${SYSTEM_ID} | Automated Animations' menus are version ${version}; the weapon animations were written for ${AA_SCHEMA_VERSION}, so none were added`);
			return;
		}
		// What A-A stores for an entry: its data model filled in, with an id.
		const normalize = (entry) => api.DataModels.readEntry(entry).toObject();
		const patreon = Boolean(game.modules.get("jb2a_patreon")?.active);
		const plan = planPresetUpdate({
			menus: Object.fromEntries(PRESET_MENUS.map((menu) => [menu, manager.getMenu(menu)])),
			installed,
			// A custom path the installed JB2A lacks gives way to its row's fallback.
			shipped: presetEntries({ patreon, hasPath: (path) => Boolean(globalThis.Sequencer?.Database?.entryExists(path)) })
				.map((entry) => stampEntry(normalize(entry))),
			v1Hashes: new Set([false, true].flatMap((flag) => v1Entries(flag).map((entry) => entryHashOf(normalize(entry)))))
		});
		for (const [menu, entries] of Object.entries(plan.menus)) await manager.setMenu(menu, entries);
		await setSetting(SETTINGS.animationEntries, { version: PRESET_VERSION, labels: plan.labels });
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
