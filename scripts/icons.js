/**
 * Draw the NPC pictures in assets/icons/npcs from game-icons.net (CC BY 3.0),
 * in the agent's style: the mark in paper on an ink disc with a hairline paper
 * rim (assets/icons/actors/agent.svg). Each picture carries its credit, and the
 * CREDITS.md beside them is written afresh. It also draws the default picture
 * for a new NPC, assets/icons/actors/npc.svg, whose credit line in that
 * folder's CREDITS.md is kept by hand.
 *
 *   npm run icons
 *
 * The icons come from the game-icons GitHub repository, so this needs the
 * network; Foundry only ever loads the files it writes.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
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
 * The icon's marks, drawn in paper: everything inside its SVG but the black ground.
 * @param {string} icon
 * @returns {Promise<string>}
 */
async function marks(icon) {
	const response = await fetch(`${SOURCE}/${icon}.svg`);
	if (!response.ok) throw new Error(`${icon}: ${response.status} ${response.statusText}`);
	const svg = await response.text();
	const inner = svg.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").replace('<path d="M0 0h512v512H0z"/>', "");
	if (!/^<path/.test(inner) || /<(?!\/?(path|g)\b)/.test(inner)) throw new Error(`${icon}: unexpected markup`);
	const fills = new Set([...inner.matchAll(/fill="([^"]*)"/g)].map(([, fill]) => fill));
	if ([...fills].some((fill) => fill !== "#fff")) throw new Error(`${icon}: unexpected colours ${[...fills].join(", ")}`);
	return inner.replaceAll('fill="#fff"', `fill="${PAPER}"`);
}

/**
 * A picture in the agent's style, with its credit.
 * @param {string} icon
 * @param {string} label The picture's accessible name.
 * @param {string} purpose What the picture is for, for its comment.
 */
async function picture(icon, label, purpose) {
	const { title, author, page } = credit(icon);
	const by = author.url ? `${author.name} (${author.url})` : author.name;
	const comment = `<!-- "${title}" by ${by}, from game icons dot net (${page}), CC BY 3.0 (${LICENSE}).
     ${purpose}
     Only the ground under it is ours: a paper disc showing past an ink field as a hairline rim, so the mark keeps its
     edge on Foundry's dark sidebar. The CREDITS.md beside it lists every icon. Drawn by scripts/icons.js.

     An XML comment may not hold two hyphens in a row: an SVG loaded through an img tag is parsed
     strictly, and one stray pair breaks the whole picture. -->`;
	if (comment.slice(4, -3).includes("--")) throw new Error(`${icon}: its comment holds two hyphens`);
	return `${comment}
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1600" width="200" height="200" role="img" aria-label="${label}">`
		+ `<circle cx="800" cy="800" r="723.45" fill="${PAPER}"/><circle cx="800" cy="800" r="712.60" fill="${INK}"/>`
		+ `<g transform="translate(800 800) scale(2.3) translate(-256 -256)">${await marks(icon)}</g></svg>\n`;
}

/**
 * A CREDITS.md line.
 * @param {string} file
 * @param {string} icon
 * @param {string} [note]
 */
function creditLine(file, icon, note = "") {
	const { title, author, page } = credit(icon);
	const by = author.url ? `[${author.name}](${author.url})` : author.name;
	return `- \`${file}\`: [${title}](${page}) by ${by}${note}`;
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

await main();
