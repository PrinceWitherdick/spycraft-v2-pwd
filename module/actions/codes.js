import { appendControls, flagState, ownersAndGms, postCard, postNote, renderCard, toneLine } from "../chat/cards.js";
import { cardState, cardsLinkedTo, registerErrorActivators, watchLinkedChecks } from "../chat/check-card.js";
import { postTaskCard, registerTaskKind, taskState } from "../chat/task-card.js";
import { checkLabel, t, warn } from "../i18n.js";
import { cardOutcome, resultTier } from "../rules/check-card.js";
import { CODE_ACTIVATION_DICE, CODE_BOOST, codeProgress, decipherTime, finishedCode, isRequestedCode, requestedCodeCrack } from "../rules/codes.js";
import { refundRollerDice, rollRollerDice, spendRollerDice } from "./action-dice.js";
import { cipherComputer, codePowerFor } from "../rules/gear-feats.js";
import { codeWriteLimit } from "../rules/workbench.js";
import { BASE_ERROR } from "../rules/skills.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { unitText } from "../i18n.js";
import { askFields, confirm, offerInstead, registerCheckSituation, rollSkillCheck } from "./check.js";
import { actorRules, spendRuleUses, usesLeftFor } from "./feat-rules.js";
import { SUCCEED_OVER, skipCheckReaches } from "../rules/sure-success.js";
import { postResult, sceneEpoch } from "./check-results.js";
import { encryptedRadios, encryptionDc, runningComputers } from "./electronics.js";
import { giveTeamGear } from "./team-gear.js";
import { afterOptimizedUse } from "./repair.js";
import { currentThreatLevel } from "./threat-level.js";
import { deepEquals } from "../foundry-compat.js";

/**
 * Codes (module/rules/codes.js, p113, p155–156). A Science (Mathematics) check made outside a code offers to start
 * one, and posts a code card. Its maker rolls each Mathematics check from the card, setting a new Challenge up or
 * trying the last one again, until a result of 20 or less, a critical failure or 10 Challenges end it, or they stop.
 * The active GC's client works the code out again from those checks whenever one changes. A finished code joins the
 * world's codes, and its maker gains it as Tradecraft gear. An Analysis (Decipher) check made outside a Complex Task
 * offers to crack one of the world's codes, as a Complex Task at its DC, error range and Challenges, each Challenge
 * taking Table 2.16's time, or to translate an encrypted radio's signal with the one check (p279).
 */

/** Flag holding a code card's state, and the part of a Mathematics check card's state that names it. */
const FLAG = "mathCode";

/** @param {ChatMessage|undefined} message @returns {object|null} */
const codeState = (message) => flagState(message, FLAG);

/**
 * The computers a character may make or crack a code with, at their Power Rating now.
 * @param {Actor} actor
 * @returns {{value: string, label: string, power: number}[]} "" first, for none.
 */
function computerOptions(actor) {
	const computers = runningComputers(actor).filter((item) => !item.system.powerBroken);
	// Living Cipher counts the coder as a computer without one, and one used as 1 higher (p211).
	const effects = actor.system.featEffects ?? {};
	const bare = cipherComputer(null, effects);
	const powerOf = (item) => cipherComputer(item.system.powerValue ?? 0, effects);
	return [
		{ value: "", label: bare == null ? t("spycraft.code.noComputer") : t("spycraft.code.noComputerCipher", { power: bare }), power: bare ?? 0, card: bare },
		...computers.map((item) => ({ value: item.id, label: t("spycraft.code.computerOption", { name: item.name, power: powerOf(item) }), power: powerOf(item), card: powerOf(item) }))
	];
}

/**
 * The drop-down of computers to make or crack a code with, the first one picked.
 * @param {ReturnType<typeof computerOptions>} computers
 * @returns {object} An askFields field.
 */
const computerField = (computers) => ({ name: "computer", label: t("spycraft.code.computer"), options: computers, value: computers[1]?.value ?? "" });

/**
 * Where a code card's code stands, from its Mathematics checks.
 * @param {ChatMessage} message
 * @param {object} [state]
 * @returns {import("../rules/codes.js").CodeProgress}
 */
function progressOf(message, state = codeState(message)) {
	const checks = cardsLinkedTo(message.id, FLAG).reverse().map((card) => {
		const cardData = cardState(card);
		const outcome = cardOutcome(cardData);
		const boost = state?.boosts?.[card.id];
		return { kind: cardData[FLAG].kind, result: outcome.result, tier: resultTier(outcome, { noDc: true }), scene: cardData[FLAG].scene, ...(boost ? { boost } : {}) };
	});
	return codeProgress(checks, { power: writeLimit(state), closed: Boolean(state.closed), scene: sceneEpoch() });
}

/**
 * The code card's HTML.
 * @param {object} state
 * @param {import("../rules/codes.js").CodeProgress} progress
 * @returns {Promise<string>}
 */
function renderCodeCard(state, progress) {
	const lines = [];
	const line = (text, tone) => lines.push(toneLine(text, tone));
	if (progress.results.length) line(t("spycraft.code.results", { results: progress.results.join(", ") }));
	const code = finishedCode(progress.results, { dcBonus: codeDcBonus(state) });
	if (progress.ended) {
		line(t(`spycraft.code.ended.${progress.ended}`), progress.ended === "criticalFailure" ? "bad" : null);
		if (code) line(t("spycraft.code.finished", { ...code }), "good");
		else line(t("spycraft.code.nothing"), "bad");
	} else {
		line(t(progress.results.length ? "spycraft.code.next" : "spycraft.code.first", { error: progress.errorIncrease }));
		if (code) line(t("spycraft.code.sofar", { ...code }));
	}
	for (const amount of Object.values(state.boosts ?? {})) line(t("spycraft.code.boosted", { amount }), "good");
	if (progress.threat) line(t("spycraft.code.threatLine"), "good");
	if (progress.rattled) line(t("spycraft.code.errorLine"), "bad");
	return renderCard("code-card", {
		title: state.name || t("spycraft.code.title"),
		who: fromUuidSync(state.actor)?.name ?? "—",
		check: checkLabel("science", "mathematics", "int"),
		power: state.power == null ? "" : t("spycraft.code.computerTag", { power: state.power }),
		pips: progress.results.map(() => true),
		count: t("spycraft.code.count", { count: progress.results.length }),
		lines
	});
}

/**
 * Post a code card for a character.
 * @param {Actor} actor
 * @param {{name: string, power: number|null}} input
 * @returns {Promise<ChatMessage|null>}
 */
async function postCodeCard(actor, { name, power = null, computer = "" }) {
	if (!actor?.isOwner) return null;
	// The computer it's made with, whose Power Rating every Mathematics check of it uses (an optimized one's save, M141).
	const state = { actor: actor.uuid, name, power, closed: false, code: null, ...(computer ? { computer } : {}) };
	const progress = codeProgress([], { power: writeLimit(state) });
	return postCard(actor, await renderCodeCard(state, progress), { mode: "public", flags: { [FLAG]: { ...state, progress } } });
}

/**
 * The computer's Power Rating a code's critical successes are held to (p156), as its maker counts it: Cryptographer's
 * code counts 2 lower, so it reaches 2 past the computer (p210; M93).
 * @param {object} state The code card's.
 * @returns {number|null}
 */
const writeLimit = (state) => codeWriteLimit(state.power, Number(fromUuidSync(state.actor ?? "")?.system?.featEffects?.codeWriteCut) || 0);

/**
 * What the maker's abilities add to their code's Decipher DC (Complex Substitution, p38).
 * @param {object} state The code card's.
 * @returns {number}
 */
const codeDcBonus = (state) => Number(fromUuidSync(state.actor ?? "")?.system?.featEffects?.codeDcBonus) || 0;

/**
 * Bring a code card up to date with its checks, and once the code is finished, keep it in the world and give its
 * maker the code as Tradecraft gear, once. Active GM only.
 * @param {ChatMessage} message
 */
async function syncCode(message) {
	const state = codeState(message);
	if (!state || game.user !== game.users.activeGM) return;
	const progress = progressOf(message, state);
	const update = {};
	const code = progress.ended ? finishedCode(progress.results, { dcBonus: codeDcBonus(state) }) : null;
	if (code) {
		const id = state.code ?? foundry.utils.randomID();
		const codes = foundry.utils.deepClone(getSetting(SETTINGS.codes) ?? {});
		const record = { ...code, name: state.name, maker: state.actor, card: message.id };
		if (!deepEquals(codes[id], record)) await setSetting(SETTINGS.codes, { ...codes, [id]: record });
		if (!state.code) {
			update[`flags.${SYSTEM_ID}.${FLAG}.code`] = id;
			await giveCode(fromUuidSync(state.actor), id, record);
		}
	}
	const content = await renderCodeCard(state, progress);
	if (content !== message.content) update.content = content;
	if (!deepEquals(progress, state.progress)) update[`flags.${SYSTEM_ID}.${FLAG}.progress`] = progress;
	if (!foundry.utils.isEmpty(update)) await message.update(update);
}

/**
 * Give a finished code to its maker and their team as Tradecraft gear (p156).
 * @param {Actor|null} actor
 * @param {string} id
 * @param {object} record
 */
async function giveCode(actor, id, record) {
	if (!actor) return;
	// It joins the Tradecraft gear of its maker and their team (p156; module/actions/team-gear.js).
	await giveTeamGear(actor, {
		type: "gear", name: record.name,
		system: {
			category: "T", caliber: record.caliber,
			description: `<p>${foundry.utils.escapeHTML(t("spycraft.code.gearText", { ...record }))}</p>`,
			source: t("spycraft.code.source")
		},
		flags: { [SYSTEM_ID]: { code: id } }
	});
	await postResult(actor, t("spycraft.code.doneTitle", { name: record.name }), [t("spycraft.code.finished", { ...record })]);
}

/**
 * Roll a code's next Mathematics check, a new Challenge or the last one again.
 * @param {ChatMessage} message
 * @param {"new"|"retry"} kind
 */
async function rollCode(message, kind) {
	const state = codeState(message);
	const actor = fromUuidSync(state?.actor ?? "");
	if (!state || !actor) return warn("spycraft.check.gone");
	if (!actor.isOwner) return warn("spycraft.dice.notOwner", { name: actor.name });
	if (progressOf(message, state).ended) return warn("spycraft.code.over");
	return rollSkillCheck(actor, "science", { check: "mathematics", cardExtra: { [FLAG]: { message: message.id, kind, scene: sceneEpoch() } } });
}

/**
 * The code card's buttons for its maker: a new Challenge, the last one again, or stop; the last for whoever may
 * change the card.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateCodeCard(message, html) {
	const state = codeState(message);
	if (!state || !fromUuidSync(state.actor)?.isOwner) return;
	const started = (state.progress?.results ?? []).length > 0;
	const controls = [];
	if (!state.progress?.ended) {
		controls.push({ action: "new", icon: "fa-solid fa-dice-d20", label: t(started ? "spycraft.code.newChallenge" : "spycraft.code.firstChallenge") });
		if (started) controls.push({ action: "retry", icon: "fa-solid fa-rotate-right", label: t("spycraft.code.retry") });
		if (started && message.isOwner) controls.push({ action: "close", icon: "fa-solid fa-lock", label: t("spycraft.code.close") });
	}
	// A critical success's boost, once each (p156; M117), while its maker may change the card.
	if (message.isOwner && boostable(message, state).length) controls.push({ action: "boost", icon: "fa-solid fa-dice", label: t("spycraft.code.boost", { dice: CODE_BOOST.dice }) });
	if (!controls.length) return;
	appendControls(html, controls, "codeAction", async (button) => {
		const action = button.dataset.codeAction;
		if (action === "close") return message.update({ [`flags.${SYSTEM_ID}.${FLAG}.closed`]: true });
		if (action === "boost") return boostCode(message);
		return rollCode(message, action);
	});
}

/**
 * The code's Mathematics critical successes not boosted yet (p156).
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {ChatMessage[]}
 */
function boostable(message, state) {
	return cardsLinkedTo(message.id, FLAG).filter((card) => !state.boosts?.[card.id] && resultTier(cardOutcome(cardState(card)), { noDc: true }) === "criticalSuccess");
}

/**
 * Boost a code's lowest result (p156; M117): its maker pays 2 more action dice and rolls 1 action die, whose result
 * goes on the lowest Mathematics result made for it. Once for each critical success.
 * @param {ChatMessage} message
 */
export async function boostCode(message) {
	const state = codeState(message);
	const actor = fromUuidSync(state?.actor ?? "");
	const card = state ? boostable(message, state)[0] : null;
	if (!actor || !card) return warn("spycraft.code.noBoost");
	const spent = await spendRollerDice(actor, CODE_BOOST.dice);
	if (spent === false) return null;
	try {
		const roll = await rollRollerDice(actor, CODE_BOOST.rolled);
		await message.update({ [`flags.${SYSTEM_ID}.${FLAG}.boosts.${card.id}`]: roll.total });
		await postResult(actor, state.name || t("spycraft.code.title"), [t("spycraft.code.boosted", { amount: roll.total })], [roll]);
		return roll.total;
	} catch (error) {
		await refundRollerDice(actor, spent);
		throw error;
	}
}

/**
 * A Mathematics check's situation (registerCheckSituation): one rolled from a code card takes the code's error range;
 * one made outside a Complex Task offers to start a code, and posts its card in place of the roll.
 * @param {Actor} actor
 * @param {{complexTask: object|null, cardExtra: object|null}} context
 */
async function mathematicsSituation(actor, { complexTask, cardExtra }) {
	const link = cardExtra?.[FLAG];
	if (link) {
		const message = game.messages.get(link.message);
		if (!codeState(message)) return null;
		const progress = progressOf(message);
		const computer = codeState(message).computer;
		return {
			error: progress.errorIncrease, reason: t(link.kind === "retry" ? "spycraft.code.retryReason" : "spycraft.code.newReason", { name: codeState(message).name }),
			// The check uses the computer's Power Rating, so an optimized one saves after it (p129; M141).
			...(computer ? { state: { powerItems: [computer] } } : {})
		};
	}
	if (complexTask) return null;
	const choice = await offerInstead({
		title: t("spycraft.code.offerTitle"),
		label: t("spycraft.code.offer"),
		options: [{ value: "code", label: t("spycraft.code.offers.code") }],
		roll: t("spycraft.code.offers.roll")
	});
	if (!choice) return choice;
	const computers = computerOptions(actor);
	const form = await askFields({
		title: t("spycraft.code.startTitle"),
		icon: "fa-solid fa-key",
		hint: t("spycraft.code.startHint"),
		fields: [
			{ name: "name", label: t("spycraft.code.name"), text: true },
			computerField(computers)
		],
		ok: t("spycraft.code.start")
	});
	if (!form) return false;
	const computer = computers.find((option) => option.value === form.computer);
	await postCodeCard(actor, { name: form.name.trim() || t("spycraft.code.unnamed"), power: computer?.card ?? null, computer: form.computer || "" });
	return false;
}

/**
 * The world's codes, by id.
 * @returns {Record<string, object>}
 */
const worldCodes = () => getSetting(SETTINGS.codes) ?? {};

/**
 * A Decipher check's situation: outside a Complex Task, it offers to crack one of the world's codes, as a task at the
 * code's DC, error range and Challenges (p113, p156), or to translate an encrypted radio's signal (p279). The latter
 * is offered when the character targeted carries an encrypted radio, or alongside the world's codes; a check rolled
 * from a signal card already has its DC.
 * @param {Actor} actor
 * @param {{complexTask: object|null, aimedAt: Actor|null, cardExtra: object|null}} context
 */
async function decipherSituation(actor, { complexTask, aimedAt, cardExtra }) {
	if (complexTask || cardExtra?.encrypted) return null;
	const codes = Object.entries(worldCodes());
	const radios = encryptedRadios(aimedAt);
	// The codes the character targeted requested (p288; F-280), at their Complexity, Complex Substitution's +5 on it.
	const requested = requestedCodesOf(aimedAt);
	if (!codes.length && !radios.length && !requested.length) return null;
	const choice = await offerInstead({
		title: t("spycraft.code.crackTitle"),
		label: t("spycraft.code.offer"),
		options: [
			...(codes.length || requested.length ? [{ value: "crack", label: t("spycraft.code.offers.crack") }] : []),
			{ value: "signal", label: t("spycraft.electronics.encrypted.offer") }
		],
		roll: t("spycraft.code.offers.roll")
	});
	if (!choice) return choice;
	if (choice === "signal") return encryptedSignal(actor, aimedAt, radios);
	const computers = computerOptions(actor);
	const form = await askFields({
		title: t("spycraft.code.crackTitle"),
		icon: "fa-solid fa-unlock-keyhole",
		hint: requested.length ? t("spycraft.code.requestedHint") : "",
		fields: [
			{ name: "code", label: t("spycraft.code.which"), options: [
				...codes.map(([id, code]) => ({ value: id, label: t("spycraft.code.codeOption", { ...code }) })),
				...requested.map(({ item, crack }) => ({
					value: `${REQUESTED}${item.id}`, label: t("spycraft.code.requestedOption", { holder: aimedAt.name, name: item.name, dc: crack.dc, power: crack.power })
				}))
			] },
			...(requested.length ? [{ name: "challenges", label: t("spycraft.code.challenges"), value: 1, min: 1 }] : []),
			computerField(computers)
		],
		ok: t("spycraft.code.crack")
	});
	if (!form) return false;
	const held = form.code.startsWith(REQUESTED) ? requested.find(({ item }) => `${REQUESTED}${item.id}` === form.code) : null;
	const code = held ? requestedCodeRecord(held.item, aimedAt, form.challenges) : worldCodes()[form.code];
	if (!code) return false;
	const power = computers.find((option) => option.value === form.computer)?.power ?? 0;
	// Cryptographer counts the code's Power Rating 2 lower (p210).
	const codePower = codePowerFor(code.power, actor.system.featEffects ?? {});
	// Master Cracker deciphers it with no check, in rounds equal to its Power Rating (p38; M108).
	if (await crackOutright(actor, code)) return false;
	await postTaskCard({
		actor: actor.uuid, skill: "analysis", check: "decipher", attribute: "int", dc: code.dc, challenges: code.challenges,
		name: t("spycraft.code.crackName", { name: code.name }), kind: "decipher",
		// The code sets the base error range (p113), which the check's own default stands in for until here.
		data: { code: form.code, name: code.name, error: code.error, time: decipherTime(power, codePower), maker: code.maker, done: false }
	});
	// Its Challenges' time is the computer's Power Rating's, so an optimized one saves once for the task (p129; M141).
	if (form.computer) await afterOptimizedUse(actor.items.get(form.computer) ?? null);
	return false;
}

/** A Decipher form's value for a requested code, before the item's id. */
const REQUESTED = "item:";

/**
 * The codes a character holds as requested gear (p288; F-280), each with what cracking it takes: its Complexity's DC,
 * raised by its holder's Complex Substitution (p38), with 1 Challenge until the cracker says how many.
 * @param {Actor|null} holder
 * @returns {{item: Item, crack: NonNullable<ReturnType<typeof requestedCodeCrack>>}[]}
 */
function requestedCodesOf(holder) {
	const dcBonus = Number(holder?.system?.featEffects?.codeDcBonus) || 0;
	return (holder?.items ?? []).filter((item) => isRequestedCode(item, SYSTEM_ID)).flatMap((item) => {
		const crack = requestedCodeCrack({ complexity: item.system.complexity, power: item.system.powerValue ?? item.system.powerRating, dcBonus, threatLevel: currentThreatLevel() });
		return crack ? [{ item, crack }] : [];
	});
}

/**
 * A requested code as a world code's record, for its Complex Task: the cracker's count of Challenges (the book sets
 * none), and its holder as its maker, who may activate a Decipher error against it (p156).
 * @param {Item} item
 * @param {Actor} holder
 * @param {string} challenges The form's.
 * @returns {{name: string, dc: number, error: number, power: number, challenges: number, maker: string}|null}
 */
function requestedCodeRecord(item, holder, challenges) {
	const crack = requestedCodeCrack({
		complexity: item.system.complexity, power: item.system.powerValue ?? item.system.powerRating,
		dcBonus: Number(holder.system?.featEffects?.codeDcBonus) || 0, threatLevel: currentThreatLevel(), challenges
	});
	return crack ? { ...crack, name: item.name, maker: holder.uuid } : null;
}

/**
 * Master Cracker on one of the world's codes (p38; M108): with a use left and the code's DC no higher than the class
 * level + 20, the player may decipher it with no check, which takes rounds equal to its Power Rating.
 * @param {Actor} actor
 * @param {{name: string, dc: number, power: number}} code
 * @returns {Promise<boolean>} Whether it was cracked.
 */
async function crackOutright(actor, code) {
	const left = usesLeftFor(actor);
	const rule = actorRules(actor).find((entry) => entry.kind === "effect" && entry.key === "skipCheck" && [entry.when?.check ?? []].flat().includes("analysis.decipher")
		&& left(entry) > 0);
	const most = rule ? (Number(rule.value) || 0) + SUCCEED_OVER : 0;
	if (!rule || !skipCheckReaches(code.dc, most)) return false;
	const rounds = Math.max(1, Math.trunc(Number(code.power)) || 1);
	if (!(await confirm(rule.name, t("spycraft.code.crackOutrightAsk", { name: rule.name, code: code.name, dc: code.dc, rounds })))) return false;
	await spendRuleUses(actor, [rule]);
	await postNote(actor, t("spycraft.code.crackedOutright", { name: actor.name, code: code.name, ability: rule.name, rounds }), { mode: "public" });
	return true;
}

/**
 * Translating an encrypted radio's signal (p279): a single Decipher check, DC 5 × the radio's Power Rating, which
 * Cryptographer counts 2 lower (p210). The radio is one the character targeted carries, or its Power Rating is typed.
 * @param {Actor} actor
 * @param {Actor|null} aimedAt
 * @param {Item[]} radios The encrypted radios aimedAt carries.
 * @returns {Promise<import("./check.js").CheckSituation|false>}
 */
async function encryptedSignal(actor, aimedAt, radios) {
	const options = [
		...radios.map((item) => ({ value: item.id, label: t("spycraft.electronics.encrypted.radioOption", { name: aimedAt.name, item: item.name, power: item.system.powerValue ?? 0 }) })),
		{ value: "", label: t("spycraft.electronics.encrypted.typed") }
	];
	const form = await askFields({
		title: t("spycraft.electronics.encrypted.title"),
		icon: "fa-solid fa-tower-broadcast",
		hint: t("spycraft.electronics.encrypted.hint"),
		fields: [
			{ name: "radio", label: t("spycraft.electronics.encrypted.radio"), value: options[0].value, options },
			{ name: "power", label: t("spycraft.electronics.encrypted.power"), value: radios[0]?.system.powerValue ?? 5, min: 0 }
		]
	});
	if (!form) return false;
	const radio = radios.find((item) => item.id === form.radio);
	const power = radio ? radio.system.powerValue ?? 0 : Math.max(0, Math.trunc(Number(form.power)) || 0);
	return { dc: encryptionDc(power, actor), reason: t("spycraft.electronics.encrypted.reason", { power }) };
}

/**
 * Cracking a code on its Complex Task card: its decipherer may post it, each Challenge takes the code's error range, and
 * its time is Table 2.16's.
 * @type {import("../chat/task-card.js").TaskKind}
 */
const DECIPHER_TASK = {
	lines: (state) => {
		const data = state.decipher;
		if (!data) return [];
		const lines = [
			{ text: t("spycraft.code.crackLine", { error: data.error, time: unitText(data.time.count, data.time.unit) }) },
			{ text: t("spycraft.code.makerLine", { name: fromUuidSync(data.maker ?? "")?.name ?? t("spycraft.code.maker") }) }
		];
		if (data.done) lines.push({ text: t("spycraft.code.cracked", { name: data.name }), tone: "good" });
		return lines;
	},
	error: (state) => (state.decipher ? state.decipher.error - BASE_ERROR : 0),
	mayPost: (state, actor) => Boolean(actor?.isOwner),
	// The code's maker may make a Decipher error a critical failure for 1 action die, even away (p156; M117): they hear of it.
	async onError(state, actor) {
		const maker = fromUuidSync(state.decipher?.maker ?? "");
		if (!maker || maker === actor) return;
		const whisper = ownersAndGms(maker);
		await postNote(maker, t("spycraft.code.makerHears", { name: actor?.name ?? "—", code: state.decipher.name, maker: maker.name, dice: CODE_ACTIVATION_DICE }), { mode: "gm", whisper });
	},
	async onComplete(state) {
		const data = state.decipher;
		if (!data || data.done) return null;
		return { decipher: { ...data, done: true } };
	}
};

/**
 * A code's maker, on a Decipher check cracking it (p156; M117): they may make its error a critical failure for 1 die.
 * @param {object} state A check card's state.
 * @param {Actor} roller
 * @returns {{actor: Actor, label: string, min: number, max: number}[]}
 */
export function codeMakerOf(state, roller) {
	if (state.skill !== "analysis" || state.check !== "decipher" || !state.complexTask?.message) return [];
	const task = taskState(game.messages.get(state.complexTask.message));
	const maker = task?.decipher?.maker ? fromUuidSync(task.decipher.maker) : null;
	if (!maker || maker === roller) return [];
	return [{ actor: maker, label: t("spycraft.code.makerActivate", { name: maker.name, dice: CODE_ACTIVATION_DICE }), min: CODE_ACTIVATION_DICE, max: CODE_ACTIVATION_DICE }];
}

/** Called during init. */
export function registerCodes() {
	registerCheckSituation("science.mathematics", mathematicsSituation);
	registerCheckSituation("analysis.decipher", decipherSituation);
	registerTaskKind("decipher", DECIPHER_TASK);
	registerErrorActivators(codeMakerOf);
	Hooks.on("renderChatMessageHTML", activateCodeCard);
	watchLinkedChecks(FLAG, syncCode);
	// Stopping the code, or boosting its lowest result, changes the card itself.
	Hooks.on("updateChatMessage", (message, changes) => {
		if (["closed", "boosts"].some((key) => foundry.utils.hasProperty(changes, `flags.${SYSTEM_ID}.${FLAG}.${key}`))) syncCode(message);
	});
}
