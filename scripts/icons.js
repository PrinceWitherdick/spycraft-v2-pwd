/**
 * Draw the NPC pictures in assets/icons/npcs from game-icons.net (CC BY 3.0),
 * in the agent's style: the mark in paper on an ink disc with a hairline paper
 * rim (assets/icons/actors/agent.svg). Each picture carries its credit, and the
 * CREDITS.md beside them is written afresh. It also draws the default picture
 * for a new NPC, assets/icons/actors/npc.svg, whose credit line in that
 * folder's CREDITS.md is kept by hand.
 *
 * It draws the campaign qualities' icons in assets/icons/qualities too: plain
 * white marks on nothing, as core's icons/svg are, since the Campaign Qualities
 * window uses them as a mask over its ink. A fast or slow quality wears a rabbit
 * or a snail in its corner, cut clear of the mark under it.
 *
 *   npm run icons                 # both sets
 *   npm run icons -- qualities    # the qualities' icons alone
 *
 * The icons come from the game-icons GitHub repository, so this needs the
 * network; Foundry only ever loads the files it writes.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CAMPAIGN_QUALITIES } from "../module/rules/campaign-qualities.js";
import { ROOT, readPack } from "./files.js";

const SOURCE = "https://raw.githubusercontent.com/game-icons/icons/master";
const LICENSE = "https://creativecommons.org/licenses/by/3.0/";
const PAPER = "#fcfcfa";
const INK = "#231f1a";

/** The artists, by their folder in the game-icons repository. */
const AUTHORS = Object.freeze({
	andymeneely: { name: "Andy Meneely", url: "http://www.se.rit.edu/~andy/" },
	cathelineau: { name: "Cathelineau" },
	darkzaitzev: { name: "DarkZaitzev", url: "http://darkzaitzev.deviantart.com" },
	delapouite: { name: "Delapouite", url: "https://delapouite.com" },
	"john-colburn": { name: "John Colburn", url: "http://ninmunanmu.com" },
	lorc: { name: "Lorc", url: "https://lorcblog.blogspot.com" },
	skoll: { name: "Skoll" }
});

/** Each NPC's icon, by its file in packs/src/npcs. */
const NPC_ICONS = Object.freeze({
	"academic": "delapouite/teacher",
	"alligator-crocodile": "lorc/croc-jaws",
	"android": "lorc/android-mask",
	"arms-dealer": "skoll/ak47",
	"assassin": "darkzaitzev/hooded-assassin",
	"bat-standard": "delapouite/bat",
	"bat-vampire": "lorc/bat-wing",
	"bear-black": "delapouite/bear-head",
	"bear-brown": "delapouite/bear-head",
	"bear-polar": "delapouite/bear-head",
	"biker": "delapouite/full-motorcycle-helmet",
	"bodyguard": "delapouite/sunglasses",
	"burglar": "delapouite/robber",
	"bystander": "delapouite/person",
	"camel": "delapouite/camel-head",
	"cheetah": "lorc/paw",
	"clerk": "delapouite/desk",
	"company-man": "delapouite/tie",
	"conspiracy-hunter": "delapouite/ufo",
	"crime-lord": "delapouite/cigar",
	"cult-follower": "lorc/cultist",
	"cyborg": "delapouite/cyborg-face",
	"doctor": "lorc/doctor-face",
	"dog-lap": "delapouite/sitting-dog",
	"dog-work": "delapouite/sniffing-dog",
	"driver": "delapouite/car-key",
	"elephant": "delapouite/elephant-head",
	"femme-fatale": "delapouite/lipstick",
	"forger": "lorc/quill-ink",
	"gang-member": "delapouite/bandana",
	"giant-brute": "delapouite/brute",
	"gorilla": "delapouite/gorilla",
	"great-cat": "delapouite/lynx-head",
	"guerilla-fighter": "lorc/machete",
	"hired-gun": "john-colburn/pistol-gun",
	"hitman": "delapouite/human-target",
	"horse-arabian": "delapouite/horse-head",
	"horse-race": "delapouite/horseshoe",
	"horse-riding": "delapouite/saddle",
	"horse-work": "delapouite/plow",
	"hunter": "skoll/winchester-rifle",
	"investigator": "delapouite/sherlock-holmes",
	"journalist": "delapouite/newspaper",
	"lawyer": "lorc/gavel",
	"lion": "lorc/lion",
	"mad-scientist": "lorc/mad-scientist",
	"martial-arts-master": "delapouite/high-kick",
	"martial-arts-mook": "delapouite/nunchaku",
	"mercenary": "delapouite/money-stack",
	"military-commander": "delapouite/star-medal",
	"monkey": "lorc/monkey",
	"ninja": "darkzaitzev/ninja-head",
	"observer": "lorc/spyglass",
	"police-detective": "andymeneely/police-badge",
	"police-officer": "delapouite/police-officer-head",
	"rabble-rouser": "delapouite/megaphone",
	"raptor": "delapouite/eagle-head",
	"rat": "delapouite/rat",
	"raven": "lorc/raven",
	"security-drone": "delapouite/delivery-drone",
	"security-guard": "skoll/telescopic-baton",
	"shark": "delapouite/shark-fin",
	"shark-great-white": "lorc/shark-jaws",
	"special-forces-trooper": "skoll/balaclava",
	"spy": "lorc/fedora",
	"street-brawler": "lorc/fist",
	"street-fighter": "lorc/punch",
	"swat-strike-team-member": "lorc/riot-shield",
	"swordsman": "cathelineau/swordman",
	"technician": "lorc/spanner",
	"terrorist": "delapouite/dynamite",
	"thug": "delapouite/lead-pipe",
	"tiger": "delapouite/tiger-head",
	"tool-pusher": "delapouite/oil-rig",
	"tribal-warrior": "lorc/tribal-mask",
	"vehicle-crew-member": "delapouite/steering-wheel",
	"werewolf": "lorc/werewolf",
	"wolf": "lorc/wolf-head",
	"zombie": "delapouite/shambling-zombie"
});

/** The default picture for a new NPC: a face no one can make out. */
const NPC_DEFAULT = "delapouite/invisible-face";

/** The marks a fast or a slow quality wears in its corner. */
const FAST = "delapouite/rabbit";
const SLOW = "lorc/snail";

/**
 * Each campaign quality's icon, by its key in module/rules/campaign-qualities.js: an icon, or an icon and the mark in
 * its corner.
 * @type {Readonly<Record<string, string|[string, string]>>}
 */
const QUALITY_ICONS = Object.freeze({
	bigBudget: "delapouite/money-stack",
	blackAndWhite: "delapouite/yin-yang",
	bleak: "lorc/raining",
	blockbuster: "lorc/mushroom-cloud",
	bloodbath: "lorc/bleeding-wound",
	bottomlessClip: "delapouite/machine-gun-magazine",
	bulletproof: "skoll/kevlar-vest",
	cakewalk: "lorc/cake-slice",
	catchPhrase: "delapouite/chat-bubble",
	theCircuit: "delapouite/checkered-flag",
	clandestine: "lorc/cloak-dagger",
	comedyOfErrors: "delapouite/banana-peel",
	commonSpectacle: "delapouite/sparkles",
	corrupt: "delapouite/take-my-money",
	diplomatic: "delapouite/shaking-hands",
	eliteOps: "skoll/rank-3",
	faction: "lorc/flying-flag",
	fastAttributes: ["lorc/muscle-up", FAST],
	fastFeats: ["lorc/laurel-crown", FAST],
	fastGrowth: ["delapouite/progression", FAST],
	fastInterests: ["lorc/open-book", FAST],
	fastProficiencies: ["lorc/crossed-swords", FAST],
	featPurchase: "delapouite/shopping-cart",
	fragile: "lorc/cracked-glass",
	freelance: "lorc/wolf-howl",
	gladiators: "delapouite/spartan-helmet",
	theGreatGame: "skoll/chess-king",
	gritty: "lorc/scar-wound",
	guerillaWarfare: "delapouite/jungle",
	gunmen: "skoll/revolver",
	historical: "lorc/scroll-unfurled",
	hybrid: "lorc/two-shadows",
	jackOfAllTrades: "delapouite/swiss-army-knife",
	theMarket: "delapouite/shop",
	mellow: "lorc/meditation",
	mercenary: "delapouite/two-coins",
	modular: "lorc/jigsaw-piece",
	omniCompetent: "lorc/over-infinity",
	paranoid: "lorc/surrounded-eye",
	rareSpectacle: "lorc/crystal-shine",
	revolvingDoor: "lorc/cycle",
	routine: "delapouite/calendar",
	shoeStringBudget: "delapouite/converse-shoe",
	slowAttributes: ["lorc/muscle-up", SLOW],
	slowFeats: ["lorc/laurel-crown", SLOW],
	slowGrowth: ["delapouite/progression", SLOW],
	slowInterests: ["lorc/open-book", SLOW],
	slowProficiencies: ["lorc/crossed-swords", SLOW],
	smallScreen: "delapouite/tv",
	soap: "lorc/drama-masks",
	speedFrame: "delapouite/fast-forward-button",
	spirited: "lorc/sunbeams",
	strangeProvidence: "lorc/clover",
	styleOverSubstance: "delapouite/bow-tie",
	subtle: "delapouite/silenced",
	tense: "delapouite/heart-beats",
	thriller: "lorc/time-bomb",
	violent: "lorc/punch-blast",
	virtuous: "lorc/angel-wings",
	wireFu: "darkzaitzev/acrobatic"
});

/**
 * An icon's credit: its title as game-icons.net shows it, its artist and its page.
 * @param {string} icon "author/name"
 */
function credit(icon) {
	const [folder, name] = icon.split("/");
	const author = AUTHORS[folder];
	if (!author) throw new Error(`No artist listed for ${icon}`);
	const title = name.replace(/-/g, " ").replace(/^./, (letter) => letter.toUpperCase());
	return { title, author, page: `https://game-icons.net/1x1/${icon}.html` };
}

/**
 * Each icon's marks as fetched and checked, white, by "author/name": an icon drawn more than once is fetched once.
 * @type {Map<string, Promise<string>>}
 */
const fetchedMarks = new Map();

/**
 * An icon's SVG, fetched: everything inside it but the black ground, its marks white.
 * @param {string} icon
 * @returns {Promise<string>}
 */
async function fetchMarks(icon) {
	const response = await fetch(`${SOURCE}/${icon}.svg`);
	if (!response.ok) throw new Error(`${icon}: ${response.status} ${response.statusText}`);
	const svg = await response.text();
	const inner = svg.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").replace('<path d="M0 0h512v512H0z"/>', "");
	if (!/^<path/.test(inner) || /<(?!\/?(path|g)\b)/.test(inner)) throw new Error(`${icon}: unexpected markup`);
	const fills = new Set([...inner.matchAll(/fill="([^"]*)"/g)].map(([, fill]) => fill));
	if ([...fills].some((fill) => fill !== "#fff")) throw new Error(`${icon}: unexpected colours ${[...fills].join(", ")}`);
	return inner;
}

/**
 * The icon's marks, drawn in paper or another colour: everything inside its SVG but the black ground.
 * @param {string} icon
 * @param {string} [fill=PAPER]
 * @returns {Promise<string>}
 */
async function marks(icon, fill = PAPER) {
	if (!fetchedMarks.has(icon)) fetchedMarks.set(icon, fetchMarks(icon));
	return (await fetchedMarks.get(icon)).replaceAll('fill="#fff"', `fill="${fill}"`);
}

/**
 * The credit an icon's SVG comment carries.
 * @param {string} icon
 */
function creditNote(icon) {
	const { title, author, page } = credit(icon);
	return `"${title}" by ${author.url ? `${author.name} (${author.url})` : author.name}, from game icons dot net (${page})`;
}

/**
 * An icon's credit in Markdown, for a CREDITS.md line.
 * @param {string} icon
 */
function creditLink(icon) {
	const { title, author, page } = credit(icon);
	return `[${title}](${page}) by ${author.url ? `[${author.name}](${author.url})` : author.name}`;
}

/**
 * A CREDITS.md line.
 * @param {string} file
 * @param {string} icon
 * @param {string|null} [corner] The icon in its corner, credited after it.
 */
function creditLine(file, icon, corner = null) {
	return `- \`${file}\`: ${creditLink(icon)}${corner ? `, with ${creditLink(corner)} in its corner` : ""}`;
}

/**
 * An SVG's opening comment: its lines, then why it holds no two hyphens in a row, which is checked.
 * @param {string} name What an error names.
 * @param {string[]} lines Its credit, then what the picture is for.
 * @returns {string}
 */
function svgComment(name, lines) {
	const comment = `<!-- ${lines.join("\n     ")}

     An XML comment may not hold two hyphens in a row: an SVG loaded through an img tag is parsed
     strictly, and one stray pair breaks the whole picture. -->`;
	if (comment.slice(4, -3).includes("--")) throw new Error(`${name}: its comment holds two hyphens`);
	return comment;
}

/**
 * A picture in the agent's style, with its credit.
 * @param {string} icon
 * @param {string} label The picture's accessible name.
 * @param {string} purpose What the picture is for, for its comment.
 */
async function picture(icon, label, purpose) {
	const comment = svgComment(icon, [
		`${creditNote(icon)}, CC BY 3.0 (${LICENSE}).`,
		purpose,
		"Only the ground under it is ours: a paper disc showing past an ink field as a hairline rim, so the mark keeps its",
		"edge on Foundry's dark sidebar. The CREDITS.md beside it lists every icon. Drawn by scripts/icons.js."
	]);
	return `${comment}
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1600" width="200" height="200" role="img" aria-label="${label}">`
		+ `<circle cx="800" cy="800" r="723.45" fill="${PAPER}"/><circle cx="800" cy="800" r="712.60" fill="${INK}"/>`
		+ `<g transform="translate(800 800) scale(2.3) translate(-256 -256)">${await marks(icon)}</g></svg>\n`;
}

/**
 * A campaign quality's icon: white marks on nothing, for a mask. A corner mark sits in the bottom right, seven sixteenths
 * the size, and the icon under it is cut away in a disc round it so the two don't run together.
 * @param {string} key
 * @param {string|[string, string]} choice
 */
async function qualityIcon(key, choice) {
	const [icon, corner] = Array.isArray(choice) ? choice : [choice, null];
	const comment = svgComment(key, [
		`${[icon, corner].filter(Boolean).map(creditNote).join(";\n     ")}; CC BY 3.0 (${LICENSE}).`,
		`The ${key} campaign quality's icon in the Campaign Qualities window, which uses it as a mask over its ink.`,
		corner ? "Where the corner mark sits, and the cut round it, are ours; the artwork is otherwise unchanged." : "The artwork is unchanged.",
		"The CREDITS.md beside it lists every icon. Drawn by scripts/icons.js."
	]);
	const open = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">`;
	if (!corner) return `${comment}\n${open}${await marks(icon, "#fff")}</svg>\n`;
	return `${comment}\n${open}<defs><mask id="cut" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512">`
		+ `<rect width="512" height="512" fill="#fff"/><circle cx="388" cy="388" r="142" fill="#000"/></mask></defs>`
		+ `<g mask="url(#cut)">${await marks(icon, "#fff")}</g>`
		+ `<g transform="translate(276 276) scale(0.4375)">${await marks(corner, "#fff")}</g></svg>\n`;
}

/** Draw every campaign quality's icon in assets/icons/qualities, and its CREDITS.md. */
async function drawQualities() {
	const missing = Object.keys(CAMPAIGN_QUALITIES).filter((key) => !QUALITY_ICONS[key]);
	if (missing.length) throw new Error(`No icon chosen for: ${missing.join(", ")}`);
	const dir = join(ROOT, "assets", "icons", "qualities");
	mkdirSync(dir, { recursive: true });
	const lines = [];
	for (const key of Object.keys(CAMPAIGN_QUALITIES).sort()) {
		const choice = QUALITY_ICONS[key];
		writeFileSync(join(dir, `${key}.svg`), await qualityIcon(key, choice));
		const [icon, corner] = Array.isArray(choice) ? choice : [choice, null];
		lines.push(creditLine(`${key}.svg`, icon, corner));
	}
	writeFileSync(join(dir, "CREDITS.md"), `# Campaign quality icons

Icons from [game-icons.net](https://game-icons.net), shared under [CC BY 3.0](${LICENSE}).
Each is drawn as white marks on nothing, for the Campaign Qualities window to use as a mask; a fast or slow quality
wears a rabbit or a snail in its corner. The artwork is otherwise unchanged. Each icon carries its credit too.
\`scripts/icons.js\` draws them all and writes this list.

${lines.join("\n")}
`);
	console.log(`Drew ${lines.length} campaign quality icons.`);
}

async function main() {
	const npcs = new Map([...readPack("npcs")].filter(([, doc]) => doc.type === "npc").map(([file, doc]) => [file.replace(/\.json$/, ""), doc.name]));
	const missing = [...npcs.keys()].filter((slug) => !NPC_ICONS[slug]);
	if (missing.length) throw new Error(`No icon chosen for: ${missing.join(", ")}`);

	const dir = join(ROOT, "assets", "icons", "npcs");
	mkdirSync(dir, { recursive: true });
	const lines = [];
	for (const [slug, name] of [...npcs].sort(([a], [b]) => a.localeCompare(b))) {
		const icon = NPC_ICONS[slug];
		writeFileSync(join(dir, `${slug}.svg`), await picture(icon, name, `The ${name}'s portrait and token in the NPCs compendium.`));
		lines.push(creditLine(`${slug}.svg`, icon));
	}
	writeFileSync(join(dir, "CREDITS.md"), `# NPC pictures

Icons from [game-icons.net](https://game-icons.net), shared under [CC BY 3.0](${LICENSE}).
Each is drawn in paper on an ink disc, as the agent's portrait is; the artwork is otherwise unchanged. Each picture carries its credit too.
\`scripts/icons.js\` draws them all and writes this list.

${lines.join("\n")}
`);

	writeFileSync(join(ROOT, "assets", "icons", "actors", "npc.svg"),
		await picture(NPC_DEFAULT, "NPC", "The default portrait and token for a new NPC: a face no one can make out."));
	console.log(`Drew ${npcs.size} NPC pictures and the default NPC picture.`);
}

const only = process.argv.slice(2);
if (!only.length || only.includes("npcs")) await main();
if (!only.length || only.includes("qualities")) await drawQualities();
