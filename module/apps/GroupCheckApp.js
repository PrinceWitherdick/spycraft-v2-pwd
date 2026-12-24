import { checkGroups, chooseOption, groupEntryNumbers, knowledgeGroup, parseCheck } from "../actions/check.js";
import { activeAgents } from "../actions/action-dice.js";
import { postGroupCard } from "../chat/group-card.js";
import { checkName, parseDc, t, warn } from "../i18n.js";
import { findCheck } from "../rules/checks-table.js";
import { SIZE_ORDER } from "../rules/gear-codes.js";
import {
	GROUP_BARRED_CHECKS, GROUP_MODES, GROUP_MODE_RULES, TEAM_NEEDS, assignRoles, cooperativeSizeAllows, npcGroupBarred, npcTeamNeed, withCommanders
} from "../rules/group-checks.js";
import { parseKnowledgeCheck } from "../rules/knowledge.js";
import { INNUENDO_GRADES, innuendoMessage } from "../rules/talk.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { SingletonApp } from "./SingletonApp.js";

/**
 * The NPCs on the scene the GC is viewing who may take part: one token for
 * each NPC group, whose members share their stats (p445), one for each linked
 * NPC, who is one character however many tokens they have, and every other
 * NPC's own.
 * @returns {TokenDocument[]}
 */
function sceneNpcs() {
	const seen = new Set();
	return (canvas.scene?.tokens ?? []).filter((token) => {
		if (token.actor?.type !== "npc") return false;
		const system = token.actor.system;
		if (!token.actorLink && (!system.group || system.commander)) return true;
		if (seen.has(token.actorId)) return false;
		seen.add(token.actorId);
		return true;
	});
}

/**
 * Each squad's row and its commander's (p449), by token id: a commander leads the squad their sheet names, or the
 * squad whose own token they are. One killed leads no one.
 * @param {TokenDocument[]} npcs The rows' tokens (sceneNpcs).
 * @returns {Record<string, string>}
 */
function commanderRows(npcs) {
	const rows = {};
	const squads = npcs.filter((token) => token.actor.system.group && !token.actor.system.commander);
	for (const token of npcs) {
		const system = token.actor.system;
		if (!system.commander || token.actor.statuses.has("dead")) continue;
		const squad = squads.find((entry) => entry.actorId === (system.squad || token.actorId));
		if (squad && !rows[squad.id]) rows[squad.id] = token.id;
	}
	return rows;
}

/**
 * What an NPC's row says of it: a group, perhaps synchronized or uncoordinated, or a squad's commander (p449, p453).
 * @param {Actor} actor
 * @param {string|null} [leader] The name of the squad's commander.
 * @returns {string}
 */
function npcNote(actor, leader = null) {
	const system = actor.system;
	if (system.commander) return t("spycraft.group.npc.commander");
	if (!system.group) return "";
	const traits = new Set(system.traits ?? []);
	const quality = ["synchronized", "uncoordinated"].find((key) => traits.has(key));
	const note = quality ? t(`spycraft.group.npc.${quality}`) : t("spycraft.group.npc.group");
	return leader ? `${note}, ${t("spycraft.group.npc.ledBy", { name: leader })}` : note;
}

/**
 * The GM's window for starting a team, cooperative, opposed or directed check
 * (p93–94). It posts a group card; the participants roll from there. NPCs on
 * the scene may take part too, and an NPC group's team check follows its
 * qualities (p453).
 */
export class GroupCheckApp extends SingletonApp {
	static DEFAULT_OPTIONS = {
		id: `${SYSTEM_ID}-group-check`,
		classes: ["spycraft", "spycraft-group-check"],
		tag: "form",
		window: { title: "spycraft.group.appTitle", icon: "fa-solid fa-people-group", resizable: true },
		position: { width: 820, height: "auto" },
		// The handler closes the window itself, so a setup it refuses isn't lost.
		form: { handler: GroupCheckApp.#onSubmit, closeOnSubmit: false }
	};

	static PARTS = {
		main: { template: templatePath("apps/group-check.hbs") }
	};

	/** The NPC rows' tokens as last shown, by row key. */
	#npcTokens = new Map();

	/** Each squad's row and its commander's, as last shown (commanderRows). */
	#commanders = {};

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const active = new Set(activeAgents().map((actor) => actor.id));
		const npcs = sceneNpcs();
		this.#npcTokens = new Map(npcs.map((token) => [token.id, token.uuid]));
		this.#commanders = commanderRows(npcs);
		const names = new Map(npcs.map((token) => [token.id, token.name]));
		return Object.assign(context, {
			modeOptions: Object.fromEntries(GROUP_MODES.map((mode) => [mode, `spycraft.group.modes.${mode}`])),
			// Table 2.42's messages, but for the monologue it can't carry (p161).
			gradeOptions: Object.fromEntries(INNUENDO_GRADES.map((grade) => [grade, `spycraft.dcTables.innuendo.groups.message.rows.${grade}`])),
			needOptions: Object.fromEntries(TEAM_NEEDS.map((need) => [need, `spycraft.group.needs.${need}`])),
			// Every skill's checks, then the task-based Knowledge checks, which may be group checks too (p101).
			checkGroups: [...checkGroups(), knowledgeGroup()],
			agents: game.actors.filter((actor) => actor.type === "agent").map((actor) => ({
				id: actor.id,
				name: actor.name,
				img: actor.img,
				included: active.has(actor.id)
			})),
			npcs: npcs.map((token) => ({
				id: token.id,
				name: token.name,
				img: token.texture?.src || token.actor.img,
				note: npcNote(token.actor, names.get(this.#commanders[token.id]) ?? null)
			}))
		});
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		// Show only the fields the chosen mode uses.
		const mode = this.element.querySelector("[name=mode]");
		const apply = () => { this.element.dataset.mode = mode.value; };
		mode.addEventListener("change", apply);
		apply();
	}

	/**
	 * @this {GroupCheckApp}
	 * @param {SubmitEvent} _event
	 * @param {HTMLFormElement} _form
	 * @param {FormDataExtended} formData
	 */
	static async #onSubmit(_event, _form, formData) {
		const data = foundry.utils.expandObject(formData.object);
		const mode = GROUP_MODES.includes(data.mode) ? data.mode : "team";
		const rules = GROUP_MODE_RULES[mode];
		// An Innuendo exchange is always Sense Motive/Innuendo, its DC and error range from Table 2.42 (p160–161).
		const innuendo = mode === "innuendo" ? innuendoMessage(data.grade) : null;
		// A choice is a skill's check, or a Knowledge check made for a task (p101).
		const parse = (value) => parseKnowledgeCheck(value) ?? parseCheck(value);
		const groupCheck = rules.check ? { ...rules.check } : parse(data.check);
		if (!groupCheck) return warn("spycraft.group.noCheck");
		// No group rule may apply to a Profession/Accomplishment check (p442; M116).
		if (GROUP_BARRED_CHECKS.includes(`${groupCheck.skill}.${groupCheck.check}`)) return warn("spycraft.group.barredCheck", { check: checkName(`${groupCheck.skill}.${groupCheck.check}`) });

		// Agents are keyed by actor, NPCs by their token, since a squad's tokens share an actor.
		const npcRow = (key, row) => ({ key, row, actor: fromUuidSync(this.#npcTokens.get(key) ?? "")?.actor });
		const picked = [
			...Object.entries(data.agents ?? {}).map(([key, row]) => ({ key, row, actor: game.actors.get(key) })),
			...Object.entries(data.npcs ?? {}).map(([key, row]) => npcRow(key, row))
		].filter(({ row, actor }) => row.include && actor);
		// A squad brings its commander, who leads it in all things (p449).
		const led = withCommanders({ chosen: picked.map(({ key }) => key), commanders: this.#commanders, lead: rules.lead ? data.lead ?? null : null });
		const squadOf = (commander) => Object.keys(this.#commanders).find((squad) => this.#commanders[squad] === commander);
		const chosen = [
			...picked,
			...led.added.map((key) => npcRow(key, { ...data.npcs?.[squadOf(key)], include: true })).filter(({ actor }) => actor)
		];
		if (led.added.length) {
			ui.notifications.info(t("spycraft.group.commanderAdded", { names: chosen.filter(({ key }) => led.added.includes(key)).map(({ actor }) => actor.name).join(", ") }));
		}
		const lead = rules.lead ? chosen.find(({ key }) => key === led.lead) ?? null : null;
		const gcSide = rules.gcSide && data.gcLabel?.trim()
			? { label: data.gcLabel.trim(), bonus: Math.trunc(Number(data.gcBonus) || 0), result: null }
			: null;

		if (!chosen.length) return warn("spycraft.group.noParticipants");
		if (rules.lead && !lead) return warn("spycraft.group.noLead");
		if (chosen.length + (gcSide ? 1 : 0) < rules.minSides) return warn("spycraft.group.needTwoSides");
		// An uncoordinated NPC group attempts no cooperative or directed checks (p453).
		const barred = chosen.find(({ actor }) => actor.type === "npc" && npcGroupBarred(mode, actor.system.traits));
		if (barred) return warn("spycraft.group.uncoordinated", { name: barred.actor.name });
		// A team of NPCs alone is an NPC group, whose qualities may choose its roller (p453).
		const npcTeam = chosen.every(({ actor }) => actor.type === "npc");
		const { need, rule } = npcTeam
			? npcTeamNeed(data.need, chosen.flatMap(({ actor }) => actor.system.commander ? [] : [...(actor.system.traits ?? [])]))
			: { need: TEAM_NEEDS.includes(data.need) ? data.need : "best", rule: null };

		// Smash, Build, Disable, Modify, Repair, Sabotage and Installation take helpers only on an item of Small Size or more
		// (Table 2.9 †; M116): the GC says how big it is.
		const row = groupCheck.check ? findCheck(groupCheck.skill, groupCheck.check) : null;
		let itemSize = null;
		if (mode === "cooperative" && row?.cooperativeSize) {
			itemSize = await chooseOption({
				title: t("spycraft.group.itemSize.title"), label: t("spycraft.group.itemSize.label"), hint: t("spycraft.group.itemSize.hint"),
				options: ["M", ...SIZE_ORDER.filter((size) => size !== "M")].map((size) => ({ value: size, label: t(`spycraft.sizes.${size}`) }))
			});
			if (itemSize === null) return;
			if (!cooperativeSizeAllows(itemSize) && chosen.length > 1) return warn("spycraft.group.itemSize.tooSmall", { size: t(`spycraft.sizes.${itemSize}`) });
		}

		const roles = assignRoles(mode, chosen.map(({ key }) => key), lead?.key ?? null);
		const participants = chosen.map(({ key, actor, row }) => {
			// Each side of an opposed check may use its own check (p93).
			const own = rules.ownChecks ? parse(row.check) ?? groupCheck : groupCheck;
			return {
				actor: actor.uuid,
				name: actor.name,
				role: roles[key],
				...own,
				...groupEntryNumbers(actor, own)
			};
		});
		await postGroupCard({
			mode,
			need,
			npcRule: mode === "team" ? rule : null,
			dc: innuendo ? innuendo.dc : parseDc(data.dc),
			...(innuendo ? { grade: innuendo.grade, error: innuendo.error } : {}),
			breakTies: Boolean(data.breakTies),
			cooperative: row?.cooperative ?? true,
			...(itemSize ? { itemSize } : {}),
			leaderChaMod: lead?.actor.system.attributes.cha.mod ?? 0,
			participants,
			gcSide,
			rollOffs: {}
		});
		await this.close();
	}
}
