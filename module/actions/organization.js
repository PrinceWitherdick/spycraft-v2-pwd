import { postCard, postNote, renderCard } from "../chat/cards.js";
import { registerNoteAction } from "../chat/note-actions.js";
import { commitCheckChange, registerCardAction } from "../chat/check-card.js";
import { money, signed, t, warn } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { DEFENSE_BOOST } from "../rules/action-dice.js";
import {
	EXPANSION_INVESTMENTS,
	FOUNDING_RATING,
	GOALS,
	IMAGE_CHECKS,
	IMAGE_FACETS,
	RATINGS,
	RATING_MAX,
	economyOutcome,
	expansionCheck,
	goalDiceGrant,
	growableRatings,
	growthDue,
	raiseRating,
	highestRatings,
	imageCheck,
	pickChanges,
	raiseRatings,
	spinOff
} from "../rules/organizations.js";
import { SYSTEM_ID } from "../system-id.js";
import { packDocumentByName } from "../apps/pack-entries.js";
import { adjustAgentDice, adjustGcDice, rollRollerDice } from "./action-dice.js";
import { chooseOption, formDialog, registerCheckDialogPart, registerCheckSituation, rollSkillCheck } from "./check.js";
import { addStatus } from "./conditions.js";
import { heldGoalDice, membersOf, organizationById, organizationOf, organizationOptions, spendGoalDice } from "./membership.js";
import { onClockTick, rederiveActors } from "./scene.js";
import { spycraftDialog } from "../dialogs.js";
import { sourceFor } from "../rules/books.js";

/**
 * Organizations in play (p391–397): the goal dice the leaders hand out each
 * session, founding and expanding one with Economy checks, spinning off
 * subsidiaries, the bonus picks members hold, and keeping members in step.
 * Who belongs where is in module/actions/membership.js.
 */

/** The organization windows' icon. */
const ICON = "fa-solid fa-building-flag";

/** The flag on a bonus pick an organization gave: `{organization, pick, rating}`. */
const PICK_FLAG = "organizationPick";

/** The Tradecraft pick each bonus pick copies from the gear compendium (p236, p395). */
const PICK_ITEMS = Object.freeze({ coverIdentity: "Cover identity", legalImmunity: "Legal help, immunity" });

/** @returns {boolean} Whether this client is the one GM that keeps shared things in step. */
const isActiveGm = () => Boolean(game.users.activeGM?.isSelf);

/** @param {string} goal A key of GOALS. @returns {string} Its name. */
const goalName = (goal) => t(`spycraft.organization.goals.${goal}`);

/**
 * Keep the members in step with their organization. Only a Faction agent's
 * gear limits are worked out from it (the Tools); the membership panel reads
 * the rest as it draws, so open sheets just redraw.
 * @param {Actor} organization
 * @param {object} [change] The update, if any; a deleted organization takes everything with it.
 */
function refreshMembers(organization, change) {
	const members = membersOf(organization);
	if (change && !foundry.utils.hasProperty(change, "system.tools")) {
		for (const actor of members) actor.render();
		return;
	}
	rederiveActors(members);
}

/**
 * Once a session the leaders grant one member 2 action dice per goal, to
 * prompt the goals' events or boost their checks (p391). The member holds
 * them by goal, apart from their own pool; an NPC's are the GC's to spend.
 * GM only.
 * @param {Actor} organization
 * @returns {Promise<ChatMessage|null>}
 */
export async function grantGoalDice(organization) {
	if (!game.user.isGM) return null;
	const system = organization.system;
	if (system.goalDiceGranted) return warn("spycraft.organization.goalDiceUsed", { name: organization.name });
	const granted = goalDiceGrant(system.goals, system.ratings.goals);
	if (!granted.length) return warn("spycraft.organization.noGoals", { name: organization.name });
	const members = membersOf(organization).sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
	if (!members.length) return warn("spycraft.organization.noMemberToGrant", { name: organization.name });
	const form = await formDialog("org-goal-dice", {
		count: system.goalDice,
		memberOptions: members.map((actor) => ({
			value: actor.id,
			label: actor.type === "npc" ? t("spycraft.organization.npcMember", { name: actor.name }) : actor.name
		}))
	}, t("spycraft.organization.goalDiceTitle", { name: organization.name }), {
		label: t("spycraft.organization.grant"), icon: ICON, okIcon: "fa-solid fa-dice"
	});
	if (!form) return null;

	const member = game.actors.get(form.member);
	if (!member) return null;
	await member.update({ "system.organization.goalDice": granted });
	await organization.update({ "system.goalDiceGranted": true });
	const content = await renderCard("organization-card", {
		title: t("spycraft.organization.goalDiceGranted", { name: organization.name, member: member.name, count: system.goalDice }),
		lines: granted.map((entry) => t("spycraft.organization.goalLine", {
			goal: goalName(entry.goal),
			count: entry.count,
			activity: t(`spycraft.organization.activities.${GOALS[entry.goal].activity}`)
		})),
		hint: t("spycraft.organization.goalDiceHint")
	});
	return postCard(member, content, { mode: member.type === "npc" ? "gm" : "public" });
}

/**
 * Spend a member's goal dice away from a check card (p391): prompting an
 * event their goal names, or boosting Defense for Stability. An agent's die
 * adds +2 to Defense for as many rounds as it rolls (p64); an NPC's dice add
 * their roll to its Defense against an attack that hit it (p426). The GM may
 * instead move any of them into the member's ordinary pool (or the GC's, for
 * an NPC), overriding what the goal allows.
 * @param {Actor} member
 * @returns {Promise<ChatMessage|null>}
 */
export async function useGoalDice(member) {
	if (!member?.isOwner) return warn("spycraft.dice.notOwner", { name: member?.name ?? "" });
	const held = heldGoalDice(member).filter((entry) => entry.count > 0);
	if (!held.length) return warn("spycraft.organization.noGoalDice", { name: member.name });
	const npc = member.type === "npc";
	const options = held.flatMap((entry) => {
		const data = { goal: goalName(entry.goal), count: entry.count, activity: t(`spycraft.organization.activities.${GOALS[entry.goal].activity}`) };
		const uses = [];
		if (GOALS[entry.goal].use === "event") uses.push({ value: `${entry.goal}|event`, label: t("spycraft.organization.useEvent", data) });
		if (GOALS[entry.goal].use === "defense") uses.push({ value: `${entry.goal}|defense`, label: t("spycraft.organization.useDefense", data) });
		if (game.user.isGM) uses.push({ value: `${entry.goal}|release`, label: t("spycraft.organization.useRelease", data) });
		return uses;
	});
	if (!options.length) return warn("spycraft.organization.goalDiceOnCards", { name: member.name });
	const form = await formDialog("org-goal-use", { options, hint: t(npc ? "spycraft.organization.useHintNpc" : "spycraft.organization.useHint") },
		t("spycraft.organization.useTitle", { name: member.name }), { label: t("spycraft.check.spend"), icon: ICON, okIcon: "fa-solid fa-dice" });
	if (!form) return null;

	const [goal, use] = String(form.use ?? "").split("|");
	const entry = held.find((other) => other.goal === goal);
	// Only one die boosts an agent's Defense at a time (p64).
	const count = use === "defense" && !npc ? 1 : Math.trunc(Number(form.count));
	if (!entry || !Number.isInteger(count) || count < 1 || count > entry.count) return warn("spycraft.organization.notEnoughGoalDice", { name: member.name, goal: goalName(goal), count });
	if (use === "defense" && !npc && member.statuses.has("defenseBoost")) return warn("spycraft.dice.defenseBoostHeld", { name: member.name });
	// A Defense boost is the member's own benefit, which shaken makes dearer (p344); events and the override aren't.
	const spent = await spendGoalDice(member, goal, count, { surcharge: use === "defense" });
	if (spent === false) return null;
	const data = { name: member.name, goal: goalName(goal), count, activity: t(`spycraft.organization.activities.${GOALS[goal].activity}`) };
	const mode = npc ? "gm" : "public";
	if (use === "release") {
		if (npc) await adjustGcDice(count);
		else await adjustAgentDice(member, count);
		return postCard(member, await renderCard("organization-card", { title: t(npc ? "spycraft.organization.releasedGc" : "spycraft.organization.released", data) }), { mode: "gm" });
	}
	if (use === "event") {
		return postCard(member, await renderCard("organization-card", {
			title: t("spycraft.organization.promptedEvent", data),
			hint: t("spycraft.organization.eventHint")
		}), { mode });
	}
	const roll = await rollRollerDice(member, count);
	// The boost lasts as boostDefenseWithDice's does: +2 for the rounds it rolled (p64).
	if (!npc) await addStatus(member, "defenseBoost", { rounds: roll.total, prompter: member });
	const title = npc
		? t("spycraft.organization.defenseNpc", { ...data, total: roll.total })
		: t("spycraft.organization.defenseAgent", { ...data, bonus: DEFENSE_BOOST, rounds: roll.total });
	return postCard(member, await renderCard("organization-card", { title }), { rolls: [roll], mode });
}

/**
 * Found or expand an organization with a Science (Economy) check (Table
 * 2.39, p152). The roll goes to chat, and the GC applies its outcome from the
 * card (applyEconomy).
 * @param {Actor} organization
 * @returns {Promise<ChatMessage|null>}
 */
export async function expandOrganization(organization) {
	const agents = game.actors.filter((actor) => actor.type === "agent" && actor.isOwner);
	if (!agents.length) return warn("spycraft.organization.noAgent");
	const members = new Set(membersOf(organization).map((actor) => actor.id));
	const ratings = organization.system.ratings;
	const form = await formDialog("org-expansion", {
		agentOptions: agents.sort((a, b) => members.has(b.id) - members.has(a.id)).map((actor) => ({ value: actor.id, label: actor.name })),
		investmentOptions: Object.keys(EXPANSION_INVESTMENTS).map((amount) => {
			const check = expansionCheck({ ratings, investment: Number(amount) });
			return {
				value: amount,
				label: t("spycraft.organization.investment", { cost: check.cost.toLocaleString(game.i18n.lang), modifier: check.modifier })
			};
		}),
		value: organization.system.marketValue.toLocaleString(game.i18n.lang)
	}, t("spycraft.organization.expandTitle", { name: organization.name }), { label: t("spycraft.organization.expand"), icon: ICON });
	if (!form) return null;

	const actor = game.actors.get(form.agent);
	if (!actor) return null;
	const founding = Boolean(form.founding);
	const check = expansionCheck({ ratings: founding ? null : ratings, investment: Number(form.investment) || 0 });
	// The investment's modifier and error range (Table 2.39, p152), and which organization it builds with how much money,
	// so the GC can apply the outcome from the card.
	return rollSkillCheck(actor, "science", {
		check: "economy",
		dc: check.dc,
		parts: [{
			modifiers: [{ label: "organization", value: check.modifier }],
			error: check.error,
			state: { economy: { organization: organization.id, cost: check.cost ?? 0, founding } }
		}]
	});
}

/**
 * The roll dialog's organization and facet a Canvass Area or Research check is aimed at (Table 6.20, p394), shown when
 * the dialog offers one of them.
 */
const IMAGE_TARGET = {
	applies: ({ checks }) => checks.some((row) => Object.hasOwn(IMAGE_CHECKS, row.key)),
	section: "dialogs/image-target.hbs",
	context: () => ({
		organizationOptions: organizationOptions({ none: "spycraft.organization.noTarget" }),
		facetOptions: IMAGE_FACETS.map((facet) => ({ value: facet, label: t(`spycraft.organization.facets.${facet}`) }))
	})
};

/**
 * What the organization a check is aimed at does to it through its facet's Image (Table 6.20, p394): its DC goes on the
 * DC, now or as the GC sets it, and its error range on the check.
 * @param {Actor} _actor
 * @param {{form?: object, check: string|null}} context
 * @returns {object|null} A CheckSituation.
 */
function imageSituation(_actor, { form, check }) {
	const targeted = organizationById(form?.targetOrganization);
	const image = targeted ? imageCheck(targeted.system.image, form.targetFacet, check) : null;
	if (!image || (!image.dc && !image.error)) return null;
	return {
		...(image.dc ? { addedDc: image.dc, pendingDc: t("spycraft.organization.imageDcLater", { change: signed(image.dc) }) } : {}),
		...(image.error ? { error: image.error } : {})
	};
}

/**
 * Apply an Economy check's outcome from its card (p152), with the GC
 * choosing which Ratings go up (or which of the highest goes down) and
 * confirming what the roller's Net Worth pays. GM only.
 * @param {ChatMessage} message
 * @param {object} state The card's.
 * @returns {Promise<ChatMessage|null>}
 */
async function applyEconomy(message, state) {
	if (!game.user.isGM) return null;
	const economy = state.economy;
	const organization = organizationById(economy?.organization);
	if (!organization) return warn("spycraft.organization.gone");
	const outcome = cardOutcome(state);
	const result = economyOutcome({
		success: outcome.success,
		threat: outcome.threat && !outcome.critical,
		critical: outcome.critical,
		error: outcome.error && !outcome.criticalFailure,
		criticalFailure: outcome.criticalFailure,
		cost: economy.cost,
		founding: economy.founding
	});
	const roller = fromUuidSync(state.actor);
	const payer = roller?.type === "agent" ? roller : null;
	const start = result.found ? Object.fromEntries(RATINGS.map((key) => [key, FOUNDING_RATING])) : { ...organization.system.ratings };
	const label = (key) => t(`spycraft.organization.ratings.${key}`);
	const raisable = RATINGS.filter((key) => start[key] < RATING_MAX).map((key) => ({ value: key, label: `${label(key)} (${start[key]})` }));
	const highest = result.lower ? highestRatings(start) : [];
	const form = await formDialog("org-economy", {
		summary: t(`spycraft.organization.economyResults.${result.result}`),
		found: result.found,
		raises: Array.from({ length: Math.min(result.raises, raisable.length) }, (_, index) => ({
			name: `raise${index}`,
			options: [{ value: "", label: t("spycraft.organization.noRaise") }, ...raisable],
			selected: raisable[index].value
		})),
		lowerOptions: highest.map((key) => ({ value: key, label: `${label(key)} (${start[key]})` })),
		payer: payer?.name ?? "",
		cost: money(economy.cost),
		recovered: money(result.recovered),
		spent: result.spent
	}, t("spycraft.organization.economyTitle", { name: organization.name }), { label: t("spycraft.organization.apply"), icon: ICON, okIcon: "fa-solid fa-check" });
	if (!form) return null;

	const keys = Object.entries(form).filter(([name, value]) => name.startsWith("raise") && value).map(([, value]) => value);
	let ratings = keys.length ? raiseRatings(start, keys) : start;
	if (!ratings) return warn("spycraft.organization.raiseTwice");
	if (highest.includes(form.lower)) ratings = { ...ratings, [form.lower]: ratings[form.lower] - 1 };
	const charge = payer && form.charge ? Math.max(0, Math.trunc(Number(form.amount) || 0)) : 0;
	if (!(await commitCheckChange(message, { type: "economy" }))) return warn("spycraft.check.changeRefused");

	await organization.update({ "system.ratings": ratings });
	if (charge) await payer.update({ "system.netWorth": payer.system.netWorth - charge });
	const lines = [
		...(result.found ? [t("spycraft.organization.founded")] : []),
		...keys.map((key) => t("spycraft.organization.raised", { rating: label(key), value: ratings[key] })),
		...(highest.includes(form.lower) ? [t("spycraft.organization.lowered", { rating: label(form.lower), value: ratings[form.lower] })] : []),
		...(charge ? [t("spycraft.organization.charged", { name: payer.name, amount: money(charge) })] : [])
	];
	const content = await renderCard("organization-card", {
		title: t("spycraft.organization.economyApplied", { name: organization.name, result: t(`spycraft.organization.economyResults.${result.result}`) }),
		lines
	});
	return postCard(roller ?? null, content, { mode: "public" });
}

/**
 * Spin off a subsidiary (p152): every Rating of the parent drops by 2, and a
 * new organization starts at 1 in each, answering to it. GM only.
 * @param {Actor} organization
 * @returns {Promise<Actor|null>} The subsidiary.
 */
export async function spinOffSubsidiary(organization) {
	if (!game.user.isGM) return null;
	const result = spinOff(organization.system.ratings);
	if (!result) return warn("spycraft.organization.cantSpinOff");
	const name = t("spycraft.organization.subsidiaryName", { name: organization.name });
	const confirmed = await spycraftDialog.confirm({
		window: { title: t("spycraft.organization.spinOff"), icon: ICON },
		content: `<p>${t("spycraft.organization.spinOffConfirm", { name: organization.name })}</p>`,
		rejectClose: false
	});
	if (!confirmed) return null;
	await organization.update({ "system.ratings": result.parent });
	const subsidiary = await Actor.implementation.create({
		name,
		type: "organization",
		img: organization.img,
		folder: organization.folder?.id ?? null,
		system: { ratings: result.child, parentOrganization: organization.id }
	});
	subsidiary?.sheet.render(true);
	return subsidiary;
}

/**
 * Let the GM change distributed Tools again (p396). They lock once more when
 * the Rating is next all spent.
 * @param {Actor} organization
 */
export async function unlockTools(organization) {
	if (!game.user.isGM) return;
	await organization.update({ "system.toolsLocked": false });
}

/**
 * The item a member holds for one of its organization's bonus picks (Table
 * 6.20, p395): the gear compendium's cover identity or legal immunity, at
 * the Power Rating the Image gives, named for the organization.
 * @param {Actor} organization
 * @param {{pick: string, rating: number}} grant
 * @returns {Promise<object>}
 */
async function pickItem(organization, { pick, rating }) {
	const document = await packDocumentByName("gear", PICK_ITEMS[pick]);
	const base = document ? game.items.fromCompendium(document) : {
		type: "gear",
		img: "icons/sundries/documents/document-sealed-signatures-red.webp",
		system: { category: "T", description: `<p>${t(`spycraft.organization.pickDescriptions.${pick}`)}</p>`, source: sourceFor(395) }
	};
	return foundry.utils.mergeObject(base, {
		name: t(`spycraft.organization.pickNames.${pick}`, { name: organization.name }),
		system: { powerRating: String(rating), pick: { source: "", category: "" } },
		flags: { [SYSTEM_ID]: { [PICK_FLAG]: { organization: organization.id, pick, rating } } }
	}, { inplace: false });
}

/**
 * Give a member the bonus picks its organization's Image affords it, change
 * them when the Image does, and take them away when it leaves (p394). Picks
 * the member bought itself are never touched.
 * @param {Actor} actor An agent or NPC this user owns.
 */
export async function syncMemberPicks(actor) {
	if (!["agent", "npc"].includes(actor?.type) || !actor.isOwner) return;
	const organization = organizationOf(actor);
	const held = actor.items.filter((item) => item.flags?.[SYSTEM_ID]?.[PICK_FLAG])
		.map((item) => ({ id: item.id, ...item.flags[SYSTEM_ID][PICK_FLAG] }));
	const picks = organization?.system.memberPicks(actor.system.organization.leader) ?? null;
	const changes = pickChanges(held, organization?.id ?? null, picks);
	if (changes.remove.length) await actor.deleteEmbeddedDocuments("Item", changes.remove);
	if (changes.update.length) {
		await actor.updateEmbeddedDocuments("Item", changes.update.map(({ id, rating }) => ({
			_id: id,
			system: { powerRating: String(rating) },
			flags: { [SYSTEM_ID]: { [PICK_FLAG]: { rating } } }
		})));
	}
	if (changes.create.length) await actor.createEmbeddedDocuments("Item", await Promise.all(changes.create.map((grant) => pickItem(organization, grant))));
}

/**
 * A member joining, leaving or becoming a leader: its bonus picks follow,
 * and goal dice from an organization it has left are gone (p391, p396).
 * @param {Actor} actor
 * @param {object} change
 */
async function memberChanged(actor, change) {
	if (foundry.utils.hasProperty(change, "system.organization.id") && actor.system.organization.goalDice.length) {
		await actor.update({ "system.organization.goalDice": [] });
	}
	if (foundry.utils.hasProperty(change, "system.organization.id") || foundry.utils.hasProperty(change, "system.organization.leader")) {
		await syncMemberPicks(actor);
	}
}

/**
 * Keep members in step with their organization: once the world's actors
 * are all loaded, and whenever an organization changes or goes. Also adds
 * the Economy check card's button.
 */
export function registerOrganizations() {
	registerCardAction("economy", { icon: ICON, label: () => t("spycraft.organization.applyEconomy"), run: applyEconomy });
	// Canvass Area and Research checks aimed at an organization read its Image (Table 6.20, p394).
	registerCheckDialogPart(IMAGE_TARGET);
	for (const check of Object.keys(IMAGE_CHECKS)) registerCheckSituation(`investigation.${check}`, imageSituation, { everyRoll: true });
	Hooks.once("ready", () => {
		// Only a Faction agent works anything out from its organization: the Tools.
		for (const actor of game.actors.filter((entry) => entry.type === "agent" && entry.system.allegiance === "faction" && entry.system.organization.id)) {
			actor.reset();
		}
		// Members from before bonus picks were items, or whose organization changed while this GM was away.
		if (isActiveGm()) {
			for (const actor of game.actors.filter((entry) => ["agent", "npc"].includes(entry.type))) syncMemberPicks(actor);
		}
	});
	Hooks.on("updateActor", (actor, change, _options, userId) => {
		if (actor.type === "organization") {
			refreshMembers(actor, change);
			if (foundry.utils.hasProperty(change, "system.image") && isActiveGm()) for (const member of membersOf(actor)) syncMemberPicks(member);
		} else if (foundry.utils.hasProperty(change, "system.organization")) {
			// A character joining or leaving changes the member lists; this redraws only open sheets.
			for (const organization of game.actors.filter((entry) => entry.type === "organization")) organization.render();
			if (userId === game.user.id) memberChanged(actor, change);
		}
	});
	Hooks.on("deleteActor", (actor) => {
		if (actor.type !== "organization") return;
		refreshMembers(actor);
		if (isActiveGm()) for (const member of membersOf(actor)) syncMemberPicks(member);
	});
	// The Agency grows with game time (p397; M143).
	onClockTick(offerGrowth);
	registerNoteAction({
		flag: GROWTH_FLAG, query: GROWTH_QUERY, owner: (state) => state.organization, offered: () => game.user.isGM,
		button: { action: "raise", icon: "fa-solid fa-arrow-trend-up", label: () => t("spycraft.organization.growth.raise") },
		run: raiseFromCard
	});
}

/* -------------------------------------------- */
/*  The Agency's growth (p397; M143)             */
/* -------------------------------------------- */

/** The flag on the GC's growth card: `{organization, used}`, the organization's UUID and whether a Rating was raised. */
const GROWTH_FLAG = "organizationGrowth";

/** The query that marks a growth card used, on the active GM's client. */
const GROWTH_QUERY = `${SYSTEM_ID}.organizationGrown`;

/**
 * The ids of the organizations a player's agent belongs to, the Agency the book means (p397).
 * @returns {Set<string>}
 */
const playerOrganizationIds = () => new Set(game.actors
	.filter((actor) => actor.type === "agent" && actor.hasPlayerOwner)
	.map((actor) => actor.system?.organization?.id)
	.filter(Boolean));

/**
 * Each clock tick, on the active GC's client (p397; M143): an organization with player members starts counting the
 * first time the clock moves, and once three months have passed the GC gets a card to raise one of its Ratings by 1.
 * The count starts again from the card, raised or not.
 */
export async function offerGrowth() {
	const now = game.time.worldTime;
	const agencies = playerOrganizationIds();
	for (const organization of game.actors.filter((actor) => actor.type === "organization" && agencies.has(actor.id))) {
		const grownAt = organization.system.grownAt;
		// A count not yet started (or ahead of a clock set back) starts now; a due one starts again from the card.
		const fresh = !Number.isFinite(grownAt) || grownAt > now;
		const due = !fresh && growthDue(grownAt, now);
		if (!fresh && !due) continue;
		await organization.update({ "system.grownAt": now });
		if (due) await postNote(null, t("spycraft.organization.growth.due", { name: organization.name }), { mode: "gm", flags: { [GROWTH_FLAG]: { organization: organization.uuid } } });
	}
}

/**
 * Raise one of an organization's Ratings by 1 as it grows (p397): the GC picks which.
 * @param {Actor} organization
 * @returns {Promise<string|null>} The Rating raised.
 */
async function growOrganization(organization) {
	if (!game.user.isGM || organization?.type !== "organization") return null;
	const label = (key) => t(`spycraft.organization.ratings.${key}`);
	const ratings = organization.system.ratings;
	const open = growableRatings(ratings);
	if (!open.length) return warn("spycraft.organization.growth.full", { name: organization.name }) || null;
	const key = await chooseOption({
		title: t("spycraft.organization.growth.title", { name: organization.name }),
		label: t("spycraft.organization.growth.label"),
		options: open.map((value) => ({ value, label: `${label(value)} (${ratings[value]})` })),
		ok: t("spycraft.organization.growth.raise")
	});
	const next = key ? raiseRating(ratings, key) : null;
	if (!next) return null;
	await organization.update({ "system.ratings": next, "system.grownAt": game.time.worldTime });
	await postNote(null, t("spycraft.organization.growth.raised", { name: organization.name, rating: label(key), value: next[key] }), { mode: "gm" });
	return key;
}

/**
 * The growth card's button's work, for the GC until a Rating is raised.
 * @param {ChatMessage} _message
 * @param {object} state
 * @returns {Promise<string|null>} The Rating raised.
 */
function raiseFromCard(_message, state) {
	const organization = fromUuidSync(state.organization);
	return organization ? growOrganization(organization) : warn("spycraft.organization.gone");
}
