import { byName, t, warn } from "../i18n.js";
import {
	CORE_COMMANDS, POWER_UP, REMOTE_PENALTY, ROUND_GRANTS, SEARCH_TIMES, SEARCH_TOPICS, SEIZE_DEVICE, STOP_PROGRAM, commandsFor, foreignProgram, lockModesFor,
	lockedOutOf, offeredCommands, pagesPerRound, programDc, purgeOutcome, searchMinutes, transferRounds
} from "../rules/core-commands.js";
import { ROUND_SECONDS } from "../rules/conflicts.js";
import { softwareFits, virusDamage } from "../rules/electronics.js";
import { controlsOf, heldFromOwner, purgedEffects } from "../rules/intel.js";
import { askOrRun } from "../queries.js";
import { registerGearPlay } from "../sheets/gear-play.js";
import { SYSTEM_ID } from "../system-id.js";
import { askFields, chooseOption, rollSkillCheck } from "./check.js";
import { postResult } from "./check-results.js";
import { takeAction } from "./combat-actions.js";
import { commandsLeft, conflictAction, refundCommand, spendCommand } from "./conflict.js";
import { antiVirusOn, bestComputer, programsOn, runningPowers } from "./electronics.js";
import { intelStore, settleEffects, userKnowers } from "./intel.js";
import { organizationById, organizationOf } from "./membership.js";
import { documentOf } from "./vehicle-feats.js";
import { currentThreatLevel } from "./threat-level.js";

/**
 * A computer's core commands in play (module/rules/core-commands.js, p375–376): its owner purges it, powers it down
 * or deletes what was uploaded to it; a hacker who won a hack against it does all that and uploads, runs and deletes
 * programs at will; and a hack's Core Command and Seize Control Advantages give the winner a few such commands on the
 * opponent's computer this round. Every command runs on the active GM's client, since a hacker seldom owns the
 * computer they're in, and a purge clears back doors from the world's intel.
 */

const QUERY = `${SYSTEM_ID}.coreCommand`;

/** The flag on a computer holding the characters Restrict User locked out of its core commands, by UUID (p376; M124). */
const LOCKED_FLAG = "lockedOut";

/**
 * The flag on a computer holding the commands still under way on the game clock (p376; M159): an upload, a purge, or a
 * file extracted outside a hack, each with when it's done (`due`, world seconds).
 */
const PENDING_FLAG = "pendingCommands";

/**
 * Who holds a computer from its owner (p376; M159): an invader who won a hack against it, until a hack back succeeds.
 * @param {Item} computer
 * @returns {object|null} The control effect.
 */
function heldFrom(computer) {
	const owner = computer.parent;
	const owners = [owner?.uuid, organizationOf(owner)?.uuid].filter(Boolean);
	return heldFromOwner(intelStore().effects, computer.uuid, owners);
}

/**
 * A character's programs: their software items.
 * @param {Actor|null|undefined} actor
 * @returns {Item[]}
 */
const softwareOf = (actor) => (actor?.items ?? []).filter((item) => item.system.software);

/**
 * A program as uploaded to another computer: a foreign program there (module/rules/core-commands.js foreignProgram).
 * @param {Item} program
 * @param {string} by Who uploaded it, by UUID.
 * @returns {object}
 */
const foreignCopy = (program, by) => foreignProgram({ name: program.name, power: program.system.powerValue ?? 0, kind: program.system.programKind ?? "" }, by);

/**
 * The rounds a transfer to or from a computer takes (p376): the Complexity DC over the lower Power Rating of the
 * computer and the runner's best one, or the computer's own when the runner has none.
 * @param {number} dc
 * @param {Actor|null} actor Who runs it.
 * @param {Item} computer
 * @returns {number}
 */
const transferTime = (dc, actor, computer) => {
	const power = computer.system.powerValue ?? 0;
	return transferRounds(dc, [bestComputer(actor)?.system.powerValue ?? power, power]);
};

/**
 * What a computer holds, as the user choosing a command needs it: its programs running, the foreign ones with
 * whether each runs, its owner's programs resident but idle, and whether it's powered down. For Seize Control, the
 * winner's own programs too, which it may run on the target (p375; M159).
 * @param {Item} computer
 * @param {Actor|null} [winner] Seize Control's winner.
 * @returns {object}
 */
function computerState(computer, winner = null) {
	const system = computer.system;
	const entry = (item) => ({ id: item.id, uuid: item.uuid, name: item.name, power: item.system.powerValue ?? 0 });
	return {
		uuid: computer.uuid,
		name: computer.name,
		owner: computer.parent?.name ?? "",
		power: system.powerValue ?? 0,
		poweredDown: Boolean(system.poweredDown),
		// Who Restrict User has locked out of its core commands (p376; M124).
		lockedOut: [...(computer.getFlag(SYSTEM_ID, LOCKED_FLAG) ?? [])],
		foreign: (system.foreign ?? []).map((entry, index) => ({ index, name: entry.name, power: entry.power, kind: entry.kind, running: entry.running })),
		programs: programsOn(computer).map(entry),
		// The owner's programs not running anywhere sit in the system, for Execute Program to start (p376; M159).
		stored: softwareOf(computer.parent).filter((item) => !item.system.runsOn).map(entry),
		winner: winner && winner !== computer.parent ? softwareOf(winner).map(entry) : [],
		pending: pendingOf(computer).map((job) => ({ label: job.label }))
	};
}

/**
 * The commands a user has on a computer: as its owner, as a hacker who controls it, or from an Advantage of the
 * conflict named.
 * @param {Item} computer
 * @param {object} request
 * @param {string} request.grant
 * @param {string} [request.conflict] For the Advantages: the conflict's id.
 * @param {string} [request.side] For the Advantages: the side they were won for.
 * @param {User} user
 * @returns {boolean}
 */
function mayUse(computer, { grant, conflict, side, actor = "" }, user) {
	// A user Restrict User locked out can't use its commands (p376; M124); the GC always can. Both the user's own
	// character and whoever would run the command are checked, so naming someone else doesn't get round it (M157).
	const runner = ROUND_GRANTS.includes(grant) ? commandsLeft(conflict, side, grant, user).actor : actor;
	const locked = computer.getFlag(SYSTEM_ID, LOCKED_FLAG);
	if (!user.isGM && [user.character?.uuid, runner].some((uuid) => uuid && lockedOutOf(locked, uuid))) return false;
	// An owner whose system an invader holds has none of its commands until a hack back succeeds (p376; M159).
	if (grant === "owner") return computer.testUserPermission(user, "OWNER") && (user.isGM || !heldFrom(computer));
	if (grant === "control") {
		return user.isGM || controlsOf(intelStore().effects, userKnowers(user)).some((entry) => entry.computer === computer.uuid);
	}
	// An Advantage's commands are on the opponent's computer, while the side has some left; running one spends it
	// (spendCommand).
	if (!ROUND_GRANTS.includes(grant)) return false;
	const left = commandsLeft(conflict, side, grant, user);
	return left.count > 0 && left.computer === computer.uuid;
}

/**
 * A command's name and how long it takes, for a choice.
 * @param {string} key
 * @returns {string}
 */
const commandLabel = (key) => {
	const time = CORE_COMMANDS[key]?.time;
	const name = t(`spycraft.coreCommand.commands.${key}`);
	return time ? t("spycraft.coreCommand.withTime", { name, time: t(`spycraft.coreCommand.times.${time}`) }) : name;
};

/**
 * Ask what to run, and what with: a program to upload and its Complexity DC, or the program to run, stop or delete.
 * @param {string[]} keys
 * @param {object} state
 * @param {Actor|null} actor Who runs it, whose programs an upload sends.
 * @param {string} grant
 * @returns {Promise<{command: string, args: object}|null>}
 */
async function askCommand(keys, state, actor, grant) {
	const title = t("spycraft.coreCommand.title", { computer: state.name });
	const command = keys.length === 1 ? keys[0] : await chooseOption({
		title, label: t("spycraft.coreCommand.command"), options: keys.map((key) => ({ value: key, label: commandLabel(key) })),
		hint: t("spycraft.coreCommand.hint", { owner: state.owner })
	});
	if (!command) return null;
	const program = (entries) => chooseOption({ title: commandLabel(command), label: t("spycraft.coreCommand.program"), options: entries });
	const foreign = (filter) => state.foreign.filter(filter).map((entry) => ({
		value: `f:${entry.index}`, label: t("spycraft.coreCommand.foreignEntry", { name: entry.name, power: entry.power })
	}));
	const own = state.programs.map((entry) => ({ value: `i:${entry.id}`, label: t("spycraft.coreCommand.programEntry", { name: entry.name, power: entry.power }) }));
	const stored = (state.stored ?? []).map((entry) => ({ value: `s:${entry.id}`, label: t("spycraft.coreCommand.storedEntry", { name: entry.name, power: entry.power }) }));
	const winner = grant === "seize" ? (state.winner ?? []).map((entry) => ({ value: `w:${entry.uuid}`, label: t("spycraft.coreCommand.winnerEntry", { name: entry.name, power: entry.power }) })) : [];
	switch (command) {
		case "uploadProgram": {
			const software = softwareOf(actor);
			if (!software.length) {
				warn("spycraft.coreCommand.noSoftware", { name: actor?.name ?? "" });
				return null;
			}
			const first = software[0];
			const form = await askFields({
				title: commandLabel(command),
				icon: "fa-solid fa-upload",
				hint: t("spycraft.coreCommand.uploadHint"),
				fields: [
					{ name: "program", label: t("spycraft.coreCommand.program"), value: first.uuid, options: software.map((item) => ({ value: item.uuid, label: item.name })) },
					{ name: "dc", label: t("spycraft.coreCommand.complexityDc"), value: programDc(first.system.complexity, currentThreatLevel()) ?? 20, min: 10 }
				],
				ok: t("spycraft.coreCommand.commands.uploadProgram")
			});
			return form ? { command, args: { program: String(form.program), dc: Number(form.dc) } } : null;
		}
		// A program resident in the system: uploaded to it, or its owner's and idle; Seize Control may also start one from
		// the winner's own computer (p375–376; M159).
		case "executeProgram": {
			const target = await program([...foreign((entry) => !entry.running), ...stored, ...winner]);
			return target ? { command, args: { target } } : null;
		}
		// Seize Control may take 1 device the target computer controls until Step 2 of the next round (p375; M159).
		case SEIZE_DEVICE: {
			const form = await askFields({
				title: commandLabel(command), icon: "fa-solid fa-plug", hint: t("spycraft.coreCommand.deviceHint"),
				fields: [{ name: "device", label: t("spycraft.coreCommand.device"), value: "", text: true }],
				ok: commandLabel(command)
			});
			const device = String(form?.device ?? "").trim();
			return device ? { command, args: { device } } : null;
		}
		// Extract File: the file's Complexity DC, and any Research to find it first (p376; M159).
		case "extractFile": {
			const form = await askFields({
				title: commandLabel(command), icon: "fa-solid fa-file-export", hint: t("spycraft.conflict.transferHint"),
				fields: [
					{ name: "file", label: t("spycraft.coreCommand.file"), value: "", text: true },
					{ name: "dc", label: t("spycraft.conflict.transferDc"), value: 20, min: 1 },
					{ name: "research", label: t("spycraft.conflict.transferResearch"), value: 0, min: 0 }
				],
				ok: commandLabel(command)
			});
			return form ? { command, args: { file: String(form.file ?? "").trim(), dc: Number(form.dc), research: Number(form.research) || 0 } } : null;
		}
		case STOP_PROGRAM: {
			const target = await program([...foreign((entry) => entry.running), ...own]);
			return target ? { command, args: { target } } : null;
		}
		case "deleteProgram": {
			const target = await program([...foreign(() => true), ...(grant === "owner" ? [] : own)]);
			return target ? { command, args: { target } } : null;
		}
		// Search System takes Table 2.33's Research time for the computer's scope (p376, p139; M124).
		// So does how broad the search is, by the table's Desired Information rows (p376, p139; M159).
		case "searchSystem": {
			const rows = (group, keys) => keys.map((key) => ({ value: key, label: t(`spycraft.dcTables.research.groups.${group}.rows.${key}`) }));
			const form = await askFields({
				title: commandLabel(command), icon: "fa-solid fa-magnifying-glass", hint: t("spycraft.coreCommand.searchHint"),
				fields: [
					{ name: "scope", label: t("spycraft.coreCommand.scope"), value: "personalComputer", options: rows("source", Object.keys(SEARCH_TIMES)) },
					{ name: "topic", label: t("spycraft.coreCommand.topic"), value: "focused", options: rows("information", Object.keys(SEARCH_TOPICS)) }
				],
				ok: commandLabel(command)
			});
			return form?.scope ? { command, args: { scope: String(form.scope), topic: String(form.topic ?? "focused") } } : null;
		}
		// Authorize/Restrict User grants or takes away a user's core commands (p376; M124).
		// A Core Command Advantage may only authorize: it never locks another user out (p375; M159).
		case "authorizeUser": {
			const modes = lockModesFor(grant);
			const form = await askFields({
				title: commandLabel(command), icon: "fa-solid fa-user-lock", hint: t("spycraft.coreCommand.lockHint"),
				fields: [
					{ name: "mode", label: t("spycraft.coreCommand.lockMode"), value: modes[0], options: modes.map((value) => ({ value, label: t(`spycraft.coreCommand.lockModes.${value}`) })) },
					{ name: "target", label: t("spycraft.coreCommand.lockTarget"), value: "", options: lockCandidates(state, actor) }
				],
				ok: commandLabel(command)
			});
			return form?.target ? { command, args: { mode: form.mode, target: String(form.target) } } : null;
		}
		default:
			return { command, args: {} };
	}
}

/**
 * Who Restrict User may lock out or let back in (p376): the world's characters but the one running it, those already
 * locked out first.
 * @param {object} state
 * @param {Actor|null} actor
 * @returns {{value: string, label: string}[]}
 */
function lockCandidates(state, actor) {
	const locked = new Set(state.lockedOut ?? []);
	return game.actors.filter((entry) => entry.system?.isCharacter && entry !== actor)
		.sort((a, b) => Number(locked.has(b.uuid)) - Number(locked.has(a.uuid)) || byName(a, b))
		.map((entry) => ({ value: entry.uuid, label: locked.has(entry.uuid) ? t("spycraft.coreCommand.lockedName", { name: entry.name }) : entry.name }));
}

/**
 * Open the core commands on a computer for this user, and run the one chosen.
 * @param {string} computer The computer item's UUID.
 * @param {object} options
 * @param {string} options.grant How the user came by them: "owner", "control", "advantage", "seize" or "probe".
 * @param {string} [options.actor] The UUID of who runs them, whose programs an upload sends.
 * @param {string} [options.conflict] For an Advantage: the conflict's id.
 * @param {string} [options.side] For an Advantage: the side it was won for.
 * @returns {Promise<object|null>} The GM's answer.
 */
export async function openCoreCommands(computer, { grant, actor = "", conflict = "", side = "" }) {
	const request = { computer, grant, actor, conflict, side };
	const state = await coreCommandQuery({ ...request, op: "state" });
	if (!state || state.warning) return null;
	const keys = offeredCommands(grant, state);
	if (!keys.length) return warn("spycraft.coreCommand.nothing", { computer: state.name });
	const chosen = await askCommand(keys, state, documentOf(actor), grant);
	if (!chosen) return null;
	const answer = await coreCommandQuery({ ...request, op: "run", ...chosen });
	// Alter Records unseen is the user's own Falsify/Forgery check (p376, p130; M124).
	const forger = answer?.falsify ? documentOf(answer.falsify) : null;
	if (forger) await rollSkillCheck(forger, "falsify", { check: "forgery", fresh: true });
	return answer;
}

/**
 * Ask the active GM to read or run a command, or run it here if this is that GM's client.
 * @param {object} data
 * @returns {Promise<object|null>}
 */
async function coreCommandQuery(data) {
	const answer = await askOrRun(QUERY, answerQuery, data, { local: game.users.activeGM === game.user });
	if (answer?.warning) warn(answer.warning, answer.data ?? {});
	return answer ?? null;
}

/**
 * The GM's side of a command: check the user may use it, then say what the computer holds or run it.
 * @param {object} data {op, computer, grant, actor, conflict, side, command, args}
 * @param {{user: User}} context
 * @returns {Promise<object|null>}
 */
async function answerQuery(data, { user }) {
	const computer = await fromUuid(data?.computer ?? "");
	if (computer?.documentName !== "Item" || !computer.system.computer) return { warning: "spycraft.coreCommand.noComputer" };
	// The owner of a system an invader holds is told who, and that a hack back takes it (p376; M159).
	const held = data.grant === "owner" && !user.isGM ? heldFrom(computer) : null;
	if (held) return { warning: "spycraft.coreCommand.heldBy", data: { computer: computer.name, name: held.labels?.by ?? "" } };
	if (!mayUse(computer, data, user)) return { warning: "spycraft.coreCommand.notYours", data: { computer: computer.name } };
	if (data.op === "state") {
		const winner = data.grant === "seize" ? await fromUuid(commandsLeft(data.conflict, data.side, "seize", user).actor || "") : null;
		return computerState(computer, winner);
	}
	if (data.op !== "run") return null;
	const allowed = data.command === POWER_UP ? data.grant === "owner" : commandsFor(data.grant).includes(data.command);
	if (!allowed) return { warning: "spycraft.coreCommand.notAllowed" };
	const advantage = ROUND_GRANTS.includes(data.grant);
	// An Advantage's commands are run by the side's roller; anyone else's by the character the user names.
	const actor = data.grant === "owner" ? computer.parent
		: await fromUuid((advantage ? commandsLeft(data.conflict, data.side, data.grant, user).actor : data.actor) ?? "");
	if (data.grant === "control" && actor && !user.isGM && !actor.testUserPermission(user, "OWNER")) {
		return { warning: "spycraft.coreCommand.notYours", data: { computer: computer.name } };
	}
	// One of the round's commands is spent first, in the conflict's queue, so two at once can't both run on one; it's
	// given back if the command doesn't run (M157).
	if (advantage && !(await spendCommand(data.conflict, data.side, data.grant, user))?.spent) {
		return { warning: "spycraft.coreCommand.notYours", data: { computer: computer.name } };
	}
	let answer = null;
	try {
		answer = await runCommand(computer, data.command, data.args ?? {}, { actor, grant: data.grant, conflict: data.conflict, side: data.side });
	} finally {
		if (advantage && !answer?.done) await refundCommand(data.conflict, data.side, data.grant);
	}
	return answer;
}

/**
 * Where a program a command names sits: one uploaded to the computer ("f:<index>"), one of its owner's running on
 * it ("i:<id>"), one of its owner's idle ones ("s:<id>"), or Seize Control's winner's own ("w:<uuid>"; M159).
 * @param {Item} computer
 * @param {string} target
 * @returns {{foreign: number}|{item: Item}|{stored: Item}|{winner: string}|null}
 */
function targetOf(computer, target) {
	const text = String(target ?? "");
	const [kind, value] = text.split(":");
	if (kind === "f") {
		const index = Number(value);
		return computer.system.foreign?.[index] ? { foreign: index } : null;
	}
	if (kind === "w") return { winner: text.slice(2) };
	if (kind === "s") {
		const item = computer.parent?.items.get(value);
		return item?.system.software && !item.system.runsOn ? { stored: item } : null;
	}
	const item = kind === "i" ? computer.parent?.items.get(value) : null;
	return item?.system.software && item.system.runsOn === computer.id ? { item } : null;
}

/**
 * Carry out a command on a computer, and post what it did. GM (or the owner, for their own computer) only.
 * @param {Item} computer
 * @param {string} command
 * @param {object} args
 * @param {object} context
 * @param {Actor|null} context.actor Who runs it.
 * @param {string} context.grant
 * @param {string} [context.conflict] For a hack's Advantages: the conflict's id.
 * @param {string} [context.side] For a hack's Advantages: the side they were won for.
 * @returns {Promise<{done: boolean}|{warning: string, data?: object}>}
 */
async function runCommand(computer, command, args, { actor, grant, conflict = "", side = "" }) {
	const system = computer.system;
	const data = { computer: computer.name, owner: computer.parent?.name ?? "", name: actor?.name ?? t("spycraft.coreCommand.someone") };
	const foreign = foundry.utils.deepClone(system._source.foreign ?? []);
	const lines = [];
	const rolls = [];
	switch (command) {
		case "uploadProgram": {
			const program = await fromUuid(args.program ?? "");
			if (!program?.system?.software || (actor && program.parent !== actor)) return { warning: "spycraft.coreCommand.noProgram" };
			// The transfer takes the Complexity DC over the lower Power Rating of the two computers (p376).
			const dc = Math.max(10, Math.trunc(Number(args.dc) || programDc(program.system.complexity, currentThreatLevel()) || 10));
			const rounds = transferTime(dc, actor, computer);
			// The program lands once the transfer's rounds have passed on the game clock (M159).
			const entry = foreignCopy(program, actor?.uuid ?? "");
			await addPending(computer, { command, seconds: rounds * ROUND_SECONDS, program: entry, label: t("spycraft.coreCommand.pending.uploadProgram", { program: program.name }) });
			lines.push(t("spycraft.coreCommand.uploading", { ...data, program: program.name, rounds, dc }));
			break;
		}
		// Extract File (p376; M159): in a hack, the side's transfer, which costs −4 a round while it outlasts the round;
		// outside one, a copy that arrives once its rounds and any Research have passed on the game clock.
		case "extractFile": {
			const dc = Math.trunc(Number(args.dc));
			if (!Number.isFinite(dc) || dc < 1) return { warning: "spycraft.coreCommand.notAllowed" };
			const research = Math.max(0, Math.trunc(Number(args.research) || 0));
			const file = args.file || t("spycraft.coreCommand.aFile");
			if (ROUND_GRANTS.includes(grant) && conflict) {
				await conflictAction("startTransfer", { id: conflict, side, dc, research });
				return { done: true };
			}
			const rounds = transferTime(dc, actor, computer);
			await addPending(computer, { command, seconds: rounds * ROUND_SECONDS + research * 60, by: actor?.uuid ?? "", file, label: t("spycraft.coreCommand.pending.extractFile", { file }) });
			lines.push(t("spycraft.coreCommand.extracting", { ...data, file, rounds, minutes: research, dc }));
			break;
		}
		// Seize Control takes 1 device the computer controls until Step 2 of the next round (p375; M159).
		case SEIZE_DEVICE: {
			const device = String(args.device ?? "").trim();
			if (!device || !conflict) return { warning: "spycraft.coreCommand.notAllowed" };
			await conflictAction("seizeDevice", { id: conflict, side, device });
			lines.push(t("spycraft.coreCommand.seizedDevice", { ...data, device }));
			break;
		}
		case "executeProgram": {
			const target = targetOf(computer, args.target);
			// The owner's own program, idle in the system, starts on it (p376; M159).
			if (target?.stored) {
				if (!softwareFits(system.powerValue ?? 0, runningPowers(computer), target.stored.system.powerValue ?? 0)) {
					return { warning: "spycraft.coreCommand.overLimit", data: { program: target.stored.name, computer: computer.name } };
				}
				await target.stored.update({ "system.runsOn": computer.id });
				lines.push(t("spycraft.coreCommand.executed", { ...data, program: target.stored.name }));
				break;
			}
			// Seize Control may start a program from the winner's own computer on the target (p375; M159).
			if (target?.winner != null) {
				const program = grant === "seize" ? await fromUuid(target.winner) : null;
				if (!program?.system?.software || !actor || program.parent !== actor) return { warning: "spycraft.coreCommand.noProgram" };
				foreign.push(foreignCopy(program, actor.uuid));
				target.foreign = foreign.length - 1;
			}
			const entry = target?.foreign != null ? foreign[target.foreign] : null;
			if (!entry || entry.running) return { warning: "spycraft.coreCommand.noProgram" };
			const updates = {};
			if (entry.kind === "virus") {
				// A Virus run on the computer infects it (p279), less the Anti-Virus running there.
				const lost = virusDamage(entry.power, antiVirusOn(computer));
				updates["system.viruses"] = [...system._source.viruses, { name: entry.name, power: entry.power, lost }];
				lines.push(t("spycraft.coreCommand.infected", { ...data, program: entry.name, lost }));
			} else {
				if (!softwareFits(system.powerValue ?? 0, runningPowers(computer), entry.power)) return { warning: "spycraft.coreCommand.overLimit", data: { program: entry.name, computer: computer.name } };
				lines.push(t("spycraft.coreCommand.executed", { ...data, program: entry.name }));
			}
			entry.running = true;
			entry.ran = true;
			await computer.update({ ...updates, "system.foreign": foreign });
			break;
		}
		case STOP_PROGRAM: {
			const target = targetOf(computer, args.target);
			if (target?.item) {
				await target.item.update({ "system.runsOn": "" });
				lines.push(t("spycraft.coreCommand.stopped", { ...data, program: target.item.name }));
			} else if (target && foreign[target.foreign].running) {
				foreign[target.foreign].running = false;
				await computer.update({ "system.foreign": foreign });
				lines.push(t("spycraft.coreCommand.stopped", { ...data, program: foreign[target.foreign].name }));
			} else return { warning: "spycraft.coreCommand.noProgram" };
			break;
		}
		case "deleteProgram": {
			const target = targetOf(computer, args.target);
			if (target?.item && grant !== "owner") {
				const name = target.item.name;
				await target.item.delete();
				lines.push(t("spycraft.coreCommand.deleted", { ...data, program: name }));
			} else if (target?.foreign != null) {
				const [entry] = foreign.splice(target.foreign, 1);
				await computer.update({ "system.foreign": foreign });
				lines.push(t("spycraft.coreCommand.deleted", { ...data, program: entry.name }));
				// Deleting a Virus's program leaves the harm it did until it's removed (p279).
				if (entry.kind === "virus" && entry.running) lines.push(t("spycraft.coreCommand.virusStays"));
			} else return { warning: "spycraft.coreCommand.noProgram" };
			break;
		}
		// A purge takes its minutes on the game clock before it cleans the system (p376; M159).
		case "purge": {
			const outcome = purgeOutcome({ foreign, viruses: system._source.viruses ?? [], power: system.powerValue ?? 0 });
			await addPending(computer, { command, seconds: outcome.minutes * 60, by: actor?.uuid ?? "", label: t("spycraft.coreCommand.pending.purge") });
			lines.push(t("spycraft.coreCommand.purging", { ...data, minutes: outcome.minutes }));
			break;
		}
		case "powerDown": {
			// The computer goes off, and what ran on it stops (p376).
			const off = { "system.poweredDown": true, "system.foreign": foreign.map((entry) => ({ ...entry, running: false })) };
			const programs = programsOn(computer).map((item) => ({ _id: item.id, "system.runsOn": "" }));
			if (computer.parent) await computer.parent.updateEmbeddedDocuments("Item", [...programs, { _id: computer.id, ...off }]);
			else await computer.update(off);
			lines.push(t("spycraft.coreCommand.poweredDown", data));
			break;
		}
		case POWER_UP:
			await computer.update({ "system.poweredDown": false });
			lines.push(t("spycraft.coreCommand.poweredUp", data));
			break;
		// View File: called up as a half action, then read at 1 page a round, 1 more a point of the lower of Int and
		// Wis above 10 (p376; M124).
		case "viewFile": {
			const attributes = actor?.system.attributes ?? {};
			lines.push(t("spycraft.coreCommand.viewing", { ...data, pages: pagesPerRound(attributes.int?.value, attributes.wis?.value) }));
			break;
		}
		// Use Peripheral: a device worked through the computer, a skill check made through it at −4 (p376; M124).
		case "usePeripheral":
			lines.push(t("spycraft.coreCommand.peripheral", { ...data, penalty: REMOTE_PENALTY }));
			break;
		// Search System: a full action to start, then Table 2.33's time for the computer's scope; whatever matches is
		// found with no check (p376, p139; M124).
		case "searchSystem": {
			const time = SEARCH_TIMES[args.scope];
			if (!time) return { warning: "spycraft.coreCommand.notAllowed" };
			const topic = Object.hasOwn(SEARCH_TOPICS, args.topic) ? args.topic : "focused";
			const roll = await new Roll(time.formula).evaluate();
			rolls.push(roll);
			const minutes = searchMinutes(roll.total, args.scope, topic);
			lines.push(t(minutes ? "spycraft.coreCommand.searched" : "spycraft.coreCommand.searchedQuick", {
				...data, minutes, topic: t(`spycraft.dcTables.research.groups.information.rows.${topic}`)
			}));
			break;
		}
		// Alter/Delete Records: simple, but unseen it's the user's Falsify/Forgery check (p376, p130; M124).
		case "alterRecords":
			lines.push(t("spycraft.coreCommand.altering", data));
			await postResult(actor ?? computer.parent, t("spycraft.coreCommand.cardTitle", { computer: computer.name }), lines);
			return { done: true, falsify: actor?.uuid ?? "" };
		// Authorize/Restrict User: lock a user out of the computer's core commands, or let them back in (p376; M124).
		case "authorizeUser": {
			const target = await fromUuid(args.target ?? "");
			if (!target) return { warning: "spycraft.coreCommand.noOneThere" };
			if (!lockModesFor(grant).includes(args.mode === "authorize" ? "authorize" : "restrict")) return { warning: "spycraft.coreCommand.notAllowed" };
			const locked = new Set(computer.getFlag(SYSTEM_ID, LOCKED_FLAG) ?? []);
			if (args.mode === "authorize") locked.delete(target.uuid);
			else locked.add(target.uuid);
			await computer.setFlag(SYSTEM_ID, LOCKED_FLAG, [...locked]);
			lines.push(t(args.mode === "authorize" ? "spycraft.coreCommand.authorized" : "spycraft.coreCommand.restricted", { ...data, target: target.name }));
			break;
		}
		default:
			return { warning: "spycraft.coreCommand.notAllowed" };
	}
	// Outside a hack's Advantages, a command takes its own time: a full or half action in a fight (p376).
	const time = CORE_COMMANDS[command]?.time;
	if (actor && ["owner", "control"].includes(grant) && ["full", "half"].includes(time)) await takeAction(actor, time);
	await postResult(actor ?? computer.parent, t("spycraft.coreCommand.cardTitle", { computer: computer.name }), lines, rolls);
	return { done: true };
}

/* -------------------------------------------- */
/*  Commands on the game clock (p376; M159)      */
/* -------------------------------------------- */

/**
 * The commands still under way on a computer.
 * @param {Item} computer
 * @returns {object[]}
 */
const pendingOf = (computer) => [...(computer.getFlag(SYSTEM_ID, PENDING_FLAG) ?? [])];

/**
 * The UUIDs of the world's computers with commands on the clock, so the clock's ticks needn't read every item: filled
 * from the world once it's ready, and kept as items change (notePending).
 */
const PENDING_COMPUTERS = new Set();

/**
 * Note whether an item is a world computer with commands on the clock: one in the Items directory or a world actor's,
 * as tickPending finishes them.
 * @param {Item} item
 */
function notePending(item) {
	if (!item?.uuid) return;
	const inWorld = !item.pack && (!item.parent || (item.parent.documentName === "Actor" && !item.parent.isToken && !item.parent.pack));
	if (inWorld && item.system?.computer && pendingOf(item).length) PENDING_COMPUTERS.add(item.uuid);
	else PENDING_COMPUTERS.delete(item.uuid);
}

/** Read every world computer's commands on the clock afresh. */
function seedPending() {
	PENDING_COMPUTERS.clear();
	for (const item of game.items) notePending(item);
	for (const actor of game.actors) for (const item of actor.items) notePending(item);
}

/**
 * Put a command on the game clock: it's done once `seconds` have passed (finishPending). GM only.
 * @param {Item} computer
 * @param {object} job {command, seconds, label}, and what finishing it needs: an upload's program, an extract's file.
 */
async function addPending(computer, { seconds, ...job }) {
	const due = game.time.worldTime + Math.max(0, Math.trunc(Number(seconds) || 0));
	await computer.setFlag(SYSTEM_ID, PENDING_FLAG, [...pendingOf(computer), { id: foundry.utils.randomID(), due, ...job }]);
}

/**
 * Finish a command that was on the game clock: the upload lands, the purge cleans the system, the file arrives.
 * GM only.
 * @param {Item} computer
 * @param {object} job
 * @returns {Promise<string[]>} What it did.
 */
async function finishJob(computer, job) {
	const system = computer.system;
	const data = { computer: computer.name, owner: computer.parent?.name ?? "", name: documentOf(job.by ?? job.program?.by ?? "")?.name ?? t("spycraft.coreCommand.someone") };
	switch (job.command) {
		case "uploadProgram":
			await computer.update({ "system.foreign": [...foundry.utils.deepClone(system._source.foreign ?? []), job.program] });
			return [t("spycraft.coreCommand.uploaded", { ...data, program: job.program?.name ?? "" })];
		case "extractFile":
			return [t("spycraft.coreCommand.extracted", { ...data, file: job.file ?? "" })];
		case "purge": {
			const foreign = system._source.foreign ?? [];
			const outcome = purgeOutcome({ foreign, viruses: system._source.viruses ?? [], power: system.powerValue ?? 0 });
			await computer.update({ "system.foreign": [], "system.viruses": [] });
			// A purge cleans out back doors too (p376), whichever key the hack left them under: the computer, its owner, or
			// the keys hacks used before sides named their computer (module/actions/conflict.js legacySystemKey), the
			// owner's organization and a side known by the owner's name, which a later hack still looks under.
			const owner = computer.parent;
			const keys = [computer.uuid, owner?.uuid, organizationById(owner?.system?.organization?.id)?.uuid, owner ? `label:${owner.name}` : null]
				.filter(Boolean);
			let doors = 0;
			await settleEffects((effects) => {
				const kept = purgedEffects(effects, keys);
				doors = effects.length - kept.length;
				return kept;
			});
			return [t("spycraft.coreCommand.purged", { ...data, minutes: outcome.minutes, programs: outcome.foreign + outcome.viruses, doors, restored: outcome.restored })];
		}
		default:
			return [];
	}
}

/**
 * Finish a computer's commands on the clock: those due by now, or all of them. GM only.
 * @param {Item} computer
 * @param {{all?: boolean}} [options] all: the GC finishes them now, the clock aside.
 */
async function finishPending(computer, { all = false } = {}) {
	if (!game.user.isGM) return;
	const jobs = pendingOf(computer);
	const due = jobs.filter((job) => all || job.due <= game.time.worldTime);
	if (!due.length) return;
	// Taken off first, so a second tick while this one runs doesn't finish them twice.
	await computer.setFlag(SYSTEM_ID, PENDING_FLAG, jobs.filter((job) => !due.includes(job)));
	const lines = [];
	for (const job of due) lines.push(...(await finishJob(computer, job)));
	if (lines.length) await postResult(computer.parent, t("spycraft.coreCommand.cardTitle", { computer: computer.name }), lines);
}

/** As the game clock moves, the commands it was holding finish. The active GM's client. */
async function tickPending() {
	if (game.users.activeGM !== game.user || !PENDING_COMPUTERS.size) return;
	for (const uuid of [...PENDING_COMPUTERS]) {
		const computer = fromUuidSync(uuid);
		if (computer) await finishPending(computer);
		else PENDING_COMPUTERS.delete(uuid);
	}
}

/**
 * A command still on the clock, in words: what it is, and how long is left.
 * @param {object} job
 * @returns {string}
 */
function pendingLine(job) {
	const seconds = Math.max(0, job.due - game.time.worldTime);
	return t("spycraft.coreCommand.pendingLine", { label: job.label ?? "", minutes: Math.ceil(seconds / 60), rounds: Math.ceil(seconds / ROUND_SECONDS) });
}

/**
 * The gear sheet's core commands on a computer (p376): what was uploaded to it, what's under way on the clock, whether
 * it's powered down or held by an invader, and the owner's commands. The GC may finish what's on the clock at once.
 * @param {Item} item
 * @param {import("../sheets/gear-play.js").GearPlayHelpers} helpers
 */
function commandsPlay(item, { editable, button }) {
	const system = item.system;
	if (!system.computer) return null;
	const lines = (system.foreign ?? []).map((entry) => t(entry.running ? "spycraft.coreCommand.foreignRunning" : "spycraft.coreCommand.foreignIdle", { name: entry.name, power: entry.power }));
	const pending = pendingOf(item);
	lines.push(...pending.map(pendingLine));
	if (system.poweredDown) lines.push(t("spycraft.coreCommand.isDown"));
	const held = item.uuid ? heldFrom(item) : null;
	if (held) lines.push(t("spycraft.coreCommand.heldLine", { name: held.labels?.by ?? "" }));
	const buttons = editable ? [button("commands", "spycraft.coreCommand.open", "fa-solid fa-terminal")] : [];
	if (game.user.isGM && pending.length) buttons.push(button("finishCommands", "spycraft.coreCommand.finishNow", "fa-solid fa-forward"));
	return lines.length || buttons.length ? { lines, buttons } : null;
}

/** Called during init. */
export function registerCoreCommands() {
	// After a computer's load and software (module/actions/electronics.js), before its viruses.
	registerGearPlay("coreCommands", {
		order: 30, context: commandsPlay, actions: {
			commands: (item) => openCoreCommands(item.uuid, { grant: "owner", actor: item.parent?.uuid ?? "" }),
			finishCommands: (item) => finishPending(item, { all: true })
		}
	});
	CONFIG.queries[QUERY] = answerQuery;
	Hooks.on("updateWorldTime", () => tickPending().catch((error) => console.error(error)));
	// Which computers have commands on the clock, kept on every client so whichever is the active GM's knows.
	Hooks.once("ready", seedPending);
	for (const hook of ["createItem", "updateItem"]) Hooks.on(hook, notePending);
	Hooks.on("deleteItem", (item) => PENDING_COMPUTERS.delete(item.uuid));
	Hooks.on("createActor", (actor) => {
		for (const item of actor.items) notePending(item);
	});
	Hooks.on("deleteActor", (actor) => {
		for (const item of actor.items) PENDING_COMPUTERS.delete(item.uuid);
	});
}
