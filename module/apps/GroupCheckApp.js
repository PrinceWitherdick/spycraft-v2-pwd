import { checkChoices, previewCheck } from "../actions/check.js";
import { activeAgents } from "../actions/action-dice.js";
import { postGroupCard } from "../chat/group-card.js";
import { SKILLS } from "../config.js";
import { parseDc, t, warn } from "../i18n.js";
import { findCheck } from "../rules/checks-table.js";
import { GROUP_MODES, GROUP_MODE_RULES, TEAM_NEEDS, assignRoles } from "../rules/group-checks.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { SingletonApp } from "./SingletonApp.js";

/**
 * Every check as a choice, grouped by skill: "skill|check|attribute", with an
 * untyped use of each attribute last in each group.
 * @returns {{label: string, options: {value: string, label: string}[]}[]}
 */
function checkGroups() {
	return Object.keys(SKILLS).map((skill) => ({
		label: t(`spycraft.skills.${skill}`),
		options: checkChoices(skill, `${skill}|`)
	}));
}

/**
 * @param {string} value "skill|check|attribute"
 * @returns {{skill: string, check: string|null, attribute: string}|null}
 */
function parseCheck(value) {
	const [skill, check, attribute] = String(value ?? "").split("|");
	if (!SKILLS[skill] || !attribute) return null;
	return { skill, check: check || null, attribute };
}

/**
 * The GM's window for starting a team, cooperative, opposed or directed check
 * (p93–94). It posts a group card; the participants roll from there.
 */
export class GroupCheckApp extends SingletonApp {
	static DEFAULT_OPTIONS = {
		id: `${SYSTEM_ID}-group-check`,
		classes: ["spycraft", "spycraft-group-check"],
		tag: "form",
		window: { title: "spycraft.group.appTitle", icon: "fa-solid fa-people-group", resizable: true },
		position: { width: 520, height: "auto" },
		// The handler closes the window itself, so a setup it refuses isn't lost.
		form: { handler: GroupCheckApp.#onSubmit, closeOnSubmit: false }
	};

	static PARTS = {
		main: { template: templatePath("apps/group-check.hbs") }
	};

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const active = new Set(activeAgents().map((actor) => actor.id));
		return Object.assign(context, {
			modeOptions: Object.fromEntries(GROUP_MODES.map((mode) => [mode, `spycraft.group.modes.${mode}`])),
			needOptions: Object.fromEntries(TEAM_NEEDS.map((need) => [need, `spycraft.group.needs.${need}`])),
			checkGroups: checkGroups(),
			agents: game.actors.filter((actor) => actor.type === "agent").map((actor) => ({
				id: actor.id,
				name: actor.name,
				img: actor.img,
				included: active.has(actor.id)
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
		const groupCheck = parseCheck(data.check);
		if (!groupCheck) return warn("spycraft.group.noCheck");

		const chosen = Object.entries(data.agents ?? {}).filter(([, row]) => row.include)
			.map(([id, row]) => ({ actor: game.actors.get(id), row }))
			.filter(({ actor }) => actor);
		const lead = rules.lead ? chosen.find(({ actor }) => actor.id === data.lead)?.actor ?? null : null;
		const gcSide = rules.gcSide && data.gcLabel?.trim()
			? { label: data.gcLabel.trim(), bonus: Math.trunc(Number(data.gcBonus) || 0), result: null }
			: null;

		if (!chosen.length) return warn("spycraft.group.noParticipants");
		if (rules.lead && !lead) return warn("spycraft.group.noLead");
		if (chosen.length + (gcSide ? 1 : 0) < rules.minSides) return warn("spycraft.group.needTwoSides");

		const roles = assignRoles(mode, chosen.map(({ actor }) => actor.id), lead?.id ?? null);
		const participants = chosen.map(({ actor, row }) => {
			// Each side of an opposed check may use its own check (p93).
			const own = rules.ownChecks ? parseCheck(row.check) ?? groupCheck : groupCheck;
			return {
				actor: actor.uuid,
				name: actor.name,
				role: roles[actor.id],
				...own,
				...previewCheck(actor, own.skill, own.check, own.attribute)
			};
		});
		await postGroupCard({
			mode,
			need: TEAM_NEEDS.includes(data.need) ? data.need : "best",
			dc: parseDc(data.dc),
			breakTies: Boolean(data.breakTies),
			cooperative: groupCheck.check ? findCheck(groupCheck.skill, groupCheck.check)?.cooperative ?? true : true,
			leaderChaMod: lead?.system.attributes.cha.mod ?? 0,
			participants,
			gcSide,
			rollOffs: {}
		});
		await this.close();
	}
}
