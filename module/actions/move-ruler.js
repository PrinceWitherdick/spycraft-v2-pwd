import { moveBand } from "../rules/turn-panel.js";
import { touching } from "../rules/movement.js";
import { roundPace, stoppingSquares } from "./exertion.js";
import { combatantOf } from "./initiative.js";

/**
 * The drag ruler in a fight (M153): as a combatant's token is dragged, each step of the path takes the colour of the
 * movement action the round's movement would come to there (p327–328, p361): the bonus step, a Standard Move, the
 * second, a Run, or too far. On a square grid, a square beside an opponent who'd stop the move (p328) is marked. The
 * refusals stay where they were (module/actions/exertion.js); this only shows them coming.
 *
 * Unsure: written against v13's TokenRuler (`_getSegmentStyle`, `_getGridHighlightStyle`, a waypoint's `stage`,
 * `previous` and cumulative `measurement.distance`). Read v14's source on the Foundry machine; if a method isn't there,
 * the ruler is core's.
 */

/** The colour of each band, and of a square where an opponent stops the move. */
export const BAND_COLORS = Object.freeze({
	step: 0x4caf50, standard: 0x2f80ed, second: 0xe2b21c, run: 0xe8761e, over: 0xd23434, stop: 0xa23cc8
});

/**
 * The combatant a dragged token moves for, while its fight is under way.
 * @param {Token} token
 * @returns {Combatant|null}
 */
function fighting(token) {
	const combatant = token?.actor ? combatantOf(token.actor) : null;
	return combatant?.combat?.started && combatant.isOwner ? combatant : null;
}

/**
 * The feet of the path drawn so far that the round hasn't counted yet: core may show the move's history, whose feet
 * `travelled` already holds.
 * @param {object} waypoint
 * @returns {number}
 */
function plannedFeet(waypoint) {
	let passed = 0;
	for (let previous = waypoint.previous; previous; previous = previous.previous) {
		if (previous.stage === "passed") {
			passed = previous.measurement?.distance ?? 0;
			break;
		}
	}
	return Math.max(0, (waypoint.measurement?.distance ?? 0) - passed);
}

/**
 * What the bands are measured from while a token's fight is under way: the feet the round has counted and its pace.
 * @param {Token} token
 * @returns {{travelled: number, pace: object}|null}
 */
function bandFacts(token) {
	const combatant = fighting(token);
	return combatant ? { travelled: combatant.system.travelled, pace: roundPace(token.document, combatant) } : null;
}

/**
 * The band a waypoint lands in, or null where the ruler is core's.
 * @param {Token} token
 * @param {object} waypoint
 * @param {{travelled: number, pace: object}|null} [facts] bandFacts, when the caller already has them.
 * @returns {string|null}
 */
export function waypointBand(token, waypoint, facts = undefined) {
	if (!waypoint || waypoint.stage === "passed") return null;
	const { travelled, pace } = (facts === undefined ? bandFacts(token) : facts) ?? {};
	return pace ? moveBand(travelled + plannedFeet(waypoint), pace) : null;
}

/**
 * Make the ruler class, once Foundry's is there to extend.
 * @returns {typeof foundry.canvas.placeables.tokens.TokenRuler|null}
 */
function rulerClass() {
	const Base = foundry.canvas?.placeables?.tokens?.TokenRuler;
	if (!Base || typeof Base.prototype._getSegmentStyle !== "function") return null;
	return class SpycraftTokenRuler extends Base {
		/** @override */
		_getSegmentStyle(waypoint) {
			const style = super._getSegmentStyle(waypoint);
			const band = this.#band(waypoint);
			return band ? { ...style, color: BAND_COLORS[band] } : style;
		}

		/** @override */
		_getGridHighlightStyle(waypoint, offset) {
			const style = super._getGridHighlightStyle(waypoint, offset);
			const band = this.#band(waypoint);
			if (!band || !style) return style;
			return { ...style, color: this.#stops(offset) ? BAND_COLORS.stop : BAND_COLORS[band] };
		}

		/** One redraw's facts, kept until the redraw's synchronous pass is over. */
		#drawn;

		/**
		 * The facts every segment and square of one redraw shares, worked out once for it: the combatant, the pace and
		 * the opponents who stop a move scan the scene's tokens.
		 * @returns {{band: object|null, stopping?: object[]}}
		 */
		#facts() {
			if (!this.#drawn) {
				this.#drawn = { band: bandFacts(this.token) };
				queueMicrotask(() => { this.#drawn = undefined; });
			}
			return this.#drawn;
		}

		/**
		 * @param {object} waypoint
		 * @returns {string|null}
		 */
		#band(waypoint) {
			try {
				return waypointBand(this.token, waypoint, this.#facts().band);
			} catch (error) {
				console.error(error);
				return null;
			}
		}

		/**
		 * Whether a square of the path is beside an opponent who'd stop the move there (p328). Square grids only; the
		 * square the token starts in doesn't count, since moving away from an opponent is the step's or a Withdraw's.
		 * @param {{i: number, j: number}} offset
		 * @returns {boolean}
		 */
		#stops(offset) {
			const document = this.token.document;
			if (!offset || document.parent?.grid?.type !== CONST.GRID_TYPES.SQUARE) return false;
			const size = document.parent.grid.size;
			const square = { x: offset.j, y: offset.i };
			const start = { x: Math.floor(document.x / size), y: Math.floor(document.y / size) };
			if (square.x === start.x && square.y === start.y) return false;
			if (document.actor?.system.featEffects?.passOpponents) return false;
			const facts = this.#facts();
			facts.stopping ??= stoppingSquares(document);
			return facts.stopping.some((other) => touching(square, other));
		}
	};
}

/** Called during init: the system's ruler for tokens, where Foundry's can be extended. */
export function registerMoveRuler() {
	const Ruler = rulerClass();
	if (Ruler) CONFIG.Token.rulerClass = Ruler;
}
