import { cardAllows, cardState } from "../chat/check-card.js";
import { flagState, flaggedMessages, onCardClick, postCard, renderCard } from "../chat/cards.js";
import { appliesPlainly, applyPlainHit, damageCardState, damageCardsOf } from "../chat/damage-card.js";
import { cardOpened, drawnCards, setFolded, toggleFolded } from "../chat/folded-cards.js";
import { t, warn } from "../i18n.js";
import { cardOutcome, forgoesCritical } from "../rules/check-card.js";
import { NPC_HEALTH_MODES, attacksTogether, groupCounts, groupRow, healthWord, nearestSeen, showsWord } from "../rules/crowd.js";
import { SETTINGS, getSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { shotsLabel, tracksAmmo } from "./ammo.js";
import { rollAttack, weaponSlots, weaponsOf } from "./attack.js";
import { opposing } from "./attack/situation.js";
import { isCharacter } from "./damage.js";
import { addHudControl, currentTargets, distanceBetween } from "./scene.js";
import { perceivesToken } from "./senses.js";

/**
 * Running a crowd (M154, docs/plans/m149-m156.md): a group of one character's tokens attacking together on one card,
 * standard NPCs marked defeated as they drop, how hurt an NPC looks to the players, and the readied weapon's shots.
 * Group Initiative by kind and passing over those who can't act are in module/documents/combat.js.
 */

/** A group attack card's flag: its id, title and members' attack cards. */
const GROUP_FLAG = "groupAttack";

/** A combatant flag: this system marked it defeated as its standard NPC dropped, so may take it back. */
const DOWNED_FLAG = "downed";

/** Conditions that leave a standard NPC defeated: a failed Damage save's (p334). */
const DROPPED = Object.freeze(["dead", "unconscious"]);

/** @returns {"none"|"word"|"bars"} */
export function npcHealthMode() {
	const mode = getSetting(SETTINGS.npcHealth);
	return NPC_HEALTH_MODES.includes(mode) ? mode : "word";
}

/**
 * How hurt a character looks, as a word key (module/rules/crowd.js healthWord), or null for one with no health.
 * @param {Actor|null|undefined} actor
 * @returns {"unhurt"|"hurt"|"badlyHurt"|"down"|null}
 */
function healthWordOf(actor) {
	if (!isCharacter(actor)) return null;
	const system = actor.system;
	return healthWord({
		kind: system.damageKind, statuses: actor.statuses, vitality: system.vitality, wounds: system.wounds, sceneDamage: system.sceneDamage ?? 0, toughUsed: system.toughUsed ?? 0
	});
}

/**
 * The health word this user is shown for an NPC (Q2): the GC always, a player who doesn't own it as the world
 * setting allows. Empty for anyone else.
 * @param {Actor|null|undefined} actor
 * @param {"none"|"word"|"bars"|null} [mode] The setting's mode (npcHealthMode), when the caller read it already.
 * @returns {string}
 */
export function shownHealthWord(actor, mode = null) {
	if (actor?.type !== "npc") return "";
	if (!game.user.isGM && (actor.isOwner || !showsWord(mode ?? npcHealthMode()))) return "";
	const word = healthWordOf(actor);
	return word ? t(`spycraft.squad.health.${word}`) : "";
}

/**
 * The readied weapon's shots, for a combatant's row (M154), or "" when the weapon counts none.
 * @param {Actor} actor
 * @returns {{text: string, tooltip: string}|null}
 */
export function readiedShots(actor) {
	const weapon = actor ? weaponSlots(actor).primary : null;
	const ammo = weapon && tracksAmmo(actor, weapon) ? weapon.system.ammoState : null;
	if (!ammo) return null;
	return {
		text: shotsLabel(weapon),
		tooltip: t("spycraft.squad.shots", { weapon: weapon.name, loaded: ammo.loaded, capacity: ammo.capacity })
	};
}

/* -------------------------------------------- */
/*  Defeated as they drop                        */
/* -------------------------------------------- */

/**
 * A standard NPC that fails its Damage save drops, dead or unconscious (p334), and is marked defeated in every fight
 * it's in (M154); waking up, or a hit undone, takes the mark back if this system set it. Active GM.
 * @param {ActiveEffect} effect
 */
async function syncDefeated(effect) {
	const actor = effect.parent;
	if (!game.users.activeGM?.isSelf || !(actor instanceof Actor) || actor.type !== "npc" || actor.system?.damageKind !== "standard") return;
	if (!DROPPED.some((id) => effect.statuses?.has(id))) return;
	const down = DROPPED.some((id) => actor.statuses.has(id));
	for (const combat of game.combats) {
		const changes = combat.getCombatantsByActor(actor)
			.filter((combatant) => (down ? !combatant.defeated : combatant.defeated && combatant.getFlag(SYSTEM_ID, DOWNED_FLAG)))
			.map((combatant) => ({ _id: combatant.id, defeated: down, [`flags.${SYSTEM_ID}.${DOWNED_FLAG}`]: down }));
		if (changes.length) await combat.updateEmbeddedDocuments("Combatant", changes, { turnEvents: false });
	}
}

/* -------------------------------------------- */
/*  Tokens: the word and the bars                */
/* -------------------------------------------- */

/**
 * Whether a token's bars show to this user though its display mode would hide them: an NPC's, when the world lets
 * players see NPCs' bars (M154). **Unsure:** written to v13's Token; read v14's source on the Foundry machine.
 * @param {Token} token
 * @returns {boolean}
 */
const barsLent = (token) => !game.user.isGM && token.actor?.type === "npc" && !token.actor.isOwner && npcHealthMode() === "bars"
	&& token.document.displayBars !== CONST.TOKEN_DISPLAY_MODES.NONE;

/**
 * A token class that adds an NPC's health word to the token's tooltip and lends its bars to players by the world
 * setting (M154).
 * @param {typeof foundry.canvas.placeables.Token} Base
 * @returns {typeof foundry.canvas.placeables.Token}
 */
function healthToken(Base) {
	return class SpycraftHealthToken extends Base {
		/** @override */
		_getTooltipText() {
			const base = super._getTooltipText?.() ?? "";
			const word = game.user.isGM ? "" : shownHealthWord(this.actor);
			return word ? [base, word].filter(Boolean).join("\n") : base;
		}

		/** @override */
		_refreshState() {
			super._refreshState?.();
			if (this.bars && barsLent(this)) this.bars.visible = true;
		}
	};
}

/**
 * Draw an actor's tokens' tooltips and bars again, as its health or the setting changes.
 * @param {Actor|null} [actor] Every token when null.
 */
function refreshHealth(actor = null) {
	// Only players are shown an NPC's health word or lent its bars (shownHealthWord, barsLent).
	if (!canvas?.ready || game.user.isGM || (actor && actor.type !== "npc")) return;
	const tokens = actor ? actor.getActiveTokens?.() ?? [] : canvas.tokens?.placeables ?? [];
	for (const token of tokens) token.renderFlags?.set({ refreshTooltip: true, refreshState: true, refreshBars: true });
}

/* -------------------------------------------- */
/*  Attacking with a group                       */
/* -------------------------------------------- */

/**
 * The tokens a group attack is made with: the given ones, or this user's controlled tokens, that the user owns.
 * @param {Token[]} [tokens]
 * @returns {Token[]}
 */
const attackers = (tokens = canvas.tokens?.controlled ?? []) => tokens.filter((token) => token?.actor?.isOwner);

/**
 * Whether some tokens may attack together (module/rules/crowd.js attacksTogether).
 * @param {Token[]} tokens
 * @returns {boolean}
 */
export const mayAttackTogether = (tokens) => attacksTogether(tokens.map((token) => ({ actorId: token.document?.actorId ?? null, type: token.actor?.type ?? "" })));

/**
 * The nearest opponent a token can see and who's still fighting, as rollAttack's target.
 * @param {Token} token
 * @returns {{token: Token, actor: Actor}|null}
 */
function nearestOpponent(token) {
	const candidates = (canvas.tokens?.placeables ?? []).filter((other) => other !== token && other.actor && opposing(token, other)
		&& !other.actor.system?.conditionEffects?.noActions && !other.actor.statuses.has("dead"));
	const id = nearestSeen(candidates.map((other) => ({ id: other.id, feet: distanceBetween(token, other), seen: () => perceivesToken(token, other) })));
	const found = candidates.find((other) => other.id === id);
	return found ? { token: found, actor: found.actor } : null;
}

/**
 * A member's own copy of the weapon picked: the same item id, else the same name.
 * @param {Actor} actor
 * @param {Item|null} picked
 * @returns {string|null} The item's id; null for unarmed.
 */
function memberWeapon(actor, picked) {
	if (!picked) return null;
	return (actor.items.get(picked.id) ?? actor.items.find((item) => item.type === "weapon" && item.name === picked.name))?.id ?? null;
}

/**
 * Ask which weapon the group attacks with, and whether to fire a Burst.
 * @param {Actor} actor The first member.
 * @param {number} count
 * @returns {Promise<{weapon: Item|null, burst: boolean}|null>}
 */
async function askGroupAttack(actor, count) {
	const weapons = weaponsOf(actor);
	const starred = weaponSlots(actor).primary;
	const escape = foundry.utils.escapeHTML;
	const options = [...weapons.map((item) => `<option value="${escape(item.id)}"${item === starred ? " selected" : ""}>${escape(item.name)}</option>`),
		`<option value="">${escape(t("spycraft.attack.unarmed"))}</option>`].join("");
	const { spycraftDialog } = await import("../dialogs.js");
	const form = await spycraftDialog.input({
		window: { title: t("spycraft.squad.attackTitle", { count }), icon: "fa-solid fa-people-arrows" },
		content: `<p class="hint">${escape(t("spycraft.squad.attackHint"))}</p>`
			+ `<div class="form-group"><label for="spycraft-crowd-weapon">${escape(t("spycraft.squad.weapon"))}</label>`
			+ `<select id="spycraft-crowd-weapon" name="weapon">${options}</select></div>`
			+ `<label class="checkbox"><input type="checkbox" name="burst"> ${escape(t("spycraft.squad.burst"))}</label>`,
		ok: { label: t("spycraft.squad.attack"), icon: "fa-solid fa-crosshairs" },
		rejectClose: false
	});
	if (!form) return null;
	return { weapon: form.weapon ? actor.items.get(form.weapon) ?? null : null, burst: Boolean(form.burst) };
}

/**
 * Attack with several tokens of one character at once (M154): one dialog for the weapon, then each member's
 * Standard Attack (or Burst, where its weapon fires one) on the dialog's defaults, aimed at the user's target or else
 * the nearest opponent the member sees, with range, cover and flanking read for each. Each attack is its own card,
 * folded under one group card with a row per attacker and one button to roll the hits' damage; the damage cards are
 * bound to their targets, so Apply works as for any hit.
 * @param {Token[]} [tokens] The members; this user's controlled tokens by default.
 * @returns {Promise<ChatMessage|null>} The group card.
 */
export async function attackWithGroup(tokens) {
	const members = attackers(tokens);
	if (!mayAttackTogether(members)) return warn("spycraft.squad.notGroup");
	const choice = await askGroupAttack(members[0].actor, members.length);
	if (!choice) return null;
	const aimed = currentTargets()[0] ?? null;
	const group = { id: foundry.utils.randomID() };
	const rows = [];
	for (const token of members) {
		const target = aimed && aimed.token !== token ? aimed : nearestOpponent(token);
		if (!target) {
			warn("spycraft.squad.noTarget", { name: token.name });
			continue;
		}
		const message = await rollAttack(token.actor, {
			weapon: memberWeapon(token.actor, choice.weapon), quick: true, targets: [target], from: token, group,
			preset: { action: "standardAttack", ...(choice.burst ? { trick: "burst" } : {}) }
		});
		if (message) rows.push({ message: message.id, attacker: token.name, target: target.token.name });
	}
	if (!rows.length) return null;
	const state = { id: group.id, weapon: choice.weapon?.name ?? t("spycraft.attack.unarmed"), burst: choice.burst, members: rows };
	return postCard(members[0].actor, await groupCardContent(state), { flags: { [GROUP_FLAG]: state } });
}

/**
 * The tokens of a combatant's kind on the canvas, for the tracker's "Attack with all of them".
 * @param {Combatant} combatant
 * @returns {Token[]}
 */
export function kindTokens(combatant) {
	const combat = combatant?.combat;
	if (!combat?.kindOf) return [];
	return combat.kindOf(combatant).map((entry) => entry.token?.object).filter((token) => token && !token.actor?.system?.conditionEffects?.noActions);
}

/**
 * The damage cards of a group's hits that wait only on a press of Apply (M217).
 * @param {object} state The group card's flag.
 * @returns {ChatMessage[]}
 */
const plainHits = (state) => state.members.flatMap((member) => damageCardsOf(member.message)).filter(appliesPlainly);

/**
 * Apply every hit on a group card that has nothing to choose first, one after another, as each card's Apply would.
 * @param {ChatMessage} group
 */
async function applyGroupHits(group) {
	for (const card of plainHits(flagState(group, GROUP_FLAG))) await applyPlainHit(card);
}

/**
 * A group card's HTML, its rows from the members' attack cards as they stand.
 * @param {object} state The card's flag.
 * @returns {Promise<string>}
 */
async function groupCardContent(state) {
	const rows = state.members.map((member) => {
		const message = game.messages.get(member.message);
		const card = cardState(message);
		const outcome = card ? cardOutcome(card) : null;
		const row = outcome ? groupRow(outcome, Boolean(card.attack?.damageMessage), forgoesCritical(card, outcome)) : { result: "open", threat: false, error: false, damaged: false, live: false };
		return {
			...member, ...row, gone: !card,
			resultLabel: t(card ? `spycraft.squad.results.${row.result}` : "spycraft.squad.results.gone"),
			total: outcome && message?.isContentVisible ? outcome.result : null
		};
	});
	const counts = groupCounts(rows.filter((row) => !row.gone));
	return renderCard("group-attack", {
		title: t("spycraft.squad.cardTitle", { weapon: state.weapon, count: state.members.length }),
		burst: state.burst,
		rows,
		summary: t("spycraft.squad.counts", counts),
		waiting: counts.waiting,
		liveThreats: counts.live ? t("spycraft.squad.liveThreats", { count: counts.live }) : "",
		toApply: plainHits(state).length
	});
}

/**
 * Whether a check card belongs to a group card that's in the chat log.
 * @param {object|null} state
 * @returns {ChatMessage|null} The group card.
 */
function groupOf(state) {
	const id = state?.crowd?.id;
	return id ? flaggedMessages(GROUP_FLAG).find((message) => flagState(message, GROUP_FLAG)?.id === id) ?? null : null;
}

/**
 * Fold a member's attack card under its group card, unless this user opened it.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function foldMember(message, html) {
	const state = cardState(message);
	if (state?.crowd && groupOf(state)) setFolded(html, message.id);
}

/**
 * Roll the damage of every hit on a group card whose damage isn't rolled, as each card's own button would.
 * @param {ChatMessage} group
 */
async function rollGroupDamage(group) {
	const { rollDamage } = await import("./attack/damage-roll.js");
	for (const member of flagState(group, GROUP_FLAG)?.members ?? []) {
		const message = game.messages.get(member.message);
		const state = cardState(message);
		if (state && cardAllows(message, state, "damage")) await rollDamage(message, state);
	}
}

/**
 * Draw a group card's rows from its members as they stand now, and wire its buttons.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
async function activateGroupCard(message, html) {
	const state = flagState(message, GROUP_FLAG);
	if (!state) return;
	const content = html.querySelector(".message-content");
	if (!content) return;
	if (message.isContentVisible) content.innerHTML = await groupCardContent(state);
	for (const button of content.querySelectorAll("[data-crowd-member]")) {
		button.setAttribute("aria-pressed", String(cardOpened(button.dataset.crowdMember)));
	}
	onCardClick(content, "[data-crowd-member]", async (button) => {
		toggleFolded(button.dataset.crowdMember);
		button.setAttribute("aria-pressed", String(cardOpened(button.dataset.crowdMember)));
	});
	const roll = content.querySelector("[data-crowd-action=damage]");
	const owns = state.members.some((member) => game.messages.get(member.message)?.isOwner) || game.user.isGM;
	if (roll && !owns) roll.remove();
	if (roll && owns) onCardClick(roll.parentElement, "[data-crowd-action=damage]", () => rollGroupDamage(game.messages.get(message.id) ?? message));
	const apply = content.querySelector("[data-crowd-action=apply]");
	if (apply) onCardClick(apply.parentElement, "[data-crowd-action=apply]", () => applyGroupHits(game.messages.get(message.id) ?? message));
}

/**
 * A member's card, or the damage card of its hit, came, changed or went: draw its group card again.
 * @param {ChatMessage} message
 */
function redrawGroup(message) {
	const hit = damageCardState(message);
	const group = groupOf(cardState(hit ? game.messages.get(hit.source) : message));
	if (group) ui.chat?.updateMessage?.(group);
}

/**
 * A group card came: fold its members, already drawn above it.
 * @param {ChatMessage} message
 */
function foldOnPost(message) {
	const state = flagState(message, GROUP_FLAG);
	for (const member of state?.members ?? []) {
		for (const element of drawnCards(member.message)) setFolded(element, member.message);
	}
}

/**
 * The token HUD's "Attack with all", with two or more tokens of one character controlled.
 * @param {TokenHUD} hud
 * @param {HTMLElement} html
 */
function addHudButton(hud, html) {
	const controlled = attackers();
	if (!controlled.includes(hud.object) || !mayAttackTogether(controlled)) return;
	addHudControl(html, {
		cls: "spycraft-crowd-hud", icon: "fa-solid fa-people-arrows", label: t("spycraft.squad.attackAll"), onClick: () => attackWithGroup(controlled)
	});
}

/* -------------------------------------------- */
/*  Registration                                 */
/* -------------------------------------------- */

/** Called during init, after the conditions set the token class. */
export function registerCrowd() {
	// How much of an NPC's health players see (Q2, answered: the word).
	game.settings.register(SYSTEM_ID, SETTINGS.npcHealth, {
		name: "spycraft.settings.npcHealth.name",
		hint: "spycraft.settings.npcHealth.hint",
		scope: "world",
		config: true,
		type: String,
		choices: Object.fromEntries(NPC_HEALTH_MODES.map((mode) => [mode, `spycraft.settings.npcHealth.${mode}`])),
		default: "word",
		onChange: () => {
			refreshHealth();
			ui.combat?.render();
		}
	});
	CONFIG.Token.objectClass = healthToken(CONFIG.Token.objectClass);
	// What players see of an NPC's health follows its damage and conditions.
	Hooks.on("updateActor", (actor) => refreshHealth(actor));
	for (const hook of ["createActiveEffect", "deleteActiveEffect"]) {
		Hooks.on(hook, (effect) => {
			syncDefeated(effect).catch((error) => console.error(error));
			if (effect.parent instanceof Actor) refreshHealth(effect.parent);
		});
	}
	Hooks.on("renderChatMessageHTML", (message, html) => {
		foldMember(message, html);
		activateGroupCard(message, html).catch((error) => console.error(error));
	});
	Hooks.on("createChatMessage", (message) => {
		foldOnPost(message);
		if (damageCardState(message)) redrawGroup(message);
	});
	Hooks.on("updateChatMessage", redrawGroup);
	Hooks.on("deleteChatMessage", redrawGroup);
	Hooks.on("renderTokenHUD", addHudButton);
}
