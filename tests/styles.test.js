import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT } from "../scripts/files.js";

const manifest = JSON.parse(readFileSync(join(ROOT, "system.json"), "utf8"));

describe("the stylesheets (styles/)", () => {
	it("are each listed in system.json once, the shared variables first", () => {
		const listed = manifest.styles;
		const onDisk = readdirSync(join(ROOT, "styles")).filter((name) => name.endsWith(".css")).map((name) => `styles/${name}`);
		expect(new Set(listed).size).toBe(listed.length);
		expect([...listed].sort()).toEqual(onDisk.sort());
		expect(listed[0]).toBe("styles/spycraft.css");
		for (const path of listed) expect(existsSync(join(ROOT, path)), path).toBe(true);
	});
});
