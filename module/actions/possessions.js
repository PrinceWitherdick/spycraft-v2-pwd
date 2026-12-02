import { money, t } from "../i18n.js";
import { POSSESSION_KINDS, possessionKind, possessionRow } from "../rules/possessions.js";
import { caliberNumeral } from "../rules/wealth.js";
import { bookTable } from "../importer/book-text.js";
import { askFields } from "./check.js";
import { postResult, rollAmount } from "./check-results.js";

/**
 * Table 7.16: Random Possessions (p462–463): what's in an NPC's pockets,
 * on a d20 by the NPC's kind. What each result finds is the book's own
 * text, which the importer reads from the user's PDF; without it, the card
 * gives the result for the GC to look up. The dice a result calls for are
 * rolled either way. Game Control's Mission page rolls for the selected NPCs, and
 * other code (searching a body) can call rollPossessions.
 */

/**
 * Roll an NPC's pockets, or a kind's list, and tell the GC.
 * @param {object} input
 * @param {Actor} [input.npc]  The NPC searched, whose villain rank picks the list.
 * @param {string} [input.kind] A list from POSSESSION_KINDS, when there's no NPC.
 * @param {number} [input.bonus=0] Added to the roll, such as a Grifter's +4 (p24), which reaches no higher than 20.
 * @returns {Promise<{kind: string, natural: number, text: string|null}|null>}
 */
export async function rollPossessions({ npc = null, kind = null, bonus = 0 } = {}) {
	if (!game.user.isGM) return null;
	const list = npc ? possessionKind(npc.system?.villain) : kind;
	if (!POSSESSION_KINDS.includes(list)) return null;
	const roll = await new Roll("1d20").evaluate();
	const result = bonus ? Math.min(20, roll.total + bonus) : roll.total;
	const row = possessionRow(list, result);
	const imported = (await bookTable("possessions"))?.[list]?.[row.index] ?? null;
	const rolls = [roll];
	const lines = [
		...(bonus ? [t("spycraft.possessions.bonus", { natural: roll.total, bonus, result })] : []),
		imported ?? t("spycraft.possessions.unread", { result, kind: t(`spycraft.possessions.kinds.${list}`) })
	];
	for (const [what, formula] of Object.entries(row.rolls ?? {})) {
		const value = await rollAmount(formula, rolls);
		lines.push(t(`spycraft.possessions.rolls.${what}`, { value: what === "cash" ? money(value) : value }));
	}
	if (row.caliber) lines.push(t("spycraft.possessions.caliber", { caliber: row.caliber.map(caliberNumeral).join("/") }));
	if (row.wanted) lines.push(t("spycraft.possessions.wanted"));
	if (row.markedForDeath) lines.push(t("spycraft.possessions.markedForDeath"));
	if (row.clue) lines.push(t("spycraft.possessions.clue"));
	const title = npc ? t("spycraft.possessions.titleNpc", { name: npc.name }) : t("spycraft.possessions.title", { kind: t(`spycraft.possessions.kinds.${list}`) });
	await postResult(npc, title, lines, rolls, { mode: "gm" });
	return { kind: list, natural: roll.total, result, text: imported };
}

/**
 * The Mission page's button (Game Control): roll the pockets of each selected NPC, or with none selected, a list the GC picks.
 * @returns {Promise<void>}
 */
export async function rollSelectedPossessions() {
	if (!game.user.isGM) return;
	const npcs = [...new Set((canvas.tokens?.controlled ?? []).map((token) => token.actor).filter((actor) => actor?.type === "npc"))];
	if (npcs.length) {
		for (const npc of npcs) await rollPossessions({ npc });
		return;
	}
	const form = await askFields({
		title: t("spycraft.possessions.pickTitle"),
		icon: "fa-solid fa-wallet",
		hint: t("spycraft.possessions.pickHint"),
		fields: [{ name: "kind", label: t("spycraft.possessions.kind"), options: POSSESSION_KINDS.map((value) => ({ value, label: t(`spycraft.possessions.kinds.${value}`) })) }],
		ok: t("spycraft.possessions.roll")
	});
	if (form) await rollPossessions({ kind: form.kind });
}
