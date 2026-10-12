/**
 * When the combat tracker pops out into a window of its own, and where. Pure:
 * module/apps/combat-window.js reads the world and does what these decide.
 * Ported from ../stonetop-pwd's Fight window (module/fight/fight-window.js).
 *
 * At the table the sidebar sits on Chat, where the rolls land, so the Combat
 * tab is somewhere nobody is looking once a fight begins. The window puts the
 * tracker in front of everyone instead.
 */

/** How wide the window first opens: a little wider than the sidebar. */
export const COMBAT_WINDOW_WIDTH = 340;

/** Clear space kept between the window and the top of the screen and the sidebar. */
const MARGIN = 16;

/**
 * @typedef {object} CombatSummary
 * @property {string} id
 * @property {string|null} sceneId  The combat's scene, or null for one shown on every scene.
 * @property {boolean} started
 */

/**
 * The started combat on the scene this reader is looking at: the one the
 * tracker is viewing when that counts, else the first that does. A combat
 * not linked to a scene counts on every scene, as core's tracker shows it there.
 * @param {CombatSummary[]} combats
 * @param {string|null} sceneId  The viewed scene.
 * @param {string|null} [viewedId]  The combat the tracker shows.
 * @returns {string|null} The combat's id.
 */
export function combatOnScene(combats, sceneId, viewedId = null) {
	const counts = (combat) => combat.started && (combat.sceneId === null || combat.sceneId === sceneId);
	const viewed = combats.find((combat) => combat.id === viewedId);
	if (viewed && counts(viewed)) return viewed.id;
	return combats.find(counts)?.id ?? null;
}

/**
 * What to do with this reader's window now.
 *  - Once per combat: a redraw of the same combat never reopens a window they closed.
 *  - A player waits until they can see someone in it, so a GC's ambush of hidden tokens isn't announced.
 *  - Closed by the reader, it stays closed for that combat, across a reload too.
 *  - It closes when this scene has no started combat any more, however it was opened.
 *  - `auto` off stops the opening. The closing stays.
 * @param {string|null} decided  The combat the window was last decided for, opened or left shut.
 * @param {object} p
 * @param {string|null} p.combatId  The started combat on this reader's scene.
 * @param {boolean} p.canSeeSomeone  Whether this reader can see anyone in it (a GC always can).
 * @param {boolean} p.auto  Whether this reader wants the window to open by itself.
 * @param {string|null} [p.closedId]  The combat this reader last closed the window on.
 * @returns {{decided: string|null, action: "open"|"close"|null}}
 */
export function combatWindowStep(decided, { combatId, canSeeSomeone, auto, closedId = null }) {
	if (combatId === decided) return { decided, action: null };
	if (!combatId || !canSeeSomeone) return { decided: null, action: decided ? "close" : null };
	return { decided: combatId, action: auto && closedId !== combatId ? "open" : null };
}

/**
 * Where the window opens: where this reader last left it, else at the top of
 * the screen against the sidebar, clear of the chat notices that stack at the
 * bottom of that edge. Kept on screen, so a place saved on a bigger monitor
 * can't open it out of reach. Its height fits its content, as core's pop-out does.
 * @param {object} p
 * @param {{left?: number, top?: number, width?: number}} [p.saved]
 * @param {{width: number, height: number}} p.viewport
 * @param {number|null} [p.sidebarLeft]  The sidebar's left edge, when there is one.
 * @returns {{left: number, top: number, width: number}}
 */
export function combatWindowPlacement({ saved = {}, viewport, sidebarLeft = null }) {
	const number = (value) => (Number.isFinite(value) ? value : null);
	const width = Math.max(1, Math.min(number(saved?.width) ?? COMBAT_WINDOW_WIDTH, viewport.width));
	const right = number(sidebarLeft) ?? viewport.width;
	const left = number(saved?.left) ?? right - width - MARGIN;
	const top = number(saved?.top) ?? MARGIN;
	return {
		left: Math.round(Math.min(Math.max(0, left), Math.max(0, viewport.width - width))),
		top: Math.round(Math.min(Math.max(0, top), Math.max(0, viewport.height - MARGIN * 3))),
		width: Math.round(width)
	};
}
