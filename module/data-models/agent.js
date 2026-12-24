import { epochs, runningCombats } from "../actions/feat-rules.js";
import { secretWeaponWarnings } from "../rules/gear-feats.js";
import { WEAPON_CATEGORIES } from "../rules/weapons.js";
import { attackKind } from "../rules/combat.js";
import { REGIONS, homeRegionOf, homelandWarning } from "../rules/talk.js";
import { lentInForce } from "../rules/lent-feats.js";
import { LENT_TRAINING_FLAG, lentTrainingInForce } from "../rules/team-marks.js";
import { SYSTEM_ID } from "../system-id.js";
import { sameOption } from "../rules/prerequisites.js";
import { DART_POISON_FLAG, dartPoisonUpgrades } from "../rules/covert-gear.js";
import { isShield } from "../rules/shields.js";
import { shieldDrLostNow } from "../actions/shield-bash.js";
import { activeCampaign, missionGearRules } from "../actions/campaign.js";
import { campaignBans } from "../actions/campaign-bans.js";
import { organizationById } from "../actions/membership.js";
import { AGENT_DETAILS, ATTRIBUTES, CALIBERS, CATEGORY_LETTERS, CONTACT_GRADES, GEAR_TYPES, ORIGIN_TYPES, PROFICIENCIES, SKILLS } from "../config.js";
import { deriveAgent } from "../rules/agent.js";
import { actionDiceHeld, tallySpentDice } from "../rules/action-dice.js";
import { capDice, diceIn, fitFleeting, spendFleeting } from "../rules/bonus-dice.js";
import { IN_CHARACTER_FLAG, focusesInPlay, interestsInPlay, personaInForce } from "../rules/identities.js";
import { SIZE_ORDER } from "../rules/gear-codes.js";
import { spreadRanks } from "../rules/skills.js";
import { contactAllowance, contactsOwed, originContactsHeld } from "../rules/contacts.js";
import { ageYears } from "../rules/creation.js";
import { ledgerEntry } from "../rules/subplots.js";
import { CROSSROADS_ORDER, standing, standingKey } from "../rules/mission.js";
import { SETTINGS, getSetting, safeSetting } from "../settings.js";
import { HOME_SLOTS, STARTING_NET_WORTH, STARTING_REPUTATION, WEALTH_STATS, WEALTH_STAT_MAX, WEALTH_STAT_MIN, startingNetWorth } from "../rules/wealth.js";
import {
	HEALTH_TRACKS, attributeDamageField, countField, exposureField, featStateFields, featUsesField, healthUpdate, htmlField, injuriesField, signedField, textField
} from "./fields.js";
import { membershipField } from "./organization.js";
import { natureField, personalShiftsField } from "./campaign-fields.js";
import { gearEntryOf } from "../rules/gear-rules.js";
import { historicalCaliber } from "../rules/campaign-qualities.js";
import { reviewCaliber } from "../rules/events.js";
import { missionLedger } from "../rules/cash.js";
import { LIMITED_SOURCES, caliberRecord, copiedFromIds, refittedGear, underwaterWeightOf } from "../rules/gear.js";
import { characterInputs } from "./character-inputs.js";
import { prepareOwnedGear } from "./gear.js";
import { TAKEN_AT_FLAG, partnerKind, lieutenantLevel, lieutenantTiesWarnings } from "../rules/partners.js";
import { fieldWarnings } from "../rules/expertise.js";
import { PIN_KINDS } from "../rules/pins.js";
import { chosenLabel } from "../sheets/ability-pick-labels.js";
import { featChosenLabel } from "../sheets/feat-pick-options.js";

const fields = foundry.data.fields;

/** A set of free-text entries, edited with Foundry's `<string-tags>` element. */
function tagsField() {
	return new fields.SetField(new fields.StringField({ required: true, blank: false }));
}

/**
 * Fortes (p100): each belongs to a focus the agent has and names the part of
 * it studied, such as one country of a Cultures region. The record sheet
 * ticks a Forte box beside the focus; the detail says which part.
 */
function fortesField() {
	return new fields.ArrayField(new fields.SchemaField({ focus: textField(), detail: textField() }));
}

/** One of the three Wealth statistics (p217). */
function wealthStatField() {
	return countField({ initial: WEALTH_STAT_MIN, max: WEALTH_STAT_MAX });
}

/** A count for each gear category letter. */
function perCategoryField() {
	return new fields.SchemaField(Object.fromEntries(CATEGORY_LETTERS.map((letter) => [letter, countField()])));
}

/**
 * The mission's Caliber, a world setting the GC sets on the action dice
 * panel. Actors can be prepared before settings are ready, so fall back to I.
 * @returns {number}
 */
function missionCaliber() {
	try {
		return getSetting(SETTINGS.missionCaliber) ?? 1;
	} catch {
		return 1;
	}
}

/**
 * The highest Caliber the mission has reached, at least the current one: gear picked before it fell stays (p223).
 * @param {number} current
 * @returns {number}
 */
function peakCaliber(current) {
	try {
		return Math.max(current, caliberRecord(getSetting(SETTINGS.caliberChanges), epochs().mission).peak);
	} catch {
		return current;
	}
}

/**
 * When the mission's Caliber last fell (server time, ms), 0 for never: gear picked since reaches only the Caliber
 * now (p223).
 * @returns {number}
 */
function caliberFellAt() {
	try {
		return caliberRecord(getSetting(SETTINGS.caliberChanges), epochs().mission).fellAt;
	} catch {
		return 0;
	}
}

/**
 * A player character. Only what is entered by hand is stored: bought
 * attributes, a record of each Career Level, skill ranks and focuses, the
 * Wealth split and so on. Everything the book derives from those (p61–62) is
 * worked out by `deriveAgent` in module/rules/agent.js, from the class,
 * Talent and Specialty items the agent owns.
 */
export class AgentModel extends foundry.abstract.TypeDataModel {
	static defineSchema() {
		return {
			attributes: new fields.SchemaField(Object.fromEntries(ATTRIBUTES.map((key) => [
				key,
				new fields.SchemaField({
					// The score bought at creation, before the Talent (Table 1.1, p17).
					base: countField({ initial: 8 }),
					// Everything else that isn't a Talent or a Career Level increase.
					bonus: signedField()
				})
			]))),
			// One entry per Career Level, in the order they were gained (p66).
			advancement: new fields.ArrayField(new fields.SchemaField({
				class: textField(),
				// The vitality die's roll; Career Level 1 takes the maximum instead (p61).
				vitality: countField(),
				// The attribute raised at Career Levels 4, 8, 12, 16 and 20 (Table 1.3, p29).
				attribute: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...ATTRIBUTES] })
			})),
			xp: countField(),
			// The dice left and spent this session, and how many the GC has awarded this serial (25 XP each, p65).
			// The session's starting count and die type are derived.
			actionDice: new fields.SchemaField({
				value: countField(),
				spent: countField(),
				awarded: countField(),
				// The dice Improved Fortune gave this session, which class abilities count as starting action dice (p43; M94).
				fortune: countField(),
				// How many of the pool's dice go at a fight's or a scene's end, and dice of other sizes held apart
				// (module/rules/bonus-dice.js; Hot-Blooded, Adrenaline Junkie, Bait and Switch, p70, p73, p83).
				fleeting: new fields.ArrayField(new fields.SchemaField({
					count: countField(),
					lasts: new fields.StringField({ required: true, initial: "scene", choices: ["combat", "scene"] }),
					source: textField(),
					// The vehicle they're tied to, by uuid: they're lost on leaving it (Crew Dog, p193; F-090).
					vehicle: textField()
				})),
				extra: new fields.ArrayField(new fields.SchemaField({
					id: textField(),
					die: countField({ initial: 4 }),
					count: countField(),
					lasts: new fields.StringField({ required: true, initial: "session", choices: ["combat", "scene", "session"] }),
					source: textField(),
					// The favored item they're for, by name, if they may be spent only on its rolls (Favored Gear, p199; M92).
					item: textField(),
					// And by id, so another item of its name gets none (F-153).
					itemId: textField(),
					// The vehicle they're tied to, by uuid: they're lost on leaving it (Crew Dog, p193; F-090).
					vehicle: textField()
				}))
			}),
			// Vitality and wound maximums are derived, so the damage taken is stored and
			// the current value follows the maximum as it changes. `healthUpdate` turns
			// a new current value into damage; CONFIG.Actor.trackableAttributes offers
			// both as token bars.
			// Temporary vitality (Blood of Heroes, p84; M94), which a hit's vitality damage takes first and the combat's end clears.
			vitality: new fields.SchemaField({ damage: countField(), temp: countField() }),
			wounds: new fields.SchemaField({ damage: countField() }),
			// Stress and subdual damage build up against Wis and Con and wear off outside combat (p341).
			stress: countField(),
			subdual: countField(),
			// Critical injuries still healing (Table 5.5, p334): missions left (0 heals at the scene's end),
			// and the attribute an internal rupture or brain damage lowered.
			injuries: injuriesField(),
			// Attribute damage (p19), and the cold and heat still being endured, which deal it (p336, p339).
			attributeDamage: attributeDamageField(),
			exposure: exposureField(),
			skills: new fields.SchemaField(Object.fromEntries(Object.entries(SKILLS).map(([key, { focus }]) => [
				key,
				new fields.SchemaField({
					// Ranks bought at each Career Level, Level 1 first: that level's class prices them (p66).
					// The total, `ranks`, is derived.
					bought: new fields.ArrayField(countField()),
					misc: signedField(),
					...(focus ? { focuses: tagsField(), fortes: fortesField() } : {})
				})
			]))),
			proficiencies: new fields.SetField(new fields.StringField({ choices: PROFICIENCIES })),
			proficiencyFortes: new fields.SetField(new fields.StringField({ choices: PROFICIENCIES })),
			interests: tagsField(),
			// Interests given up in play: each slot is lost for good, though the Interest may be taken again in a new one
			// (p55; M139, module/actions/interests.js giveUpInterest).
			interestsGivenUp: countField(),
			// The languages known for good, under the optional Linguistics rule: Int bonus + 1 to start (p126).
			languages: tagsField(),
			// Interest bonuses taken this session, up to the starting action dice (p55); a new session clears it.
			interestUses: countField(),
			// Feats' and class abilities' uses this round, scene, session… (module/rules/feat-uses.js).
			featUses: featUsesField(),
			...featStateFields(),
			// The description step (p14, p62–63): all free text, since none of it feeds a rule.
			details: new fields.SchemaField(Object.fromEntries(AGENT_DETAILS.map((key) => [key, textField()]))),
			// Subplots (p55–61) from before they were items (module/data-models/dossier.js). The GM's client moves
			// them to items when the world loads (module/actions/dossier.js); until then they still count.
			subplots: new fields.ArrayField(new fields.SchemaField({
				name: textField(),
				completed: new fields.BooleanField({ initial: false }),
				// Its completion XP has been paid, so the mission ledger doesn't count it again (p55).
				awarded: new fields.BooleanField({ initial: false })
			})),
			// The highest Crossroads Title earned (Table 1.16, p56): more XP each mission and dice each session.
			crossroads: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...CROSSROADS_ORDER] }),
			// Consecutive missions spent targeted for liquidation (p442).
			liquidationMissions: countField(),
			// Career Levels drained (p342–343): the latest are forfeit until a mission's end recovers them.
			drained: countField(),
			// Medium unless the GC says otherwise: Size scales carrying capacity and changes Defense and attacks (p219, p351).
			size: new fields.StringField({ required: true, initial: "M", choices: SIZE_ORDER }),
			// The Career Level when the last mission paid out; 1 level may follow before the next, 2 under
			// fast growth (p29, p409). Null before the first mission.
			missionLevel: new fields.NumberField({ required: true, nullable: true, integer: true, min: 0, initial: null }),
			// Campaign qualities' records (p408–410): black and white's nature; modular's feats bought (positive) or
			// feat choices given up (negative) at creation; feats bought under feat purchase; this mission's
			// cakewalk checks, as "skill.check" keys.
			nature: natureField(),
			modularFeats: signedField(),
			purchasedFeats: countField(),
			cakewalkChecks: new fields.SetField(new fields.StringField({ required: true, blank: false })),
			// Shifts toward others that a player character has instead of a disposition, until the scene ends (p460).
			personalShifts: personalShiftsField(),
			// Contacts (p459–461) from before they were items: who they are, and what they offer at each grade
			// reached. Moved to contact items like the Subplots above.
			contacts: new fields.ArrayField(new fields.SchemaField({
				name: textField(),
				...Object.fromEntries(CONTACT_GRADES.map((grade) => [grade, textField()]))
			})),
			// Faction characters track Reputation, Freelancers Net Worth (p14, p62).
			allegiance: new fields.StringField({ required: true, initial: "faction", choices: ["faction", "freelance"] }),
			// The agent's homeland, a Cultures region (p100, p125; M126): blank until chosen.
			homeRegion: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...REGIONS] }),
			faction: textField(),
			// The organization the agent belongs to (p391), whose Tools limit a Faction agent's gear (p221).
			organization: membershipField(),
			reputation: signedField(STARTING_REPUTATION),
			netWorth: signedField(STARTING_NET_WORTH),
			wealth: new fields.SchemaField({
				lifestyle: wealthStatField(),
				possessions: wealthStatField(),
				spendingCash: wealthStatField(),
				// Wealth points given up (p217, p222–223): liquidated, lost selling the home, vehicle, Possessions or
				// Common Items, or lost moving Wealth. They stay lost until earned again with levels.
				liquidated: countField(),
				// Dressed according to the Lifestyle, as the player says (Bloodstain Resistant, p203; F-091).
				dressed: new fields.BooleanField({ initial: true }),
				// The points origins and feats add to each statistic that were liquidated in the field (p222; F-059). They
				// stay lost, like the bought ones.
				grantedSold: new fields.SchemaField(Object.fromEntries(WEALTH_STATS.map((key) => [key, countField()]))),
				// At Lifestyle 5 or 10: the lower Lifestyles whose homes are kept in place of its own, 0 for none (Table 4.1 *,
				// p218; M120).
				homes: new fields.SchemaField(Object.fromEntries(HOME_SLOTS.map((slot) => [slot, countField({ max: WEALTH_STAT_MAX })]))),
				// Possessions and personal Common Items sold this mission: every 3rd and 5th costs a point (p222–223).
				sales: new fields.SchemaField({
					mission: new fields.StringField({ required: true, blank: true, initial: "" }),
					possessions: countField(),
					commonItems: countField()
				})
			}),
			// Money in and out on top of the mission's Spending Cash (p219–222): purchases, bribes, winnings, assets
			// liquidated. Only the mission's own entries count (module/rules/cash.js); a new mission starts afresh.
			cashLedger: new fields.ArrayField(new fields.SchemaField({
				mission: new fields.StringField({ required: true, blank: false }),
				amount: new fields.NumberField({ required: true, integer: true, initial: 0 }),
				reason: textField()
			})),
			// What the player records about gear in the Intel Phase (p219–221); the items
			// themselves are owned Items, each noting the pick it came from.
			gear: new fields.SchemaField({
				reserve: new fields.SchemaField({
					// Reserve picks held back, per category, and Reserve Common Items.
					picks: perCategoryField(),
					items: countField(),
					// Extra ones from Caliber rises, which the Wisdom limit doesn't count (p223).
					bonusPicks: countField(),
					bonusItems: countField()
				}),
				// Mission gear and Common Items sold this mission, and the Reputation or Net Worth each costs at its
				// end (p224).
				sold: new fields.ArrayField(new fields.SchemaField({
					name: textField(),
					reputation: countField(),
					netWorth: countField()
				})),
				// The category this agent gave to the team pick, if any (p221).
				teamPick: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...CATEGORY_LETTERS] }),
				// Picks traded for upgrades at 2 × Caliber each (p214).
				upgradeTrades: perCategoryField(),
				// Common Items by name: personal ones (Wisdom score at creation) and this mission's.
				commonItems: tagsField(),
				missionItems: tagsField(),
				// Common Items the mission bundle handed this agent to carry for the team (p431), which don't count against
				// their own; the GC issues them (module/actions/intel-phase.js), and the mission's end takes them back. A list,
				// not a set: each is paid for, so two of the same name are two items.
				bundleItems: new fields.ArrayField(new fields.StringField({ required: true, blank: false })),
				// The weapons in the record sheet's Primary and Secondary Weapon boxes (p501), by item id.
				// Blank, or a weapon that's gone, takes the next weapon in sheet order.
				primaryWeapon: textField(),
				secondaryWeapon: textField()
			}),
			// The agent whose personal lieutenant this is, by actor id (Personal Lieutenant, p206; M96): its level follows
			// theirs, and it has 32 attribute points, 1 action die, and no Wealth, mission gear, core abilities, contacts,
			// Interests or Subplots.
			lieutenant: textField(),
			// What the player keeps on the agent file's rail (M153, module/rules/pins.js): a skill's key, an item's id or a
			// rule button's ref, in the order pinned. The sheet drops those whose target has gone as it draws them.
			pins: new fields.ArrayField(new fields.SchemaField({
				kind: new fields.StringField({ required: true, initial: "skill", choices: PIN_KINDS }),
				ref: new fields.StringField({ required: true, blank: false })
			})),
			notes: htmlField()
		};
	}

	/** @override */
	static migrateData(source) {
		// Fortes were free text; each keeps its text as the detail, with its focus left to choose.
		for (const skill of Object.values(source.skills ?? {})) {
			if (Array.isArray(skill?.fortes)) {
				skill.fortes = skill.fortes.map((forte) => (typeof forte === "string" ? { focus: "", detail: forte } : forte));
			}
			// Ranks were one total; spread them over the Career Levels as early as the rank limit allows.
			// The Skills tab can buy them again by class once the classes are known.
			if (skill && (typeof skill.ranks === "number") && !("bought" in skill)) {
				skill.bought = spreadRanks(skill.ranks, source.advancement?.length ?? 0);
				delete skill.ranks;
			}
		}
		// The scaffold stored attribute scores as `value`.
		for (const attribute of Object.values(source.attributes ?? {})) {
			if (attribute && ("value" in attribute) && !("base" in attribute)) attribute.base = attribute.value;
		}
		// The scaffold stored health tracks as a current value and a maximum.
		for (const track of HEALTH_TRACKS) {
			const stored = source[track];
			if (stored && ("value" in stored) && !("damage" in stored)) {
				stored.damage = Math.max(0, (Number(stored.max) || 0) - (Number(stored.value) || 0));
			}
		}
		return super.migrateData(source);
	}

	/**
	 * A player character's token is linked to it, so the sheet, the token and its combatant are one
	 * character: Initiative rolled from the sheet reaches the combatant, and damage to the token the sheet. Its token sees
	 * and stands on the players' side, as core gives its own "character" type, which an agent isn't: without sight a
	 * player sees a black map on a scene with token vision, and a Hostile agent counts Hostile NPCs as its teammates
	 * (flanking). An explicit choice in the data is kept. A new agent's
	 * $100,000 starting Net Worth falls with the GC's Net Worth scale, as every Net Worth value does (p442; M125), and so
	 * does a compendium agent's (the premades, built unscaled) that still holds it; one made with its own Net Worth
	 * keeps it.
	 * @override
	 */
	async _preCreate(data, options, user) {
		if ((await super._preCreate(data, options, user)) === false) return false;
		if (data.prototypeToken?.actorLink === undefined) this.parent.updateSource({ "prototypeToken.actorLink": true });
		if (data.prototypeToken?.sight?.enabled === undefined) this.parent.updateSource({ "prototypeToken.sight.enabled": true });
		if (data.prototypeToken?.disposition === undefined) {
			this.parent.updateSource({ "prototypeToken.disposition": CONST.TOKEN_DISPOSITIONS.FRIENDLY });
		}
		const scale = Number(safeSetting(SETTINGS.netWorthScale, 1)) || 1;
		const stored = data.system?.netWorth;
		const unscaledImport = Boolean(data._stats?.compendiumSource) && Number(stored) === STARTING_NET_WORTH;
		if (scale !== 1 && (stored === undefined || unscaledImport)) this.parent.updateSource({ "system.netWorth": startingNetWorth(scale) });
	}

	/**
	 * A copied agent (duplicated, imported from a compendium or a file) keeps the gear fitted to them fitted to them:
	 * it named the original by id (p286–287, p318; M146). On the creating user's client.
	 * @override
	 */
	_onCreate(data, options, userId) {
		super._onCreate?.(data, options, userId);
		if (userId !== game.user.id) return;
		const actor = this.parent;
		const updates = refittedGear(actor.items.map((item) => ({ _id: item.id, system: { fittedTo: item.system.fittedTo } })), copiedFromIds(actor._stats), actor.id);
		if (updates.length) actor.updateEmbeddedDocuments("Item", updates).catch((error) => console.error(error));
	}

	/**
	 * A spent count set on its own, as the Classic sheet's Spent box sends it,
	 * moves dice between the pool and the tally (module/rules/action-dice.js).
	 * Spending code sets both itself (module/actions/action-dice.js).
	 * @override
	 */
	async _preUpdate(changes, options, user) {
		const dice = changes.system?.actionDice;
		if (dice && Number.isFinite(dice.spent) && !("value" in dice)) {
			const { value, spent } = this._source.actionDice;
			Object.assign(dice, tallySpentDice({ value, spent }, dice.spent));
		}
		// No more dice than the most the agent may hold, a personal lieutenant's 1 (p206; M96): gains past it are lost.
		const max = this.actionDice.max;
		if (dice && Number.isFinite(max) && ("value" in dice || "extra" in dice)) {
			const source = this._source.actionDice;
			const capped = capDice({ value: dice.value ?? source.value, extra: dice.extra ?? source.extra }, max);
			if ("value" in dice || capped.value !== source.value) dice.value = capped.value;
			if ("extra" in dice || diceIn(capped.extra) !== diceIn(source.extra)) dice.extra = capped.extra;
		}
		// The pool's fleeting dice are spent first, and a lowered pool takes them with it (module/rules/bonus-dice.js).
		if (dice && Number.isFinite(dice.value)) {
			const source = this._source.actionDice;
			const fleeting = dice.fleeting ?? source.fleeting;
			const spent = dice.fleeting ? 0 : Math.max(0, source.value - dice.value);
			const kept = fitFleeting(spendFleeting(fleeting, spent), dice.value);
			if (dice.fleeting || spent || diceIn(kept) !== diceIn(fleeting)) dice.fleeting = kept;
		}
		return super._preUpdate(changes, options, user);
	}

	/**
	 * The update that sets a health track's current value (module/data-models/fields.js).
	 * @param {"vitality"|"wounds"} track
	 * @param {number} value
	 * @returns {object}
	 */
	healthUpdate(track, value) {
		return healthUpdate(this, track, value);
	}

	/** @returns {boolean} A character: it rolls checks and suffers stress and conditions. */
	get isCharacter() {
		return true;
	}

	/** @returns {"special"} How it takes damage (module/actions/damage.js): wounds and critical injuries (p331). */
	get damageKind() {
		return "special";
	}

	/**
	 * The career level a personal lieutenant may reach (p206): half its holder's when they took the feat, and 1 more for
	 * each 2 they've gained since. NaN while the holder isn't known, as the world loads; module/actions/partners.js
	 * works the lieutenant out again once they are.
	 * @returns {number}
	 */
	lieutenantAllowed() {
		const holder = globalThis.game?.actors?.get?.(this.lieutenant);
		if (holder?.type !== "agent" || !Number.isFinite(holder.system.careerLevel)) return Number.NaN;
		const feat = holder.items.find((item) => partnerKind(item) === "lieutenant");
		return lieutenantLevel(holder.system.careerLevel, feat?.flags?.[SYSTEM_ID]?.[TAKEN_AT_FLAG]);
	}

	/** @override */
	prepareDerivedData() {
		const items = this.parent.items;
		const ofType = (type) => items.filter((item) => item.type === type);
		// A Faction agent can't have gear above their organization's Tools (p221, p396). The world's
		// actors may not all be loaded yet; they're worked out again once they are.
		this.toolLimits = this.allegiance === "faction" ? (organizationById(this.organization.id)?.system.tools ?? null) : null;
		// The periods feats' marks last (module/actions/feat-rules.js).
		const now = epochs();
		// A feat lent for a combat counts while that combat runs, viewed or not (p73).
		const running = runningCombats();
		// A focus or weapon proficiency a Pointman shared for the session (Lead, p42; M107).
		const lent = lentTrainingInForce(this.parent.flags?.[SYSTEM_ID]?.[LENT_TRAINING_FLAG], now.session);
		// Table 7.8's restrictions and a review's lower Caliber (p406, p439); burned, no mission gear at all (p442).
		const { restrictions, review } = missionGearRules();
		// Burned below 0, targeted for liquidation below −20 or −$1,000,000 (p442).
		const key = standingKey(this.allegiance);
		this.standing = standing(this[key], key, activeCampaign().money);
		// Burned or targeted alike: no mission gear or resources (p442).
		this.burned = this.standing !== "good";
		const caliberShift = activeCampaign().caliberShift;
		const shifted = missionCaliber() + caliberShift;
		const gearItems = items.filter((item) => GEAR_TYPES.includes(item.type));
		const origins = items.filter((item) => ORIGIN_TYPES.includes(item.type));
		const derived = deriveAgent({
			attributes: this.attributes,
			advancement: this.advancement,
			drained: this.drained,
			// What's chosen for a class ability, in words, for its rules' cards to name it by, as its row does (F-155).
			chosenLabel,
			classes: Object.fromEntries(ofType("class").map((item) => [item.id, {
				name: item.name,
				tier: item.system.tier,
				vitalityDie: item.system.vitalityDie,
				skillPoints: item.system.skillPoints,
				proficiencies: item.system.proficiencies,
				classSkills: [...item.system.classSkills],
				requirements: item.system.requirements,
				table: item.system.rows,
				coreAbility: item.system.coreAbility,
				abilities: item.system.abilities,
				picks: item.system.picks
			}])),
			// A grant that belongs to an option counts once that option is picked (Test Subject's, p27; M112).
			// Each carries its origin's type: a Specialty's "lowest" and "highest" read the scores after the Talent (p27).
			grants: origins.flatMap((item) => item.system.grants.filter((grant) => !grant.option || item.system.picks.some((entry) => entry.option === grant.option))
				.map((grant) => ({ ...grant, origin: item.type, sourceName: item.name }))),
			origins: origins.map((item) => ({
				id: item.id, name: item.name, rules: item.system.rules,
				options: item.system.options, optionCount: item.system.optionCount, picks: item.system.picks
			})),
			skills: Object.fromEntries(Object.entries(this.skills).map(([key, skill]) => [key, {
				bought: [...skill.bought],
				misc: skill.misc,
				focuses: [...(skill.focuses ?? [])],
				fortes: (skill.fortes ?? []).map((forte) => ({ focus: forte.focus, detail: forte.detail }))
			}])),
			wealth: this.wealth,
			interestsTaken: this.interests.size,
			interestsGivenUp: this.interestsGivenUp,
			// A feat lent for a session or combat that's over does nothing (module/rules/lent-feats.js).
			// A feat with no option of its own takes the one its "(same)" prerequisite's feat chose (Master's Art, p189; F-180).
			feats: followSameOptions(ofType("feat").filter((item) => lentInForce(item.flags?.[SYSTEM_ID]?.lent, now, running)).map(featEntry)),
			proficiencies: [...this.proficiencies],
			// Shared training counts for the gear's rules, never against the allowances (Lead, p42).
			lentProficiencies: lent.proficiencies,
			proficiencyFortes: [...this.proficiencyFortes],
			xp: this.xp,
			allegiance: this.allegiance,
			inventory: gearItems.map(inventoryEntry),
			// Gear in use brings its rules, as feats do (module/rules/gear-rules.js).
			gearItems: gearItems.map(gearEntryOf),
			// Skill training's ranks, from the first such resource; only one counts (p284).
			training: skillTrainingOf(gearItems),
			gear: {
				reserve: this.gear.reserve,
				teamPick: this.gear.teamPick,
				upgradeTrades: this.gear.upgradeTrades,
				commonItems: this.gear.commonItems.size,
				missionItems: this.gear.missionItems.size
			},
			// Big budget and shoe string budget move every pick's Caliber (p408, p410), and a review lowers it (p406).
			missionCaliber: reviewCaliber(Math.clamp(shifted, Math.min(...CALIBERS), Math.max(...CALIBERS)), review.dice),
			// Past Caliber V a pick brings an extra Caliber I item; below Caliber I it's lost (p408, p410).
			pickCaliber: reviewCaliber(shifted, review.dice),
			peakCaliber: reviewCaliber(Math.clamp(peakCaliber(missionCaliber()) + caliberShift, Math.min(...CALIBERS), Math.max(...CALIBERS)), review.dice),
			caliberFellAt: caliberFellAt(),
			restrictions,
			// The optional Long-Term Gear rule, which holds for Freelance agents (p224), and the Net Worth it reads.
			longTermGear: safeSetting(SETTINGS.longTermGear, false),
			netWorth: this.netWorth,
			burned: this.burned,
			modularFeats: this.modularFeats,
			purchasedFeats: this.purchasedFeats,
			missionLevel: this.missionLevel,
			cakewalkChecks: this.cakewalkChecks.size,
			...characterInputs(this, now, items),
			// Every action die the agent holds: the pool, those held apart and the goal dice its organization granted (The
			// Dice are Hot, p191, p391; F-137).
			actionDiceHeld: actionDiceHeld({ pool: this.actionDice.value, apart: diceIn(this.actionDice.extra), goalDice: this.organization?.id ? this.organization.goalDice : [] }),
			fortuneDice: this.actionDice.fortune,
			campaign: activeCampaign(),
			bans: campaignBans(),
			crossroads: this.crossroads,
			toolLimits: this.toolLimits,
			size: this.size,
			// Table 1.17 reads the age typed on the sheet, when it holds a number (p62–63).
			age: ageYears(this.details.age),
			lieutenant: this.lieutenant ? { level: this.lieutenantAllowed() } : null
		});

		const { attributes, skills, wealth, actionDice, vitality, wounds, ...rest } = derived;
		for (const key of ATTRIBUTES) Object.assign(this.attributes[key], attributes[key]);
		for (const key of Object.keys(SKILLS)) Object.assign(this.skills[key], skills[key]);
		Object.assign(this.wealth, wealth);
		// Cash on hand this mission: its Spending Cash and the ledger's entries written this mission (p219–222).
		const cash = missionLedger(this.wealth.cash ?? 0, this.cashLedger, now.mission);
		this.cashOnHand = cash.onHand;
		this.cashEntries = cash.entries;
		Object.assign(this.actionDice, actionDice);
		Object.assign(this.vitality, vitality, { value: vitality.max - this.vitality.damage });
		Object.assign(this.wounds, wounds, { value: wounds.max - this.wounds.damage });
		Object.assign(this, rest);
		// Every Common Item carried: the agent's own, this mission's, and those handed out from the bundle (p431).
		this.gear.carriedCommonItems = [...this.gear.commonItems, ...this.gear.missionItems, ...this.gear.bundleItems];
		// The weapon proficiencies and fortes the origin names are held beside those picked (p20; M112). The sheet's boxes
		// write only the picked ones, from the source.
		const source = this.parent._source.system;
		this.proficiencies = new Set([...(source.proficiencies ?? []), ...this.proficiencyGrants.held]);
		this.proficiencyFortes = new Set([...(source.proficiencyFortes ?? []), ...this.proficiencyGrants.fortes]);
		// NPC qualities the agent has as an NPC does (Test Subject's, p27; M112), for the play code that reads an NPC's.
		this.traits = [...(this.featEffects?.npcQualities ?? [])];
		// The gear's numbers as the agent uses it, with their feats' and abilities' effects (Electronic Warrior, Trap
		// Master, Mother Hen, p199–200).
		prepareOwnedGear(gearItems, this.featEffects);
		// The alternate identity the agent is in: its Profession focus and Interests count while they are (Flawless
		// Identity, p211; M86). The sheet still edits only the agent's own.
		const worn = items.get(this.parent.flags?.[SYSTEM_ID]?.[IN_CHARACTER_FLAG] ?? "");
		this.persona = personaInForce(worn ? { id: worn.id, name: worn.name, flags: worn.flags?.[SYSTEM_ID] } : null);
		// What checks read: the Interests and each focus skill's focuses in play, the identity's with the agent's own.
		this.interestsInPlay = interestsInPlay(this);
		// The shared training (Lead, p42; M107): held beside the agent's own, never counted against their allowances.
		this.lentProficiencies = lent.proficiencies.filter((key) => !this.proficiencies.has(key));
		for (const [key, skill] of Object.entries(this.skills)) {
			if (skill.focuses) skill.focusesInPlay = [...new Set([...focusesInPlay(this, key), ...(lent.focuses[key] ?? [])])];
		}
		this.#prepareDossier(ofType);
	}

	/**
	 * Subplots, contacts and Interests (p55, p146, p460): what the mission
	 * ledger counts, Networking's contacts against those spent, and the
	 * session's Interest bonuses.
	 * @param {(type: string) => Item[]} ofType
	 */
	#prepareDossier(ofType) {
		const subplots = ofType("subplot");
		// Rows from before Subplots were items count until they're moved.
		this.subplotEntries = [...subplots.map((item) => item.system.ledger), ...this.subplots.map(ledgerEntry)];
		// One an Amnesia hides takes no slot until it's revealed (p56; M139, Q4).
		this.subplotsOpen = subplots.filter((item) => item.system.open && !item.system.hidden).length + this.subplots.filter((row) => row.name && !row.completed).length;
		this.subplotsCompleted = subplots.filter((item) => item.system.completed && !item.system.failed).length
			+ this.subplots.filter((row) => row.completed).length;
		// Trouble Magnet: always at least 1 Subplot in play (p193).
		if (this.featEffects?.subplotRequired && this.careerLevel >= 1 && !this.subplotsOpen) this.warnings.push({ key: "spycraft.warnings.subplotRequired", data: {} });
		// Field of Expertise's key skill: 6 ranks, its focus for a focus skill, and a related Profession focus (p86; M98).
		this.warnings.push(...fieldWarnings(this.featEffects?.expertField ?? [], this.skills));
		// The homeland (p100, p125; M126): the region a listener's Communication check reads (module/actions/talk.js), and
		// a Cultures focus the agent must hold.
		this.region = homeRegionOf(this.homeRegion, this.skills?.cultures?.focuses);
		const homeland = homelandWarning(this.homeRegion, this.skills?.cultures?.focuses, this.careerLevel);
		if (homeland) this.warnings.push(homeland);
		// Secret Weapon's gear feats are for one melee or hurled weapon type (p80; M126).
		if (this.featEffects?.secretWeapon) {
			const feats = ofType("feat").map((item) => ({ name: item.name, pick: item.system.pick }));
			const weapons = ofType("weapon").map((item) => ({ name: item.name, kind: attackKind(item.system.category) }));
			this.warnings.push(...secretWeaponWarnings(feats, weapons));
		}
		const contacts = ofType("contact");
		const contactSources = contacts.map(({ system }) => ({ source: system.gainedFrom, base: system.base, improvements: system.improvements }));
		this.contactAllowance = contactAllowance({
			careerLevel: this.careerLevel,
			networkingRanks: this.skills.networking.ranks,
			contacts: contactSources
		});
		if (this.contactAllowance.over) this.warnings.push({ key: "spycraft.warnings.contactsOver", data: this.contactAllowance });
		// The origin's own contacts, merged or not (p20).
		// A personal lieutenant has no contacts and no Subplots (p206).
		if (this.lieutenant) this.warnings.push(...lieutenantTiesWarnings({ contacts: contacts.length, subplots: this.subplotsOpen }));
		this.originContacts = {
			granted: this.lieutenant ? 0 : this.origin.contacts,
			held: originContactsHeld(contactSources)
		};
		if (this.originContacts.held > this.originContacts.granted) {
			this.warnings.push({ key: "spycraft.warnings.originContactsOver", data: this.originContacts });
		}
		// A Contacts feat's contact not added yet (p203–207): its button on the feat adds it.
		const owed = contactsOwed(this.rules ?? [], contacts.map((item) => ({ grantedBy: item.flags?.[SYSTEM_ID]?.grantedBy })));
		if (owed.length) this.warnings.push({ key: "spycraft.warnings.featContactMissing", data: { names: [...new Set(owed.map((rule) => rule.name))].join(", ") } });
		for (const item of contacts) {
			const { tooMany, tooHigh } = item.system.peopleWarnings;
			if (tooMany || tooHigh) this.warnings.push({ key: "spycraft.warnings.contactPeople", data: { name: item.name } });
		}
		// No more Interest bonuses a session than the starting action dice (p55).
		this.interestLimit = this.actionDice.count ?? 0;
	}
}

/**
 * An agent's Skill training resource (p284): the ranks they put in each skill and its Power Rating, from the first one
 * they hold, and how many they hold, since only one counts at a time.
 * @param {Item[]} gearItems The agent's gear.
 * @returns {{allocation: Record<string, number>, power: number, count: number}|null}
 */
function skillTrainingOf(gearItems) {
	const held = gearItems.filter((item) => item.system.resourceKind === "skillTraining" && item.system.condition === "intact");
	if (!held.length) return null;
	const [first] = held;
	const allocation = {};
	for (const { skill, ranks } of first.system.trainingRanks ?? []) if (skill) allocation[skill] = (allocation[skill] ?? 0) + ranks;
	return { allocation, power: first.system.powerValue ?? 0, count: held.length };
}

/**
 * A feat item as the agent's rules read it (module/rules/agent.js, featRefusal among them).
 * @param {Item} item
 * @returns {object}
 */
/**
 * The feats as deriveAgent reads them, each with no option of its own given the one its "(same)" prerequisite's feat
 * chose (sameOption): it's then no longer waiting on a choice.
 * @param {object[]} entries featEntry's.
 * @returns {object[]}
 */
function followSameOptions(entries) {
	return entries.map((entry) => {
		const choice = entry.choice ? "" : sameOption(entry, entries);
		return choice ? { ...entry, choice, unchosen: entry.pickOpen } : entry;
	});
}

export function featEntry(item) {
	const system = item.system;
	return {
		id: item.id,
		name: item.name,
		tree: system.tree,
		requirements: system.requirements,
		waived: system.waived,
		held: system.held,
		choiceTree: system.choiceTree ?? "",
		grants: system.grants,
		rules: system.rules,
		choice: system.choice,
		pick: system.pick,
		pickItem: system.pickItem ?? "",
		// Its option and pick in words, which its rules' cards name it by, as its row does (F-155).
		chosen: featChosenLabel(item),
		unchosen: system.unchosen,
		repeatable: system.repeatable,
		maxTimes: system.maxTimes ?? null,
		repeatsDiffer: system.repeatsDiffer,
		// Whether the feat's own pick (a proficiency, a skill) is still open, apart from its option.
		pickOpen: Boolean(system.pickKind) && !system.pick,
		// When it was taken: a drain forfeits the latest first (p342).
		created: item._stats?.createdTime ?? 0,
		// The Career Level it was taken at, 0 as the agent was made; null from before it was kept (F-134, F-196).
		takenAt: Number.isFinite(item.flags?.[SYSTEM_ID]?.[TAKEN_AT_FLAG]) ? item.flags[SYSTEM_ID][TAKEN_AT_FLAG] : null
	};
}

/**
 * An owned gear item as deriveLoadout reads it (module/rules/gear.js).
 * @param {Item} item
 * @returns {import("../rules/gear.js").OwnedGear}
 */
export function inventoryEntry(item) {
	const system = item.system;
	const vehicleWeapon = (item.type === "weapon") && (system.category === "vehicle");
	return {
		id: item.id,
		name: item.name,
		type: item.type,
		shoddy: system.shoddy ?? 0,
		// Under historical, an item from after the season's year is a gadget 1 Caliber higher (p409), unless an Ahead of its
		// Time Mechanism in its Housing reaches its year as a miniature gear pick (p281; M122).
		caliber: historicalCaliber(activeCampaign(), system.caliber, Number.parseInt(system.year, 10), system.miniature?.aheadYears ?? 0),
		category: system.pickCategory,
		// A weapon's proficiency, which Big Stick's pick a Caliber higher is held to (p51; F-288).
		proficiency: item.type === "weapon" ? WEAPON_CATEGORIES[system.category]?.proficiency ?? "" : "",
		// What it works as, for the feats' Possessions of one kind (module/rules/requested-gear.js, p210–211).
		gearKind: system.itemKind ?? "",
		source: system.pick.source,
		// Its street value in dollars, which Long-Term Gear counts against Net Worth (p224).
		price: system.price ?? 0,
		mode: system.pick.mode ?? "",
		// Gear picked after the Caliber fell reaches only the lower Caliber (p223).
		pickedAt: item._stats?.createdTime ?? 0,
		// A miniature gear pick in a gadget weighs half (p281).
		weight: system.carriedWeight,
		quantity: system.quantity,
		// A favored item set aside for the mission is out of reach: neither carried nor worn, and no kit (p199; M92).
		carried: system.carried && !system.setAside,
		upgrades: system.upgrades ?? 0,
		// The upgrades Upgraded Mechanisms build into it as a miniature gear pick (p281; M122).
		gadgetUpgrades: system.miniature?.upgrades ?? 0,
		// A towed or tripod-mounted vehicle weapon costs its share more (p304).
		cost: item.type === "upgrade" ? system.cost : (vehicleWeapon ? system.mountedCost ?? system.upgradeCost : 0),
		vehicleWeapon,
		size: system.sizeCategory ?? "",
		housing: system.housing,
		housingSize: system.housingSize ?? "",
		// Ammunition's stockpiles and their price, and the weapon whose first stockpile it replaces (p322).
		weapon: system.weapon,
		stockpiles: system.stockpiles,
		ammoCost: system.costParts,
		firstStockpile: system.firstStockpile,
		paidWith: system.paidWith,
		stockpileAmmo: system.stockpileAmmo,
		kit: system.setAside ? "" : system.kit,
		grade: system.grade,
		alsoKit: system.setAside ? null : system.alsoKit ?? null,
		portable: system.portable,
		installedIn: system.installedIn,
		// What it came with: an item's `includes` cost no pick of their own.
		includedWith: system.includedWith ?? "",
		worn: system.worn && !system.setAside,
		slot: system.slot,
		// What it weighs worn underwater: a diving hardsuit's 8 lbs., which its thrusters make, so not while it's broken (p286, p226).
		underwaterWeight: (system.condition ?? "intact") === "intact" ? underwaterWeightOf(system.rules) : null,
		armorType: system.armorType,
		// Unbuckled armor's DR halves with what's built into it (p359), so the loadout starts from the buckled DR.
		dr: system.buckledDr ?? system.dr,
		unbuckled: Boolean(system.unbuckled),
		drOnly: system.drOnly ?? "",
		// Armor that can't be hidden (p227), which Bloodstain Resistant's Defense won't go with (p203; F-091).
		obvious: system.concealment?.state === "obvious",
		// Made for one wearer and fitted to someone else: a plate harness can't be worn, personal tailoring gives nothing
		// (p286–287; M146). A shield that struck has lost its DR for 1 full round (p287; M146).
		misfit: Boolean(system.fitsOne && system.foreign),
		drLost: isShield(item) && shieldDrLostNow(item),
		resistances: system.resistanceList,
		defense: system.defense,
		acp: system.acp,
		speed: system.speedModifier,
		// Only Reputation or Net Worth buys it (p227), and armor that takes trauma plates (Table 4.13 **, p235; M120).
		reputationOnly: Boolean(system.reputationOnly),
		traumaPlates: Boolean(system.traumaPlates),
		// Vehicles, their weapons, upgrades and hidden turrets (module/rules/vehicle-upgrades.js vehicleGearProblems), and
		// the upgrades a tractor-trailer's sleeper cab and trailers take (Table 4.19 *, p240; M120).
		...(item.type === "vehicle" ? {
			mounts: system.mounts, vehicleType: system.vehicleType, printedQualities: system.printedQualityList ?? [], fuel: system.fuel,
			optionUpgrades: system.optionUpgrades ?? 0,
			// Requested from the Faction or Freelance network this mission, which a factory upgrade needs (Table 4.28 ††, p247; M140).
			// A vehicle with no pick source on record isn't judged.
			...(system.pick?.source ? { requested: LIMITED_SOURCES.includes(system.pick.source) } : {})
		} : {}),
		...(item.type === "weapon" ? {
			weaponCategory: system.category, qualityList: system.qualityList ?? [], hardpoints: system.hardpoints ?? null,
			// What Available For and Table 4.80 read (module/rules/gear-fit.js), and a melee weapon's scale (p302, p317).
			subCategory: system.subCategory ?? "", hands: system.hands ?? null, fireModes: system.fireModes ?? [], ammoOptions: system.ammoOptions ?? [],
			errorRange: system.errorRange ?? null, locations: system.locations ?? null, scale: system.weaponScale ?? "",
			// The rifle an underbarrel launcher is mounted on, whose underbarrel location it takes (p272; M119).
			mountedOn: system.mountedOn ?? "",
			// A dart gun's upgrade spent making its poison Caliber II (p257, p265; M145).
			poisonUpgrades: dartPoisonUpgrades(item.getFlag(SYSTEM_ID, DART_POISON_FLAG)?.caliber)
		} : {}),
		// An upgrade's fit, and what it's made for, such as "any firearm with the TBR quality" (Table 4.60), and where it goes.
		...(item.type === "upgrade" ? {
			target: system.target, group: system.group, variants: { ground: system.ground, air: system.air, water: system.water },
			availableFor: system.availableFor ?? "", location: system.location ?? "", detonator: Boolean(system.detonator)
		} : {}),
		...(item.type === "ammunition" ? { availableFor: system.availableFor ?? "" } : {}),
		...(item.type === "mechanism" ? { turret: (system.rules ?? []).some((rule) => rule.key === "hiddenHardpoints") } : {})
	};
}
