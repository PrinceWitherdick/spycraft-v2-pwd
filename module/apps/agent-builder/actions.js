import { ATTRIBUTES, SKILLS } from "../../config.js";
import { fillCreation } from "../../actions/archetypes.js";
import { archetypeByKey } from "../../archetypes/index.js";
import { rollVitality } from "../../actions/campaign-play.js";
import { askText } from "../../actions/check.js";
import { t, warn } from "../../i18n.js";
import { namedFeatOption } from "../../rules/agent.js";
import { toggleChip } from "../../rules/catalog.js";
import { tierRules } from "../../rules/classes.js";
import { HEIGHT_DICE, WEIGHT_DICE, heightAndWeight, mergedContact, sizeForAge } from "../../rules/creation.js";
import { PERSONAL_SOURCES, PICKED_TYPES } from "../../rules/gear.js";
import { gearKindOf } from "../../rules/gear-kinds.js";
import { kindSlotQuantity } from "../../rules/requested-gear.js";
import { namedFocus } from "../../rules/grants.js";
import { markChips, openEntry } from "../catalog-filters.js";
import { internals } from "./internals.js";
import { POINT_BUY_MAX, POINT_BUY_MIN, draftItems, newId, setRanks, stampTakenAt } from "./shared.js";
import { originShown } from "./steps-concept-to-class.js";
import { builderOriginChoices, rankLevelIndex, skillRanks } from "./steps-skills-to-gear.js";
import { dialogClasses, spycraftDialog } from "../../dialogs.js";
import { SETTINGS, setSetting } from "../../settings.js";
import { showFeatNode } from "../feat-tree-view.js";

/**
 * The character builder's (module/apps/AgentBuilder.js) step buttons: its
 * `actions`, called with the window as `this` as ApplicationV2 calls them.
 */

/**
 * Build from an archetype: every step filled in its way, over the Chapter 1
 * choices made so far, which a confirmation keeps from being lost by a slip.
 * The chosen card's button lets the archetype go: what it filled stays, and
 * the agent no longer follows its plan.
 */
export async function onChooseArchetype(_event, target) {
	const kit = internals(this);
	if (pressed(target)) {
		await kit.change((draft) => {
			draft.archetype = "";
		});
		return;
	}
	const archetype = archetypeByKey(target.dataset.archetype);
	if (!archetype) return;
	const made = this.draft.items.some((item) => ["class", "talent", "specialty", "feat"].includes(item.type));
	if (made) {
		const confirmed = await spycraftDialog.confirm({
			window: { title: t("spycraft.archetypes.heading") },
			content: `<p>${t("spycraft.archetypes.replaceConfirm", { name: t(`spycraft.archetypes.${archetype.key}.name`) })}</p>`
		}, this);
		if (!confirmed) return;
	}
	const previous = this.draft.archetype;
	this.draft.archetype = archetype.key;
	if (!await kit.fillFromArchetype(fillCreation)) this.draft.archetype = previous;
	await this.render();
}

/** Take a Talent or Specialty, replacing the one held (p19); the chosen card's button puts it back. */
export async function onChooseOrigin(_event, target) {
	const kit = internals(this);
	const { type, uuid } = target.dataset;
	if (pressed(target)) {
		await kit.change((draft) => {
			untickNamedFocuses(draft, type, null);
			draft.items = draft.items.filter((item) => item.type !== type);
		});
		return;
	}
	if (!uuid) return;
	const data = await kit.sourceItem(uuid);
	if (data?.type !== type) return;
	await kit.change((draft) => {
		untickNamedFocuses(draft, type, data);
		draft.items = [...draft.items.filter((item) => item.type !== type), data];
		// A focus the origin names comes ticked, such as Financier's Science (Economy) (p25; M112).
		for (const grant of data.system?.grants ?? []) {
			const focus = namedFocus(grant);
			const skill = draft.system.skills[grant.key];
			if (focus && skill && !skill.focuses.includes(focus)) skill.focuses = [...skill.focuses, focus];
		}
	});
}

/**
 * Take back the focuses the origin of a type named, as it's put back or replaced (F-328): those it ticked, unless the
 * new one or the other half names them too. A forte in such a focus goes with it.
 * @param {object} draft
 * @param {string} type "talent" or "specialty".
 * @param {object|null} incoming The origin taking its place.
 */
function untickNamedFocuses(draft, type, incoming) {
	const named = (item) => (item?.system?.grants ?? []).map((grant) => [grant.key, namedFocus(grant)]).filter(([, focus]) => focus);
	const kept = new Set([incoming, ...draft.items.filter((item) => ORIGIN_HALVES.includes(item.type) && item.type !== type)]
		.flatMap((item) => named(item).map(([key, focus]) => `${key}:${focus}`)));
	for (const item of draft.items.filter((entry) => entry.type === type)) {
		for (const [key, focus] of named(item)) {
			const skill = draft.system.skills[key];
			if (!skill || kept.has(`${key}:${focus}`)) continue;
			skill.focuses = skill.focuses.filter((entry) => entry !== focus);
			if (Array.isArray(skill.fortes)) skill.fortes = skill.fortes.filter((forte) => forte.focus !== focus);
		}
	}
}

/** The two halves of an Origin (p19). */
const ORIGIN_HALVES = Object.freeze(["talent", "specialty"]);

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
	await app.render({ parts: ["rail", "step", "summary", "footer"] });
	app.element.querySelector("[data-application-part=step]")?.scrollTo({ top: 0 });
}

/** Whether a choose button is its card's choice already, so that a click puts it back. */
const pressed = (target) => target.getAttribute("aria-pressed") === "true";

/** Take a base class at Career Level 1 (p28), replacing any other; the chosen card's button puts it back. */
export async function onChooseClass(_event, target) {
	const kit = internals(this);
	if (pressed(target)) {
		await kit.change((draft) => {
			draft.items = draft.items.filter((item) => item.type !== "class");
			draft.system.advancement = [];
		});
		return;
	}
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
 * Drop a class no level is in any more, unless the agent came with it.
 * @param {object} kit
 * @param {object} draft
 * @param {string} id The class's id, or "".
 */
function dropUnusedClass(kit, draft, id) {
	if (!id || kit.base.has(id) || draft.system.advancement.some((entry) => entry.class === id)) return;
	draft.items = draft.items.filter((item) => item._id !== id);
}

/**
 * Level mode: put the new level in a class the agent has, or one it enters
 * (p29, p66). A class fetched for this level and then not taken goes again,
 * and the vitality die is rolled for the class chosen. The chosen card's
 * button puts the level's class back.
 */
export async function onChooseLevelClass(_event, target) {
	const kit = internals(this);
	if (pressed(target)) {
		await kit.change((draft) => {
			const entry = draft.system.advancement.at(-1);
			const previous = entry.class;
			Object.assign(entry, { class: "", vitality: 0 });
			dropUnusedClass(kit, draft, previous);
		});
		return;
	}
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
		dropUnusedClass(kit, draft, previous);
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
	// Once for a player (p61; F-014).
	if (this.draft.system.advancement[count - 1].vitality && !game.user.isGM) return warn("spycraft.agent.vitalityRolledOnce");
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
	// The builder marks the feat that fills a Specialty's choice, as long as fewer of its tree are marked than it asks
	// for, so a build it makes says which feat is the Specialty's (originFeatChoices).
	const open = builderOriginChoices(this, draftItems(this, "feat")).filter((choice) => choice.marked < choice.count);
	if (open.some((choice) => choice.tree === data.system.tree)) data.system.choiceTree = data.system.tree;
	// A feat a class ability names for an option takes it (CSI's Examiner, p72).
	const option = namedFeatOption(this.preview.system.allowances.feats.options, data);
	if (option) Object.assign(data.system, { choice: option, waived: true });
	// The level it's taken at, for Career Level 1 only and Talented's and Well-Rounded's ranks (F-134, F-196).
	stampTakenAt(data, this);
	await kit.change((draft) => {
		draft.items.push(data);
	});
}

/**
 * A type chip on the Origin step: show only that type's cards in its half, or every card again when the chip was
 * already on. One chip per half at a time, as the catalog browser's (rules/catalog.js toggleChip). Done in place, so
 * the list keeps its scroll; the card chosen always shows.
 */
export function onFilterOrigins(_event, target) {
	const { originFilter: type, key } = target.dataset;
	const filter = internals(this).originFilter;
	Object.assign(filter, toggleChip(filter, type, key));
	markChips(this.element, filter, { chips: `[data-origin-filter="${type}"]`, groupOf: () => type });
	for (const card of this.element.querySelectorAll(`[data-origin-card="${type}"]`)) {
		card.hidden = !originShown({ category: card.dataset.category, chosen: card.dataset.chosen === "true" }, filter[type]);
	}
}

/** Sort the feat list by a column heading: A to Z first, then Z to A on a second click. */
export async function onSortFeats(_event, target) {
	const filter = internals(this).featFilter;
	const { sort } = target.dataset;
	filter.descending = filter.sort === sort && !filter.descending;
	filter.sort = sort;
	await this.render();
}

/**
 * Take an item as a Possession (Table 4.2, p219) or, for a vehicle, as the
 * Lifestyle's personal vehicle (Table 4.1, p218). An item held already is
 * put back by its pressed button, and moved by the other. The gear picker's
 * buttons (module/apps/GearPicker.js) come here.
 * @param {import("../AgentBuilder.js").AgentBuilder} app
 * @param {{uuid: string, source: string, itemId?: string, pressed?: boolean}} pick
 */
export async function toggleGear(app, { uuid, source, itemId, pressed: on = false }) {
	const kit = internals(app);
	if (!PERSONAL_SOURCES.includes(source)) return;
	if (itemId) {
		await kit.change((draft) => {
			const item = draft.items.find((entry) => entry._id === itemId);
			if (!item) return;
			if (on) draft.items = draft.items.filter((entry) => entry !== item);
			else item.system.pick = { ...item.system.pick, source };
		});
		return;
	}
	const data = await kit.sourceItem(uuid);
	if (!PICKED_TYPES.includes(data?.type)) return;
	data.system.pick = { ...data.system.pick, source };
	// A Possession that fills a feat's slot of one kind given singly comes as that many: Bug Basics' 1 bug, not the
	// table's pack of 4 (p210; F-276).
	const single = source === "possession"
		? kindSlotQuantity(app.preview?.system?.loadout?.possessions?.slots, gearKindOf(data.system.gearKind ?? "", data.name).itemKind, Number(data.system.caliber) || 1) : null;
	if (single && (Number(data.system.quantity) || 1) > single) {
		data.system.quantity = single;
		data.name = data.name.replace(/\s*\(×\d+\)/, "");
	}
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

/** Switch the Feats step between the list and the tree (M164), remembering the choice for this player. */
export async function onPickFeatView(_event, target) {
	const view = target.dataset.view === "tree" ? "tree" : "list";
	internals(this).featFilter.view = view;
	await setSetting(SETTINGS.featView, view);
	await this.render({ parts: ["step"] });
}

/** Show another feat tree in the tree view; the list's tree filter follows it. */
export async function onPickFeatTree(_event, target) {
	internals(this).featFilter.tree = target.dataset.tree ?? "";
	await this.render({ parts: ["step"] });
}

/**
 * Select a feat in the tree view, filling the detail panel. A stub or a link to another tree's feat shows that tree.
 * Taking it stays a second, deliberate press of the panel's button. Only the step is drawn again, and the tree's
 * sideways scroll, in a narrow window, is kept.
 */
export async function onPickFeatNode(_event, target) {
	const filter = internals(this).featFilter;
	const { uuid, tree } = target.dataset;
	const switching = Boolean(tree) && tree !== filter.tree;
	filter.node = uuid ?? "";
	if (switching) filter.tree = tree;
	await showFeatNode(this, filter.node, switching, () => this.render({ parts: ["step"] }));
}

/** Show a compendium or world item's own sheet, to read it. */
export async function onViewItem(_event, target) {
	await openEntry(target.dataset.uuid);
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
		classes: dialogClasses(this)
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
