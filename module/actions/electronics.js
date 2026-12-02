import { t, warn } from "../i18n.js";
import { registerTaskKind, postTaskCard } from "../chat/task-card.js";
import {
	INTERFERENCE, SIGNAL_TYPES, decipherDc, distanceToPath, isEncrypted, networkTask, rangeFeet, signalReception, softwareFits, softwareLoad, virusDamage,
	virusRemoval
} from "../rules/electronics.js";
import { codeDcPower } from "../rules/hiding.js";
import { succeeded } from "../rules/check-card.js";
import { wholeNumber } from "../rules/modifiers.js";
import { registerGearPlay } from "../sheets/gear-play.js";
import { askFields, chooseItem, chooseOption, rollSkillCheck } from "./check.js";
import { postResult, registerResult } from "./check-results.js";
import { takeAction } from "./combat-actions.js";
import { customWarePower } from "./gear-feats.js";
import { actorToken, distanceBetween, targetedActor } from "./scene.js";

/**
 * Electronic gear in play (module/rules/electronics.js, p278–279): software
 * runs on one computer at a time, up to twice its Power Rating, and starting or
 * stopping a program is a half action; computers are networked with a Complex
 * Computers Task (Table 4.63); and a signal is picked up clearly, through an
 * Electronics check (Table 4.64), or not at all, after jammers and interference
 * (Table 4.65).
 */

/**
 * The form fields that ask for interference along a signal's path (Table 4.65): its kind, "" for none, and its reach.
 * @returns {object[]} For askFields.
 */
export const interferenceFields = () => [
	{
		name: "interference", label: t("spycraft.electronics.interference"), value: "",
		options: [
			{ value: "", label: t("spycraft.electronics.noInterference") },
			...Object.keys(INTERFERENCE).map((key) => ({ value: key, label: t(`spycraft.electronics.interferences.${key}`) }))
		]
	},
	{ name: "interferenceFeet", label: t("spycraft.electronics.interferenceFeet"), value: 0, min: 0 }
];

/**
 * The interference those fields were given, as a jammer on the path; none when they name none.
 * @param {{interference: string, interferenceFeet: number|string}} form
 * @returns {object[]}
 */
export function interferenceOf(form) {
	const environment = INTERFERENCE[form.interference];
	return environment ? [{ ...environment, feet: Number(form.interferenceFeet) || 0 }] : [];
}

/**
 * The programs running on a computer.
 * @param {Item} computer
 * @returns {Item[]}
 */
export const programsOn = (computer) => computer.parent?.items.filter((item) => item.system.software && item.system.runsOn === computer.id) ?? [];

/**
 * The computers an actor has that aren't destroyed, broken ones included.
 * @param {Actor|null} actor
 * @returns {Item[]}
 */
export const computersOf = (actor) => (actor?.items ?? []).filter((item) => item.system.computer && item.system.condition !== "destroyed");

/**
 * The computers an actor can run something on: not destroyed, and not powered down (p376).
 * @param {Actor|null} actor
 * @returns {Item[]}
 */
export const runningComputers = (actor) => computersOf(actor).filter((item) => !item.system.poweredDown);

/**
 * Whether an item is a working computer: intact and powered up.
 * @param {Item|null} item
 * @returns {boolean}
 */
export const isWorkingComputer = (item) => Boolean(item?.system?.computer && item.system.condition === "intact" && !item.system.poweredDown);

/**
 * The computers an actor has working: intact and powered up.
 * @param {Actor|null} actor
 * @returns {Item[]}
 */
export const workingComputers = (actor) => (actor?.items ?? []).filter(isWorkingComputer);

/**
 * The best computer an actor has working: intact, powered up, of the highest Power Rating.
 * @param {Actor|null} actor
 * @returns {Item|null}
 */
export function bestComputer(actor) {
	return workingComputers(actor).sort((a, b) => (b.system.powerValue ?? 0) - (a.system.powerValue ?? 0))[0] ?? null;
}

/**
 * The Power Ratings of the programs running on a computer: its owner's, and those a hacker uploaded and ran (p278, p376).
 * @param {Item} computer
 * @param {string} [except] A program of the owner's to leave out.
 * @returns {number[]}
 */
export const runningPowers = (computer, except = "") => [
	...programsOn(computer).filter((item) => item.id !== except).map((item) => item.system.powerValue ?? 0),
	...(computer.system.foreign ?? []).filter((entry) => entry.running && entry.kind !== "virus").map((entry) => entry.power ?? 0)
];

/**
 * What a computer's running software adds up to against its limit (p278).
 * @param {Item} computer
 * @returns {{total: number, limit: number, over: boolean}}
 */
export const computerLoad = (computer) => softwareLoad(computer.system.powerValue ?? 0, runningPowers(computer));

/**
 * Start a program on one of its owner's computers, or stop it with a blank
 * computer: a half action in a fight (p278). It runs on one computer at a time,
 * and the programs on a computer may total at most twice its Power Rating.
 * @param {Item} program
 * @param {string} computerId "" to stop it.
 * @returns {Promise<boolean>} Whether it changed.
 */
export async function runSoftware(program, computerId) {
	const actor = program.parent;
	if (!actor?.isOwner || !program.system.software) return false;
	if ((program.system.runsOn || "") === (computerId || "")) return false;
	if (computerId) {
		const computer = actor.items.get(computerId);
		if (!computer?.system.computer) return false;
		if (computer.system.condition !== "intact") {
			warn("spycraft.electronics.computerBroken", { computer: computer.name });
			return false;
		}
		// A computer a core command powered down runs nothing until it's powered up (p376).
		if (computer.system.poweredDown) {
			warn("spycraft.coreCommand.isDownWarning", { computer: computer.name });
			return false;
		}
		const running = runningPowers(computer, program.id);
		if (!softwareFits(computer.system.powerValue ?? 0, running, program.system.powerValue ?? 0)) {
			warn("spycraft.electronics.overLimit", { program: program.name, computer: computer.name, limit: 2 * (computer.system.powerValue ?? 0) });
			return false;
		}
	}
	await program.update({ "system.runsOn": computerId || "" });
	await takeAction(actor, "half");
	return true;
}

/**
 * Network computers (Table 4.63, p278): a Complex Computers (Int) Task whose
 * DC and Challenges come from the number of machines and the highest Power
 * Rating among them. Its tags (Concentration, Gear (Electronics Kit), Grasp,
 * Hands-On, Project Investment (Medium), Vision) are the GC's to apply.
 * @param {Actor} actor
 * @returns {Promise<ChatMessage|null>}
 */
export async function networkComputers(actor) {
	if (!actor?.isOwner) return null;
	const computers = actor.items.filter((item) => item.system.computer && item.system.condition === "intact");
	const form = await askFields({
		title: t("spycraft.electronics.networkTitle"),
		icon: "fa-solid fa-network-wired",
		hint: t("spycraft.electronics.networkHint"),
		fields: [
			{ name: "machines", label: t("spycraft.electronics.machines"), value: Math.max(2, computers.length), min: 2 },
			{ name: "power", label: t("spycraft.electronics.highestPower"), value: Math.max(1, ...computers.map((item) => item.system.powerValue ?? 0)), min: 0 }
		],
		ok: t("spycraft.electronics.network")
	});
	if (!form) return null;
	const machines = wholeNumber(form.machines, { min: 2 });
	const highestPower = wholeNumber(form.power);
	const task = networkTask({ machines, highestPower });
	if (!task) return warn("spycraft.electronics.networkTooSmall");
	return postTaskCard({
		actor: actor.uuid, skill: "computers", check: "", attribute: "int", dc: task.dc, challenges: task.challenges,
		name: t("spycraft.electronics.networkName", { machines }), kind: "network", data: { machines, highestPower }
	});
}

/**
 * A distance on the canvas in feet, for one the grid can't measure (from a point to a line).
 * @param {number} pixels
 * @returns {number}
 */
const toFeet = (pixels) => pixels * (canvas.scene.grid.distance / canvas.scene.grid.size);

/**
 * The jammers switched on around a signal's path: every token's jammer that's
 * on, at the nearest point of the straight line between the two ends (p278).
 * @param {{x: number, y: number}} from
 * @param {{x: number, y: number}} to
 * @returns {{name: string, power: number, increment: number|null, feet: number}[]}
 */
export function jammersOnPath(from, to) {
	if (!canvas.ready) return [];
	const found = [];
	for (const token of canvas.tokens.placeables) {
		for (const item of token.actor?.items ?? []) {
			if (!item.system.jammer || !item.system.power?.on || item.system.condition !== "intact") continue;
			// As its owner sends it, with Electronic Warrior's on their Possessions and mission gear (p199).
			const { power, increment } = item.system.owned.signal;
			found.push({ name: item.name, power, increment, feet: toFeet(distanceToPath(token.center, from, to)) });
		}
	}
	return found;
}

/**
 * Try to pick up a signal (p278): the item's Power Rating and range increment to
 * start from, and the distance from its owner's token to the targeted token.
 * Jammers switched on near the path cut its Power Rating, as does any of Table
 * 4.65's interference named. Clear within 5 increments; at 6–10 the owner makes
 * an Electronics (Int) check against Table 4.64's DC.
 * @param {Item} item
 * @returns {Promise<ChatMessage|null>}
 */
export async function pickUpSignal(item) {
	const actor = item?.parent;
	if (!actor?.isOwner) return null;
	const own = actorToken(actor)?.object ?? null;
	const target = game.user.targets.first() ?? null;
	const measured = distanceBetween(own, target) ?? 0;
	const jammers = own ? jammersOnPath(own.center, (target ?? own).center) : [];
	const signal = item.system.owned.signal;
	const form = await askFields({
		title: t("spycraft.electronics.signalTitle", { item: item.name }),
		icon: "fa-solid fa-tower-broadcast",
		hint: [t("spycraft.electronics.signalHint"), ...jammers.map((jammer) => t("spycraft.electronics.jammerFound", {
			name: jammer.name, power: jammer.power, feet: Math.round(jammer.feet)
		}))].join(" "),
		fields: [
			{ name: "type", label: t("spycraft.electronics.signalType"), value: "radio", options: SIGNAL_TYPES.map((type) => ({ value: type, label: t(`spycraft.electronics.signals.${type}`) })) },
			{ name: "power", label: t("spycraft.electronics.signalPower"), value: item.system.powerValue == null ? 1 : signal.power, min: 1 },
			{ name: "increment", label: t("spycraft.electronics.increment"), value: signal.increment ?? 100, min: 1 },
			{ name: "feet", label: t("spycraft.electronics.distance"), value: measured, min: 0 },
			...interferenceFields()
		],
		ok: t("spycraft.electronics.listen")
	});
	if (!form) return null;
	const all = [...jammers, ...interferenceOf(form)];
	const reception = signalReception({ power: Number(form.power), increment: Number(form.increment), feet: Number(form.feet), jammers: all });
	const type = t(`spycraft.electronics.signals.${form.type}`);
	const line = t(`spycraft.electronics.reception.${reception.status}`, { type, increments: reception.increments, power: reception.power, dc: reception.dc });
	// An encrypted radio's signal must be translated as well (p279); radar, sonar and thermal signals aren't radio.
	const sender = reception.status === "lost" || form.type !== "radio" ? null : target?.actor ?? null;
	const radios = encryptedRadios(sender);
	const radio = radios.length ? await chooseItem({ title: t("spycraft.electronics.encrypted.title"), label: t("spycraft.electronics.encrypted.radio"), items: radios, actor: sender }) : null;
	const decipher = radio ? encryptionDc(radio, actor) : null;
	const data = radio ? { name: target.name, item: radio.name, dc: decipher } : null;
	const lines = [line, ...(radio ? [t(reception.status === "clear" ? "spycraft.electronics.encrypted.line" : "spycraft.electronics.encrypted.degraded", data)] : [])];
	await postResult(actor, t("spycraft.electronics.signalTitle", { item: item.name }), lines);
	if (radio && reception.status === "clear") return rollDecipher(actor, radio);
	if (reception.status !== "degraded") return null;
	// Picking up a degraded signal is an Electronics (Int) check with the Hearing and/or Vision tags (p278).
	return rollSkillCheck(actor, "electronics", { check: "", attribute: "int", dc: reception.dc });
}

/**
 * The encrypted radios a character carries that still work (p279): the encrypted tactical radio, a SATCOM terminal.
 * @param {Actor|null} actor
 * @returns {Item[]}
 */
export const encryptedRadios = (actor) => (actor?.items ?? []).filter((item) => isEncrypted(item) && item.system.condition === "intact");

/**
 * The Decipher DC to translate an encrypted radio's signal (p279): 5 × its Power Rating, which Cryptographer counts 2
 * lower (p210) and Master Key lower by its stage (p38, M78), radio encryption being a code.
 * @param {number|Item} radio The radio, or its Power Rating.
 * @param {Actor} decipherer
 * @returns {number}
 */
export function encryptionDc(radio, decipherer) {
	const power = typeof radio === "number" ? radio : radio?.system?.powerValue ?? 0;
	return decipherDc(codeDcPower(power, decipherer?.system?.featEffects ?? {}));
}

/**
 * Roll the Analysis/Decipher check that translates an encrypted radio's signal (p279): one roll, by whoever picked
 * it up. Its DC is set here, so the check doesn't offer to crack a code as well.
 * @param {Actor} actor
 * @param {Item} radio
 * @returns {Promise<ChatMessage|null>}
 */
export function rollDecipher(actor, radio) {
	const power = radio.system.powerValue ?? 0;
	return rollSkillCheck(actor, "analysis", {
		check: "decipher", dc: encryptionDc(radio, actor),
		cardExtra: { reason: t("spycraft.electronics.encrypted.reason", { power }), encrypted: { radio: radio.uuid, power } }
	});
}

/**
 * The Power Rating of the Anti-Virus running on a computer, the best if it runs more than one (p279).
 * @param {Item} computer
 * @returns {number}
 */
export const antiVirusOn = (computer) => Math.max(0, ...programsOn(computer).filter((item) => item.system.programKind === "antiVirus")
	.map((item) => item.system.powerValue ?? 0));

/**
 * Turn a Virus program on a computer (p279): it takes its Power Rating, less the Anti-Virus running there, off the
 * computer's, which at 0 is broken. Delivering it needs core commands on the target system (p374), which the GC
 * judges. A computer of someone else's takes the GC to change.
 * @param {Item} virus
 * @returns {Promise<boolean>} Whether it infected one.
 */
export async function infectComputer(virus) {
	const actor = virus?.parent;
	if (!actor?.isOwner || virus.system.programKind !== "virus") return false;
	const aimedAt = targetedActor();
	const owners = [actor, ...(aimedAt && aimedAt !== actor ? [aimedAt] : [])];
	const computers = owners.flatMap(computersOf);
	if (!computers.length) {
		warn("spycraft.electronics.noComputers");
		return false;
	}
	const computer = await chooseItem({
		title: t("spycraft.electronics.infectTitle", { virus: virus.name }), label: t("spycraft.electronics.computer"), items: computers, actor
	});
	if (!computer) return false;
	if (!computer.isOwner) {
		warn("spycraft.electronics.gcInfects", { computer: computer.name });
		return false;
	}
	const power = virus.system.powerValue ?? 0;
	const lost = virusDamage(power, antiVirusOn(computer));
	await computer.update({ "system.viruses": [...computer.system.viruses, { name: virus.name, power, lost }] });
	await postResult(actor, virus.name, [t("spycraft.electronics.infected", { computer: computer.name, lost, power: computer.system.powerValue ?? 0 })]);
	return true;
}

/**
 * Remove a Virus from a computer (p279): hours equal to its Power Rating and a Computers (Int) check, DC 5 × its Power
 * Rating, with the Hands-On tag. The card's Apply takes it off on a success.
 * @param {Item} computer
 * @returns {Promise<ChatMessage|null>}
 */
export async function removeVirus(computer) {
	const actor = computer?.parent;
	const viruses = computer?.system.viruses ?? [];
	if (!actor?.isOwner || !viruses.length) return null;
	const index = viruses.length === 1 ? "0" : await chooseOption({
		title: t("spycraft.electronics.removeTitle", { computer: computer.name }), label: t("spycraft.electronics.virus"),
		options: viruses.map((entry, at) => ({ value: String(at), label: t("spycraft.electronics.virusEntry", { name: entry.name, power: entry.power }) }))
	});
	if (index == null) return null;
	const virus = viruses[Number(index)];
	const { hours, dc } = virusRemoval(virus.power);
	return rollSkillCheck(actor, "computers", {
		check: "", attribute: "int", dc,
		cardExtra: {
			reason: t("spycraft.electronics.removeReason", { name: virus.name, computer: computer.name, hours }),
			apply: { kind: "removeVirus", by: "owner", computer: computer.uuid, index: Number(index), virus: { name: virus.name, power: virus.power } }
		}
	});
}

/**
 * Where the virus a removal card was rolled against sits now: at the place it had, if it's still there, else the
 * first of that name and Power Rating, as the list may have changed since the roll.
 * @param {object[]} viruses
 * @param {{index: number, virus?: {name: string, power: number}}} apply
 * @returns {number} -1 when it's gone.
 */
function virusIndex(viruses, { index, virus }) {
	if (!virus) return viruses[index] ? index : -1;
	const same = (entry) => entry?.name === virus.name && entry?.power === virus.power;
	return same(viruses[index]) ? index : viruses.findIndex(same);
}

/**
 * The virus removal card's Apply: a success takes the Virus off, and gives back the Power Rating it took.
 * @param {ChatMessage} _message
 * @param {object} state
 * @param {string} tier
 */
async function applyRemoveVirus(_message, state, tier) {
	const computer = await fromUuid(state.apply.computer);
	if (!computer) return;
	const at = virusIndex(computer.system.viruses, state.apply);
	const virus = computer.system.viruses[at] ?? state.apply.virus;
	const removed = at >= 0 && succeeded(tier);
	if (removed) await computer.update({ "system.viruses": computer.system.viruses.filter((_, other) => other !== at) });
	await postResult(computer.parent, computer.name, [t(removed ? "spycraft.electronics.removed" : "spycraft.electronics.notRemoved", { name: virus?.name ?? "—", computer: computer.name })]);
}

/**
 * The gear sheet's computers, software and signals (p278): a computer's load and the Power Rating viruses took, and
 * networking; where software runs, and running or stopping it on each of its owner's computers; and listening for
 * a signal with anything that has a Power Rating and a range in feet or miles, but a jammer, which only jams.
 * @param {Item} item
 * @param {import("../sheets/gear-play.js").GearPlayHelpers} helpers
 */
function electronicsPlay(item, { actor, editable, button }) {
	const system = item.system;
	const lines = [];
	const buttons = [];
	if (system.computer) {
		const load = computerLoad(item);
		lines.push(t("spycraft.electronics.load", { total: load.total, limit: load.limit, power: system.powerValue ?? 0 }));
		if (system.powerLost) lines.push(t("spycraft.electronics.virusDamage", { lost: system.powerLost }));
		// Custom 'Ware's security software, outside the software limit (p38; M93).
		const security = customWarePower(item);
		if (security !== null) lines.push(t("spycraft.electronics.customWare", { power: security }));
		if (editable) buttons.push(button("network", "spycraft.electronics.network", "fa-solid fa-network-wired"));
	}
	if (system.software) {
		const host = actor.items.get(system.runsOn);
		lines.push(host ? t("spycraft.electronics.runsOn", { computer: host.name }) : t("spycraft.electronics.notRunning"));
		if (editable) {
			for (const computer of actor.items.filter((other) => other.system.computer && other.id !== system.runsOn)) {
				buttons.push(button("run", "spycraft.electronics.runOn", "fa-solid fa-play", { value: computer.id, data: { computer: computer.name } }));
			}
			if (host) buttons.push(button("run", "spycraft.electronics.stop", "fa-solid fa-stop"));
		}
	}
	// A Remote control Mechanism's remote is a signal too (p282).
	if (editable && (item.type === "gear" || system.mechanism?.key === "remoteControl") && system.powerValue && rangeFeet(system.range) && !system.jammer) {
		buttons.push(button("signal", "spycraft.electronics.listen", "fa-solid fa-tower-broadcast"));
	}
	return { lines, buttons };
}

/**
 * The gear sheet's viruses (p279): those infecting a computer, removing one, and a Virus program's infecting one.
 * @param {Item} item
 * @param {import("../sheets/gear-play.js").GearPlayHelpers} helpers
 */
function virusPlay(item, { editable, button }) {
	const system = item.system;
	const lines = (system.viruses ?? []).map((virus) => t("spycraft.electronics.virusLine", { name: virus.name, power: virus.power, lost: virus.lost }));
	const buttons = [];
	if (editable && system.viruses?.length) buttons.push(button("removeVirus", "spycraft.electronics.remove", "fa-solid fa-shield-virus"));
	if (editable && system.programKind === "virus") buttons.push(button("infect", "spycraft.electronics.infect", "fa-solid fa-virus"));
	return { lines, buttons };
}

/** Called during init. */
export function registerElectronics() {
	registerGearPlay("electronics", {
		order: 20, context: electronicsPlay,
		actions: { network: (item) => networkComputers(item.parent), run: runSoftware, signal: pickUpSignal }
	});
	// Viruses come after a sealed suit's section (module/actions/sealed.js) and before Repair's.
	registerGearPlay("viruses", { order: 40, context: virusPlay, actions: { removeVirus, infect: infectComputer } });
	registerTaskKind("network", {
		lines: (state) => [{ text: t("spycraft.electronics.networkLine", { machines: state.network?.machines ?? 0, power: state.network?.highestPower ?? 0 }) }],
		mayPost: (_state, actor) => Boolean(actor?.isOwner)
	});
	registerResult("removeVirus", { label: "spycraft.electronics.applyRemove", run: applyRemoveVirus });
}
