import { crossReferences, indexReferences, isIndexPage } from "../rules/rulebook.js";

/**
 * The book's own "(see page 415)" and its index as links in the reader,
 * marked in pdf.js's text layer: the see-through copy of each page's words
 * that sits over the drawn page so they can be selected and searched.
 */
const CROSS_REFERENCE_CLASS = "spycraft-page-link";

/**
 * How a link shows. The text layer is drawn at a quarter opacity, so these
 * come out as a faint tint that darkens under the pointer. The margin undoes
 * the padding, since each run of text is stretched to fit the page's own
 * words and anything that widened it would push the rest of the run askew.
 */
export const CROSS_REFERENCE_CSS = `
.textLayer .${CROSS_REFERENCE_CLASS} { cursor: pointer; margin: -1px; padding: 1px; border-radius: 2px; color: transparent; background-color: rgb(0 100 220 / 0.5); }
.textLayer .${CROSS_REFERENCE_CLASS}:hover { background-color: rgb(0 100 220); }
`;

/**
 * Link the page references in one page's text layer: the "(see page 415)" in
 * running text, and every page number of the index's entries. Safe to run
 * again on a layer already linked, which is what happens after a search
 * highlights a page: pdf.js rewrites the runs it highlights, dropping their
 * links.
 * @param {Element} layer The page's `.textLayer`.
 * @param {object} options
 * @param {number} options.pages How many pages the open PDF has.
 * @param {(printed: number) => string} options.title The link's tooltip.
 */
export function linkCrossReferences(layer, { pages, title }) {
	const page = Number(layer.closest(".page")?.dataset.pageNumber);
	const find = isIndexPage(page, pages) ? indexReferences : crossReferences;
	const doc = layer.ownerDocument;
	// The layer's words as pdf.js lays them out: one text node per run, and a
	// <br> at the end of each line, so a reference can be read across lines.
	const walker = doc.createTreeWalker(layer, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
	const runs = [];
	let text = "";
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		if (node.nodeType === Node.TEXT_NODE) {
			runs.push({ node, start: text.length, end: text.length + node.data.length });
			text += node.data;
		} else if (node.nodeName === "BR") text += "\n";
	}
	// Last first: splitting a text node keeps its front half in place, so the
	// offsets of every earlier reference still hold. The runs are in order too,
	// so one pointer walks back through them alongside the references.
	let last = runs.length - 1;
	for (const ref of find(text).filter((found) => found.page <= pages).reverse()) {
		const from = ref.index;
		const to = ref.index + ref.length;
		while (last >= 0 && runs[last].start >= to) last--;
		for (let i = last; i >= 0 && runs[i].end > from; i--) {
			const run = runs[i];
			if (run.node.parentElement?.closest(`.${CROSS_REFERENCE_CLASS}`)) continue;
			wrap(run.node, Math.max(0, from - run.start), Math.min(run.end, to) - run.start, ref, title);
		}
	}
}

/**
 * Wrap part of a text node in a link.
 * @param {Text} node
 * @param {number} from
 * @param {number} to
 * @param {{page: number, printed: number}} ref
 * @param {(printed: number) => string} title
 */
function wrap(node, from, to, { page, printed }, title) {
	if (to < node.data.length) node.splitText(to);
	const words = from > 0 ? node.splitText(from) : node;
	const link = node.ownerDocument.createElement("a");
	link.className = CROSS_REFERENCE_CLASS;
	link.dataset.page = String(page);
	link.title = title(printed);
	words.replaceWith(link);
	link.append(words);
}

/**
 * The page a click in the reader follows, or null when it isn't on a link.
 * A click that ends a text selection is left to the selection.
 * @param {MouseEvent} event
 * @returns {number|null}
 */
export function followedPage(event) {
	const link = event.target?.closest?.(`.${CROSS_REFERENCE_CLASS}`);
	if (!link || event.button !== 0) return null;
	if (link.ownerDocument.getSelection()?.isCollapsed === false) return null;
	return Number(link.dataset.page) || null;
}
