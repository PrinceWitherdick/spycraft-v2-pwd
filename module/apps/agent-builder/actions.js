import { ATTRIBUTES, SKILLS } from "../../config.js";
import { fillCreation } from "../../actions/archetypes.js";
import { archetypeByKey } from "../../archetypes/index.js";
import { rollVitality } from "../../actions/campaign-play.js";
import { askText } from "../../actions/check.js";
import { t, warn } from "../../i18n.js";
import { tierRules } from "../../rules/classes.js";
import { HEIGHT_DICE, WEIGHT_DICE, heightAndWeight, mergedContact, originFeatTree, sizeForAge } from "../../rules/creation.js";
import { PERSONAL_SOURCES, PICKED_TYPES } from "../../rules/gear.js";
import { namedFocus } from "../../rules/grants.js";
import { sheetDialogClasses } from "../../sheets/actor-sheets.js";
import { internals } from "./internals.js";
import { POINT_BUY_MAX, POINT_BUY_MIN, draftItems, newId, setRanks } from "./shared.js";
import { rankLevelIndex, skillRanks } from "./steps-skills-to-gear.js";

const { DialogV2 } = foundry.applications.api;

/**
 * The character builder's (module/apps/AgentBuilder.js) step buttons: its
 * `actions`, called with the window as `this` as ApplicationV2 calls them.
 */

/**
 * Build from an archetype: every step filled in its way, over the Chapter 1
 * choices made so far, which a confirmation keeps from being lost by a slip.
 */
export async function onChooseArchetype(_event, target) {
	const kit = internals(this);
	if (this.locked) return warn("spycraft.builder.review.locked");
	const archetype = archetypeByKey(target.dataset.archetype);
	if (!archetype) return;
	const made = this.draft.items.some((item) => ["class", "talent", "specialty", "feat"].includes(item.type));
	if (made) {
		const confirmed = await DialogV2.confirm({
			window: { title: t("spycraft.archetypes.heading") },
			content: `<p>${t("spycraft.archetypes.replaceConfirm", { name: t(`spycraft.archetypes.${archetype.key}.name`) })}</p>`
		});
		if (!confirmed) return;
	}
	const previous = this.draft.archetype;
	this.draft.archetype = archetype.key;
	if (!await kit.fillFromArchetype(fillCreation)) this.draft.archetype = previous;
	await this.render();
}

/** Take a Talent or Specialty, replacing the one held (p19). */
export async function onChooseOrigin(_event, target) {
	const kit = internals(this);
	const { type, uuid } = target.dataset;
	if (!uuid) return;
	const data = await kit.sourceItem(uuid);
	if (data?.type !== type) return;
	await kit.change((draft) => {
		draft.items = [...draft.items.filter((item) => item.type !== type), data];
		// A focus the origin names comes ticked, such as Financier's Science (Economy) (p25; M112).
		for (const grant of data.system?.grants ?? []) {
			const focus = namedFocus(grant);
			const skill = draft.system.skills[grant.key];
			if (focus && skill && !skill.focuses.includes(focus)) skill.focuses = [...skill.focuses, focus];
		}
	});
}

export async function onGoStep(_event, target) {
	await goTo(this, target.dataset.step);
}

export async function onNext() {
	await goTo(this, this.steps[this.steps.indexOf(this.step) + 1]);
}

export async function onBack() {
	await goTo(this, this.steps[this.steps.indexOf(this.step) - 1]);
}

/**
 * Show a step. Any step opens at any time, since players may skip around (p14).
 * @param {string} step
 */
async function goTo(app, step) {
	const kit = internals(app);
	if (!app.steps.includes(step)) return;
	app.draft.step = step;
	// Kept with the next change, or on close, so moving between steps alone doesn't write to the agent.
	// A draft this user can't keep, such as one waiting for the GM, isn't left needing a save.
	if (kit.canSave) kit.dirty = true;
	await app.render({ parts: ["rail", "step", "footer"] });
	app.element.querySelector("[data-application-part=step]")?.scrollTo({ top: 0 });
}

/** Take a base class at Career Level 1 (p28), replacing any other. */
export async function onChooseClass(_event, target) {
	const kit = internals(this);
	const data = await kit.sourceItem(target.dataset.uuid);
	// Career Level 1 is in a base class (p28).
	if (data?.type !== "class" || !tierRules(data.system.tier).canBeFirst) return;
	await kit.change((draft) => {
		draft.items = [...draft.items.filter((item) => item.type !== "class"), data];
		// Career Level 1 takes the vitality die's maximum, so nothing is rolled (p61).
		draft.system.advancement = [{ class: data._id, vitality: 0, attribute: "" }];
		if (draft.startingLevel < 1) draft.startingLevel = 1;
		// Ranks bought for a level carry over; the new class prices them.
	});
}

/**
 * Level mode: put the new level in a class the agent has, or one it enters
 * (p29, p66). A class fetched for this level and then not taken goes again,
 * and the vitality die is rolled for the class chosen.
 */
export async function onChooseLevelClass(_event, target) {
	const kit = internals(this);
	const { uuid, classId } = target.dataset;
	const data = classId ? null : await kit.sourceItem(uuid);
	if (!classId && data?.type !== "class") return;
	const id = classId || data._id;
	const cls = data ?? this.draft.items.find((item) => item._id === id);
	if (!cls || !kit.classEntry(cls).allowed) return;
	await kit.change((draft) => {
		const entry = draft.system.advancement.at(-1);
		const previous = entry.class;
		if (data) draft.items.push(data);
		Object.assign(entry, { class: id, vitality: 0 });
		const unused = previous && previous !== id && !kit.base.has(previous) && !draft.system.advancement.some((other) => other.class === previous);
		if (unused) draft.items = draft.items.filter((item) => item._id !== previous);
	});
}

/** Step 1's −/+ buttons: move a bought score one step, within the point buy's range (p17). */
export async function onAdjustAttribute(_event, target) {
	const kit = internals(this);
	const { key, change } = target.dataset;
	if (!ATTRIBUTES.includes(key)) return;
	await kit.change((draft) => {
		const attribute = draft.system.attributes[key];
		attribute.base = Math.clamp(attribute.base + Number(change), POINT_BUY_MIN, POINT_BUY_MAX);
	});
}

/** Step 4's −/+ buttons: buy or refund one rank at the level being made, within its maximum (Table 1.3). */
export async function onAdjustSkill(_event, target) {
	const kit = internals(this);
	const { key, change } = target.dataset;
	if (!(key in SKILLS) || this.preview.system.careerLevel < 1) return;
	const levelIndex = rankLevelIndex(this);
	const { bought, max } = skillRanks(this, key);
	await kit.change((draft) => {
		setRanks(draft.system.skills[key], levelIndex, Math.clamp(bought + Number(change), 0, max));
	});
}

/** Level mode: roll the new level's vitality die into the chat log (p61, p66). */
export async function onRollLevelVitality() {
	const kit = internals(this);
	const count = this.draft.system.advancement.length;
	const item = this.draft.items.find((entry) => entry._id === this.draft.system.advancement.at(-1)?.class);
	if (!item) return;
	const vitality = await rollVitality(this.actor, item, count);
	await kit.change((draft) => {
		draft.system.advancement[count - 1].vitality = vitality;
	});
}

/**
 * Take a feat. One that fits a Specialty's "any … feat" not yet filled
 * fills it (p22–28); a feat the Specialty names needs nothing more, since
 * its prerequisites are waived on their own.
 */
export async function onAddFeat(_event, target) {
	const kit = internals(this);
	const data = await kit.sourceItem(target.dataset.uuid);
	if (data?.type !== "feat") return;
	const filled = new Set(draftItems(this, "feat").map((feat) => feat.system.choiceTree).filter(Boolean));
	const open = this.preview.system.origin.feats.map(originFeatTree).filter((tree) => tree && !filled.has(tree));
	if (open.includes(data.system.tree)) data.system.choiceTree = data.system.tree;
	// A feat a class ability names for an option takes it (CSI's Examiner, p72).
	const named = (this.preview.system.allowances.feats.options ?? []).find((entry) => entry.name.toLowerCase() === data.name.toLowerCase());
	if (named && !data.system.choice && (data.system.options ?? []).some((option) => option.key === named.option)) {
		Object.assign(data.system, { choice: named.option, waived: true });
	}
	await kit.change((draft) => {
		draft.items.push(data);
	});
}

/**
 * Take an item as a Possession (Table 4.2, p219) or, for a vehicle, as the
 * Lifestyle's personal vehicle (Table 4.1, p218).
 */
export async function onAddGear(_event, target) {
	const kit = internals(this);
	const { uuid, source } = target.dataset;
	if (!PERSONAL_SOURCES.includes(source)) return;
	const data = await kit.sourceItem(uuid);
	if (!PICKED_TYPES.includes(data?.type)) return;
	data.system.pick = { ...data.system.pick, source };
	await kit.change((draft) => {
		draft.items.push(data);
	});
}

export async function onRemoveItem(_event, target) {
	const kit = internals(this);
	const id = target.closest("[data-item-id]")?.dataset.itemId;
	await kit.change((draft) => {
		const item = draft.items.find((entry) => entry._id === id);
		draft.items = draft.items.filter((entry) => entry._id !== id);
		if (item?.type === "class") draft.system.advancement = draft.system.advancement.filter((entry) => entry.class !== id);
	});
}

/** Show a compendium or world item's own sheet, to read it. */
export async function onViewItem(_event, target) {
	const document = await fromUuid(target.dataset.uuid);
	document?.sheet.render(true);
}

/**
 * Make a contact (p20, p146): from the origin while it has contacts left,
 * otherwise Networking's.
 */
export async function onAddContact() {
	const kit = internals(this);
	const { granted, held } = this.preview.system.originContacts;
	const count = draftItems(this, "contact").length + 1;
	await kit.change((draft) => {
		draft.items.push({
			_id: newId(),
			type: "contact",
			name: t("spycraft.agent.contactNumber", { number: count }),
			system: held < granted ? mergedContact({ origin: 1 }) : mergedContact({ networking: 1 })
		});
	});
}

export async function onAddSubplot() {
	const kit = internals(this);
	await kit.change((draft) => {
		draft.items.push({ _id: newId(), type: "subplot", name: t("spycraft.agent.subplot"), system: { kind: "custom" } });
	});
}

/**
 * Name a free-text entry, such as an Interest, a Common Item or a
 * Profession, and add it to its list, as the sheet's add buttons do.
 */
export async function onAddEntry(_event, target) {
	const kit = internals(this);
	const { path, title, label } = target.dataset;
	const name = await askText({
		title,
		label,
		icon: "fa-solid fa-plus",
		ok: { label: title, icon: "fa-solid fa-plus" },
		classes: sheetDialogClasses(this)
	});
	if (!name) return;
	await kit.change((draft) => {
		const entries = foundry.utils.getProperty(draft, path) ?? [];
		foundry.utils.setProperty(draft, path, [...new Set([...entries, name])]);
	});
}

/** Remove a free-text entry; a typed focus takes its fortes with it. */
export async function onRemoveEntry(_event, target) {
	const kit = internals(this);
	const { path, entry } = target.dataset;
	await kit.change((draft) => {
		const entries = foundry.utils.getProperty(draft, path) ?? [];
		foundry.utils.setProperty(draft, path, entries.filter((name) => name !== entry));
		const focus = path.match(/^system\.skills\.(\w+)\.focuses$/);
		if (focus) {
			const skill = draft.system.skills[focus[1]];
			skill.fortes = skill.fortes.filter((forte) => forte.focus !== entry);
		}
	});
}

/** Add a forte to a focus the agent knows (p100). */
export async function onAddForte(_event, target) {
	const kit = internals(this);
	const { skill, focus } = target.dataset;
	await kit.change((draft) => {
		draft.system.skills[skill].fortes.push({ focus, detail: "" });
	});
}

export async function onRemoveForte(_event, target) {
	const kit = internals(this);
	const { skill, index } = target.dataset;
	await kit.change((draft) => {
		draft.system.skills[skill].fortes.splice(Number(index), 1);
	});
}

/** Roll a random starting age (p62). */
export async function onRollAge(_event, target) {
	const kit = internals(this);
	const roll = await new Roll(target.dataset.formula).evaluate();
	await kit.change((draft) => {
		draft.system.details.age = String(roll.total);
		draft.system.size = sizeForAge(roll.total, draft.system.size);
	});
}

/** Roll a height and weight on Table 1.18 (p63). */
export async function onRollHeight(_event, target) {
	const kit = internals(this);
	const height = await new Roll(HEIGHT_DICE).evaluate();
	const weight = await new Roll(WEIGHT_DICE).evaluate();
	const result = heightAndWeight(target.dataset.gender, height.total, weight.total);
	if (!result) return;
	await kit.change((draft) => {
		draft.system.details.height = t("spycraft.builder.heightValue", { feet: Math.floor(result.inches / 12), inches: result.inches % 12 });
		draft.system.details.weight = t("spycraft.agent.pounds", { weight: result.pounds });
	});
}
