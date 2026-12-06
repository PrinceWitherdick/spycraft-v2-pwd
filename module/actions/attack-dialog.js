/**
 * The attack dialog's read-out and Advanced fold (M185; templates/dialogs/attack.hbs, on M184's pieces in
 * module/actions/check-dialog.js). The read-out is the targeting readout's estimate of a Standard Attack with the weapon
 * (module/actions/attack-estimate.js), worked out with the dialog's choices (M209), plus its typed modifier and the
 * cover chosen; its odds are against the target's Defense with that cover (p329–331), unless the GC withholds the Defense.
 */
import { t } from "../i18n.js";
import { coverDefense } from "../rules/combat.js";
import { raisedCover } from "../rules/cover-feats.js";
import { hitChance } from "../rules/targeting.js";
import { SETTINGS } from "../settings.js";
import { attackEstimator, carriedWeapons } from "./attack-estimate.js";
import { wireQuickDialog } from "./check-dialog.js";
import { showsDefense } from "./targeting.js";

/** The dialog's typed modifier the read-out adds, as rollAttack stacks it (p98): one unnamed field since M187. */
const TYPED = ["unnamed"];

/**
 * Work out a Standard Attack's estimate with the weapon against the target for the dialog's choices, or null when
 * there's none to make (no target, no token to attack from, a stand-in weapon the estimate doesn't know).
 * @param {Actor} actor
 * @param {Item|null|undefined} weapon Null unarmed; undefined for an attack the estimate doesn't make (a club, a bash).
 * @param {{token: Token, actor: Actor}|null} target
 * @param {Token|null} from
 * @returns {((choices: import("./attack-estimate.js").AttackChoices) => import("../rules/targeting.js").AttackEstimate|null)|null}
 */
function estimatorFor(actor, weapon, target, from) {
	if (weapon === undefined || !target?.token || !from) return null;
	const failed = (err) => {
		console.warn("Spycraft | the attack dialog's estimate", err);
		return null;
	};
	try {
		if (weapon && !carriedWeapons(actor).includes(weapon)) return null;
		const estimate = attackEstimator(actor, weapon, target, from);
		// Worked out again only when a choice it reads changes, not on every keystroke elsewhere.
		let last = { key: null, value: null };
		return (choices) => {
			const key = JSON.stringify(choices);
			if (key === last.key) return last.value;
			let value;
			try {
				value = estimate(choices);
			} catch (err) {
				value = failed(err);
			}
			last = { key, value };
			return value;
		};
	} catch (err) {
		return failed(err);
	}
}

/**
 * The dialog's choices the estimate reads (M209), as rollAttack reads its form: a field that isn't there, or is
 * switched off, is left to the map.
 * @param {(name: string) => HTMLInputElement|null} field
 * @param {{index: number, name: string, ref: string, max: number, rule: object}[]} tradeoffs
 * @returns {import("./attack-estimate.js").AttackChoices}
 */
function dialogChoices(field, tradeoffs) {
	const live = (name) => {
		const input = field(name);
		return input && !input.disabled ? input : null;
	};
	const ticked = (name) => {
		const input = live(name);
		return input ? Boolean(input.checked) : undefined;
	};
	return {
		distance: Number(live("distance")?.value) || 0,
		aim: ticked("aim"), brace: ticked("brace"), intoMelee: ticked("intoMelee"), outOfMelee: ticked("outOfMelee"), flanking: ticked("flanking"),
		twoHands: ticked("twoHands"), oneHand: ticked("oneHand"), improvised: ticked("improvised"),
		tradeoffs: tradeoffs.map(({ index, name, ref, max, rule }) => ({
			rule, name, ref, amount: Math.max(0, Math.min(max, Math.trunc(Number(live(`tradeoff-${index}`)?.value) || 0)))
		})).filter((tradeoff) => tradeoff.amount)
	};
}

/**
 * Wire the attack dialog's read-out and fold. Called last in its render, after attack.js has wired the fields that
 * follow the action and trick, so their changes come first. The read-out is a Standard Attack's, worked out again with
 * the dialog's Distance, Aim, Brace, hands, improvised, melee fire, flanking and trade-offs (M209); another action or a
 * trick is counted only at the roll, and the read-out says so.
 * @param {HTMLElement|null} root The dialog's `.spycraft-attack-dialog`.
 * @param {{setPosition?: Function}|null} dialog
 * @param {object} input
 * @param {Actor} input.actor
 * @param {Item|null} input.weapon
 * @param {{token: Token, actor: Actor}|null} input.target
 * @param {Token|null} input.from The attacker's token.
 * @param {object[]} [input.tradeoffs] The dialog's trade-offs, as rollAttack lists them.
 */
export function wireAttackDialog(root, dialog, { actor, weapon, target, from, tradeoffs = [] }) {
	if (!root?.isConnected) return;
	const estimator = estimatorFor(actor, weapon, target, from);
	const field = (name) => root.querySelector(`[name="${name}"]`);
	const startCover = field("cover")?.value ?? null;
	const showDefense = showsDefense();
	wireQuickDialog(root, dialog, {
		setting: SETTINGS.attackAdvancedOpen,
		readout: () => {
			const estimate = estimator?.(dialogChoices(field, tradeoffs));
			if (!estimate) return { bonus: null };
			const typed = TYPED.map((label) => ({ label, value: Number(field(label)?.value) || 0 })).filter((modifier) => modifier.value);
			const bonus = estimate.bonus + typed.reduce((sum, modifier) => sum + modifier.value, 0);
			const coverField = field("cover");
			// The map's cover, with the rises the target's rules likely give, until the dialog's choice moves it. The choice
			// rises and is stepped through as the attack's roll counts it (module/actions/attack/roll.js).
			const { rises = 0, coverStep = 0 } = estimate.coverRules ?? {};
			const cover = !coverField || coverField.value === startCover ? estimate.cover
				: coverDefense(raisedCover(Number(coverField.value) || 0, rises), { coverStep });
			const dc = showDefense && estimate.defense != null ? estimate.defense + cover : null;
			const chance = dc == null ? null : Math.round(hitChance(bonus, dc) * 100);
			// Another action or a trick changes what the roll adds up, which the estimate doesn't follow.
			const action = field("action")?.value ?? "standardAttack";
			const trick = field("trick");
			const other = action !== "standardAttack" || (trick && !trick.disabled && trick.value !== "none");
			return { bonus, modifiers: [...estimate.modifiers, ...typed], dc, against: "defense", chance, note: other ? t("spycraft.attack.readoutAction") : "" };
		}
	});
}
