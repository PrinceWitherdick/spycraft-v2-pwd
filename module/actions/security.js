import { appendControls, flagState, flaggedMessages, ownersAndGms, postCard, postNote, renderCard, toneLine } from "../chat/cards.js";
import { cardState } from "../chat/check-card.js";
import { postDamageCard } from "../chat/damage-card.js";
import { checkTitle, signed, skillLabel, t, warn } from "../i18n.js";
import { cardOutcome, resultTier } from "../rules/check-card.js";
import { postTaskCard, registerTaskKind, taskState } from "../chat/task-card.js";
import { attackDefense } from "../rules/combat.js";
import { contagion, contagionIds } from "../rules/contagions.js";
import { damageSaveDc } from "../rules/damage.js";
import {
	COMPOSITE_SENSING, DELAY, DETECT_CHECKS, DISABLE_CHECK, SECURITY_DEVICES, compositeAwareness, compositeOnly, deviceDisable, deviceNumbers, disableChallenges, doorBound,
	findDevice, lockDamage, sensorContest, trapAttack, trapSaveDamage, turnsArea
} from "../rules/security.js";
import { deviceCatches } from "../rules/covert-gear.js";
import { SYSTEM_ID } from "../system-id.js";
import { coneShape, createRegion, feetBetween, pickPoint, tokenCenter } from "./area.js";
import { CONE_FLAG } from "./area-rings.js";
import { measured, regionData as coreRegionData } from "../foundry-compat.js";
import { askNumber, chooseOption, formDialog, previewCheck } from "./check.js";
import { rollAmount } from "./check-results.js";
import { addStatus } from "./conditions.js";
import { contagionName, exposeTo } from "./hazards.js";
import { rollSave } from "./save.js";
import { actorToken, panToPoint, regionHolds, targetedActor } from "./scene.js";
import { wholeNumber } from "../rules/modifiers.js";
import { maskedPower } from "../rules/gadgets.js";
import { sensorMaskAgainst } from "./gadgets.js";
import { DEVICE_AGAINST } from "../rules/known-boxes.js";
import { reflexShare } from "../rules/damage.js";

/**
 * Security devices in play (Table 7.9, p439–441). The GC places a lock,
 * sensor or trap on the map from Game Control or a ledger row: a Region the
 * GC alone sees covers its target area, and a card whispered to the GC keeps
 * its state and buttons. Its Move button (or an agent's own device's owner, from the gear sheet) puts its area
 * somewhere else, and a lock or contact plate on the door nearest there.
 * - A sensor trips as an agent's token moves into it: automatically (∆∆), on a
 *   failed Reflex save (a tripwire, ΩΩ), or when its Awareness check beats the
 *   character's best opposing skill, Armor Check Penalty included (**). It then
 *   sets off the traps linked to it.
 * - A trap acts only when set off by a sensor or by hand (p439): a Standard
 *   Attack with error range 1, a Reflex save for half, or an automatic hit, its
 *   damage on a damage card the GC applies. A repeating trap keeps attacking
 *   until it's disabled or out of shots (§); a delayed one comes 1d4+1 rounds
 *   later (∞).
 * - A lock seals the door nearest where it's placed. Opening it with its check
 *   unlocks the door; damage makes it save, and breaking it opens the door
 *   unless it's a lock whose breaking only stops it being opened (†). A
 *   contact plate on a door trips when the door opens.
 * - An agent's own device, from a Security Device pick (p285, module/actions/covert-gear.js), works the other way
 *   about: it catches everyone but the players' characters, the team sees its area, and NPCs' checks find, disable
 *   and open it.
 * - An agent's Notice/Awareness or Search/Perception check within 30 ft. finds
 *   a hidden device whose Detect DC it meets, which the players then see; a
 *   Security/Disable check within 10 ft. of a found device disables it, and a
 *   lock's own checks open it.
 */

/** Flag holding a security device card's state. */
const FLAG = "securityDevice";

/** Region color for a security device. */
const COLOR = "#2f6f8f";

/** How near a check must be made to find a device, and to disable or open one (a reading of p439). */
const REACH = Object.freeze({ detect: 30, disable: 10 });

/** @param {ChatMessage|undefined} message @returns {object|null} */
export const deviceState = (message) => flagState(message, FLAG);

/** @param {object} state @returns {import("../rules/security.js").DeviceNumbers|null} */
const numbersOf = (state) => deviceNumbers(state.key, state.pr, { dice: state.dice, hidden: state.hidden, perDie: state.perDie ?? 0 });

/** @param {object} state @returns {string} The device's name as the card shows it. */
const deviceName = (state) => state.label || t(`spycraft.mission.devices.${state.key}`);

/**
 * Whose side a device is on: the GC's catches the agents, an agent's own catches everyone else (p285).
 * @param {object} state
 * @returns {"agents"|"gc"}
 */
const deviceSide = (state) => (state.placedBy ? "agents" : "gc");

/**
 * The devices placed and not yet removed, on one scene or all.
 * @param {string} [sceneId]
 * @returns {ChatMessage[]}
 */
const placedDevices = (sceneId) => flaggedMessages(FLAG).filter((message) => {
	const state = deviceState(message);
	return state && !state.removed && (!sceneId || state.scene === sceneId);
});

/* -------------------------------------------- */
/*  Placing a device                             */
/* -------------------------------------------- */

/**
 * Place a security device (Table 7.9): pick it and its Power Rating, what it
 * sets off and the rest, then where it goes on the map. GM only.
 * @param {object} [preset]
 * @param {string} [preset.key]
 * @param {number} [preset.pr=2]
 * @param {number} [preset.dice=1]
 * @param {number} [preset.perDie=0] A trap's damage more a die, from the agent who installs it (Trap Master, p200).
 * @param {object} [options]
 * @param {object} [options.values] The dialog's answers, to place it without asking (macros, tests).
 * @param {{x: number, y: number}} [options.point] Where it goes, in pixels, without picking.
 * @param {string|null} [options.owner] The UUID of the agent whose own device it is (p285); null for the GC's.
 * @returns {Promise<ChatMessage|null>}
 */
export async function placeDevice({ key = "", pr = 2, dice = 1, perDie = 0 } = {}, { values = null, point: at = null, owner = null } = {}) {
	if (!game.user.isGM) return null;
	if (!canvas.ready) return warn("spycraft.area.noScene");
	const scene = canvas.scene;
	const others = placedDevices(scene.id).map((message) => ({ id: message.id, label: deviceName(deviceState(message)) }));
	const form = values ? { key, pr, dice, ...values } : await formDialog("security-device", {
		groups: Object.entries(SECURITY_DEVICES).map(([group, devices]) => ({
			label: t(`spycraft.mission.deviceGroups.${group}`),
			options: Object.keys(devices).map((value) => ({ value, label: t(`spycraft.mission.devices.${value}`), selected: value === key }))
		})),
		pr,
		dice,
		others,
		contagionOptions: contagionIds().map((value) => ({ value, label: contagionName(value) }))
	}, t("spycraft.security.placeTitle"), { label: t("spycraft.security.place"), icon: "fa-solid fa-shield-halved", okIcon: "fa-solid fa-shield-halved", width: 500 });
	if (!form || !findDevice(form.key)) return null;
	const state = {
		key: form.key,
		pr: wholeNumber(Number(form.pr)),
		dice: Math.max(1, Math.trunc(Number(form.dice)) || 1),
		perDie: Math.max(0, Math.trunc(Number(perDie)) || 0),
		hidden: form.hidden === "" || form.hidden == null ? null : Math.trunc(Number(form.hidden)) || null,
		label: String(form.label ?? "").trim(),
		damage: String(form.damage ?? "").trim(),
		increment: Math.max(1, Math.trunc(Number(form.increment)) || 1),
		contagion: contagion(form.contagion) ? form.contagion : null,
		rotation: Math.trunc(Number(form.rotation)) || 0,
		links: Array.isArray(form.links) ? form.links : others.filter((other) => form[`link-${other.id}`]).map((other) => other.id),
		scene: scene.id, point: null, region: null, door: null,
		status: "armed", found: [], shots: 0, log: [],
		// The agent whose own device it is, or null for the GC's (deviceSide).
		placedBy: owner ?? null
	};
	const numbers = numbersOf(state);
	state.shots = numbers.shots ?? 0;
	const point = at ?? (await pickPoint(deviceName(state), 0.5, "charge", "spycraft.security.placeHint"));
	if (!point) return null;
	state.point = { x: Math.round(point.x), y: Math.round(point.y) };
	if (doorBound(numbers.area)) {
		const door = nearestDoor(scene, point);
		if (door) {
			state.door = door.uuid;
			if (numbers.group === "locks") await door.update({ ds: CONST.WALL_DOOR_STATES.LOCKED });
		} else if (numbers.group === "locks") {
			ui.notifications.info(t("spycraft.security.noDoor"));
		}
	}
	state.region = await createDeviceRegion(scene, state, point, owner ? CONST.REGION_VISIBILITY.ALWAYS : CONST.REGION_VISIBILITY.GAMEMASTER);
	return postCard(null, await renderDevice(state), { mode: "gm", flags: { [FLAG]: state } });
}

/**
 * Draw a device's target area as a Region.
 * @param {Scene} scene
 * @param {object} state
 * @param {{x: number, y: number}} point
 * @param {number} visibility A CONST.REGION_VISIBILITY.
 * @returns {Promise<string|null>} The Region's uuid.
 */
function createDeviceRegion(scene, state, point, visibility) {
	const { shape, cone } = deviceShape(scene, point, numbersOf(state).area, state.rotation);
	return createRegion(scene, measured({
		name: deviceName(state),
		color: COLOR,
		shapes: [shape],
		visibility,
		flags: { [SYSTEM_ID]: { securityRegion: true, ...(cone ? { [CONE_FLAG]: cone } : {}) } }
	}, false));
}

/** A device's statuses that still work: neither disabled, broken nor open. */
const working = (state) => !["disabled", "broken", "open"].includes(state.status);

/**
 * Move a placed device's target area elsewhere (M53). The book has no rule for it: moving a device is installing it
 * again, whose Installation check, time and cost stay the GC's call. Its Region moves, turned the way given; a lock,
 * contact plate or portal sensor lets go of its door (a lock unlocks it, unless another lock still holds it) and
 * takes the door nearest its new place, which a working lock locks. GC only.
 * @param {ChatMessage} message The device's card.
 * @param {object} where
 * @param {{x: number, y: number}} where.point In pixels.
 * @param {number|null} [where.rotation] Degrees, for a cone or a line; the device's own when not given.
 * @param {string|null} [where.scene] The scene's id; the device's own when not given.
 * @returns {Promise<object|null>} The device's state now.
 */
export async function moveDevice(message, { point, rotation = null, scene: sceneId = null } = {}) {
	if (!game.user.isGM) return null;
	const state = deviceState(message);
	const scene = game.scenes.get(sceneId ?? state?.scene ?? "");
	if (!state || state.removed || !point || !scene) return null;
	const numbers = numbersOf(state);
	const at = { x: Math.round(point.x), y: Math.round(point.y) };
	const change = { point: at, scene: scene.id, rotation: rotation == null ? state.rotation ?? 0 : Math.trunc(Number(rotation)) || 0 };
	const region = state.region ? fromUuidSync(state.region) : null;
	if (region && region.parent === scene) {
		const { shape, cone } = deviceShape(scene, at, numbers.area, change.rotation);
		await region.update(coreRegionData({ shapes: [shape], ...(cone ? { flags: { [SYSTEM_ID]: { [CONE_FLAG]: cone } } } : {}) }));
	} else {
		// Off to another scene: a new Region there, seen as the old one was.
		const visibility = region?.visibility ?? (state.placedBy ? CONST.REGION_VISIBILITY.ALWAYS : CONST.REGION_VISIBILITY.GAMEMASTER);
		if (region) await region.delete();
		change.region = await createDeviceRegion(scene, { ...state, ...change }, at, visibility);
	}
	let entry = t("spycraft.security.moved");
	if (doorBound(numbers.area)) {
		await releaseDoor(message, state);
		const door = nearestDoor(scene, at);
		change.door = door?.uuid ?? null;
		if (door && numbers.group === "locks" && working(state)) await door.update({ ds: CONST.WALL_DOOR_STATES.LOCKED });
		entry = t(door ? "spycraft.security.movedDoor" : "spycraft.security.movedNoDoor");
	}
	return updateDevice(message, change, entry);
}

/**
 * A working lock moving off its door unlocks it, unless another working lock still holds it shut.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function releaseDoor(message, state) {
	const door = state.door ? fromUuidSync(state.door) : null;
	if (!door || findDevice(state.key)?.group !== "locks" || !working(state) || door.ds !== CONST.WALL_DOOR_STATES.LOCKED) return;
	const held = placedDevices(state.scene).some((other) => {
		const device = deviceState(other);
		return other.id !== message.id && device.door === state.door && findDevice(device.key)?.group === "locks" && working(device);
	});
	if (!held) await door.update({ ds: CONST.WALL_DOOR_STATES.CLOSED });
}

/**
 * Let the user pick where a device goes now on the scene they view, and which way a cone or line of squares turns.
 * @param {object} device
 * @param {string} device.key The device's key (Table 7.9).
 * @param {string} device.name Its name as shown.
 * @param {number} [device.rotation=0] Which way it faces now.
 * @returns {Promise<{point: {x: number, y: number}, rotation: number, scene: string}|null>} Null if called off.
 */
export async function pickDeviceSpot({ key, name, rotation = 0 }) {
	if (!canvas.ready) return null;
	const point = await pickPoint(name, 0.5, "charge", "spycraft.security.moveHint");
	if (!point) return null;
	let facing = rotation;
	if (turnsArea(deviceNumbers(key, 1)?.area)) {
		const turned = await askNumber({
			title: t("spycraft.security.moveTitle", { device: name }), label: t("spycraft.security.rotation"), hint: t("spycraft.security.rotationHint"), value: facing
		});
		if (turned !== null) facing = turned;
	}
	return { point, rotation: facing, scene: canvas.scene.id };
}

/**
 * The device card's Move: the GC picks the spot, and the device moves there.
 * @param {ChatMessage} message
 * @returns {Promise<object|null>}
 */
async function pickMove(message) {
	const state = deviceState(message);
	const spot = state ? await pickDeviceSpot({ key: state.key, name: deviceName(state), rotation: state.rotation ?? 0 }) : null;
	return spot ? moveDevice(message, spot) : null;
}

/**
 * The door wall nearest a point, within a square.
 * @param {Scene} scene
 * @param {{x: number, y: number}} point
 * @returns {WallDocument|null}
 */
function nearestDoor(scene, point) {
	let best = null;
	let distance = scene.grid.size;
	for (const wall of scene.walls) {
		if (!wall.door) continue;
		const [x1, y1, x2, y2] = wall.c;
		const middle = { x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
		const away = Math.hypot(middle.x - point.x, middle.y - point.y);
		if (away <= distance) {
			distance = away;
			best = wall;
		}
	}
	return best;
}

/**
 * The actor whose token stands nearest a point.
 * @param {Iterable<TokenDocument>} tokens
 * @param {{x: number, y: number}} point
 * @returns {Actor|null}
 */
function nearestActor(tokens, point) {
	let best = null;
	let distance = Infinity;
	for (const token of tokens) {
		if (!token.actor) continue;
		const away = Math.hypot(token.x - point.x, token.y - point.y);
		if (away < distance) {
			distance = away;
			best = token.actor;
		}
	}
	return best;
}

/**
 * The Region shape for a device's target area at a point (Table 7.9): a circle
 * for a radius or a range increment, a cone, a line of squares the way it's
 * turned, a block of squares, or the one square it's fitted to. A cone is drawn as the squares it reaches, as the
 * book's cones are (p345–347; area.js coneShape): the device's own square and every square up to its feet away within
 * 45 degrees of the way it's turned; its numbers come back to keep in the Region's flags.
 * @param {Scene} scene
 * @param {{x: number, y: number}} point
 * @param {{kind: string, feet?: number, squares?: number}} area
 * @param {number} rotation Degrees, for a cone or a line.
 * @returns {{shape: object, cone: object|null}}
 */
function deviceShape(scene, point, area, rotation) {
	if (area.kind !== "cone") return { shape: deviceOutline(scene, point, area, rotation), cone: null };
	return coneShape(scene, point, { direction: rotation ?? 0, increment: 1, rings: Math.max(1, Math.round((area.feet ?? 5) / 5)), fromEdge: false });
}

/**
 * The Region shape for a device's target area other than a cone (deviceShape).
 * @param {Scene} scene
 * @param {{x: number, y: number}} point
 * @param {{kind: string, feet?: number, squares?: number}} area
 * @param {number} rotation Degrees, for a line.
 * @returns {object}
 */
function deviceOutline(scene, point, area, rotation) {
	const size = scene.grid.size;
	const circle = (squares) => ({ type: "circle", x: point.x, y: point.y, radius: Math.max(0.5, squares) * size });
	switch (area.kind) {
		case "radius":
		case "range":
			return circle((area.feet ?? 5) / 5);
		case "line":
		case "squares": {
			const squares = Math.max(1, area.squares ?? 1);
			const angle = (rotation * Math.PI) / 180;
			const along = { x: Math.cos(angle), y: Math.sin(angle) };
			const across = { x: -along.y * (size / 2), y: along.x * (size / 2) };
			const start = { x: point.x - (along.x * size) / 2, y: point.y - (along.y * size) / 2 };
			const end = { x: start.x + along.x * squares * size, y: start.y + along.y * squares * size };
			return {
				type: "polygon",
				points: [start.x + across.x, start.y + across.y, end.x + across.x, end.y + across.y, end.x - across.x, end.y - across.y, start.x - across.x, start.y - across.y]
			};
		}
		case "room": {
			const side = Math.max(1, area.squares ?? 1) * size;
			return { type: "rectangle", x: point.x - side / 2, y: point.y - side / 2, width: side, height: side };
		}
		case "near":
			return circle(1.5);
		case "weapon":
			return circle(6);
		default:
			return circle(0.5);
	}
}

/* -------------------------------------------- */
/*  The card                                     */
/* -------------------------------------------- */

/**
 * The device card's HTML: its numbers as tags, and what's happened.
 * @param {object} state
 * @returns {Promise<string>}
 */
function renderDevice(state) {
	const numbers = numbersOf(state);
	const tags = [];
	const tag = (key, data) => tags.push(t(`spycraft.security.tags.${key}`, data));
	if (numbers.detect != null) tag("detect", { dc: numbers.detect });
	if (numbers.disable != null) tag("disable", { dc: numbers.disable });
	if (numbers.open != null) tag("open", { dc: numbers.open });
	if (numbers.group === "locks") tag("save", { bonus: signed(numbers.save) });
	if (numbers.awareness != null) tag("awareness", { bonus: signed(numbers.awareness) });
	if (numbers.saveDc) tag("reflex", { dc: numbers.saveDc });
	if (numbers.attack != null) tag("attack", { bonus: signed(numbers.attack) });
	const formula = state.damage || numbers.damage;
	if (formula) tag("damage", { formula });
	if (numbers.repeats) tag("shots", { left: state.shots, total: numbers.shots });
	const lines = [];
	const line = (text, tone) => lines.push(toneLine(text, tone));
	line(t(`spycraft.security.status.${state.status}`), { disabled: "good", open: "good", triggered: "bad", broken: "good" }[state.status]);
	if (state.placedBy) line(t("spycraft.security.agentsDevice", { name: fromUuidSync(state.placedBy)?.name ?? "—" }));
	if (numbers.group === "sensors") line(t(`spycraft.security.trips.${numbers.trips}`, { skills: numbers.opposed.map((skill) => t(`spycraft.skills.${skill}`)).join(", "), dc: numbers.saveDc }));
	// Composite weapons get past a metal detector on a check (p303; M146).
	if (state.key === "metalDetector") line(t("spycraft.security.compositeRule", { bonus: signed(compositeAwareness(numbers.pr)) }));
	if (numbers.group === "locks") line(t("spycraft.security.opensWith", { checks: numbers.opens.map(openLabel).join(", ") }));
	if (numbers.breakOnly) line(t("spycraft.security.breakOnly"));
	if (numbers.group === "traps") line(t("spycraft.security.trapRule"));
	if (numbers.delayed) line(t("spycraft.security.delayed", { formula: DELAY }));
	if (numbers.cage) line(t("spycraft.security.cage", { save: signed(numbers.cage.save), dc: numbers.cage.disable }));
	if (state.contagion) line(t("spycraft.security.contagion", { contagion: contagionName(state.contagion) }));
	if (numbers.special === "weapon" && !state.damage) line(t("spycraft.security.weaponDamage"));
	if (numbers.special === "drowning") line(t("spycraft.security.drowning"));
	if (numbers.defense != null) line(t("spycraft.security.defense", { defense: numbers.defense }));
	const links = (state.links ?? []).map((id) => game.messages.get(id)).filter((message) => deviceState(message)).map((message) => deviceName(deviceState(message)));
	if (links.length) line(t("spycraft.security.links", { names: links.join(", ") }));
	const found = (state.found ?? []).map((uuid) => fromUuidSync(uuid)?.name).filter(Boolean);
	if (found.length) line(t("spycraft.security.foundBy", { names: found.join(", ") }), "good");
	for (const entry of (state.log ?? []).slice(-4)) line(entry);
	return renderCard("tagged-card", {
		kind: "security", icon: "fa-solid fa-shield-halved", title: deviceName(state),
		tags: [t(`spycraft.mission.deviceGroups.${numbers.group}`), t("spycraft.security.pr", { pr: state.pr }), ...tags],
		lines
	});
}

/**
 * A lock's opening check, as text.
 * @param {{skill: string, check: string|null, attribute: string}} check
 * @returns {string}
 */
const openLabel = (check) => (check.check ? checkTitle(check.skill, check.check) : skillLabel(check.skill, check.attribute));

/**
 * Save a change to a device card and redraw it.
 * @param {ChatMessage} message
 * @param {object} change
 * @param {string} [entry] A line for its log.
 */
async function updateDevice(message, change, entry) {
	const state = { ...deviceState(message), ...change };
	if (entry) state.log = [...(state.log ?? []), entry].slice(-8);
	await message.update({ content: await renderDevice(state), [`flags.${SYSTEM_ID}.${FLAG}`]: state });
	return state;
}

/**
 * Show a device's Region to everyone once it's found, or take it off the map once it's gone.
 * @param {object} state
 * @param {"found"|"remove"} what
 */
async function regionFor(state, what) {
	const region = state.region ? fromUuidSync(state.region) : null;
	if (!region) return;
	if (what === "remove") await region.delete();
	else await region.update({ visibility: CONST.REGION_VISIBILITY.ALWAYS });
}

/* -------------------------------------------- */
/*  Sensors                                      */
/* -------------------------------------------- */

/**
 * A character comes within a sensor's area (p439): it trips automatically,
 * on a failed Reflex save, or when its Awareness result beats the character's
 * best with the skills that oppose it. A tripped sensor sets off what's
 * linked to it. Active GC's client.
 * @param {ChatMessage} message
 * @param {Actor} actor
 */
async function senseCharacter(message, actor) {
	const state = deviceState(message);
	if (!state || state.status !== "armed") return null;
	let numbers = numbersOf(state);
	const name = deviceName(state);
	// A Sensor mask of the sensor's type takes its Power Rating off the sensor's against its wearer, and at 0 the sensor
	// can't find them (p283).
	const mask = numbers.group === "sensors" ? sensorMaskAgainst(actor, state.key) : 0;
	if (mask) {
		const pr = maskedPower(state.pr, mask);
		if (pr <= 0) return updateDevice(message, {}, t("spycraft.gadgets.masked", { name: actor.name }));
		numbers = deviceNumbers(state.key, pr, { dice: state.dice, hidden: state.hidden, perDie: state.perDie ?? 0 });
	}
	// A metal detector doesn't spot composite weapons by itself: someone whose every weapon is composite meets its
	// Awareness check instead (p303; M146).
	if (compositeOnly(state.key, carriedWeapons(actor).map((weapon) => weapon.system.qualityList ?? []))) {
		const contest = await compositeSensing(numbers, actor);
		await postNote(null, t(contest.tripped ? "spycraft.security.compositeSensed" : "spycraft.security.compositeUnsensed", {
			name: actor.name, device: name, sensor: contest.sensor, character: contest.character
		}), { rolls: contest.rolls, mode: "gm" });
		if (!contest.tripped) return updateDevice(message, {}, t("spycraft.security.avoided", { name: actor.name }));
	} else if (numbers.trips === "save") {
		const card = await rollSave(actor, "reflex", { dc: numbers.saveDc, reason: name, against: DEVICE_AGAINST, take10: "whenMade" });
		if (card && cardOutcome(cardState(card)).success === true) return updateDevice(message, {}, t("spycraft.security.avoided", { name: actor.name }));
	} else if (numbers.trips === "opposed") {
		const contest = await opposedSensing(state, numbers, actor);
		await postNote(null, t(contest.tripped ? "spycraft.security.sensed" : "spycraft.security.unsensed", {
			name: actor.name, device: name, sensor: contest.sensor, character: contest.character
		}), { rolls: contest.rolls, mode: "gm" });
		if (!contest.tripped) return updateDevice(message, {}, t("spycraft.security.avoided", { name: actor.name }));
	}
	return tripDevice(message, actor);
}

/**
 * A sensor's opposed check against a character (p439): its Awareness, never
 * capped, or a watcher's when someone watches a camera's feed (Ω), against
 * the best of the character's opposing skills (Dex) with the Armor Check
 * Penalty (**). Equal results go to the higher bonus, and then again.
 * @param {object} state
 * @param {object} numbers
 * @param {Actor} actor
 * @returns {Promise<{tripped: boolean, sensor: number, character: number, rolls: Roll[]}>}
 */
async function opposedSensing(state, numbers, actor) {
	const watcher = state.watcher ? fromUuidSync(state.watcher) : null;
	const sensorBonus = watcher?.system?.skills?.notice ? previewCheck(watcher, "notice", "awareness", "wis").bonus : numbers.awareness ?? 0;
	const skills = numbers.opposed.filter((skill) => actor.system.skills?.[skill]);
	const armor = actor.system.armorCheckPenalty ?? 0;
	const characterBonus = Math.max(...skills.map((skill) => previewCheck(actor, skill, null, "dex").bonus), skills.length ? -Infinity : 0) + armor;
	return rollSensing(sensorBonus, characterBonus);
}

/**
 * A sensor's check against a character's, rolled again on a tie of results and bonuses (p439).
 * @param {number} sensorBonus
 * @param {number} characterBonus
 * @returns {Promise<{tripped: boolean, sensor: number, character: number, rolls: Roll[]}>}
 */
async function rollSensing(sensorBonus, characterBonus) {
	const rolls = [];
	for (let tries = 0; tries < 5; tries++) {
		const sensor = await new Roll(`1d20 + ${sensorBonus}`).evaluate();
		const character = await new Roll(`1d20 + ${characterBonus}`).evaluate();
		rolls.push(sensor, character);
		const result = sensorContest({ result: sensor.total, bonus: sensorBonus }, { result: character.total, bonus: characterBonus });
		if (result !== "again") return { tripped: result === "tripped", sensor: sensor.total, character: character.total, rolls };
	}
	return { tripped: true, sensor: 0, character: 0, rolls };
}

/**
 * The weapons a character carries past a metal detector (p303): carried, not set aside, and not a vehicle's.
 * @param {Actor} actor
 * @returns {Item[]}
 */
const carriedWeapons = (actor) => actor.items.filter((item) => item.type === "weapon" && item.system.carried !== false && !item.system.setAside
	&& !item.system.installedIn && item.system.category !== "vehicle");

/**
 * A metal detector's composite check against a character whose every weapon is composite (p303; M146): Notice/Awareness
 * at its Power Rating × 2 against their Sleight of Hand/Stash Item.
 * @param {object} numbers The detector's, its Power Rating as a Sensor mask leaves it.
 * @param {Actor} actor
 * @returns {Promise<{tripped: boolean, sensor: number, character: number, rolls: Roll[]}>}
 */
function compositeSensing(numbers, actor) {
	const { skill, check, attribute } = COMPOSITE_SENSING;
	const bonus = actor.system.skills?.[skill] ? previewCheck(actor, skill, check, attribute).bonus : actor.system.attributes?.[attribute]?.mod ?? 0;
	return rollSensing(compositeAwareness(numbers.pr), bonus);
}

/**
 * Trip a device: a sensor raises its alert and sets off every device linked to
 * it at the character who tripped it; a trap acts on them. Active GC's client.
 * @param {ChatMessage} message
 * @param {Actor|null} actor Who set it off; null for nobody in particular.
 */
async function tripDevice(message, actor) {
	const state = deviceState(message);
	if (!state || ["disabled", "broken", "open"].includes(state.status)) return null;
	const numbers = numbersOf(state);
	if (numbers.group === "traps") return springTrap(message, actor);
	if (numbers.group === "locks") return null;
	await updateDevice(message, { status: "triggered" }, t("spycraft.security.tripped", { name: actor?.name ?? "—" }));
	await postNote(null, t("spycraft.security.alert", { device: deviceName(state), name: actor?.name ?? "—" }), { mode: "gm" });
	for (const linked of connectedTraps(message)) await springTrap(linked, actor);
	return true;
}

/**
 * The traps connected to a device (p439): those it names, and those that name it, still able to act.
 * @param {ChatMessage} message
 * @returns {ChatMessage[]}
 */
function connectedTraps(message) {
	const own = new Set(deviceState(message).links ?? []);
	return placedDevices(deviceState(message).scene).filter((other) => {
		const state = deviceState(other);
		if (other.id === message.id || findDevice(state.key)?.group !== "traps" || ["disabled", "broken"].includes(state.status)) return false;
		return own.has(other.id) || (state.links ?? []).includes(message.id);
	});
}

/* -------------------------------------------- */
/*  Traps                                        */
/* -------------------------------------------- */

/**
 * A trap springs on a character (p439). A delayed trap waits its 1d4+1 rounds
 * first (∞): in a fight it springs as the round comes; out of one the GC springs
 * it. An alarm sounds; a contagion or explosion goes off; an attack, a save or
 * an automatic hit deals its damage, which the GC applies from the damage
 * card. A repeating trap keeps its shots.
 * @param {ChatMessage} message
 * @param {Actor|null} actor
 * @param {object} [options]
 * @param {boolean} [options.now=false] Spring a delayed trap now.
 */
async function springTrap(message, actor, { now = false } = {}) {
	const state = deviceState(message);
	const numbers = numbersOf(state);
	const name = deviceName(state);
	if (numbers.delayed && !now) {
		const roll = await new Roll(DELAY).evaluate();
		const combat = game.combat?.started ? game.combat : null;
		await updateDevice(message, {
			status: "triggered", pending: { actor: actor?.uuid ?? null, combat: combat?.id ?? null, round: combat ? combat.round + roll.total : null }
		}, t("spycraft.security.delayedFor", { rounds: roll.total, name: actor?.name ?? "—" }));
		await postNote(null, t("spycraft.security.delayedNote", { device: name, rounds: roll.total }), { rolls: [roll], mode: "gm" });
		return true;
	}
	await updateDevice(message, { status: "triggered", pending: null, lastTarget: actor?.uuid ?? null });
	if (numbers.alarm) return postNote(null, t("spycraft.security.alarm", { device: name }), { mode: "gm" });
	if (numbers.special === "explosive") return explodeTrap(state, name);
	if (!actor) return postNote(null, t("spycraft.security.noTarget", { device: name }), { mode: "gm" });
	if (numbers.special === "contagion" && !numbers.attack) {
		const text = state.contagion ? await exposeTo(actor, state.contagion, name) : t("spycraft.security.pickContagion");
		return postNote(null, text || t("spycraft.security.noEffect", { name: actor.name }), { mode: "gm" });
	}
	if (numbers.special === "drowning") return postNote(null, t("spycraft.security.drowningNote", { device: name, name: actor.name }), { mode: "gm" });
	if (numbers.repeats) {
		if (state.shots <= 0) return postNote(null, t("spycraft.security.empty", { device: name }), { mode: "gm" });
		await updateDevice(message, { shots: state.shots - 1 });
	}
	const formula = state.damage || numbers.damage;
	let amount = null;
	const rolls = [];
	if (numbers.attack != null) {
		const roll = await new Roll(`1d20 + ${numbers.attack}`).evaluate();
		rolls.push(roll);
		// Uncanny Dodge III's +4 against security devices (p86).
		const defense = (actor.system.defense ? attackDefense(actor.system.defense) : 10) + (Number(actor.system.featEffects?.deviceDefense) || 0);
		const result = trapAttack({ natural: roll.dice[0].total, bonus: numbers.attack, defense, threat: numbers.threat });
		await postNote(null, t(result.hit ? (result.threat ? "spycraft.security.hitThreat" : "spycraft.security.hit") : "spycraft.security.miss", {
			device: name, name: actor.name, result: result.total, defense
		}), { rolls, mode: "gm" });
		if (!result.hit) return false;
		if (numbers.condition) await addStatus(actor, numbers.condition);
		if (state.contagion && numbers.special === "contagion") await exposeTo(actor, state.contagion, name);
	} else if (numbers.saveDc) {
		const card = await rollSave(actor, "reflex", { dc: numbers.saveDc, reason: name, against: DEVICE_AGAINST, take10: "whenMade" });
		const saved = Boolean(card) && cardOutcome(cardState(card)).success === true;
		if (numbers.cage) {
			if (!saved) await postNote(null, t("spycraft.security.caged", { name: actor.name, save: signed(numbers.cage.save), dc: numbers.cage.disable }), { mode: "gm" });
			return !saved;
		}
		if (formula) {
			// Evasion leaves nothing on a made save, and half on a failed one from its second stage (p39; F-198).
			const evading = { evasion: actor.system.featEffects?.evasion ?? 0, flatFooted: actor.statuses.has("flatFooted") };
			amount = trapSaveDamage(await rollAmount(formula, rolls), saved, evading);
			if (reflexShare({ saved, ...evading }) === "none") {
				await postNote(null, t("spycraft.damage.evaded", { name: actor.name, source: name }), { rolls, mode: "gm" });
				return true;
			}
		}
	}
	if (!formula) return true;
	if (amount === null) amount = await rollAmount(formula, rolls);
	return postDamageCard(null, {
		weapon: name, formula, hits: [{ total: amount, boosted: true }], types: numbers.types.length ? numbers.types : ["lethal"],
		target: actor.uuid, targetName: actor.name
	}, rolls.filter((roll) => roll.formula === formula));
}

/**
 * An automated explosive goes off where it's set (Table 7.9): its blast, with
 * the damage and increment the GC gave it.
 * @param {object} state
 * @param {string} name
 */
async function explodeTrap(state, name) {
	if (!state.damage || !Roll.validate(state.damage) || !canvas.ready || canvas.scene?.id !== state.scene) {
		return postNote(null, t("spycraft.security.explosiveNote", { device: name }), { mode: "gm" });
	}
	const { placeBlast } = await import("./area.js");
	return placeBlast({ name, point: state.point, formula: state.damage, increment: state.increment });
}

/* -------------------------------------------- */
/*  Locks                                        */
/* -------------------------------------------- */

/**
 * Open a lock: the door it seals unlocks (p439).
 * @param {ChatMessage} message
 * @param {string} [entry]
 */
async function openLock(message, entry) {
	const state = deviceState(message);
	const door = state.door ? fromUuidSync(state.door) : null;
	if (door?.ds === CONST.WALL_DOOR_STATES.LOCKED) await door.update({ ds: CONST.WALL_DOOR_STATES.CLOSED });
	await updateDevice(message, { status: "open" }, entry);
}

/**
 * Damage a lock (p439): its Damage save against the damage; failing breaks it,
 * which opens the door unless breaking it only stops it being opened (†). GM only.
 * @param {ChatMessage} message
 */
async function damageLock(message) {
	const state = deviceState(message);
	const numbers = numbersOf(state);
	const amount = await askNumber({ title: t("spycraft.security.damageTitle", { name: deviceName(state) }), label: t("spycraft.security.damageAmount"), min: 0 });
	if (amount === null) return null;
	const dc = damageSaveDc(Math.max(0, amount));
	const roll = await new Roll(`1d20 + ${numbers.save}`).evaluate();
	const result = lockDamage({ result: roll.total, dc, breakOnly: numbers.breakOnly });
	const key = !result.broken ? "spycraft.security.lockHolds" : result.opens ? "spycraft.security.lockBroken" : "spycraft.security.lockJammed";
	const text = t(key, { device: deviceName(state), result: roll.total, dc });
	await postNote(null, text, { rolls: [roll], mode: "gm" });
	if (result.opens) return openLock(message, text);
	if (result.broken) return updateDevice(message, { status: "broken" }, text);
	return updateDevice(message, {}, text);
}

/* -------------------------------------------- */
/*  Finding, disabling and opening by check       */
/* -------------------------------------------- */

/**
 * The feet between a character's token and a device.
 * @param {TokenDocument} token
 * @param {object} state
 * @returns {number}
 */
function feetTo(token, state) {
	return feetBetween(token.parent, tokenCenter(token), state.point);
}

/**
 * An agent's check might find, disable or open a device near them (p439): a
 * Notice/Awareness or Search/Perception result at the Detect DC finds every
 * hidden device within 30 ft.; a Security/Disable result at the Disable DC
 * disables the nearest found device within 10 ft.; a lock's own check at its
 * Open DC opens the nearest lock within 10 ft. Active GC's client.
 * @param {ChatMessage} message
 */
async function readCheck(message) {
	if (game.user !== game.users.activeGM) return;
	const state = cardState(message);
	if (!state?.skill || state.attack || state.save || state.charge || state.complexTask) return;
	const actor = fromUuidSync(state.actor ?? "");
	if (!["agent", "npc"].includes(actor?.type)) return;
	const token = actorToken(actor);
	if (!token?.parent) return;
	let outcome;
	try {
		outcome = cardOutcome(state);
	} catch {
		return;
	}
	// The players' characters work against the GC's devices, and everyone else against the agents' own (p285).
	const devices = placedDevices(token.parent.id).map((card) => ({ card, state: deviceState(card) }))
		.filter(({ state: device }) => device.point && deviceCatches(deviceSide(device), actor.hasPlayerOwner));
	const is = (check) => state.skill === check.skill && (check.check == null ? !state.check : state.check === check.check);
	if (DETECT_CHECKS.some(is)) {
		for (const { card, state: device } of devices) {
			const numbers = numbersOf(device);
			if (numbers.detect == null || device.found?.includes(actor.uuid) || feetTo(token, device) > REACH.detect) continue;
			if (outcome.result < numbers.detect) continue;
			const next = await updateDevice(card, { found: [...(device.found ?? []), actor.uuid] }, t("spycraft.security.found", { name: actor.name }));
			await regionFor(next, "found");
		}
		return;
	}
	const near = devices.filter(({ state: device }) => feetTo(token, device) <= REACH.disable && !["disabled", "broken", "open"].includes(device.status))
		.sort((a, b) => feetTo(token, a.state) - feetTo(token, b.state));
	const lock = near.find(({ state: device }) => numbersOf(device).group === "locks" && numbersOf(device).opens.some(is));
	if (lock) {
		if (outcome.result >= numbersOf(lock.state).open) await openLock(lock.card, t("spycraft.security.opened", { name: actor.name }));
		return;
	}
	if (!is(DISABLE_CHECK)) return;
	const device = near.find(({ state: other }) => numbersOf(other).group !== "locks" && (other.found?.length || numbersOf(other).detect == null));
	if (device) await disableDevice(message, outcome, actor, device);
}

/**
 * A Security/Disable check at a placed device (p158–159; M117). A device of Power Rating 2 or more takes a Complex Task
 * of that many Challenges, so the check posts its card instead. Otherwise it disables at the Disable DC; an error sets
 * off the security system the device is linked to, and a critical failure (activated later, readCriticalFailure) bars
 * the character from disabling it, while their own tests say they did. Active GC's client.
 * @param {ChatMessage} check The check's card.
 * @param {object} outcome
 * @param {Actor} actor
 * @param {{card: ChatMessage, state: object}} device
 */
async function disableDevice(check, outcome, actor, { card, state: device }) {
	const numbers = numbersOf(device);
	const barred = (device.disableBarred ?? []).includes(actor.uuid);
	if (disableChallenges(device.pr) && !barred) return startDisableTask(card, device, actor, numbers);
	const tier = resultTier(outcome, { noDc: true });
	const result = deviceDisable({ tier, result: outcome.result, dc: numbers.disable, barred });
	if (result.trips) await tripLinked(card, actor);
	if (result.disabled) {
		const next = await updateDevice(card, { status: "disabled" }, t("spycraft.security.disabledBy", { name: actor.name }));
		await regionFor(next, "found");
	} else if (result.fooled) await fooledLine(actor, device);
	else if (tier === "error") {
		// A critical failure may still be activated on it.
		await updateDevice(card, { erred: [...(device.erred ?? []), check.id] }, t("spycraft.security.disableErred", { name: actor.name }));
	}
}

/**
 * Whether a device is linked to a security system (p159): it names other devices, or another names it.
 * @param {ChatMessage} message
 * @returns {boolean}
 */
function linkedDevice(message) {
	const state = deviceState(message);
	if (state.links?.length) return true;
	return placedDevices(state.scene).some((other) => other.id !== message.id && (deviceState(other).links ?? []).includes(message.id));
}

/**
 * A failed disarming sets off what the device is linked to (p159): the device trips, raising a sensor's alert or
 * springing a trap, and whatever it's linked to with it. A device linked to nothing stays as it was.
 * @param {ChatMessage} message
 * @param {Actor} actor
 */
async function tripLinked(message, actor) {
	if (!linkedDevice(message)) return null;
	await postNote(null, t("spycraft.security.disableTripped", { name: actor.name, device: deviceName(deviceState(message)) }), { mode: "gm" });
	const state = deviceState(message);
	if (numbersOf(state).group === "traps" && !state.links?.length) {
		// A trap named by a sensor: the sensor's system goes off, and the trap with it.
		const sensor = placedDevices(state.scene).find((other) => (deviceState(other).links ?? []).includes(message.id) && numbersOf(deviceState(other)).group === "sensors");
		if (sensor) return tripDevice(sensor, actor);
	}
	return tripDevice(message, actor);
}

/**
 * A character a critical failure barred from disabling a device (p159): their own tests say it's disabled. Whispered
 * to their owners, and the GC.
 * @param {Actor} actor
 * @param {object} device
 */
async function fooledLine(actor, device) {
	const whisper = ownersAndGms(actor);
	await postNote(actor, t("spycraft.security.looksDisabled", { name: actor.name, device: deviceName(device) }), { mode: "gm", whisper });
}

/**
 * An erred Disable check made critical bars its character from disabling the device this scene (p159), and fools them.
 * Active GC's client.
 * @param {ChatMessage} message A check card.
 */
async function readCriticalFailure(message) {
	if (game.user !== game.users.activeGM) return;
	const state = cardState(message);
	if (!state?.skill || !state.errorDice) return;
	const card = placedDevices().find((other) => (deviceState(other).erred ?? []).includes(message.id));
	if (!card) return;
	const device = deviceState(card);
	const actor = fromUuidSync(state.actor ?? "");
	if (!actor) return;
	await updateDevice(card, {
		erred: (device.erred ?? []).filter((id) => id !== message.id),
		disableBarred: [...new Set([...(device.disableBarred ?? []), actor.uuid])]
	}, t("spycraft.security.disableBarred", { name: actor.name }));
	await fooledLine(actor, device);
}

/**
 * Disabling a device of Power Rating 2 or more (p158): a Complex Security/Disable Task with Challenges equal to its
 * Power Rating, at its Disable DC, posted once for each character while one is open.
 * @param {ChatMessage} card The device's card.
 * @param {object} device
 * @param {Actor} actor
 * @param {object} numbers
 */
async function startDisableTask(card, device, actor, numbers) {
	const open = flaggedMessages("complexTask").some((message) => {
		const task = taskState(message);
		return task?.deviceDisable?.device === card.id && task.actor === actor.uuid && !task.deviceDisable.done && !task.progress?.failed;
	});
	if (open) return null;
	return postTaskCard({
		actor: actor.uuid, skill: DISABLE_CHECK.skill, check: DISABLE_CHECK.check, attribute: DISABLE_CHECK.attribute, dc: numbers.disable,
		challenges: disableChallenges(device.pr), name: t("spycraft.security.disableTaskName", { device: deviceName(device) }), kind: "deviceDisable",
		data: { device: card.id, name: deviceName(device), pr: device.pr, done: false }
	});
}

/**
 * The Complex Task that disables a device (p158–159): each Challenge's error sets off the system it's linked to, and
 * completing the task disables it.
 * @type {import("../chat/task-card.js").TaskKind}
 */
const DISABLE_TASK = {
	lines: (state) => {
		const data = state.deviceDisable;
		if (!data) return [];
		return [
			{ text: t("spycraft.security.disableTaskLine", { device: data.name, pr: data.pr }) },
			...(data.done ? [{ text: t("spycraft.security.disabledTask", { device: data.name }), tone: "good" }] : [])
		];
	},
	async onError(state, actor) {
		const card = game.messages.get(state.deviceDisable?.device ?? "");
		if (card && actor) await tripLinked(card, actor);
	},
	async onComplete(state, actor) {
		const data = state.deviceDisable;
		if (!data || data.done) return null;
		const card = game.messages.get(data.device);
		if (card && deviceState(card) && working(deviceState(card))) {
			const next = await updateDevice(card, { status: "disabled", pending: null }, t("spycraft.security.disabledBy", { name: actor?.name ?? "—" }));
			await regionFor(next, "found");
		}
		return { deviceDisable: { ...data, done: true } };
	}
};

/* -------------------------------------------- */
/*  Moving tokens and opening doors               */
/* -------------------------------------------- */

/**
 * A token moved: each armed sensor whose area it entered senses it (p439). The
 * GC's sensors sense only the players' characters, and an agent's own only
 * everyone else (p285); the GC trips one by hand for anyone more. Active GC's
 * client.
 * @param {TokenDocument} token
 * @param {object} movement
 */
async function onTokenMove(token, movement) {
	if (game.user !== game.users.activeGM || !movement?.passed?.waypoints?.length) return;
	const actor = token.actor;
	if (!actor?.system?.saves) return;
	// The GC's sensors sense the players' characters, and an agent's own sense everyone else (p285).
	const sensors = placedDevices(token.parent?.id).filter((message) => {
		const state = deviceState(message);
		return state.status === "armed" && findDevice(state.key)?.group === "sensors" && state.region
			&& deviceCatches(deviceSide(state), actor.hasPlayerOwner);
	});
	if (!sensors.length) return;
	const { pathSteps } = await import("./suppression.js");
	const grid = token.parent.grid;
	const steps = pathSteps(token, movement).map(({ i, j }) => grid.getCenterPoint({ i, j }));
	for (const message of sensors) {
		const region = fromUuidSync(deviceState(message).region);
		if (!region) continue;
		const inside = (point) => Boolean(regionHolds(region, point, token.elevation ?? 0));
		// Moving within the area doesn't trip it again; coming into it does.
		const entered = steps.slice(1).some((point, index) => inside(point) && !inside(steps[index]));
		if (entered) await senseCharacter(message, actor);
	}
}

/**
 * A door opened: a contact plate on it trips (∆∆), set off by whoever stands nearest. Active GC's client.
 * @param {WallDocument} wall
 * @param {object} change
 */
async function onWallUpdate(wall, change) {
	if (game.user !== game.users.activeGM || change.ds !== CONST.WALL_DOOR_STATES.OPEN) return;
	const [x1, y1, x2, y2] = wall.c;
	const middle = { x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
	let nearest;
	for (const message of placedDevices(wall.parent?.id)) {
		const state = deviceState(message);
		if (state.door !== wall.uuid || state.status !== "armed" || numbersOf(state).area.kind !== "lock") continue;
		nearest ??= nearestActor(wall.parent.tokens, middle);
		await tripDevice(message, nearest);
	}
}

/**
 * A combat round passed: delayed traps whose time has come spring, and repeating traps attack again (§): the GC
 * presses Attack on their cards. Active GC's client.
 * @param {Combat} combat
 * @param {object} change
 */
async function onCombatRound(combat, change) {
	if (game.user !== game.users.activeGM || !("round" in change)) return;
	for (const message of placedDevices()) {
		const pending = deviceState(message).pending;
		if (!pending || pending.combat !== combat.id || combat.round < pending.round) continue;
		await springTrap(message, pending.actor ? fromUuidSync(pending.actor) : null, { now: true });
	}
}

/* -------------------------------------------- */
/*  The card's buttons                           */
/* -------------------------------------------- */

/** The character the GC means: the token targeted, or the one selected. */
const chosenActor = () => targetedActor() ?? canvas.tokens?.controlled[0]?.actor ?? null;

/**
 * Add the device card's buttons for the GC.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateDevice(message, html) {
	const state = deviceState(message);
	if (!state || state.removed || !game.user.isGM) return;
	const group = findDevice(state.key)?.group;
	const controls = [];
	const add = (action, icon) => controls.push({ action, icon, label: t(`spycraft.security.controls.${action}`) });
	const active = !["disabled", "broken", "open"].includes(state.status);
	if (group === "sensors" && active) add("trip", "fa-solid fa-bell");
	if (group === "traps" && active) add("spring", "fa-solid fa-burst");
	if (group === "locks" && active) {
		add("open", "fa-solid fa-lock-open");
		add("damage", "fa-solid fa-hammer");
	}
	if (group === "sensors" && numbersOf(state).watched) add("watch", "fa-solid fa-video");
	if (active && group !== "locks") add("disable", "fa-solid fa-scissors");
	if (!active || state.status === "triggered") add("rearm", "fa-solid fa-rotate-left");
	if (state.point) add("show", "fa-solid fa-location-crosshairs");
	if (state.point) add("move", "fa-solid fa-arrows-up-down-left-right");
	add("remove", "fa-solid fa-trash");
	appendControls(html, controls, "securityAction", async (button) => {
		const current = game.messages.get(message.id) ?? message;
		const now = deviceState(current);
		switch (button.dataset.securityAction) {
			case "trip": return tripDevice(current, chosenActor());
			case "spring": return springTrap(current, chosenActor() ?? (now.lastTarget ? fromUuidSync(now.lastTarget) : null), { now: true });
			case "open": return openLock(current, t("spycraft.security.openedByGc"));
			case "damage": return damageLock(current);
			case "disable": return updateDevice(current, { status: "disabled", pending: null }, t("spycraft.security.disabledByGc"));
			case "rearm": {
				const numbers = numbersOf(now);
				const door = now.door ? fromUuidSync(now.door) : null;
				if (numbers.group === "locks" && door && door.ds !== CONST.WALL_DOOR_STATES.OPEN) await door.update({ ds: CONST.WALL_DOOR_STATES.LOCKED });
				return updateDevice(current, { status: "armed", pending: null, shots: numbers.shots ?? 0 }, t("spycraft.security.rearmed"));
			}
			case "watch": {
				const options = [{ value: "", label: t("spycraft.security.automated") }, ...game.actors.filter((actor) => actor.system?.skills?.notice)
					.map((actor) => ({ value: actor.uuid, label: actor.name }))];
				const watcher = await chooseOption({ title: t("spycraft.security.controls.watch"), label: t("spycraft.security.watcher"), options });
				return watcher === null ? null : updateDevice(current, { watcher: watcher || null });
			}
			case "show": return panToPoint(now.scene, now.point);
			case "move": return pickMove(current);
			case "remove": {
				await regionFor(now, "remove");
				return updateDevice(current, { removed: true }, t("spycraft.security.removed"));
			}
			default: return null;
		}
	});
}

/** Called during init. */
export function registerSecurity() {
	Hooks.on("renderChatMessageHTML", activateDevice);
	Hooks.on("moveToken", onTokenMove);
	Hooks.on("updateWall", onWallUpdate);
	Hooks.on("updateCombat", onCombatRound);
	Hooks.on("createChatMessage", readCheck);
	Hooks.on("updateChatMessage", (message) => readCriticalFailure(message).catch((error) => console.error(error)));
	registerTaskKind("deviceDisable", DISABLE_TASK);
}
