/**
 * A guard over the class packs: an ability whose rules or grants read its stage ("@numeral", "minStage") is printed
 * with a numeral on every table entry that names it, so the stage it reads is never 0. Magic Touch read "@numeral"
 * though p82's table prints it bare at Levels 5 and 9, and added nothing; "@gained" counts its entries instead.
 */
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { abilityKey, readAbility, splitAbilities } from "../../module/rules/classes.js";

const CLASSES = fileURLToPath(new URL("../../packs/src/classes/", import.meta.url));
const files = readdirSync(CLASSES).filter((file) => file.endsWith(".json"));

describe("class abilities that read their stage have one", () => {
	for (const file of files) {
		const { name, system } = JSON.parse(readFileSync(`${CLASSES}${file}`, "utf8"));
		if (!system?.abilities?.length) continue;
		const staged = system.abilities.filter((ability) => /@numeral|minStage/.test(JSON.stringify([ability.rules ?? [], ability.grants ?? []])));
		if (!staged.length) continue;
		it(name, () => {
			for (const ability of staged) {
				const key = abilityKey(ability.name);
				const entries = (system.table ?? []).flatMap((row, index) => splitAbilities(row.abilities)
					.filter((text) => readAbility(text).key === key).map((text) => ({ level: index + 1, text })));
				for (const { level, text } of entries) expect(readAbility(text).numeral, `${ability.name} at Level ${level} ("${text}")`).toBeGreaterThan(0);
			}
		});
	}
});
