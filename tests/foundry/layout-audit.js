/**
 * The layout audit: words that sit off the middle of what they're centred in, measured in the page.
 *
 * A port of the text-centring skill's centre-audit.js for the smoke suite (layout.smoke.js), with
 * additions the skill's copy can't see:
 *  - a tick row: a checkbox or radio beside its words, as in the builder's proficiency grid;
 *  - a mixed line: the entries of one flex row whose words share a line, whatever their class, so
 *    a muted "Forte" is held to the same middle as the proficiency beside it. A grid that centres its items
 *    (align-items: center) is held the same way along each of its rows, and a tick among them to the words beside it,
 *    as a campaign quality's cell holds its tick, name and XP pill;
 *  - a bar of cells: a grid that draws a box and lays its cells in one row, like the conflict's Lead bar, holds the
 *    words of a cell that holds nothing else on the middle of the cell's box, as a chip does;
 *  - a field's neighbours: a button or select beside a text field, in one flex row, is the field's height, if it
 *    draws a box (a bare icon button has no height to match);
 *  - a run of chips: chips of one kind beside each other in one row stand one height. Foundry's margin under every list
 *    entry but the last, in a row that stretches its entries, draws the last one taller. `off` is how far the chip's
 *    height is from the first one's;
 *  - a scroller's foot: a window's scrolling part with nothing drawn below it runs to the window's bottom edge, so
 *    what scrolls isn't cut off a strip of the window's padding above the edge. Its own padding keeps its last line
 *    clear. `off` is the strip, in pixels. A framed panel stands off the foot by the body's top padding instead, so its
 *    frame is whole, and `off` is how far it misses that;
 *  - a scroller's edge: the same scroller, with nothing drawn beside it on the right, runs to the window's right
 *    edge, so its scrollbar sits there, as the agent sheet's does. `off` is the strip, in pixels;
 *  - a scroller's seam: any scroller that's cut off, with a part close under it ruled across its top (a footer), meets
 *    the rule, so what scrolls is cut off at the rule, not a strip of blank window above it. `off` is the strip, in
 *    pixels;
 *  - a heading's button: a boxed button in a heading ruled underneath stands at least RULE_CLEARANCE above the rule.
 *    `off` is how far short of it the button falls;
 *  - a stack of fields: a boxed field or control with another under it (two selects in a form's rows) stands at least
 *    STACK_GAP above it, so their edges don't touch. `off` is how far short of it the gap falls;
 *  - a scroller's sides: a box that scrolls (up and down, or both ways) holds what's in it to its width, so it draws no
 *    sideways scrollbar. A box made to scroll up and down scrolls sideways too in CSS, so a row a pixel too wide or a
 *    fold's turned caret gets a scrollbar. `off` is how far its contents stand past its width, in whole pixels;
 *  - a hanging rule: a part's closing rule (a row's hairline along its foot alone, or an <hr>) with nothing drawn
 *    between it and a heading under it. The heading starts what follows, so the rule is clutter. `off` is 1 for each.
 *
 * Each finding is { kind, path, text, off }, with `off` in CSS pixels and + meaning the words sit low. Words
 * are centred on their capitals (or on the x-height, for all-lowercase words), found from the font's own
 * metrics, not from the line box: the eye reads a word's middle there.
 */

/** How far off each kind may sit, in CSS pixels (the skill's limits; docs/design/classic-style.md). A field's
neighbour is held to its height, + meaning the neighbour is taller. */
export const LIMITS = { chip: 1, cell: 1, row: 1.5, tick: 1.5, line: 1, field: 1, height: 1, foot: 1, edge: 1, seam: 1, rule: 0, stack: 0, sideways: 0, hang: 0 };

/** The least gap between a heading's button and the rule under the heading, in CSS pixels. */
export const RULE_CLEARANCE = 2;
/** The least gap between a boxed field or control and the one under it, in CSS pixels: the Classic record's thinnest
hairline between ruled boxes (docs/design/classic-style.md). */
export const STACK_GAP = 2;
/** How far under a scroller a ruled part may stand and still be measured as its seam, in CSS pixels. */
const SEAM_REACH = 32;
/** How far apart two fields may stand and still be measured as a stack, in CSS pixels. */
const STACK_REACH = 24;
/** How far over a heading a rule may stand, with nothing between, and still hang over it, in CSS pixels. */
const HANG_REACH = 48;
/** A heading. */
const HEADING = "h1, h2, h3, h4, h5, h6, .spycraft-heading, [role=heading]";

const GLYPH = "i[class*='fa-'], svg, img, [class*=icon]:empty";
/** A field typed into on one line. */
const FIELD = "input:not([type=checkbox], [type=radio], [type=range], [type=color], [type=hidden], [type=button], [type=submit], [type=reset], [type=image], [type=file]), select:not([multiple], [size])";
/** A control that may stand beside a field. */
const CONTROL = "button, select, input[type=button], input[type=submit], input[type=reset], [role=button]";
const TICK = "input[type=checkbox], input[type=radio]";

const canvas = document.createElement("canvas").getContext("2d");
const metricsCache = new Map();

/** A font's ascent, cap height and x-height, from a canvas set in the same font. */
function fontMetrics(style) {
	const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
	if (!metricsCache.has(font)) {
		canvas.font = font;
		const capital = canvas.measureText("H");
		metricsCache.set(font, { ascent: capital.fontBoundingBoxAscent, cap: capital.actualBoundingBoxAscent, ex: canvas.measureText("x").actualBoundingBoxAscent });
	}
	return metricsCache.get(font);
}

const visible = (el) => el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) && el.getClientRects().length > 0;
const ownText = (el) => [...el.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());

/** The words an element shows as its label: its own text, or a lone child holding words. */
function label(el) {
	const own = ownText(el);
	if (own.length) return { node: own[0], holder: el };
	const words = [...el.children].filter((child) => !child.matches(`${GLYPH}, ${TICK}`) && visible(child) && child.textContent.trim());
	if (words.length !== 1 || words[0].children.length) return null;
	const inner = ownText(words[0]);
	return inner.length ? { node: inner[0], holder: words[0] } : null;
}

/** The middle of a label's letters, or null for words over more than one line. */
function lettersMiddle({ node, holder }) {
	const range = document.createRange();
	range.selectNodeContents(node);
	const rects = [...range.getClientRects()].filter((rect) => rect.width > 0);
	if (!rects.length || rects.some((rect) => Math.abs(rect.top - rects[0].top) > 1)) return null;
	const style = getComputedStyle(holder);
	const metrics = fontMetrics(style);
	const raw = node.textContent.trim();
	const words = style.textTransform === "uppercase" ? raw.toUpperCase() : style.textTransform === "lowercase" ? raw.toLowerCase() : raw;
	// Figures and signs ("+2", "15") stand as tall as capitals, so only words of lowercase letters centre on the x-height.
	const lower = /\p{Ll}/u.test(words) && !/\d/.test(words) && words === words.toLowerCase();
	// The rects are on the screen, under any transform (the canvas HUD's zoom); the font's metrics are in CSS pixels.
	// A difference under 5% is offsetHeight's rounding, not a transform.
	const drawn = holder.getBoundingClientRect().height / holder.offsetHeight;
	const scale = holder.offsetHeight && Math.abs(drawn - 1) > 0.05 ? drawn : 1;
	return rects[0].top + (metrics.ascent - (lower ? metrics.ex : metrics.cap) / 2) * scale;
}

/** A short path to an element, for the report. */
function path(el) {
	const parts = [];
	for (let node = el; node && parts.length < 3 && !node.classList?.contains("window-content"); node = node.parentElement) {
		parts.unshift(node.tagName.toLowerCase() + [...node.classList].filter((name) => !name.startsWith("theme")).slice(0, 2).map((name) => `.${name}`).join(""));
	}
	return parts.join(" > ");
}

/** Whether an element draws a box of its own: a border, or a fill unlike its parent's. A bare icon or link button
draws none, so it has no height to hold to a field's. */
function boxed(el) {
	const style = getComputedStyle(el);
	const edged = parseFloat(style.borderTopWidth) > 0 && style.borderTopStyle !== "none" && !/rgba?\(.*,\s*0\)$|transparent/.test(style.borderTopColor);
	const filled = style.backgroundColor !== "rgba(0, 0, 0, 0)" && style.backgroundColor !== getComputedStyle(el.parentElement).backgroundColor;
	return edged || filled;
}

/** A chip: a one-line box with its own edge, a border or a fill, and rounded corners. */
function isChip(el, style) {
	if (/^(INPUT|SELECT|TEXTAREA|TD|TH|UL|OL|SECTION|FORM|HEADER|FOOTER|NAV|ASIDE|ARTICLE|LABEL)$/.test(el.tagName)) return false;
	const rect = el.getBoundingClientRect();
	if (el.tagName === "LI" && parseFloat(style.borderTopLeftRadius) < rect.height / 2) return false;
	if (rect.height > parseFloat(style.fontSize) * 2.4 || rect.height < 8) return false;
	const edged = parseFloat(style.borderTopWidth) > 0 && parseFloat(style.borderBottomWidth) > 0 && style.borderTopStyle !== "none" && !/rgba?\(.*,\s*0\)$|transparent/.test(style.borderTopColor);
	const filled = style.backgroundColor !== "rgba(0, 0, 0, 0)" && style.backgroundColor !== getComputedStyle(el.parentElement).backgroundColor;
	return (edged || filled) && parseFloat(style.borderTopLeftRadius) > 0;
}

/** A font's content-area ascent and descent, and a glyph's inked ascent and descent, from a canvas. */
function glyphMetrics(style, glyph) {
	canvas.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
	const m = canvas.measureText(glyph);
	return { ascent: m.fontBoundingBoxAscent, descent: m.fontBoundingBoxDescent, inkUp: m.actualBoundingBoxAscent, inkDown: m.actualBoundingBoxDescent };
}

/** How far above and below the baseline an inline box of this font and line height reaches. */
function inlineReach(style, glyph = "H") {
	const m = glyphMetrics(style, glyph);
	const lineHeight = parseFloat(style.lineHeight) || (m.ascent + m.descent);
	const half = (lineHeight - (m.ascent + m.descent)) / 2;
	return { above: m.ascent + half, below: m.descent + half, ...m };
}

/**
 * The middle of a checkbox's or radio's drawn square. Foundry draws it as a Font Awesome glyph, inline in the
 * input's ::before, on one line with the input's own strut, so the square stands on that line's baseline: the
 * line's top is the input's content top, and the baseline sits as far below it as the taller of the two reaches.
 */
function tickMiddle(input) {
	const box = input.getBoundingClientRect();
	const before = getComputedStyle(input, "::before");
	const content = before.content.replace(/^"|"$/g, "");
	if (before.display !== "inline" || !content || content === "none") return (box.top + box.bottom) / 2;
	const style = getComputedStyle(input);
	const glyph = inlineReach(before, content);
	const strut = inlineReach(style);
	const baseline = box.top + parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop) + Math.max(glyph.above, strut.above);
	return baseline - (glyph.inkUp - glyph.inkDown) / 2;
}

const round = (value) => Math.round(value * 10) / 10;

/**
 * Whether an element, or one it sits in, is turned, like a briefing's rubber stamps. Its boxes are then the turned
 * box's bounds, not its edges, so its words' middle can't be read from them; it's left out.
 */
function turned(el, root) {
	for (let node = el; node && node !== root.parentElement; node = node.parentElement) {
		const style = getComputedStyle(node);
		if (style.rotate && style.rotate !== "none" && parseFloat(style.rotate) !== 0) return true;
		const matrix = style.transform.match(/^matrix\(([^)]+)\)/)?.[1].split(",").map(Number);
		if (matrix && (Math.abs(matrix[1]) > 1e-6 || Math.abs(matrix[2]) > 1e-6)) return true;
	}
	return false;
}

/** How many lines of words an element shows, counted from its visible text's line boxes. */
function textLines(el) {
	const lines = [];
	const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		if (!node.textContent.trim() || !visible(node.parentElement)) continue;
		const range = document.createRange();
		range.selectNodeContents(node);
		for (const rect of range.getClientRects()) {
			if (rect.width === 0) continue;
			// Boxes overlapping by more than half the shorter one are on one line, whatever their type size.
			if (!lines.some((line) => Math.min(line.bottom, rect.bottom) - Math.max(line.top, rect.top) > Math.min(line.height, rect.height) / 2)) lines.push(rect);
		}
	}
	return lines.length;
}

/**
 * What stands furthest past a scroller's content box on the right, for a sideways finding: an in-flow box's margin
 * edge, or a placed or turned box's own edge, and words wider than their box. A scroller counts its end padding after
 * its in-flow content, so a row reaching into that padding already scrolls.
 */
function overhang(scroller) {
	const style = getComputedStyle(scroller);
	const box = scroller.getBoundingClientRect();
	const content = box.left + scroller.clientLeft + scroller.clientWidth - parseFloat(style.paddingRight);
	const reach = [];
	// A box that clips what's in it (a screen reader's words) holds them in.
	const clipped = (el) => {
		for (let up = el.parentElement; up && up !== scroller; up = up.parentElement) if (getComputedStyle(up).overflowX !== "visible") return true;
		return false;
	};
	for (const el of scroller.querySelectorAll("*")) {
		if (!visible(el) || clipped(el)) continue;
		const cs = getComputedStyle(el);
		const placed = /absolute|fixed/.test(cs.position) || turned(el, scroller);
		const rect = el.getBoundingClientRect();
		reach.push({ el, right: rect.right + (placed ? 0 : Math.max(0, parseFloat(cs.marginRight) || 0)) });
		// A placed ::before or ::after (a Classic button's press square) reaches as far as its right offset lets it.
		if (cs.position !== "static") {
			for (const which of ["::before", "::after"]) {
				const ps = getComputedStyle(el, which);
				if (ps.content === "none" || ps.position !== "absolute" || !ps.right.endsWith("px")) continue;
				reach.push({ el, right: rect.right - parseFloat(cs.borderRightWidth) - parseFloat(ps.right), pseudo: which });
			}
		}
		if (cs.overflowX !== "visible") continue;
		for (const node of ownText(el)) {
			const range = document.createRange();
			range.selectNodeContents(node);
			reach.push({ el, right: range.getBoundingClientRect().right, words: true });
		}
	}
	const past = reach.filter((entry) => entry.right > content + 0.01).sort((a, b) => b.right - a.right).slice(0, 3);
	return past.map(({ el, right, words, pseudo }) => `${path(el)}${words ? " (its words)" : pseudo ?? ""} +${Math.round((right - content) * 100) / 100}px`).join("; ") || "nothing past its content box";
}

/** Whether a grid's item is centred in its row: it sets align-self: center, or leaves it to a grid that centres. */
function centredInRow(child, gridStyle) {
	const self = getComputedStyle(child).alignSelf;
	return /center/.test(self) || (/auto|normal/.test(self) && /center/.test(gridStyle.alignItems));
}

/** The nearest box that clips an element (scrolls or hides what overflows it), or null. */
const clipper = (el) => {
	for (let up = el.parentElement; up; up = up.parentElement) if (getComputedStyle(up).overflowY !== "visible") return up;
	return null;
};

/** Whether a style draws a rule on one side. */
export const drawsRule = (style, side) => parseFloat(style[`border${side}Width`]) > 0 && style[`border${side}Style`] !== "none"
	&& !/rgba?\(.*,\s*0\)$|transparent/.test(style[`border${side}Color`]);

/**
 * Rules that hang over a heading: a part closed by a rule along its foot only (a row's hairline, not a framed box's
 * edge), or an <hr>, with a heading below it and nothing drawn in between, across where they overlap. Each is reported
 * once, as a "hang" with `off` 1.
 * @param {Element} root
 * @param {Function} report auditLayout's.
 */
function hangingRules(root, report) {
	const headings = [...root.querySelectorAll(HEADING)].filter((heading) => visible(heading) && heading.textContent.trim() && !turned(heading, root));
	if (!headings.length) return;
	const all = [...root.querySelectorAll("*")].filter(visible);
	// What draws something: words of its own, a picture or control, or a box of its own.
	const draws = all.filter((el) => ownText(el).length || el.matches(`${GLYPH}, ${TICK}, ${FIELD}, ${CONTROL}, textarea, canvas, hr`) || boxed(el));
	// A row's rule: a list entry's, a table row's or one of a run of like parts each ruled underneath, not a heading's
	// own underline, a band's edge (a title bar, a tab bar) or one entry marked among others (the conflict's step).
	const ruledBelow = (el) => drawsRule(getComputedStyle(el), "Bottom");
	const inRun = (el) => {
		const row = el.matches("td, th") ? el.parentElement : el;
		const kin = [...(row.parentElement?.children ?? [])].filter((other) => other !== row && visible(other));
		if (!kin.length) return row.matches("li, tr, dl > div, [data-ruled-columns] > *");
		return kin.some((other) => other.tagName === row.tagName && (row.tagName === "TR" ? [...other.children].some(ruledBelow) : ruledBelow(other)));
	};
	// A row with another of its list under it, in its column, isn't the last: the rule is between them, though the one
	// under it be an empty entry line.
	const rowBelow = (el) => {
		const row = el.matches("td, th") ? el.parentElement : el;
		const box = row.getBoundingClientRect();
		const after = [];
		for (let next = row.nextElementSibling; next; next = next.nextElementSibling) after.push(next);
		return after.some((next) => {
			if (!visible(next)) return false;
			const r = next.getBoundingClientRect();
			return r.top >= box.bottom - 1 && r.left < box.right - 1 && r.right > box.left + 1;
		});
	};
	const rules = [];
	for (const el of all) {
		const style = getComputedStyle(el);
		const lone = el.tagName === "HR" || (drawsRule(style, "Bottom") && !drawsRule(style, "Top") && !drawsRule(style, "Left") && !drawsRule(style, "Right")
			&& !el.matches(HEADING) && inRun(el) && !rowBelow(el));
		if (!lone) continue;
		const rect = el.getBoundingClientRect();
		rules.push({ el, left: rect.left, right: rect.right, y: el.tagName === "HR" ? (rect.top + rect.bottom) / 2 : rect.bottom });
	}
	for (const heading of headings) {
		const h = heading.getBoundingClientRect();
		for (const rule of rules) {
			if (rule.el.contains(heading) || heading.contains(rule.el) || clipper(rule.el) !== clipper(heading)) continue;
			const left = Math.max(rule.left, h.left);
			const right = Math.min(rule.right, h.right);
			if (right - left < 24 || rule.y > h.top + 0.5 || h.top - rule.y > HANG_REACH) continue;
			const between = draws.some((el) => {
				if (el === rule.el || el.contains(rule.el) || el.contains(heading) || rule.el.contains(el) || heading.contains(el)) return false;
				const r = el.getBoundingClientRect();
				return r.bottom > rule.y + 0.5 && r.top < h.top - 0.5 && r.right > left + 0.5 && r.left < right - 0.5;
			});
			if (!between) report("hang", rule.el, `a rule ${round(h.top - rule.y)}px over "${heading.textContent.trim().slice(0, 30)}"`, 1);
		}
	}
}

/**
 * Every place under `root` whose words sit further off their middle than LIMITS allows.
 * @param {Element} root
 * @param {{ all?: boolean }} [options]  all: report every measurement, not only those over the limits.
 * @returns {{ kind: string, path: string, text: string, off: number, over: boolean }[]} `over`: past its limit, which the
 *   rounded `off` can't always say.
 */
export function auditLayout(root, { all = false } = {}) {
	const found = [];
	const report = (kind, el, text, off) => {
		const over = Math.abs(off) > LIMITS[kind];
		if ((all || over) && !turned(el, root)) found.push({ kind, path: path(el), text, off: round(off), over });
	};
	for (const el of root.querySelectorAll("*")) {
		if (!visible(el) || el.matches(`${GLYPH}, ${TICK}`) || el.closest("svg")) continue;
		const words = label(el);
		const middle = words && lettersMiddle(words);
		if (middle == null) continue;
		const style = getComputedStyle(el);
		const text = words.node.textContent.trim().slice(0, 30);
		if (isChip(el, style)) {
			const rect = el.getBoundingClientRect();
			const boxMiddle = (rect.top + parseFloat(style.borderTopWidth) + rect.bottom - parseFloat(style.borderBottomWidth)) / 2;
			report("chip", el, text, middle - boxMiddle);
			// A caption beside the chip's words, often smaller (a skill pill's "STR" before its "+3"), holds the same middle.
			for (const child of el.children) {
				// A child that's a chip itself (a tag in a tab's button) is held to its own box, not this one.
				if (child.children.length || child.matches(`${GLYPH}, ${TICK}`) || !visible(child) || isChip(child, getComputedStyle(child))) continue;
				const [node] = ownText(child);
				if (!node || node === words.node) continue;
				const inner = lettersMiddle({ node, holder: child });
				if (inner != null) report("chip", child, node.textContent.trim().slice(0, 30), inner - boxMiddle);
			}
		}
		if (/flex|grid/.test(style.display) && style.flexDirection.startsWith("column")) continue;
		const range = document.createRange();
		range.selectNodeContents(words.node);
		const line = range.getBoundingClientRect();
		const beside = (rect) => rect.bottom >= line.top && rect.top <= line.bottom;
		// A tick beside its words: a label holding a checkbox, or a checkbox just before the words' holder.
		const tick = [...el.children].find((child) => child.matches(TICK) && visible(child));
		if (tick && beside(tick.getBoundingClientRect())) report("tick", el, text, middle - tickMiddle(tick));
		const glyph = [...el.children].find((child) => child.matches(GLYPH) && visible(child));
		if (!glyph) continue;
		const g = glyph.getBoundingClientRect();
		if (g.height < 6 || g.height > parseFloat(style.fontSize) * 2.2 || !beside(g)) continue;
		report("row", el, text, middle - (g.top + g.bottom) / 2);
	}

	// The entries of a flex row whose words share a line: their letters share a middle, whatever each entry's class.
	// A row set on its baseline, like a label and its value written on a rule, holds them to one baseline instead.
	// A grid's items are held so only where they're centred in their rows: a grid that stretches or starts them lays out
	// columns of separate boxes, whose words needn't line up. A tick among a grid's items is held to the words beside it
	// (a tick in a flex row is its label's, measured above).
	for (const row of root.querySelectorAll("*")) {
		if (!visible(row)) continue;
		const style = getComputedStyle(row);
		const grid = /grid/.test(style.display);
		if (grid ? !/center/.test(style.alignItems) : (!/flex/.test(style.display) || style.flexDirection.startsWith("column"))) continue;
		const onBaseline = !grid && /baseline/.test(style.alignItems);
		const entries = [];
		for (const child of row.children) {
			if (!visible(child) || (grid && !centredInRow(child, style))) continue;
			if (grid && child.matches(TICK)) {
				entries.push({ child, middle: tickMiddle(child), rect: child.getBoundingClientRect(), tick: true });
				continue;
			}
			if (child.matches(`${GLYPH}, ${TICK}`)) continue;
			// An entry of several lines, such as a name over its details, is centred as a block, not on one line.
			if (textLines(child) > 1) continue;
			const words = [child, ...child.querySelectorAll("*")].map(label).find(Boolean);
			const middle = words && lettersMiddle(words);
			if (middle == null) continue;
			const range = document.createRange();
			range.selectNodeContents(words.node);
			const rect = range.getBoundingClientRect();
			const at = onBaseline ? rect.top + fontMetrics(getComputedStyle(words.holder)).ascent : middle;
			entries.push({ child, middle: at, rect, text: words.node.textContent.trim().slice(0, 30) });
		}
		// Entries on one visual line: their words' boxes overlap by more than half the shorter one.
		const lines = [];
		for (const entry of entries) {
			const line = lines.find((group) => group.some(({ rect }) => Math.min(rect.bottom, entry.rect.bottom) - Math.max(rect.top, entry.rect.top) > Math.min(rect.height, entry.rect.height) / 2));
			if (line) line.push(entry);
			else lines.push([entry]);
		}
		for (const line of lines) {
			const words = line.filter(({ tick }) => !tick);
			const [first] = words;
			if (!first) continue;
			for (const { child, middle } of line.filter(({ tick }) => tick)) report("tick", child, `a tick beside "${first.text}"`, first.middle - middle);
			if (words.length < 2) continue;
			const worst = words.reduce((a, b) => (Math.abs(b.middle - first.middle) > Math.abs(a.middle - first.middle) ? b : a));
			// A line whose entries share a middle exactly is still measured (all), held against its second entry.
			const other = worst !== first ? worst : words[1];
			if (worst !== first || all) report("line", other.child, `${other.text}" against "${first.text}`, other.middle - first.middle);
		}
	}
	// A bar of cells: a grid that draws a box (a border or a fill) and lays its cells in one row. A cell that holds
	// nothing but one line of its own words holds them on the middle of its box, as a chip does. A chip is measured above.
	for (const bar of root.querySelectorAll("*")) {
		if (bar.children.length < 2 || !visible(bar) || !/grid/.test(getComputedStyle(bar).display) || !boxed(bar)) continue;
		const cells = [...bar.children].filter(visible);
		// Where each cell's area starts: its margin's top edge (the Lead's own cell stands in from its edges).
		const top = (cell) => cell.getBoundingClientRect().top - parseFloat(getComputedStyle(cell).marginTop);
		if (cells.length < 2 || cells.some((cell) => Math.abs(top(cell) - top(cells[0])) > 1)) continue;
		for (const cell of cells) {
			const [node] = ownText(cell);
			if (!node || cell.children.length) continue;
			const cs = getComputedStyle(cell);
			if (isChip(cell, cs)) continue;
			const middle = lettersMiddle({ node, holder: cell });
			if (middle == null) continue;
			const rect = cell.getBoundingClientRect();
			report("cell", cell, node.textContent.trim().slice(0, 30), middle - (rect.top + parseFloat(cs.borderTopWidth) + rect.bottom - parseFloat(cs.borderBottomWidth)) / 2);
		}
	}
	// A field and the buttons beside it: in a flex row, a control on the field's line is the field's height, so the
	// row reads as one bar (CLAUDE.md, "Layout"). Only the row's own entries are held to it.
	for (const row of root.querySelectorAll("*")) {
		if (!visible(row)) continue;
		const style = getComputedStyle(row);
		if (!/flex/.test(style.display) || style.flexDirection.startsWith("column")) continue;
		const entries = [...row.children].filter(visible);
		for (const field of entries.filter((child) => child.matches(FIELD))) {
			const f = field.getBoundingClientRect();
			for (const control of entries) {
				if (control === field || !control.matches(CONTROL) || control.matches(GLYPH) || !boxed(control)) continue;
				const c = control.getBoundingClientRect();
				if (c.bottom <= f.top || c.top >= f.bottom) continue;
				const text = (control.textContent.trim() || control.getAttribute("aria-label") || control.tagName.toLowerCase()).slice(0, 30);
				report("field", control, `"${text}" beside a field of ${round(f.height)}px`, c.height - f.height);
			}
		}
	}
	// Chips of one kind beside each other in one row stand one height: no chip is stretched into the margin another has.
	for (const row of root.querySelectorAll("*")) {
		if (row.children.length < 2 || !visible(row)) continue;
		const style = getComputedStyle(row);
		if (!/flex|grid/.test(style.display) || (/flex/.test(style.display) && style.flexDirection.startsWith("column"))) continue;
		const chips = [...row.children].filter((child) => visible(child) && child.textContent.trim() && textLines(child) === 1 && isChip(child, getComputedStyle(child)));
		const firsts = [];
		for (const chip of chips) {
			const rect = chip.getBoundingClientRect();
			const kind = `${chip.tagName} ${chip.classList[0] ?? ""}`;
			const first = firsts.find((other) => other.kind === kind && Math.min(other.rect.bottom, rect.bottom) - Math.max(other.rect.top, rect.top) > Math.min(other.rect.height, rect.height) / 2);
			if (!first) firsts.push({ kind, rect, chip });
			else report("height", chip, `"${chip.textContent.trim().slice(0, 30)}" ${round(rect.height)}px beside "${first.chip.textContent.trim().slice(0, 30)}" ${round(first.rect.height)}px`, rect.height - first.rect.height);
		}
	}
	// A scroller at the window's foot runs to its bottom edge (CLAUDE.md, "Layout"). Only the outermost scroller under
	// the window's body is held to it, and only with nothing drawn below it: a footer or a row of buttons is the foot.
	// A body that scrolls itself holds its padding inside, and a part placed out of the flow (the tab rail) is no foot.
	const scrolls = (el) => /auto|scroll/.test(getComputedStyle(el).overflowY);
	for (const el of [root, ...root.querySelectorAll("*")]) {
		if (!visible(el) || el.matches("textarea, select, input") || !scrolls(el)) continue;
		if (/absolute|fixed/.test(getComputedStyle(el).position)) continue;
		// The system's own windows: core's (a Journal holding a briefing page) keep core's layout.
		const content = el.parentElement?.closest(".spycraft > .window-content");
		if (!content) continue;
		let inner = false;
		for (let up = el.parentElement; up && up !== content.parentElement; up = up.parentElement) inner ||= scrolls(up);
		const rect = el.getBoundingClientRect();
		if (rect.height < 40) continue;
		const box = content.getBoundingClientRect();
		const contentStyle = getComputedStyle(content);
		const edge = box.bottom - parseFloat(contentStyle.borderBottomWidth);
		const others = [...content.querySelectorAll("*")].filter((other) => !el.contains(other) && !other.contains(el) && visible(other));
		const under = (r) => r.height > 0 && r.top >= rect.bottom - 0.5 && r.top < edge - 0.5 && r.left < rect.right - 0.5 && r.right > rect.left + 0.5;
		// A part ruled across its top under a scroller that's cut off meets it: what scrolls is cut off at the rule, not a
		// strip of blank window above it. The nearest part below, if it's ruled on top only (a boxed button isn't a rule),
		// is held to it; any scroller, a window's or one inside it. A part well clear of it is no seam.
		if (el.scrollHeight > el.clientHeight + 1) {
			let nearest = null;
			for (const other of others) {
				const r = other.getBoundingClientRect();
				if (!under(r)) continue;
				if (!nearest || r.top < nearest.top - 0.5 || (Math.abs(r.top - nearest.top) <= 0.5 && nearest.el.contains(other))) nearest = { el: other, top: r.top };
			}
			const ruled = (style) => parseFloat(style.borderTopWidth) > 0 && style.borderTopStyle !== "none" && !(parseFloat(style.borderBottomWidth) > 0 && style.borderBottomStyle !== "none");
			if (nearest && nearest.top - rect.bottom < SEAM_REACH) {
				// The rule may be on the nearest part or on one it sits in, flush with it.
				let ruleEl = null;
				for (let up = nearest.el; up && up !== content && !up.contains(el); up = up.parentElement) {
					if (Math.abs(up.getBoundingClientRect().top - nearest.top) > 0.5) break;
					if (ruled(getComputedStyle(up))) ruleEl = up;
				}
				if (ruleEl) report("seam", ruleEl, `its rule stands ${round(nearest.top - rect.bottom)}px under the scroller`, nearest.top - rect.bottom);
			}
		}
		if (inner) continue;
		// Drawn below it inside the window: a part scrolled out of view past the edge, in a scroller beside it, isn't, and
		// nor is a part beside it (the open tab's rows level with the rail's foot).
		if (others.some((other) => under(other.getBoundingClientRect()))) continue;
		// A framed panel draws its own edge, so it stands off the foot by the gap the body keeps over its top, its frame
		// whole (the agent sheet's rail).
		const framed = el.matches(".spycraft-ops__panel, .spycraft-panel");
		const gap = framed ? parseFloat(contentStyle.paddingTop) : 0;
		report("foot", el, framed ? `stands ${round(edge - rect.bottom)}px off the window's foot, not ${round(gap)}px` : `scrolls ${round(edge - rect.bottom)}px above the window's foot`, edge - rect.bottom - gap);
		// The same scroller, with nothing drawn beside it on the right, runs to the window's right edge, so its
		// scrollbar sits there as the agent sheet's does. A tab rail hung outside the window isn't beside it.
		const right = box.right - parseFloat(contentStyle.borderRightWidth);
		const beside = others.some((other) => {
			const r = other.getBoundingClientRect();
			return r.width > 0 && r.left >= rect.right - 0.5 && r.left < right - 0.5 && r.bottom > rect.top && r.top < rect.bottom;
		});
		if (!beside) report("edge", el, `scrolls ${round(right - rect.right)}px in from the window's right edge`, right - rect.right);
	}
	// A heading's button stands clear of the rule under the heading. A bare icon button draws no edge to touch the line.
	for (const heading of root.querySelectorAll(HEADING)) {
		if (!visible(heading)) continue;
		const style = getComputedStyle(heading);
		const ruled = parseFloat(style.borderBottomWidth) > 0 && style.borderBottomStyle !== "none" && !/rgba?\(.*,\s*0\)$|transparent/.test(style.borderBottomColor);
		if (!ruled) continue;
		const line = heading.getBoundingClientRect().bottom - parseFloat(style.borderBottomWidth);
		for (const control of heading.querySelectorAll(CONTROL)) {
			if (!visible(control) || !boxed(control)) continue;
			const clearance = line - control.getBoundingClientRect().bottom;
			const text = (control.textContent.trim() || control.getAttribute("aria-label") || control.tagName.toLowerCase()).slice(0, 30);
			report("rule", control, `"${text}" ${round(clearance)}px above its heading's rule`, Math.max(0, RULE_CLEARANCE - clearance));
		}
	}
	// No rule hangs over a heading: a row's or part's closing rule with nothing drawn between it and a heading under it.
	// The heading starts what follows, so the rule is clutter (the Settings page's two columns each closed on one).
	hangingRules(root, report);
	// A field or control stands clear of the one under it: two boxes whose edges touch read as one (CLAUDE.md, "Layout").
	// Each is held to the nearest boxed piece above it that it overlaps across, in the same clipping box: a row scrolled
	// under a window's footer isn't stacked on the footer's button.
	const boxes = [...root.querySelectorAll(`${FIELD}, textarea, ${CONTROL}`)]
		.filter((el) => visible(el) && !el.matches(GLYPH) && boxed(el) && !turned(el, root))
		.map((el) => ({ el, rect: el.getBoundingClientRect(), clip: clipper(el) }))
		.filter(({ rect }) => rect.width > 0 && rect.height > 0);
	for (const lower of boxes) {
		let upper = null;
		for (const other of boxes) {
			if (other === lower || other.clip !== lower.clip || other.el.contains(lower.el) || lower.el.contains(other.el)) continue;
			const across = Math.min(other.rect.right, lower.rect.right) - Math.max(other.rect.left, lower.rect.left);
			// Above it: its foot no lower than this one's middle, and its top above this one's.
			if (across <= 2 || other.rect.top >= lower.rect.top || other.rect.bottom > (lower.rect.top + lower.rect.bottom) / 2) continue;
			if (!upper || other.rect.bottom > upper.rect.bottom) upper = other;
		}
		if (!upper) continue;
		const gap = lower.rect.top - upper.rect.bottom;
		if (gap > STACK_REACH) continue;
		const name = (el) => (el.tagName === "SELECT" ? el.selectedOptions[0]?.textContent : el.value || el.textContent)?.trim() || el.getAttribute("aria-label") || el.tagName.toLowerCase();
		report("stack", lower.el, `"${name(lower.el).slice(0, 30)}" ${round(gap)}px under "${name(upper.el).slice(0, 30)}"`, Math.max(0, STACK_GAP - gap));
	}
	// A scroller draws no sideways scrollbar: what's in it stays inside its width (CLAUDE.md, "Layout"). A field scrolls its
	// own words, so it's left out. The browser draws the bar when the rounded scrollWidth passes the rounded clientWidth, so
	// that's the test. (The smoke browser hides its scrollbars, so the bar's height can't be read instead.)
	for (const el of [root, ...root.querySelectorAll("*")]) {
		// Nearly every box is ruled out by its widths, before its style need be worked out.
		if (!all && el.scrollWidth <= el.clientWidth) continue;
		if (!visible(el) || el.matches("textarea, select, input") || !/auto|scroll/.test(getComputedStyle(el).overflowX)) continue;
		const over = el.scrollWidth - el.clientWidth;
		if (over > 0 || all) report("sideways", el, `scrolls ${over}px sideways${over > 0 ? `: ${overhang(el)}` : ""}`, over);
	}
	return found;
}
