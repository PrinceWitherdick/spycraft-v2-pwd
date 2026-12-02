/**
 * The attack dialog's read-out and Advanced fold (M185; templates/dialogs/attack.hbs, on M184's pieces in
 * module/actions/check-dialog.js). The read-out starts from the targeting readout's estimate of a Standard Attack with the
 * weapon as the map stands (module/actions/attack-estimate.js), adds the dialog's typed modifiers, and reads the cover
 * chosen; its odds are against the target's Defense with that cover (p329–331), unless the GC withholds the Defense.
 */
import { coverDefense } from "../rules/combat.js";
import { raisedCover } from "../rules/cover-feats.js";
import { hitChance } from "../rules/targeting.js";
import { SETTINGS } from "../settings.js";
import { carriedWeapons, estimateTargets } from "./attack-estimate.js";
import { wireQuickDialog } from "./check-dialog.js";
import { showsDefense } from "./targeting.js";

/** The dialog's typed modifier the read-out adds, as rollAttack stacks it (p98): one unnamed field since M187. */
const TYPED = ["unnamed"];

/**
 * A Standard Attack's estimate with the weapon against the target, or null when there's none to make (no target, no
 * token to attack from, a stand-in weapon the estimate doesn't know).
 * @param {Actor} actor
 * @param {Item|null|undefined} weapon Null unarmed; undefined for an attack the estimate doesn't make (a club, a bash).
 * @param {{token: Token, actor: Actor}|null} target
 * @param {Token|null} from
 * @returns {import("../rules/targeting.js").AttackEstimate|null}
 */
function estimateFor(actor, weapon, target, from) {
	if (weapon === undefined || !target?.token || !from) return null;
	try {
		if (weapon && !carriedWeapons(actor).includes(weapon)) return null;
		const [entry] = estimateTargets(actor, from, [target], { weapons: [weapon] });
		return entry.estimates[0];
	} catch (err) {
		console.warn("Spycraft | the attack dialog's estimate", err);
		return null;
	}
}

/**
 * Wire the attack dialog's read-out and fold. Called last in its render, after attack.js has wired the fields that
 * follow the action and trick, so their changes come first.
 * @param {HTMLElement|null} root The dialog's `.spycraft-attack-dialog`.
 * @param {{setPosition?: Function}|null} dialog
 * @param {object} input
 * @param {Actor} input.actor
 * @param {Item|null} input.weapon
 * @param {{token: Token, actor: Actor}|null} input.target
 * @param {Token|null} input.from The attacker's token.
 */
export function wireAttackDialog(root, dialog, { actor, weapon, target, from }) {
	if (!root?.isConnected) return;
	const estimate = estimateFor(actor, weapon, target, from);
	const field = (name) => root.querySelector(`[name="${name}"]`);
	const startCover = field("cover")?.value ?? null;
	const showDefense = showsDefense();
	wireQuickDialog(root, dialog, {
		setting: SETTINGS.attackAdvancedOpen,
		readout: () => {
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
			return { bonus, modifiers: [...estimate.modifiers, ...typed], dc, against: "defense", chance };
		}
	});
}
