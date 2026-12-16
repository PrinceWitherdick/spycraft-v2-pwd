/**
 * The attack dialog's read-out and Advanced fold (M185; templates/dialogs/attack.hbs, on M184's pieces in
 * module/actions/check-dialog.js). The read-out is the targeting readout's estimate of an attack with the weapon
 * (module/actions/attack-estimate.js), worked out with the dialog's choices (M209), plus its typed modifier and the
 * cover chosen; its odds are against the target's Defense with that cover (p329–331), unless the GC withholds the Defense.
 */
import { t } from "../i18n.js";
import { coverDefense } from "../rules/combat.js";
import { raisedCover } from "../rules/cover-feats.js";
import { hitChance } from "../rules/targeting.js";
import { SETTINGS } from "../settings.js";
import { ESTIMATED_ACTIONS, attackEstimator, carriedWeapons } from "./attack-estimate.js";
import { tradeoffAmount } from "./attack/options.js";
import { formValues } from "./check.js";
import { wireQuickDialog } from "./check-dialog.js";
import { tickedRules } from "./feat-rules.js";
import { showsDefense } from "./targeting.js";

/** The dialog's typed modifier the read-out adds, as rollAttack stacks it (p98): one unnamed field since M187. */
const TYPED = ["unnamed"];

/**
 * An attack's estimate with the weapon against the target for the dialog's choices, worked out again only when
 * a choice it reads changes; null when there's none to make (no target, no token to attack from, a stand-in weapon the
 * estimate doesn't know, or the estimate failed).
 * @param {Actor} actor
 * @param {Item|null|undefined} weapon Null unarmed; undefined for an attack the estimate doesn't make (a shield bash).
 * @param {{token: Token, actor: Actor}|null} target
 * @param {Token|null} from
 * @param {object} [known] What the attack's roll has already read (attackEstimator's).
 * @returns {((choices: import("./attack-estimate.js").AttackChoices) => import("../rules/targeting.js").AttackEstimate|null)|null}
 */
function estimatorFor(actor, weapon, target, from, known) {
	// A shotgun clubbing is estimated as the heavy club it stands in for (This… is my Boom Stick!, p185; F-109).
	if (weapon === undefined || !target?.token || !from || (weapon && !weapon.clubbing && !carriedWeapons(actor).includes(weapon))) return null;
	let estimate = null;
	let last = { key: null, value: null };
	return (choices) => {
		// The trade-offs by amount: each one's rule never changes.
		const key = JSON.stringify({ ...choices, tradeoffs: choices.tradeoffs.map(({ tradeoff, amount }) => [tradeoff.index, amount]) });
		if (key === last.key) return last.value;
		let value = null;
		try {
			estimate ??= attackEstimator(actor, weapon, target, from, known);
			value = estimate(choices);
		} catch (err) {
			console.warn("Spycraft | the attack dialog's estimate", err);
		}
		last = { key, value };
		return value;
	};
}

/**
 * The dialog's choices the estimate reads (M209), as rollAttack reads its form: a field that isn't there, or is
 * switched off, is left to the map.
 * @param {(name: string) => HTMLInputElement|null} field
 * @param {{index: number, max: number}[]} tradeoffs As rollAttack lists them.
 * @param {() => Set<string>|string[]} [ruleBoxes] The refs of the rule boxes ticked.
 * @returns {import("./attack-estimate.js").AttackChoices}
 */
function dialogChoices(field, tradeoffs, ruleBoxes = () => []) {
	const live = (name) => {
		const input = field(name);
		return input && !input.disabled ? input : null;
	};
	const ticked = (name) => {
		const input = live(name);
		return input ? Boolean(input.checked) : undefined;
	};
	const number = (name) => Number(live(name)?.value) || 0;
	return {
		action: field("action")?.value ?? "standardAttack",
		trick: live("trick")?.value || "none",
		volleys: number("volleys"), surfaces: number("surfaces"),
		calledShot: { armor: live("armor")?.value ?? "", helmet: Boolean(ticked("helmet")) },
		distance: number("distance"),
		aim: ticked("aim"), brace: ticked("brace"), intoMelee: ticked("intoMelee"), outOfMelee: ticked("outOfMelee"), flanking: ticked("flanking"),
		twoHands: ticked("twoHands"), oneHand: ticked("oneHand"), improvised: ticked("improvised"),
		tradeoffs: tradeoffs.map((tradeoff) => ({ tradeoff, amount: tradeoffAmount(tradeoff, live(`tradeoff-${tradeoff.index}`)?.value) }))
			.filter(({ amount }) => amount),
		// The rule boxes ticked, by ref, sorted so the same boxes read the same.
		ticked: [...ruleBoxes()].sort()
	};
}

/**
 * Wire the attack dialog's read-out and fold. Called last in its render, after attack.js has wired the fields that
 * follow the action and trick, so their changes come first. The read-out is worked out again with the dialog's action
 * and trick, Distance, Aim, Brace, hands, improvised, melee fire, flanking and trade-offs (M209); an action the estimate
 * doesn't add up (ESTIMATED_ACTIONS) is counted only at the roll, and the read-out says so.
 * @param {HTMLElement|null} root The dialog's `.spycraft-attack-dialog`.
 * @param {{setPosition?: Function}|null} dialog
 * @param {object} input
 * @param {Actor} input.actor
 * @param {Item|null} input.weapon
 * @param {{token: Token, actor: Actor}|null} input.target
 * @param {Token|null} input.from The attacker's token.
 * @param {object[]} [input.tradeoffs] The dialog's trade-offs, as rollAttack lists them.
 * @param {object[]} [input.featToggles] The dialog's rule boxes (ruleToggles), whose ticks the read-out counts.
 * @param {object} [input.known] What rollAttack has already read: the target's situation, the roller and the rules.
 */
export function wireAttackDialog(root, dialog, { actor, weapon, target, from, tradeoffs = [], featToggles = [], known }) {
	if (!root?.isConnected) return;
	const estimator = estimatorFor(actor, weapon, target, from, known);
	const field = (name) => root.querySelector(`[name="${name}"]`);
	const ruleBoxes = () => tickedRules(formValues(root), featToggles);
	const startCover = field("cover")?.value ?? null;
	const showDefense = showsDefense();
	wireQuickDialog(root, dialog, {
		setting: SETTINGS.attackAdvancedOpen,
		readout: () => {
			const estimate = estimator?.(dialogChoices(field, tradeoffs, ruleBoxes));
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
			// An action that isn't rolled against Defense as a Standard Attack is (Cover Fire, a grapple) is counted at the roll.
			const other = !ESTIMATED_ACTIONS.includes(field("action")?.value ?? "standardAttack");
			return { bonus, modifiers: [...estimate.modifiers, ...typed], dc, against: "defense", chance, note: other ? t("spycraft.attack.readoutAction") : "" };
		}
	});
}
