import { describe, expect, it } from "vitest";
import { STRATEGIES } from "../../module/rules/conflict-strategies.js";
import { STRATEGY_CARD_PAGES, cardParagraphs, cardParts, cardWords, matchStrategyCards, readStrategyCards } from "../../module/rules/strategy-cards.js";

/**
 * Made-up strategy cards in pdf.js's shape. Every word on them is invented;
 * none comes from the book.
 */
const item = (str, x, y, { h = 6.5, font = "body", w = str.length * 3, eol = false } = {}) => ({
	str, hasEOL: eol, transform: [1, 0, 0, 1, x, y], width: w, height: h, fontName: font
});

/**
 * One card: its name across the top, its header, a line about it, its
 * Advantages as lead-ins, and its conflict at the foot, 219 points down.
 * @param {object} card
 * @param {number} card.x0  The card's left edge.
 * @param {number} card.top The name's baseline.
 * @param {string[]} card.name The name's pieces, as small capitals split it.
 * @param {string[]} card.foot The foot's pieces.
 * @param {string} card.flavor
 * @param {[string, string][]} card.advantages
 * @param {number[]} [card.drift] How far each name piece sits off the baseline.
 */
function card({ x0, top, name, foot, flavor, advantages, drift = [] }) {
	const centre = x0 + 74;
	const items = [];
	let x = centre - 40;
	name.forEach((piece, index) => {
		items.push(item(piece, x, top + (drift[index] ?? 0), { h: 16, font: "display", w: piece.length * 8 }));
		x += piece.length * 8;
	});
	items.push(
		item("Strategy:", x0, top - 21, { h: 7, font: "label" }), item(" Any", x0 + 30, top - 21, { h: 7, eol: true }),
		item("Requirements:", x0, top - 30, { h: 7, font: "label" }), item(" None", x0 + 46, top - 30, { h: 7, eol: true }),
		item("Skill Check Modifier:", x0, top - 39, { h: 7, font: "label" }), item(" –2", x0 + 64, top - 39, { h: 7, eol: true }),
		item(flavor, x0 + 9, top - 49, { font: "italic", eol: true }),
		item("Advantages", x0, top - 59, { h: 7, font: "label", eol: true })
	);
	advantages.forEach(([lead, text], index) => {
		const y = top - 68 - index * 9;
		items.push(item(`${lead}:`, x0 + 9, y, { font: "italic", w: lead.length * 3 + 3 }), item(` ${text}`, x0 + 12 + lead.length * 3, y, { eol: true }));
	});
	let fx = centre - (foot.join("").length * 8) / 2;
	for (const piece of foot) {
		items.push(item(piece, fx, top - 219, { h: 12, font: "display", w: piece.length * 8 }));
		fx += piece.length * 8;
	}
	return items;
}

/** Two cards' items taken in turn, as reading a page across both would give them. */
const interleave = (a, b) => Array.from({ length: Math.max(a.length, b.length) }, (_, index) => [a[index], b[index]]).flat().filter(Boolean);

const WOBBLE = card({
	x0: 46, top: 752, name: ["WOB", "BLE ON"], foot: ["CHA", "SE"], flavor: "You make the widget sway in a way nobody expects.",
	advantages: [["Sway", "The widget moves one step toward the winner every time it is picked here."], ["Tumble", "Everyone else drops their widgets and spends a round picking them up."]]
});
const GLIDE = card({
	x0: 226, top: 752, name: ["GLIDE"], foot: ["CHASE"], flavor: "You coast along without a care in this little world.",
	advantages: [["Drift", "The winner floats a little further away from the trouble behind them."]]
});

describe("readStrategyCards", () => {
	it("keeps side-by-side cards apart, however their lines interleave", () => {
		const cards = readStrategyCards(500, interleave(WOBBLE, GLIDE));
		expect(cards.map((entry) => [entry.name, entry.key, entry.conflict])).toEqual([["WOBBLE ON", "wobbleon", "chase"], ["GLIDE", "glide", "chase"]]);
		const [wobble, glide] = cards;
		expect(wobble.text).toContain("You make the widget sway");
		expect(wobble.text).toContain("Sway: The widget moves");
		expect(wobble.text).toContain("Tumble: Everyone else");
		expect(wobble.text).not.toContain("Drift");
		expect(glide.text).toContain("Drift: The winner floats");
		expect(glide.text).not.toContain("Sway");
	});

	it("leaves out the header our data already shows", () => {
		const [wobble] = readStrategyCards(500, WOBBLE);
		expect(wobble.text).not.toMatch(/Modifier|Requirements/);
		expect(wobble.page).toBe(500);
	});

	it("reads cards stacked in a column, each with its own conflict", () => {
		const lower = card({
			x0: 46, top: 500, name: ["TWIRL"], foot: ["SEDUC", "TION"], flavor: "You spin a story nobody can follow.",
			advantages: [["Dazzle", "The listener forgets what they were about to ask for a while."]]
		});
		const cards = readStrategyCards(500, [...WOBBLE, ...lower]);
		expect(cards.map((entry) => [entry.key, entry.conflict])).toEqual([["wobbleon", "chase"], ["twirl", "seduction"]]);
		expect(cards[0].text).not.toContain("Dazzle");
	});

	it("joins a name whose pieces sit a hair off the baseline", () => {
		const drifting = card({
			x0: 407, top: 248, name: ["HOP", "SKIP", "JUMP"], drift: [0, -0.4, 0.3], foot: ["MAN", "HUNT"], flavor: "You bound along the rooftops.",
			advantages: [["Leap", "The winner clears the gap that stops everyone else for now."]]
		});
		expect(readStrategyCards(500, drifting).map((entry) => entry.key)).toEqual(["hopskipjump"]);
	});

	it("drops the purchase watermark", () => {
		// Assembled at runtime so this file doesn't trip the watermark scan in tests/legal.
		const mark = item(["Some Buyer (Order #", "12345678)"].join(""), 60, 640, { eol: true });
		const [wobble] = readStrategyCards(500, [...WOBBLE, mark]);
		expect(wobble.text).not.toContain("Order");
	});
});

describe("matchStrategyCards", () => {
	const cards = [
		{ page: 480, name: "TWIN", key: "twin", conflict: "chase", text: "the chase's twin" },
		{ page: 488, name: "TWIN", key: "twin", conflict: "manhunt", text: "the manhunt's twin" },
		{ page: 481, name: "SOLO", key: "solo", conflict: "chase", text: "solo" }
	];

	it("matches a name used in two conflicts by conflict, each card once", () => {
		const { found, missing } = matchStrategyCards(cards, [
			{ key: "strategies.b", name: "Twin", page: 488, conflict: "manhunt" },
			{ key: "strategies.a", name: "Twin", page: 480, conflict: "chase" },
			{ key: "strategies.c", name: "“Solo”", page: 481, conflict: "chase" }
		]);
		expect(found).toEqual({
			"strategies.a": { page: 480, text: "the chase's twin" },
			"strategies.b": { page: 488, text: "the manhunt's twin" },
			"strategies.c": { page: 481, text: "solo" }
		});
		expect(missing).toEqual([]);
	});

	it("reports an entry no card names", () => {
		expect(matchStrategyCards(cards, [{ key: "strategies.x", name: "Nowhere", page: 480, conflict: "chase" }]).missing).toEqual(["strategies.x"]);
	});

	it("covers every page the Strategies cite", () => {
		const pages = STRATEGIES.map((row) => row.page);
		expect(STRATEGY_CARD_PAGES).toEqual({ first: Math.min(...pages), last: Math.max(...pages) });
	});
});

// The cards' words are invented here too.
describe("cardParts", () => {
	it("splits a card into its flavor and its Advantages", () => {
		expect(cardParts("You wobble with style. Advantages\n\nLead: The widget moves.\n\nPublic Support: Everyone claps.", ["lead", "publicSupport"])).toEqual({
			special: "", flavor: "You wobble with style.", advantages: { lead: "The widget moves.", publicSupport: "Everyone claps." }, ability: "", others: ""
		});
	});

	it("takes the Special line off the flavor, however its lines were read", () => {
		const parts = cardParts("Special: The widget\n\nspins twice.\n\nYou spin it.\n\nAdvantages\n\nLead†: It moves.", ["lead"]);
		expect(parts).toMatchObject({ special: "The widget spins twice.", flavor: "You spin it.", advantages: { lead: "It moves." } });
	});

	it("keeps an Advantage's later paragraphs and bullets with it", () => {
		const { advantages } = cardParts("Flavor. Advantages\n\nSlip: Pick one.\n\n• A widget.\n\n• A gizmo.\n\nLead: It moves.", ["slip", "lead"]);
		expect(advantages).toEqual({ slip: "Pick one.\n\n• A widget.\n\n• A gizmo.", lead: "It moves." });
		expect(cardParagraphs(advantages.slip)).toEqual([{ text: "Pick one.", bullet: false }, { text: "A widget.", bullet: true }, { text: "A gizmo.", bullet: true }]);
	});

	it("sets apart what's under an Advantage the Strategy doesn't offer, and leaves out one the card doesn't print", () => {
		const parts = cardParts("Flavor. Advantages\n\nLead: It moves.\n\nStress: It frets.\n\nAnd frets.", ["lead", "shred"]);
		expect(parts.advantages).toEqual({ lead: "It moves." });
		expect(parts.others).toBe("Stress: It frets.\n\nAnd frets.");
	});

	it("goes back to an offered Advantage after one it doesn't offer", () => {
		const parts = cardParts("Flavor. Advantages\n\nStress: It frets.\n\nLead: It moves.\n\nOn and on.", ["lead"]);
		expect(parts).toMatchObject({ advantages: { lead: "It moves.\n\nOn and on." }, others: "Stress: It frets." });
	});

	it("takes a class ability's Strategy whole", () => {
		expect(cardParts("Flavor. Advantages\n\nSpend a widget.", "any")).toEqual({ special: "", flavor: "Flavor.", advantages: {}, ability: "Spend a widget.", others: "" });
	});

	it("has nothing for a text that isn't a card's", () => {
		expect(cardParts("Nothing of the kind.", ["lead"])).toEqual({ special: "", flavor: "", advantages: {}, ability: "", others: "" });
		expect(cardParts("Advantages\n\nLead: It moves.", ["lead"])).toMatchObject({ flavor: "", advantages: { lead: "It moves." } });
	});
});

describe("cardWords", () => {
	const card = (conflict, key, text) => ({ conflict, key, advantages: ["lead"], text: `Flavor. Advantages\n\nLead: ${text}` });

	it("completes a text cut short from the same conflict's other cards", () => {
		const words = cardWords([card("chase", "a", "The widget moves and"), card("chase", "b", "The widget moves and stops."), card("hacking", "c", "The widget moves and")]);
		expect(words.get("chase.a").advantages.lead).toBe("The widget moves and stops.");
		expect(words.get("hacking.c").advantages.lead).toBe("The widget moves and");
	});

	it("keeps a card's own shorter wording", () => {
		const words = cardWords([card("chase", "a", "It moves."), card("chase", "b", "It moves. It stops.")]);
		expect(words.get("chase.a").advantages.lead).toBe("It moves.");
	});
});
