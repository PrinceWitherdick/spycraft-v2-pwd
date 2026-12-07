/**
 * The extracted rulebook text, for sessions without the PDF (cloud sessions).
 * `.extract/` is a checkout of a private repo of its own, `<owner>/<system id>-book`,
 * which holds the cleaned pages only: never the PDF, never the purchase watermark.
 * This repo's .gitignore keeps `.extract/` out of it as before (docs/LEGAL.md).
 *
 *   npm run book:push   on the machine with the PDF, after `npm run extract`:
 *                       checks every file for the watermark, the buyer's name and
 *                       the order number, then commits and pushes the text.
 *   npm run book:pull   where there's no PDF: clones the text into `.extract/`, or
 *                       brings an existing clone up to date. Reads a read-only
 *                       GitHub token from $SPYCRAFT_BOOK_TOKEN; without one it
 *                       uses git's own credentials.
 *
 * $SPYCRAFT_BOOK_REPO (`owner/name`) overrides the repo.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { SYSTEM_ID } from "../module/system-id.js";
import { WATERMARK } from "../module/rules/book-text.js";
import { DEFAULT_PDF } from "./extract.js";
import { EXTRACT, ROOT } from "./files.js";

/** What the book repo may hold. Anything else, a PDF above all, stops the push. */
const ALLOWED = new Set([".txt", ".json", ".md"]);
const ALLOWED_FILES = new Set([".gitattributes"]);

const git = (args, options = {}) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], ...options })?.trim() ?? "";

/** `owner/name` of the book repo: the code repo's owner, and the system id with `-book`. */
function bookRepo() {
	if (process.env.SPYCRAFT_BOOK_REPO) return process.env.SPYCRAFT_BOOK_REPO;
	// Cloud sessions may reach GitHub through a proxy, so read the owner from the URL's last two parts.
	const origin = git(["remote", "get-url", "origin"], { cwd: ROOT });
	const owner = /([^/:]+)\/[^/]+?(?:\.git)?\/?$/.exec(origin)?.[1];
	if (!owner) throw new Error(`Can't read the owner from origin (${origin}). Set SPYCRAFT_BOOK_REPO=owner/name.`);
	return `${owner}/${SYSTEM_ID}-book`;
}

/** Git options that send the token for this one command, so it's never written to .git/config. */
function auth() {
	const token = process.env.SPYCRAFT_BOOK_TOKEN;
	if (!token) return [];
	const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
	return ["-c", `http.https://github.com/.extraHeader=Authorization: Basic ${basic}`];
}

function* walk(dir) {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (entry.name === ".git") continue;
		const path = join(dir, entry.name);
		if (entry.isDirectory()) yield* walk(path);
		else yield path;
	}
}

/**
 * The watermark as printed in this copy of the book: the buyer's name and order number.
 * @param {string} pdf
 * @returns {{ line: string, name: string, order: string }}
 */
function readWatermark(pdf) {
	const text = execFileSync("pdftotext", ["-enc", "UTF-8", "-f", "5", "-l", "5", pdf, "-"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
	const line = text.split(/\r?\n/).find((candidate) => WATERMARK.test(candidate))?.trim();
	if (!line) throw new Error("Found no watermark on page 5 of the PDF, so there's nothing to check the text against.");
	const name = line.slice(0, line.indexOf("(")).trim();
	const order = /\d+/.exec(line.slice(line.indexOf("(")))[0];
	return { line, name, order };
}

/**
 * Every problem with the files about to be pushed.
 * @param {{ name: string, order: string }} watermark
 * @returns {string[]}
 */
function problems({ name, order }) {
	const found = [];
	// The full name, and its last word on its own in case the PDF's text split the name.
	const names = [name, name.split(/\s+/).at(-1)].filter((word) => word.length >= 4).map((word) => word.toLowerCase());
	for (const path of walk(EXTRACT)) {
		const file = relative(EXTRACT, path).replaceAll("\\", "/");
		if (!ALLOWED.has(extname(path).toLowerCase()) && !ALLOWED_FILES.has(file)) {
			found.push(`${file}: only ${[...ALLOWED].join(", ")} files go in the book repo`);
			continue;
		}
		const text = readFileSync(path, "utf8");
		const lower = text.toLowerCase();
		if (WATERMARK.test(text)) found.push(`${file}: carries the watermark's "(Order #…)"`);
		if (text.includes(order)) found.push(`${file}: holds the order number`);
		for (const word of names) if (lower.includes(word)) found.push(`${file}: holds the buyer's name`);
	}
	return found;
}

const README = `# Rulebook text (private)

The Spycraft 2.0 Rulebook's pages as plain text, extracted with the code repo's \`npm run extract\`,
with the purchase watermark stripped, and under \`books/<key>/\` the Bag Full of Guns supplements'
(\`npm run extract -- --book <key>\`). It's copyrighted book text: **keep this repo private**, and
never add a PDF.

The code repo clones this into its gitignored \`.extract/\` folder with \`npm run book:pull\`, for
sessions that don't have the PDF. \`npm run book:push\` updates it from the machine that does.
`;

function push() {
	const pdf = process.env.SPYCRAFT_PDF ?? DEFAULT_PDF;
	if (!existsSync(pdf)) throw new Error(`book:push checks the text against the PDF's watermark, and there's no PDF at ${pdf}.`);
	if (!existsSync(join(EXTRACT, "pages"))) throw new Error("Nothing to push: run npm run extract first.");
	const repo = bookRepo();

	if (!existsSync(join(EXTRACT, ".git"))) {
		git(["init", "-q"], { cwd: EXTRACT });
		// This machine's git (2.22) has no `init -b`.
		git(["symbolic-ref", "HEAD", "refs/heads/main"], { cwd: EXTRACT });
		git(["remote", "add", "origin", `https://github.com/${repo}.git`], { cwd: EXTRACT });
	}
	writeFileSync(join(EXTRACT, "README.md"), README);
	// LF everywhere, as the pages are written, whatever core.autocrlf says.
	writeFileSync(join(EXTRACT, ".gitattributes"), "* text=auto eol=lf\n");

	const found = problems(readWatermark(pdf));
	if (found.length) {
		console.error(`Not pushing. ${found.length} problem(s):\n  ${found.slice(0, 20).join("\n  ")}`);
		process.exit(1);
	}

	git(["add", "-A"], { cwd: EXTRACT });
	if (!git(["status", "--porcelain"], { cwd: EXTRACT })) {
		console.log("The book repo is up to date.");
		return;
	}
	const pages = readdirSync(join(EXTRACT, "pages")).length;
	git(["commit", "-q", "-m", `Extracted text: ${pages} pages`], { cwd: EXTRACT });
	const pushArgs = ["push", "-q", "-u", "origin", "main"];
	const options = { cwd: EXTRACT, stdio: "inherit" };
	if (!auth().length) git(pushArgs, options);
	else gitWithToken(pushArgs, options, `git push to ${repo} failed (see git's message above).`);
	console.log(`Pushed .extract/ to ${repo}.`);
}

/**
 * Runs a git command plainly, then with the token if that fails. In a cloud session the GitHub proxy
 * may already let a plain clone through (the Claude GitHub App installed on the book repo); the token
 * is the fallback.
 */
function withAuth(args, options) {
	try {
		return git(args, options);
	} catch (error) {
		if (!auth().length) throw error;
		return gitWithToken(args, options, `git ${args[0]} failed with and without SPYCRAFT_BOOK_TOKEN`);
	}
}

/**
 * Runs a git command with the token. The failed command's message would print the header, so the token: a failure says
 * only what failed.
 * @param {string[]} args
 * @param {object} options
 * @param {string} failure What the error says.
 */
function gitWithToken(args, options, failure) {
	try {
		return git([...auth(), ...args], options);
	} catch {
		throw new Error(failure);
	}
}

function pull() {
	const repo = bookRepo();
	if (existsSync(join(EXTRACT, ".git"))) {
		withAuth(["pull", "-q", "--ff-only"], { cwd: EXTRACT });
		console.log(`.extract/ is up to date with ${repo}: the rulebook's text, by PDF page.`);
		return;
	}
	if (existsSync(EXTRACT) && statSync(EXTRACT).isDirectory() && readdirSync(EXTRACT).length) {
		console.log(".extract/ already holds text extracted here (no clone). Leaving it alone.");
		return;
	}
	withAuth(["clone", "-q", "--depth", "1", `https://github.com/${repo}.git`, EXTRACT], { stdio: ["ignore", "pipe", "pipe"] });
	console.log(`Cloned ${repo} into .extract/: the rulebook's text, by PDF page.`);
}

const [command, flag] = process.argv.slice(2);
if (command === "push") push();
else if (command === "pull") {
	// The SessionStart hook passes --cloud: only cloud sessions pull, and a failure mustn't stop the session.
	if (flag !== "--cloud") pull();
	else if (process.env.CLAUDE_CODE_REMOTE === "true") {
		try {
			pull();
		} catch (error) {
			// The book repo is usually just missing from the session's GitHub scope: attaching it and pulling again fixes it.
			let repo = "the book repo";
			try {
				repo = bookRepo();
			} catch {
				// Named generically when origin can't be read either.
			}
			console.log(`Couldn't fetch the rulebook text into .extract/ (${error.message.split("\n")[0]}). `
				+ `Attach ${repo} to this session with the add_repo tool, then run \`npm run book:pull\`; see docs/extraction.md.`);
		}
	}
} else {
	console.error("Usage: node scripts/book.js push|pull [--cloud]");
	process.exit(1);
}
