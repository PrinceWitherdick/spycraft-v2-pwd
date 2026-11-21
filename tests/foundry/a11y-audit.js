/**
 * The accessibility audit (C1 in docs/plans/ui-style-audit.md): what a sheet's reader and its keyboard meet,
 * measured in the page. It reports and judges nothing; a11y.smoke.js gathers its records and
 * scripts/a11y-report.js counts them. Beside layout-audit.js, which measures where words sit.
 *
 * - auditText(root): every piece of text drawn, with its computed size and its contrast against what is
 *   really under it. Opacity is resolved: each element with opacity under 1 is painted as an isolated group,
 *   as the browser does, so a caption at 0.8 opacity on a box fill gets the colour it shows. A background
 *   image (a gradient banner) under the text makes the ratio uncertain, and the record says so.
 * - auditControls(root): every element that acts when pressed (data-action, a link, a button, a field, a
 *   tab, or the top of a pointer cursor's area): its box, the box that takes the press, its accessible name
 *   and its tooltip, and whether Enter or Space would press it without help (only native controls do).
 * - walkFocus(root, press): presses Tab through the window from its top and records each element that takes
 *   focus, in order, with its look focused against its look at rest: an outline or a box-shadow drawn is a
 *   ring; any other change is noted but isn't one. A focus that won't move on is a trap.
 * - fieldLooks(root, hover): each field's look hovered, for comparing with its focused look.
 *
 * WCAG 2.2's numbers: text 4.5:1, large text 3:1 (24px, or 18.66px bold); a target 24px square.
 */

/** The thresholds the report uses (WCAG 2.2 AA and the plan's type floor). */
export const THRESHOLDS = { contrast: 4.5, contrastLarge: 3, playable: 12, floor: 11, target: 24 };

const CONTROL = [
	"[data-action]", "a", "button", "[role=button]", "[role=tab]", "[tabindex]", "summary",
	"input:not([type=hidden])", "select", "textarea", "[contenteditable=true]"
].join(", ");
const NATIVE_FOCUS = /^(A|BUTTON|INPUT|SELECT|TEXTAREA|SUMMARY)$/;

const visible = (el) => el.checkVisibility?.({ opacityProperty: false, visibilityProperty: true }) && el.getClientRects().length > 0;
const round = (value, places = 1) => Math.round(value * 10 ** places) / 10 ** places;

/** A short path to an element, for the report (as layout-audit.js writes them). */
export function path(el) {
	const parts = [];
	for (let node = el; node && parts.length < 3 && !node.classList?.contains("window-content"); node = node.parentElement) {
		parts.unshift(node.tagName.toLowerCase() + [...node.classList].filter((name) => !name.startsWith("theme")).slice(0, 2).map((name) => `.${name}`).join(""));
	}
	return parts.join(" > ");
}

// ---------------------------------------------------------------- colour

const swatch = document.createElement("canvas");
swatch.width = swatch.height = 1;
const ink = swatch.getContext("2d", { willReadFrequently: true });
const parsed = new Map();

/** Any CSS colour (rgb(), color(srgb …), oklch(), a colour-mix's result) as { r, g, b, a } in sRGB, 0–255 and 0–1. */
export function parseColor(css) {
	if (!parsed.has(css)) {
		const rgb = css.match(/^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/);
		if (rgb) parsed.set(css, { r: +rgb[1], g: +rgb[2], b: +rgb[3], a: rgb[4] == null ? 1 : +rgb[4] });
		else {
			// The canvas resolves every colour syntax the browser knows; its alpha comes back in 1/255ths.
			ink.clearRect(0, 0, 1, 1);
			ink.fillStyle = "rgba(0, 0, 0, 0)";
			ink.fillStyle = css;
			ink.fillRect(0, 0, 1, 1);
			const [r, g, b, a] = ink.getImageData(0, 0, 1, 1).data;
			parsed.set(css, { r, g, b, a: a / 255 });
		}
	}
	return parsed.get(css);
}

const CLEAR = { r: 0, g: 0, b: 0, a: 0 };

/** Source over destination, both unpremultiplied. */
export function over(src, dst) {
	const a = src.a + dst.a * (1 - src.a);
	if (a === 0) return CLEAR;
	const mix = (s, d) => (s * src.a + d * dst.a * (1 - src.a)) / a;
	return { r: mix(src.r, dst.r), g: mix(src.g, dst.g), b: mix(src.b, dst.b), a };
}

/** WCAG relative luminance of an opaque colour. */
function luminance({ r, g, b }) {
	const channel = (value) => {
		const c = value / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** The WCAG contrast ratio of two opaque colours. */
export function contrast(a, b) {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

const hex = ({ r, g, b }) => `#${[r, g, b].map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;

/**
 * The colours an element's text and the ground under it show on screen. Every ancestor is a layer: its
 * background colour, then what's inside it, the whole faded by its opacity, so nested opacities multiply as
 * the browser's isolated groups do. What lies under the topmost layer is `base` (the page's own background).
 * Siblings drawn over or under the element (an absolutely placed banner) aren't seen: only ancestors are.
 * @returns {{ text: object, ground: object, opacity: number, image: boolean, opaque: boolean }}
 */
export function colours(el, styles = new Map()) {
	const style = (node) => {
		if (!styles.has(node)) styles.set(node, getComputedStyle(node));
		return styles.get(node);
	};
	const chain = [];
	for (let node = el; node && node.nodeType === Node.ELEMENT_NODE; node = node.parentElement) chain.unshift(node);
	let image = false;
	let opacity = 1;
	for (const node of chain) {
		const s = style(node);
		if (s.backgroundImage && s.backgroundImage !== "none") image = true;
		opacity *= parseFloat(s.opacity);
	}
	const paint = (index, leaf) => {
		const s = style(chain[index]);
		const inside = index === chain.length - 1 ? leaf : paint(index + 1, leaf);
		const group = over(inside, parseColor(s.backgroundColor));
		return { ...group, a: group.a * parseFloat(s.opacity) };
	};
	const page = parseColor(style(document.body).backgroundColor);
	const base = page.a === 1 ? page : over(page, { r: 255, g: 255, b: 255, a: 1 });
	const ground = paint(0, CLEAR);
	const text = paint(0, parseColor(style(el).color));
	return { text: over(text, base), ground: over(ground, base), opacity: round(opacity, 2), image, opaque: ground.a > 0.999 };
}

// ---------------------------------------------------------------- text

const large = (size, weight) => size >= 24 || (size >= 18.66 && weight >= 700);

/** One record for a piece of text drawn by `holder`. */
function textRecord(holder, words, styles) {
	const s = styles.get(holder) ?? getComputedStyle(holder);
	const size = parseFloat(s.fontSize);
	const weight = parseFloat(s.fontWeight) || (s.fontWeight === "bold" ? 700 : 400);
	const { text, ground, opacity, image, opaque } = colours(holder, styles);
	const ratio = contrast(text, ground);
	return {
		path: path(holder),
		header: Boolean(holder.closest(".window-header")),
		text: words.replace(/\s+/g, " ").trim().slice(0, 40),
		size: round(size, 2),
		weight,
		large: large(size, weight),
		ratio: round(ratio, 2),
		needs: large(size, weight) ? 3 : 4.5,
		fg: hex(text),
		bg: hex(ground),
		opacity,
		uncertain: image || !opaque ? (image ? "image" : "transparent") : null
	};
}

/**
 * Every piece of text drawn under `root`: each run of words in the page, and each field's value or
 * placeholder. Text in a hidden tab isn't drawn and isn't counted.
 */
export function auditText(root) {
	const styles = new Map();
	const found = [];
	const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		const holder = node.parentElement;
		if (!node.textContent.trim() || !holder || holder.closest("svg, style, script, template, option, select, textarea") || !visible(holder)) continue;
		const range = document.createRange();
		range.selectNodeContents(node);
		if (![...range.getClientRects()].some((rect) => rect.width > 0 && rect.height > 0)) continue;
		found.push({ kind: "text", ...textRecord(holder, node.textContent, styles) });
	}
	for (const field of root.querySelectorAll("input:not([type=hidden], [type=checkbox], [type=radio], [type=range], [type=color], [type=file], [type=image]), select, textarea")) {
		if (!visible(field)) continue;
		const words = field.tagName === "SELECT" ? field.selectedOptions[0]?.textContent ?? "" : field.value || field.placeholder;
		if (!words.trim()) continue;
		const record = textRecord(field, words, styles);
		if (!field.value && field.placeholder) {
			// A placeholder has its own colour; its ground is the field's.
			const placeholder = parseColor(getComputedStyle(field, "::placeholder").color);
			const ground = parseColor(record.bg);
			const shown = over(placeholder, ground);
			Object.assign(record, { fg: hex(shown), ratio: round(contrast(shown, ground), 2) });
		}
		found.push({ kind: field.value ? "value" : "placeholder", ...record });
	}
	return found;
}

// ---------------------------------------------------------------- controls

/** Text an element shows to assistive tech: its words, less what's aria-hidden or inert, and its images' alt text. */
function shownWords(el) {
	let words = "";
	for (const node of el.childNodes) {
		if (node.nodeType === Node.TEXT_NODE) words += node.textContent;
		else if (node.nodeType === Node.ELEMENT_NODE) {
			if (node.inert || node.getAttribute("aria-hidden") === "true" || /^(SCRIPT|STYLE|TEMPLATE)$/.test(node.tagName)) continue;
			if (node.tagName === "IMG") words += ` ${node.alt ?? ""} `;
			else if (/^(INPUT|SELECT|TEXTAREA)$/.test(node.tagName)) continue;
			else words += ` ${node.getAttribute("aria-label") ?? shownWords(node)} `;
		}
	}
	return words.replace(/\s+/g, " ").trim();
}

/**
 * An element's accessible name, by the main steps of the W3C's accname rules: aria-labelledby, aria-label,
 * a field's labels, an image's alt, its own words, then its title. Foundry's data-tooltip is no name.
 */
export function accessibleName(el) {
	const by = el.getAttribute("aria-labelledby");
	if (by) {
		const words = by.split(/\s+/).map((id) => document.getElementById(id)).filter(Boolean).map(shownWords).join(" ").trim();
		if (words) return words;
	}
	const label = el.getAttribute("aria-label")?.trim();
	if (label) return label;
	if (el.labels?.length) {
		const words = [...el.labels].map(shownWords).join(" ").trim();
		if (words) return words;
	}
	if (el.tagName === "IMG" && el.alt?.trim()) return el.alt.trim();
	if (!/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) {
		const words = shownWords(el);
		if (words) return words;
	}
	return (el.title || el.placeholder || "").trim();
}

/** Whether Enter or Space presses an element without a script listening for keys: only native controls. */
function nativePress(el) {
	if (el.tagName === "BUTTON" || el.tagName === "SUMMARY") return "enter+space";
	if (el.tagName === "A" && el.hasAttribute("href")) return "enter";
	if (el.tagName === "INPUT") return /^(checkbox|radio)$/.test(el.type) ? "space" : /^(button|submit|reset|image)$/.test(el.type) ? "enter+space" : "field";
	if (/^(SELECT|TEXTAREA)$/.test(el.tagName)) return "field";
	return null;
}

/** Whether an element can take focus at all (Tab order or not): it's natively focusable or has a tabindex. */
function focusable(el) {
	if (el.closest("[inert]") || el.disabled) return false;
	if (el.hasAttribute("tabindex")) return true;
	if (el.isContentEditable) return true;
	if (el.tagName === "A") return el.hasAttribute("href");
	return NATIVE_FOCUS.test(el.tagName);
}

/**
 * The controls under `root`. A tick inside a label takes presses on the label too, so its hit box is the
 * label's. A pointer cursor marks an element as pressable when its parent's cursor isn't one.
 */
export function auditControls(root) {
	const seen = new Set();
	const candidates = [...root.querySelectorAll(CONTROL)];
	for (const el of root.querySelectorAll("*")) {
		const cursor = getComputedStyle(el).cursor;
		if (cursor === "pointer" && getComputedStyle(el.parentElement).cursor !== "pointer" && !el.closest(CONTROL)) candidates.push(el);
	}
	const found = [];
	for (const el of candidates) {
		if (seen.has(el) || !visible(el)) continue;
		seen.add(el);
		const box = el.getBoundingClientRect();
		const label = el.matches("input") ? el.closest("label") : null;
		const hit = label ? label.getBoundingClientRect() : box;
		const tick = el.matches("input[type=checkbox], input[type=radio]");
		// A Foundry tick is drawn in the input's ::before at --checkbox-size, which can differ from its box.
		const drawn = tick ? parseFloat(getComputedStyle(el).getPropertyValue("--checkbox-size")) || null : null;
		found.push({
			path: path(el),
			header: Boolean(el.closest(".window-header")),
			tag: el.tagName.toLowerCase() + (el.type && el.tagName === "INPUT" ? `[${el.type}]` : ""),
			action: el.dataset.action ?? null,
			href: el.tagName === "A" ? el.hasAttribute("href") : null,
			role: el.getAttribute("role"),
			name: accessibleName(el).slice(0, 60),
			tooltip: el.dataset.tooltip ?? null,
			iconOnly: !shownWords(el).length && Boolean(el.querySelector("i, svg, img")),
			focusable: focusable(el),
			// A control switched off, or under an inert part, is meant to be out of reach for now.
			disabled: Boolean(el.disabled || el.closest("[inert]")),
			press: nativePress(el),
			width: round(box.width),
			height: round(box.height),
			hitWidth: round(hit.width),
			hitHeight: round(hit.height),
			drawn,
			pointer: !el.matches(CONTROL),
			element: el
		});
	}
	return found;
}

// ---------------------------------------------------------------- focus

const LOOK = ["outline-style", "outline-width", "outline-color", "outline-offset", "box-shadow", "border-top-color", "border-bottom-color", "background-color", "color", "text-decoration-line"];

/** The parts of an element's look that focus or hover may change, and its label's if it sits in one. */
export function look(el) {
	const own = getComputedStyle(el);
	const out = Object.fromEntries(LOOK.map((name) => [name, own.getPropertyValue(name)]));
	const label = el.matches("input") ? el.closest("label") : null;
	if (label) {
		const s = getComputedStyle(label);
		for (const name of LOOK) out[`label ${name}`] = s.getPropertyValue(name);
	}
	return out;
}

/** What differs between two looks. */
export const changed = (a, b) => Object.keys(a).filter((name) => a[name] !== b[name]);

/** Whether a look draws a ring: an outline of some width, or a box-shadow, on the element or its label. */
function ringIn(focused, rest) {
	const parts = [];
	for (const prefix of ["", "label "]) {
		const style = focused[`${prefix}outline-style`];
		if (style && style !== "none" && parseFloat(focused[`${prefix}outline-width`]) > 0) parts.push(`${prefix}outline ${focused[`${prefix}outline-width`]} ${focused[`${prefix}outline-color`]}`);
		const shadow = focused[`${prefix}box-shadow`];
		if (shadow && shadow !== "none" && shadow !== rest[`${prefix}box-shadow`]) parts.push(`${prefix}box-shadow ${shadow}`);
	}
	return parts.join("; ") || null;
}

/** Whether a ring around `el` (its outline's width and offset beyond its box) is cut off by a clipping box. */
function ringClipped(el, focused) {
	// A negative offset draws the ring inside the box, by as much as the offset: a field's 2px ring at -2px reaches nowhere.
	const reach = Math.max(0, (parseFloat(focused["outline-width"]) || 0) + (parseFloat(focused["outline-offset"]) || 0));
	if (!reach) return null;
	const box = el.getBoundingClientRect();
	for (let node = el.parentElement; node && node !== document.body; node = node.parentElement) {
		const s = getComputedStyle(node);
		if (s.overflowX === "visible" && s.overflowY === "visible" && s.contain !== "paint") continue;
		const clip = node.getBoundingClientRect();
		if (box.left - reach < clip.left - 0.5 || box.right + reach > clip.right + 0.5 || box.top - reach < clip.top - 0.5 || box.bottom + reach > clip.bottom + 0.5) return path(node);
	}
	return null;
}

/**
 * Press Tab through `root` from its top, and record what takes focus. `press(key)` presses a real key (the
 * smoke runner's smokeKey), so :focus-visible matches as it does for a keyboard user. Without one, each
 * focusable control is focused by script instead, which may not show a :focus-visible ring.
 * @param {Element} root  The window's element.
 * @param {(key: string) => Promise<void>} [press]
 * @param {{ max?: number }} [options]
 */
export async function walkFocus(root, press, { max = 600 } = {}) {
	const controls = auditControls(root);
	const rest = new Map(controls.map(({ element }) => [element, look(element)]));
	const order = [];
	let trap = null;
	const record = (el, method) => {
		const focused = look(el);
		const before = rest.get(el) ?? focused;
		order.push({ path: path(el), header: Boolean(el.closest(".window-header")), name: accessibleName(el).slice(0, 60), method, ring: ringIn(focused, before), changes: changed(before, focused), clipped: ringClipped(el, focused), focused, element: el });
	};
	if (press) {
		const hadIndex = root.hasAttribute("tabindex");
		if (!hadIndex) root.setAttribute("tabindex", "-1");
		root.focus({ preventScroll: true });
		let last = root;
		for (let step = 0; step < max; step++) {
			await press("Tab");
			const now = document.activeElement;
			if (!now || !root.contains(now) || now === root) break;
			if (now === last) {
				trap = path(now);
				break;
			}
			if (order.some((entry) => entry.element === now)) break;
			record(now, "tab");
			last = now;
		}
		if (!hadIndex) root.removeAttribute("tabindex");
	} else {
		for (const { element } of controls) {
			if (!focusable(element) || element.tabIndex < 0) continue;
			element.focus({ preventScroll: true });
			if (document.activeElement === element) record(element, "script");
		}
	}
	document.activeElement?.blur?.();
	const reached = new Set(order.map((entry) => entry.element));
	for (const control of controls) control.reached = reached.has(control.element);
	return { order, controls, trap, rest };
}

/**
 * Each field's look hovered. `hover(x, y)` moves the real mouse (the smoke runner's smokeMouse); the
 * mouse is parked at `away` after each.
 * @param {Element[]} fields
 * @param {(x: number, y: number) => Promise<void>} hover
 */
export async function fieldLooks(fields, hover, away = [2, 2]) {
	const looks = new Map();
	for (const field of fields) {
		field.scrollIntoView({ block: "nearest", inline: "nearest" });
		const box = field.getBoundingClientRect();
		if (!box.width || !box.height) continue;
		await hover(box.left + box.width / 2, box.top + box.height / 2);
		looks.set(field, look(field));
	}
	await hover(...away);
	return looks;
}

/** A style that stops transitions and animations, so a look read straight after a change is its final one. */
export function stillness() {
	const style = document.createElement("style");
	style.textContent = "*, *::before, *::after { transition: none !important; animation: none !important; }";
	document.head.append(style);
	return () => style.remove();
}

// ---------------------------------------------------------------- width

/**
 * What overflows in a window: a box whose words or contents spill past its own clipped or scrolled edge,
 * and content reaching past the window's right side. Keyed by path, so two widths can be compared.
 */
export function overflows(root) {
	const out = new Set();
	const content = root.querySelector(".window-content") ?? root;
	const right = content.getBoundingClientRect().right;
	for (const el of content.querySelectorAll("*")) {
		if (!visible(el) || el.closest("svg")) continue;
		const s = getComputedStyle(el);
		if (s.overflowX !== "visible" && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) out.add(`clips ${path(el)}`);
		else if (el.getBoundingClientRect().right > right + 1) out.add(`spills ${path(el)}`);
	}
	return out;
}
