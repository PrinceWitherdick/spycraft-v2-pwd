/**
 * Parse stage for origins (p20–28): the 28 Talents and 40 Specialties. Each
 * entry reads "Name: a line of flavor", then bulleted benefits. The parser
 * finds each entry's page and its bullets; turning bullets into grants
 * (module/config.js GRANT_TYPES) is an author's job, since the wording
 * varies too much to map by pattern. Bullet text stays in .extract/.
 */
import { pageLines } from "./text.js";

/** Talent names, in book order (p20–23). */
export const TALENTS = Object.freeze([
	"Adaptable", "Agile", "Brainy", "Burly", "Caustic", "Clever", "Convincing", "Cunning", "Daring", "Disciplined",
	"Fierce", "Fit", "Gifted", "Gonzo", "Graceful", "Grizzled", "Mysterious", "Orphaned", "Persistent", "Privileged",
	"Reliable", "Resolute", "Retired", "Rowdy", "Shrewd", "Veteran", "Vigilant", "Witty"
]);

/** Specialty names, in book order (p23–28). */
export const SPECIALTIES = Object.freeze([
	"Authority", "Celebrity", "City Dweller", "Clergyman", "Contract Professional", "Criminal", "Doctor", "Entertainer",
	"Financier", "Geek", "Grifter", "Hot Rodder", "Hunter", "Icon", "Instructor", "Investigator", "Jack-of-all-Trades",
	"Journalist", "Motorhead", "Operative", "Outdoorsman", "Pickpocket", "Pilot", "Playboy", "Rescuer", "Researcher",
	"Sailor", "Serviceman", "Soldier of Fortune", "Special Ops", "Spiritualist", "Stranger", "Student", "Suit",
	"Test Subject", "Thrill-Seeker", "Tradesman", "Tribesman", "Wanderer", "Warrior"
]);

/**
 * Find each origin entry and its bullets.
 * @param {{page: number, text: string}[]} pages Reading-order text of p20–28.
 * @returns {{name: string, kind: "talent"|"specialty", page: number, bullets: string[]}[]}
 */
export function parseOrigins(pages) {
	const lines = pageLines(pages);
	const kinds = new Map([...TALENTS.map((name) => [name, "talent"]), ...SPECIALTIES.map((name) => [name, "specialty"])]);
	const entries = [];
	let current = null;
	for (const { page, text } of lines) {
		const name = /^([A-Z][A-Za-z -]+): /.exec(text)?.[1];
		if (name && kinds.has(name) && !entries.some((entry) => entry.name === name)) {
			current = { name, kind: kinds.get(name), page, bullets: [] };
			entries.push(current);
			continue;
		}
		if (!current) continue;
		if (text.startsWith("•")) current.bullets.push(text.replace(/^•\s*/, ""));
		else if (/^(Special Note|Table \d)/.test(text)) current = null;
		// A bullet can wrap onto the next line.
		else if (current.bullets.length && !/[.!)]$/.test(current.bullets.at(-1))) current.bullets[current.bullets.length - 1] += ` ${text}`;
	}
	// Where two columns' entries start level, the page's lines can run out of order; the lists above hold the book's.
	const order = [...TALENTS, ...SPECIALTIES];
	return entries.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
}
