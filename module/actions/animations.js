import { diceSoNice } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import {
	AA_SCHEMA_VERSION, PRESET_MENUS, PRESET_VERSION, animationNames, entryHash as entryHashOf, installedPreset, planPresetReset, planPresetUpdate, presetEntries,
	stampEntry,
	weaponKind
} from "../rules/animation-preset.js";
import { BULLET_IMPACT, EFFECT_ROWS, ZONE_ROUNDS, ammoLook, attackExtras, ownLook, projectilePath, scatter, strafeGaps } from "../rules/effect-catalogue.js";
import { effectsReady, flash, impact, move, onToken, projectile, shot as fire, swing } from "./effects.js";
import { v1Entries } from "../rules/animation-preset-v1.js";
import { actorToken } from "./scene.js";

/**
 * Weapon animations. The attack code says who fired what at whom. With Automated Animations active, A-A plays the
 * attack and its menus pick the animation: first by the weapon's own A-A settings or name, then by the kind of weapon
 * it is (module/rules/animation-preset.js), whose entries the system adds to A-A's menus. Without A-A but with
 * Sequencer and a JB2A module, the system's own layer plays it from the same kind's row (module/actions/effects.js,
 * M163). Never both. The flash, impact and movement (M158) are the system's in either setup. Without Sequencer and a
 * JB2A, nothing happens.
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
 * The kind a weapon animates as, and its round's look (M159): a shotgun's shot, a tracer's or flechette's own kind.
 * @param {Item|null} weapon
 * @param {{shot: boolean, ammo: string}} options
 * @returns {{base: string|null, kind: string|null, round: object}}
 */
function attackKind(weapon, { shot, ammo }) {
	const base = weaponKind(weapon ? weapon.system ?? {} : null);
	const round = ammoLook(shot && ammo === "standard" ? "shot" : ammo, base);
	// Shot is a shotgun's alone.
	const kind = round.kind && (round.kind !== "shotgunShot" || base === "shotgun") ? round.kind : base;
	return { base, kind, round };
}

/**
 * The flash at the muzzle, the strike on each target hit, and the tokens' movement (M158), which the system plays itself
 * in either setup: A-A 7.1's source section can't turn toward the target, its target section plays on a miss too, and
 * it has no movement. The round loaded may change the strike, or leave a light hanging (M159).
 * @param {Token} source
 * @param {Token[]} targets
 * @param {Token[]} hit The targets hit.
 * @param {ReturnType<typeof attackKind>} attack
 * @param {object} options
 * @param {number} options.rounds As for play.
 * @param {boolean} options.suppressed As for play.
 */
function playExtras(source, targets, hit, { base, kind, round }, { rounds, suppressed }) {
	const extras = attackExtras(base, { suppressed });
	const options = EFFECT_ROWS[kind]?.options ?? {};
	// A burst's rounds, or a machine gun's own three; a shotgun's spread of shot or a flechette round is one.
	const single = kind === "shotgunShot" || kind === "flechetteRound";
	const shown = { rounds: rounds > 1 ? Math.min(rounds, MAX_ROUNDS) : single ? 1 : options.repeat ?? 1, spacing: options.repeatDelay ?? 250 };
	const strike = "impact" in round ? round.impact : extras.impact;
	if (extras.flash) void flash(source, targets, shown);
	if (strike) void impact(hit, strike, shown);
	// A light that hangs is no flash, so a calm viewer sees it too.
	if (round.glow) void impact(targets, { ...round.glow, steady: true });
	if (extras.motion && targets[0]) move(source, extras.motion, { toward: targets[0] });
	// A blank strikes nothing (p322).
	if (round.projectile === false) return;
	for (const token of hit) move(token, "shake", { toward: source, delay: strike?.delay ?? BULLET_IMPACT.delay });
}

/**
 * An attack without A-A, through the system's own Sequencer layer (M163), from the same row of the catalogue A-A's
 * entry is built from: a projectile per round at each target, a swing, or an effect on the token. A weapon's own A-A
 * settings are ignored here, but its `system.animation` key still names its kind.
 * @param {Token} source
 * @param {Token[]} targets
 * @param {Token[]} hit
 * @param {string|null} kind The kind it plays as (attackKind).
 * @param {object} options
 * @param {number} options.rounds As for play.
 * @param {number} options.reach  In feet, as for play.
 */
function playOwn(source, targets, hit, kind, { rounds, reach }) {
	const look = ownLook(kind, { hasPath: installedPath });
	if (!look || !targets.length) return;
	const { repeat = 1, repeatDelay: spacing = 250, size = 1 } = look.options;
	if (look.menu === "range") {
		void fire(source, targets, look.path, { hits: hit, rounds: rounds > 1 ? Math.min(rounds, MAX_ROUNDS) : repeat, spacing, look: look.options });
	} else if (look.menu === "melee") {
		const squares = Math.max(0, reach - SQUARE) / (canvas.dimensions?.distance || SQUARE);
		void swing(source, targets, look.path, { hits: hit, reach: squares, thrownPath: look.thrownPath, rounds: repeat, spacing, size });
	} else {
		void onToken(look.options.playOn === "target" || targets.length ? targets : [source], look.path, size);
	}
}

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
 * @param {string} [options.ammo="standard"] The round loaded's kind (AMMO_KINDS, module/rules/ammo.js), which may change
 *   the look (M159, AMMO_LOOKS).
 * @param {boolean} [options.suppressed=false] Whether a suppressor is fitted, which hides the muzzle flash.
 */
async function play(actor, weapon, targets, { message, rounds = 1, reach = SQUARE, hits = null, shot = false, ammo = "standard", suppressed = false }) {
	const api = animations();
	const source = tokenOf(actor);
	if (!source || (!api && !effectsReady())) return;
	try {
		if (message?.rolls.length) await diceSoNice()?.waitFor3DAnimationByMessageID?.(message.id);
	} catch {
		// The animation doesn't wait for dice that can't be waited for.
	}
	const hit = hits ? targets.filter((token) => hits.includes(token.actor?.uuid)) : targets;
	const attack = attackKind(weapon, { shot, ammo });
	try {
		playExtras(source, targets, hit, attack, { rounds, suppressed });
	} catch (error) {
		console.error(`${SYSTEM_ID} | Weapon effects failed for ${weapon?.name ?? "unarmed"}`, error);
	}
	// A blank fires nothing but noise and its flash (p322).
	if (attack.round.projectile === false) return;
	// Who plays the attack itself: A-A when it's active, else the system's own layer; never both (M163).
	if (!api) {
		playOwn(source, targets, hit, attack.kind, { rounds, reach });
		return;
	}
	try {
		await api.playAnimation(source, animatedItem(weapon), {
			targets,
			// A target not among those hit sees the shot go past it (Sequencer's missed()).
			playOnMiss: true,
			hitTargets: hit,
			// After the weapon's own name: the round's entry, then the kind's.
			extraNames: animationNames(weapon ? weapon.system ?? {} : null, { shot, ammo }),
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
 * @param {string} [options.ammo]          As for play.
 * @param {boolean} [options.suppressed]   As for play.
 */
export function animateAttack(actor, weapon, targets, {
	message = null, damage = true, rounds = 1, reach = SQUARE, hits = null, shot = false, ammo = "standard", suppressed = false
} = {}) {
	if (damage && playsOnDamage()) return;
	void play(actor, weapon, targets.filter(Boolean), { message, rounds, reach, hits, shot, ammo, suppressed });
}

/**
 * Animate an attack's hits as their damage is rolled, when the system's
 * setting says to animate on damage.
 * @param {Actor|null} actor
 * @param {Item|null} weapon
 * @param {string[]} targets The uuids of the actors hit.
 * @param {ChatMessage|null} message The first damage card.
 * @param {object} [attack] The attack card's state.attack, whose look (shot, ammo, suppressor) and shots the hits keep.
 */
export function animateHits(actor, weapon, targets, message, attack = null) {
	if (!actor || !playsOnDamage()) return;
	const tokens = targets.map((uuid) => tokenOf(fromUuidSync(uuid))).filter(Boolean);
	const look = attack?.look ?? {};
	// A Strafe's target takes one round each, as it does when animated on the attack.
	const rounds = attack?.targets?.length ? 1 : Math.max(1, attack?.shots ?? 1);
	void play(actor, weapon, tokens, {
		message, rounds, shot: Boolean(look.shot), ammo: look.ammo ?? "standard", suppressed: Boolean(look.suppressed)
	});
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
 * A-A's menus through whichever API the installed version has. Automated Animations 7.1.0 (the release for Foundry 14)
 * has no `getMenu`, `setMenu` or data models: its own manager reads and writes each menu as the world setting
 * `aaAutorec-<menu>`, so the system does the same there. Where the newer API is there, it's used.
 * @param {object} api A-A's API.
 * @returns {{get: (menu: string) => object[], set: (menu: string, entries: object[]) => Promise<unknown>, normalize: (entry: object) => object}}
 *   `normalize` gives an entry as A-A stores it: its data model filled in where A-A has one, with an id.
 */
export function aaMenus(api) {
	const manager = api.AutorecManager;
	// A-A's settings take only UUIDv4 ids.
	const newId = () => globalThis.crypto.randomUUID();
	return {
		get: (menu) => (typeof manager.getMenu === "function" ? manager.getMenu(menu) : manager.getAutorecEntries()[menu]) ?? [],
		set: (menu, entries) => (typeof manager.setMenu === "function" ? manager.setMenu(menu, entries) : game.settings.set(MODULE, `aaAutorec-${menu}`, entries)),
		normalize: (entry) => (api.DataModels?.readEntry ? api.DataModels.readEntry(entry).toObject() : { id: newId(), ...structuredClone(entry) })
	};
}

/**
 * Whether the installed JB2A has a Sequencer path. A-A can be ready before JB2A has given Sequencer its database; until
 * then every path counts as there, since every custom path the entries name is in the free JB2A
 * (tests/fixtures/jb2a-free-paths.json).
 * @param {string} path
 * @returns {boolean}
 */
export function installedPath(path) {
	const database = globalThis.Sequencer?.Database;
	if (!database?.entryExists?.(EFFECT_ROWS.pistol.path)) return true;
	return Boolean(database.entryExists(path));
}

/**
 * Wait, up to 10 seconds, for a JB2A module to give Sequencer its database, which it does on Sequencer's ready hook,
 * often after A-A's own ready. Returns at once without Sequencer or a JB2A.
 * @returns {Promise<void>}
 */
async function jb2aDatabase() {
	if (!game.modules.get("sequencer")?.active || !["JB2A_DnD5e", "jb2a_patreon"].some((id) => game.modules.get(id)?.active)) return;
	for (let tries = 0; tries < 40 && !globalThis.Sequencer?.Database?.entryExists?.(EFFECT_ROWS.pistol.path); tries++) {
		await new Promise((resolve) => setTimeout(resolve, 250));
	}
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
		await jb2aDatabase();
		const store = aaMenus(api);
		const normalize = store.normalize;
		const patreon = Boolean(game.modules.get("jb2a_patreon")?.active);
		const plan = planPresetUpdate({
			menus: Object.fromEntries(PRESET_MENUS.map((menu) => [menu, store.get(menu)])),
			installed,
			// A custom path the installed JB2A lacks gives way to its row's fallback.
			shipped: presetEntries({ patreon, hasPath: installedPath })
				.map((entry) => stampEntry(normalize(entry))),
			v1Hashes: new Set([false, true].flatMap((flag) => v1Entries(flag).map((entry) => entryHashOf(normalize(entry)))))
		});
		for (const [menu, entries] of Object.entries(plan.menus)) await store.set(menu, entries);
		await setSetting(SETTINGS.animationEntries, { version: PRESET_VERSION, labels: plan.labels });
	} catch (error) {
		console.error(`${SYSTEM_ID} | Couldn't add the weapon animations to Automated Animations' menus`, error);
	}
}

/**
 * Put back the system's entries in A-A's menus as shipped, edited or deleted ones too, after asking (M161, the GC
 * Toolkit's Settings page). A GC's own entries under other labels stay.
 * @param {object} [options]
 * @param {boolean} [options.ask=true]
 * @returns {Promise<boolean>} Whether it was done.
 */
export async function resetAnimationEntries({ ask = true } = {}) {
	if (!game.user.isGM) return false;
	const api = animations();
	if (!api?.AutorecManager) {
		warn("spycraft.settings.animationReset.noModule");
		return false;
	}
	if (ask) {
		const { spycraftDialog } = await import("../dialogs.js");
		const sure = await spycraftDialog.confirm({
			window: { title: t("spycraft.settings.animationReset.name") },
			content: `<p>${t("spycraft.settings.animationReset.confirm")}</p>`
		});
		if (!sure) return false;
	}
	try {
		await jb2aDatabase();
		const store = aaMenus(api);
		const patreon = Boolean(game.modules.get("jb2a_patreon")?.active);
		const plan = planPresetReset({
			menus: Object.fromEntries(PRESET_MENUS.map((menu) => [menu, store.get(menu)])),
			shipped: presetEntries({ patreon, hasPath: installedPath }).map((entry) => stampEntry(store.normalize(entry)))
		});
		for (const [menu, entries] of Object.entries(plan.menus)) await store.set(menu, entries);
		await setSetting(SETTINGS.animationEntries, { version: PRESET_VERSION, labels: plan.labels });
		ui.notifications.info(t("spycraft.settings.animationReset.done", { count: plan.labels.length }));
		return true;
	} catch (error) {
		console.error(`${SYSTEM_ID} | Couldn't reset the weapon animations in Automated Animations' menus`, error);
		return false;
	}
}

/** The settings menu that resets them: it asks and does it, and draws no window of its own. */
const resetMenu = () => class AnimationResetMenu extends foundry.applications.api.ApplicationV2 {
	/** As the GC Toolkit's Settings page opens a menu (module/sheets/settings-tab.js). */
	static open() {
		return resetAnimationEntries();
	}

	/** As Foundry's Configure Settings window opens one. */
	async render() {
		await resetAnimationEntries();
		return this;
	}
};

/** Called during init. */
export function registerAnimations() {
	game.settings.registerMenu(SYSTEM_ID, "animationResetMenu", {
		name: "spycraft.settings.animationReset.name",
		label: "spycraft.settings.animationReset.label",
		hint: "spycraft.settings.animationReset.hint",
		icon: "fa-solid fa-rotate-left",
		type: resetMenu(),
		restricted: true
	});
	// For a system it doesn't know, A-A guesses an item from every chat message, reading any "Item." uuid in its
	// flags: an ammo record or a card's weapon, animated a second time or wrongly. The attack code calls it instead.
	Hooks.on("AutomatedAnimations-WorkflowStart", (data) => {
		if (!data[SYSTEM_WORKFLOW] && data.workflow?.flags?.[SYSTEM_ID]) data.stopWorkflow = true;
	});
	// A-A calls this at the end of its own ready, with its menus migrated.
	Hooks.once("aa.initialize", () => installAnimationPreset());
}
