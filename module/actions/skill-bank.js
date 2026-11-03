import { t } from "../i18n.js";
import { bankedRankCost, setRanksAt } from "../rules/skills.js";
import { registerCheckDialogPart } from "./check.js";

/**
 * I Can Swim (p202): skill points left unspent may buy ranks in the skill about to be used, as a free action just
 * before the check. The skill check dialog has a button for it, which buys one rank at the latest Career Level each
 * time it's pressed, up to the maximum rank (the pure part is module/rules/skills.js bankedRankCost).
 */

/**
 * What one more rank of the skill costs the agent from banked points, or null when none can be bought.
 * @param {Actor} actor
 * @param {string} skill
 * @returns {number|null}
 */
export function bankedCost(actor, skill) {
	const system = actor?.type === "agent" ? actor.system : null;
	const data = system?.skills?.[skill];
	if (!data || !system.levels?.length) return null;
	const marked = (system.skillPoints?.earmarked ?? []).find((entry) => entry.skill === skill);
	return bankedRankCost({
		banked: system.skillPoints?.banked ?? null,
		earmarked: marked ? marked.total - marked.used : 0,
		cost: data.cost,
		ranks: data.ranks - (data.trained ?? 0),
		max: data.maxRanks
	});
}

/**
 * Buy one rank of the skill at the agent's latest Career Level with banked points.
 * @param {Actor} actor
 * @param {string} skill
 * @returns {Promise<boolean>} Whether it was bought.
 */
export async function buyBankedRank(actor, skill) {
	if (bankedCost(actor, skill) === null) return false;
	const index = actor.system.levels.length - 1;
	const perLevel = actor.system._source.skills?.[skill]?.bought ?? [];
	await actor.update({ [`system.skills.${skill}.bought`]: setRanksAt(perLevel, index, (perLevel[index] ?? 0) + 1) });
	return true;
}

/** The button's words and hint for the agent's banked points now; hidden when no rank can be bought. */
function showButton(button, actor, skill) {
	const cost = bankedCost(actor, skill);
	button.hidden = cost === null;
	if (cost === null) return;
	button.querySelector("span").textContent = t("spycraft.skillBank.button", { cost });
	button.dataset.tooltip = t("spycraft.skillBank.hint", { banked: actor.system.skillPoints.banked, skill: t(`spycraft.skills.${skill}`) });
}

/** Called during init. */
export function registerSkillBank() {
	registerCheckDialogPart({
		applies: ({ actor, skill }) => bankedCost(actor, skill) !== null,
		template: "dialogs/skill-bank-button.hbs",
		render(root, { actor, skill, refresh }) {
			const button = root.querySelector("[data-skill-bank]");
			if (!button) return;
			showButton(button, actor, skill);
			button.addEventListener("click", async (click) => {
				click.preventDefault();
				button.disabled = true;
				try {
					if (await buyBankedRank(actor, skill)) ui.notifications.info(t("spycraft.skillBank.bought", { name: actor.name, skill: t(`spycraft.skills.${skill}`), ranks: actor.system.skills[skill].ranks }));
				} finally {
					button.disabled = false;
				}
				showButton(button, actor, skill);
				refresh();
			});
		}
	});
}
