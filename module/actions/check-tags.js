import { recordCheckChange, registerCardAction, registerCardFields } from "../chat/check-card.js";
import { checkName, signed, t, warn } from "../i18n.js";
import {
	HANDS_ON_PENALTY,
	LANGUAGE_CAP,
	LINGERING_BARS,
	LINGERING_GROUPS,
	lingeringEffects,
	lingeringGroupOf,
	movedPast,
	placeKey,
	placeName,
	remotePenalty
} from "../rules/check-tags.js";
import { CHECKS, findCheck } from "../rules/checks-table.js";
import { handsFor, handsFree } from "../rules/readiness.js";
import { askFields, confirm, registerCheckDialogPart, registerCheckSituation } from "./check.js";
import { missionCards, sceneCards } from "./check-fields.js";
import { refuse, sceneEpoch, tierOf } from "./check-results.js";
import { addStatus } from "./conditions.js";
import { actorSize } from "./grapple.js";
import { inCombat } from "./initiative.js";
import { drawnWeapons } from "./readiness.js";
import { actorToken, distanceBetween, targetedActor } from "./scene.js";
import { needsCommunication } from "./talk.js";

/**
 * Skill tags and lingering results in play (module/rules/check-tags.js):
 * a Flat-Footed check failed in a fight leaves a Flat-footed button on its
 * card; the roll dialog has boxes for Hands-On's one hand, Language's
 * missing tongue and Remote's distance (M103); and the threats and errors that last "until you fail" or
 * "until you succeed" carry on to the character's next checks of the kind,
 * read back from this scene's or mission's cards. A check rolled without a
 * dialog (rollQuickCheck) takes those whose scope the system can tell alone.
 */

/** The "skill.check" keys of the checks carrying a tag. */
const taggedKeys = (tag) => [...CHECKS.filter((row) => row.tags.includes(tag)).map((row) => `${row.skill}.${row.key}`), ...(GAINS_TAG[tag] ?? [])];

/** Checks that gain a tag as they're made: sending an Innuendo message is Hands-On, receiving it isn't (p160; M116). */
const GAINS_TAG = Object.freeze({ HDO: ["senseMotive.innuendo"] });

/** Scopes asked about with a yes or no when something lingers. */
const SAME_SCOPES = new Set(["surface", "water", "vehicle", "animal", "code", "spot"]);

/** Scopes the system can tell alone, which count on a check rolled without a dialog. */
const QUICK_SCOPES = new Set(["all", "target", "task"]);

/**
 * A card test for a group's checks.
 * @param {string[]} checks "skill.check" keys.
 * @returns {(state: object) => boolean}
 */
const ofGroup = (checks) => (state) => checks.includes(`${state.skill}.${state.check}`);

/**
 * A character's earlier cards this scene or mission that pass a test.
 * @param {Actor} actor
 * @param {"scene"|"mission"} period
 * @param {(state: object) => boolean} matches
 * @returns {object[]}
 */
const periodCards = (actor, period, matches) => (period === "mission" ? missionCards : sceneCards)(actor, matches);

/**
 * A character's earlier cards in a group this period, against the same target for the "target" scope.
 * @param {Actor} actor
 * @param {string[]} checks
 * @param {object} scope
 * @param {string} scope.scope
 * @param {"scene"|"mission"} scope.period
 * @param {string} [scope.target] The target's UUID, or "" for none.
 * @param {string} [scope.task] The Complex Task's card id, or "" for none, for the "task" scope.
 * @returns {object[]}
 */
function groupCards(actor, checks, { scope, period, target = "", task = "" }) {
	const inGroup = ofGroup(checks);
	// A check rolled against someone without targeting them, such as an opposing Detect Lie, names them `against`.
	return periodCards(actor, period, (state) => inGroup(state)
		&& (scope !== "target" || (state.target?.uuid ?? state.against ?? "") === target)
		// The same inquiry: the same Complex Task's checks (Forensics, p114; M116).
		&& (scope !== "task" || (state.complexTask?.message ?? "") === task));
}

/**
 * The words for what lingers: "threat: error range −1 · error: DC +5".
 * @param {ReturnType<typeof lingeringEffects>} effects
 * @param {import("../rules/check-tags.js").LingeringGroup} group
 * @returns {string}
 */
function effectsText(effects, group) {
	return effects.from.map((tier) => {
		const effect = group.tiers[tier];
		const changes = ["error", "dc", "cap", "modifier"].filter((name) => effect[name])
			.map((name) => t(`spycraft.lingering.changes.${name}`, { value: signed(effect[name]) }));
		return `${t(`spycraft.lingering.tiers.${tier}`)}: ${changes.join(", ")}`;
	}).join(" · ");
}

/**
 * The earlier critical failures whose bar (LINGERING_BARS) still holds against a check.
 * @param {Actor} actor
 * @param {string} name The group's name.
 * @param {string} target The target's UUID, or "".
 * @param {object[]|null} [cards] The group's cards for the bar's scope and period, when the caller has them already.
 * @returns {object[]} Their cards' states.
 */
function barringCards(actor, name, target, cards = null) {
	const bar = LINGERING_BARS[name];
	if (!bar) return [];
	return (cards ?? groupCards(actor, LINGERING_GROUPS[name].checks, { scope: bar.scope, period: bar.period, target }))
		// A card's own bar may end with its scene, as a Mediation's does after Table 2.36's −4 or worse (p147).
		.filter((state) => tierOf(state) === "criticalFailure" && ((bar.lasts?.(state) ?? bar.period) === bar.period || state.sceneCount === sceneEpoch()));
}

/**
 * Whether a bar from an earlier critical failure stops the check (LINGERING_BARS): refused, or asked about when the
 * character may have moved on.
 * @param {Actor} actor
 * @param {string} name The group's name.
 * @param {string} key "skill.check".
 * @param {object} where
 * @param {string} where.target The target's UUID, or "".
 * @param {string|null} where.place The area, for the "area" scope.
 * @returns {Promise<boolean>} True when the check is barred.
 */
async function barredByCard(actor, name, key, { target, place }) {
	const holding = barringCards(actor, name, target);
	if (!holding.length) return false;
	const bar = LINGERING_BARS[name];
	const data = {
		name: actor.name, check: checkName(key), target: fromUuidSync(target)?.name ?? "", period: t(`spycraft.lingering.periods.${bar.period}`),
		place: place ?? "", places: [...new Set(holding.map((state) => state.lingering?.place).filter(Boolean))].join(", ")
	};
	if (bar.confirm) {
		if (await confirm(checkName(key), t(`spycraft.lingering.confirm.${bar.confirm}`, data))) return false;
		refuse("spycraft.lingering.barred", data);
		return true;
	}
	refuse(target ? "spycraft.lingering.barredTarget" : "spycraft.lingering.barred", data);
	return true;
}

/** Whether a group has an effect that ends once the character moves on (a Stealth or Hide threat's 30 ft.). */
const reaches = (group) => Object.values(group.tiers).some((effect) => effect?.reach);

/**
 * Where the character's token stands, for a check whose effect ends once they move on (p122, p163; M141).
 * @param {Actor} actor
 * @returns {{scene: string, x: number, y: number}|null}
 */
function standingAt(actor) {
	const token = actorToken(actor);
	return token?.parent?.id ? { scene: token.parent.id, x: token.x, y: token.y } : null;
}

/**
 * Each earlier card's tier, and whether the character has moved past the reach of its effect since (p122, p163;
 * M141): measured from the place on the card to their token now, or asked once when either is missing.
 * @param {Actor} actor
 * @param {import("../rules/check-tags.js").LingeringGroup} group
 * @param {object[]} cards
 * @param {boolean} quick A check rolled without a dialog, which asks nothing: an unmeasured effect holds.
 * @returns {Promise<{tier: string|null, moved: boolean}[]>}
 */
async function tiersWithPlace(actor, group, cards, quick) {
	const now = standingAt(actor);
	const entries = cards.map((state) => {
		const tier = tierOf(state);
		const effect = tier ? group.tiers[tier] : null;
		if (!effect?.reach) return { tier, moved: false };
		const then = state.scoredAt;
		const feet = then && now && then.scene === now.scene ? distanceBetween(then, now) : null;
		return { tier, moved: movedPast(effect, feet), unknown: feet === null };
	});
	// Unmeasured, and the edge would still hold: the player says (the plan's "movedThirty" question).
	// Asked only when an unmeasured card's own effect is among those in force: its tier's, and no later card's of the
	// same tier, which would have replaced it.
	const open = entries.filter((entry) => entry.unknown);
	const inForce = lingeringEffects(group, entries).from;
	const asked = open.find((entry) => inForce.includes(entry.tier) && entries.findLast((other) => other.tier === entry.tier) === entry);
	if (!quick && asked) {
		const moved = await confirm(t("spycraft.lingering.movedTitle"), t("spycraft.lingering.confirm.threatMoved", { name: actor.name, feet: group.tiers[asked.tier].reach }));
		for (const entry of open) entry.moved = moved;
	}
	return entries.map(({ tier, moved }) => ({ tier, moved }));
}

/**
 * The situation of a check whose earlier threats and errors linger (registerCheckSituation). On a check rolled
 * without a dialog, only the scopes the system can tell count, and a bar calls it off unasked: the callers check
 * lingeringBarred first.
 * @param {string} name The group's name.
 * @param {string} key "skill.check".
 */
function lingeringSituation(name, key) {
	const group = LINGERING_GROUPS[name];
	return async (actor, { aimedAt, quick = false, complexTask = null }) => {
		if (quick && !QUICK_SCOPES.has(group.scope)) return null;
		const target = aimedAt && aimedAt !== actor ? aimedAt.uuid : "";
		const task = complexTask?.message ?? "";
		let cards;
		let place = null;
		// An area's threats and errors last the mission there: a Canvass Area's or a Black Market search's (p139, p165).
		if (group.scope === "area") {
			const all = periodCards(actor, group.period, ofGroup(group.checks));
			const form = await askFields({
				title: checkName(key),
				icon: "fa-solid fa-map-location-dot",
				hint: t(`spycraft.lingering.areas.${name}.hint`),
				fields: [{
					name: "place", label: t(`spycraft.lingering.areas.${name}.label`), text: true,
					value: all.filter((state) => state.lingering?.place).at(-1)?.lingering.place ?? ""
				}],
				ok: t("spycraft.check.roll")
			});
			if (!form) return false;
			place = placeName(form.place) || t("spycraft.lingering.here");
			cards = all.filter((state) => placeKey(state.lingering?.place) === placeKey(place));
		} else cards = groupCards(actor, group.checks, { scope: group.scope, period: group.period, target, task });
		if (quick ? barringCards(actor, name, target).length : await barredByCard(actor, name, key, { target, place })) return false;
		const effects = lingeringEffects(group, reaches(group) ? await tiersWithPlace(actor, group, cards, quick) : cards.map(tierOf));
		const data = { name: actor.name, check: checkName(key), target: aimedAt?.name ?? "", period: t(`spycraft.lingering.periods.${group.period}`) };
		if (effects.barred) return refuse(group.scope === "target" && target ? "spycraft.lingering.barredTarget" : "spycraft.lingering.barred", data);
		const where = place ? { reason: t(`spycraft.lingering.areas.${name}.line`, { place }), state: { lingering: { place } } } : null;
		if (!effects.from.length) return where;
		const text = effectsText(effects, group);
		// The same surface, vehicle, animal or code: the player says, since the system can't tell.
		if (SAME_SCOPES.has(group.scope)
			&& !(await confirm(t("spycraft.lingering.sameTitle", data), t("spycraft.lingering.same", { ...data, effects: text, question: t(`spycraft.lingering.scopes.${group.scope}`) })))) {
			return where;
		}
		return {
			modifier: effects.modifier,
			error: effects.error,
			cap: effects.cap,
			addedDc: effects.dc,
			reason: [where?.reason, t("spycraft.lingering.line", { effects: text })].filter(Boolean).join(" · "),
			state: where?.state ?? {}
		};
	};
}

/**
 * Whether an earlier critical failure bars a check rolled without a dialog, such as an observer's Awareness or a
 * target's Resist check (module/actions/detection.js, module/actions/social.js), so that it isn't rolled at all.
 * @param {Actor} actor
 * @param {string} key "skill.check".
 * @param {object} [options]
 * @param {Actor|null} [options.target] Whom the check is against.
 * @returns {boolean}
 */
export function lingeringBarred(actor, key, { target = null } = {}) {
	const name = lingeringGroupOf(key);
	const group = LINGERING_GROUPS[name];
	if (!group || !QUICK_SCOPES.has(group.scope)) return false;
	const uuid = target && target !== actor ? target.uuid : "";
	const cards = groupCards(actor, group.checks, { scope: group.scope, period: group.period, target: uuid });
	// One walk back through the cards when the bar looks as far back as the group does.
	const bar = LINGERING_BARS[name];
	const same = bar && bar.scope === group.scope && bar.period === group.period;
	if (barringCards(actor, name, uuid, same ? cards : null).length) return true;
	return lingeringEffects(group, cards.map(tierOf)).barred;
}
/**
 * What a Hands-On check made with 1 hand costs the character: −4, or less with Two-Weapon Basics' −2 (p103, p178; M74).
 * @param {Actor} actor
 * @returns {number}
 */
function handsOnPenalty(actor) {
	const cut = Number(actor?.system?.featEffects?.handsOnPenalty);
	return Number.isFinite(cut) ? Math.max(HANDS_ON_PENALTY, Math.min(0, cut)) : HANDS_ON_PENALTY;
}

/**
 * The roll dialog's Hands-On, Language and Remote boxes, each shown for a check with the tag. One hand is ticked when
 * the character's drawn weapons, or a broken or maimed arm (Table 5.5, p334), leave fewer than two free (p349); no shared language when the target would need a
 * Communication check (module/actions/talk.js, p125). Remote's is the player's to tick: the system can't tell whether
 * they talk to their targets directly (p103).
 */
const TAG_BOXES = {
	applies: ({ checks, extraTags = [] }) => [...checks.flatMap((row) => row.tags), ...extraTags].some((tag) => ["HDO", "LNG", "RMT"].includes(tag)),
	template: "dialogs/check-tags.hbs",
	slot: "options",
	render(root, { actor, skill, field, chosen, effects, extraTags = [] }) {
		const boxes = [...root.querySelectorAll("[data-check-tag]")];
		const oneHand = field("oneHand");
		const remote = field("remote");
		const noLanguage = field("noLanguage");
		if (oneHand && !oneHand.dataset.ready) {
			oneHand.dataset.ready = "1";
			const drawn = drawnWeapons(actor).map((item) => ({ id: item.id, hands: item.system.hands ?? 1 }));
			oneHand.checked = handsFree(drawn, actorSize(actor), handsFor(actor.system.injuries)) < 2;
		}
		if (noLanguage && !noLanguage.dataset.ready) {
			noLanguage.dataset.ready = "1";
			// No Cultures focus shared, an NPC's home region counting as one, nor a language under the Linguistics rule,
			// and no Communication rhythm found with them this scene (p125–126).
			noLanguage.checked = needsCommunication(actor, targetedActor());
		}
		// The check's tags and those it gains as it's made (an Innuendo sender's Hands-On, p160), less those the roller's
		// rules take away, as the roll reads them (Spider Basics' Hands-On on a Climb, p198; F-129).
		const dropped = () => effects?.().dropTags ?? [];
		const tags = () => [...(findCheck(skill, chosen().check)?.tags ?? []), ...extraTags].filter((tag) => !dropped().includes(tag));
		return {
			refresh: () => {
				for (const box of boxes) box.hidden = !tags().includes(box.dataset.checkTag);
			},
			// Each named, so the read-out lists it (F-025).
			modifiers: () => [
				...(tags().includes("HDO") && oneHand?.checked ? [{ label: "handsOn", value: handsOnPenalty(actor) }] : []),
				...(tags().includes("RMT") && remote?.checked ? [{ label: "remote", value: remotePenalty(effects?.().remotePenalty) }] : [])
			]
		};
	}
};

/**
 * Leave a card's maker flat-footed (p103).
 * @param {ChatMessage} message
 * @param {object} state
 */
async function setFlatFooted(message, state) {
	const actor = fromUuidSync(state.actor);
	if (!actor) return warn("spycraft.check.gone");
	if (!(await recordCheckChange(message, { type: "flatFooted" }))) return warn("spycraft.check.changeRefused");
	await addStatus(actor, "flatFooted");
	ui.notifications.info(t("spycraft.checkTags.flatFootedDone", { name: actor.name }));
}

/** Called during init. */
export function registerCheckTags() {
	// A Flat-Footed check made in a fight marks its card, whose failure or error offers the button (p103).
	for (const key of taggedKeys("FLT")) {
		// Unless the roller's rules take the tag away (Mingling Basics' Stealth, p197): the check's tags as they leave them.
		registerCheckSituation(key, async (actor, { tags } = {}) => (inCombat(actor) && (!tags || tags.includes("FLT"))
			? { state: { flatFootedTag: true } } : null), { everyRoll: true });
	}
	registerCardAction("flatFooted", { icon: "fa-solid fa-person-falling", label: () => t("spycraft.checkTags.flatFooted"), run: setFlatFooted });
	registerCheckDialogPart(TAG_BOXES);
	for (const key of taggedKeys("HDO")) {
		// No penalty when the roller's rules take the tag's away (Spider Basics' Climb, p198).
		registerCheckSituation(key, async (actor, { form, tags }) => (form?.oneHand && (!tags || tags.includes("HDO"))
			// Named, so the card's modifiers say what it is rather than "Other" (F-025).
			? { modifiers: [{ label: "handsOn", value: handsOnPenalty(actor) }], reason: t("spycraft.checkTags.oneHandLine", { penalty: signed(handsOnPenalty(actor)) }) }
			: null), { everyRoll: true });
	}
	for (const key of taggedKeys("RMT")) {
		// Made from afar, through media or go-betweens: −6, or a rule's smaller penalty (Media Personality's −4, p33, p103).
		registerCheckSituation(key, async (actor, { form, tags, ruleEffects }) => {
			if (!form?.remote || (tags && !tags.includes("RMT"))) return null;
			const penalty = remotePenalty(ruleEffects?.remotePenalty);
			return { modifiers: [{ label: "remote", value: penalty }], reason: t("spycraft.checkTimes.remoteLine", { penalty: signed(penalty) }) };
		}, { everyRoll: true });
	}
	for (const key of taggedKeys("LNG")) {
		registerCheckSituation(key, async (actor, { form, ruleEffects }) => {
			if (!form?.noLanguage) return null;
			// A feat may soften the cut (Silver Tongue's −5 with Impress/Persuasion, p207).
			const cap = Math.max(LANGUAGE_CAP, Number(ruleEffects?.languageCap ?? LANGUAGE_CAP) || LANGUAGE_CAP);
			return { cap, reason: t("spycraft.checkTags.noLanguageLine", { cap: signed(cap) }) };
		}, { everyRoll: true });
	}
	for (const [name, group] of Object.entries(LINGERING_GROUPS)) {
		// Before the check's own prompts, so a bar calls it off first.
		for (const key of group.checks) registerCheckSituation(key, lingeringSituation(name, key), { quick: true, order: -2 });
	}
	// Where a check whose effect ends once the character moves on was made: a Stealth or Hide threat's (p122, p163; M141).
	const placed = Object.values(LINGERING_GROUPS).filter(reaches).flatMap((group) => group.checks);
	registerCardFields((actor, state) => {
		if (!placed.includes(`${state.skill}.${state.check}`)) return {};
		const at = standingAt(actor);
		return at ? { scoredAt: at } : {};
	});
}
