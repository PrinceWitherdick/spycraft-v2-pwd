/**
 * The DC tables of Chapter 2 (Tables 2.10–2.48), as data the check dialog's
 * picker reads: each table's groups of rows, and what each row does to the
 * check's DC and error range. Tables already worked out by a check's own
 * situation (the jump, escape, march, deception, request, recovery, contact,
 * concentration, morale, organization and rally tables) aren't repeated
 * here, nor the detection tables (module/rules/detection.js) or the
 * inventions (module/rules/inventions.js). Pure functions with no Foundry
 * dependency. Page numbers are PDF page indexes (printed page + 2).
 *
 * A row may carry:
 * - `dc`: the base DC it sets; `dcMod`: what it adds to the DC.
 * - `error`: its error range increase; `modifier`: a check modifier to the roller.
 * - `per`: it counts once for each unit, which the picker asks for; `dcModMax` and `errorMax` cap the total.
 * - `impossible`: the check can't be made; `auto`: "success" or "failure" without a roll.
 * - `time`: a time, labelled `spycraft.dcTables.<table>.times.<row>`; `timeFactor`: what the base time is
 *   multiplied by.
 * - `cost`: dollars; `costFactor`: what the base cost is multiplied by.
 * - `extraBaseCost`: each count spends the base cost again (a Canvass Area's extra money, p138).
 * - `minDc`: its DC modifier can't take the DC below this, nor lower one already below it.
 * - `observerModifier`, `observerError`: what it does to the observer's check, when the result is their DC (a
 *   disguise's or forgery's, p131–133).
 * - `kit`: it can only be done with a kit (the gear the check names).
 * - `caliber`: the highest gear Caliber it allows.
 * - `note`: a line of its own for the card, `spycraft.dcTables.<table>.notes.<row>`.
 * - `useCheck`: a "skill.check" made in its place.
 * - `instead`: values that take the place of its own under a circumstance the reader names, by circumstance (Table
 *   2.25's blind and deaf character who leaves their square, module/rules/detection.js).
 * A group's `pick` is "one", "many" or "count" (a group of one `per` row), and `required` when the table can't be
 * read without it. An `opposed` table sets no DC: the check's result is the observer's or opponent's DC.
 */

import { SIZE_MODIFIERS } from "./combat.js";

/**
 * @typedef {object} DcTableRow
 * @property {string} key
 * @property {number} [dc]
 * @property {number} [dcMod]
 * @property {number} [error]
 * @property {number} [modifier]
 * @property {boolean} [per]
 * @property {number} [dcModMax]
 * @property {number} [errorMax]
 * @property {boolean} [impossible]
 * @property {"success"|"failure"} [auto]
 * @property {boolean} [time]
 * @property {number} [timeFactor]
 * @property {number} [cost]
 * @property {number} [costFactor]
 * @property {number} [caliber]
 * @property {boolean} [note]
 * @property {string} [useCheck]
 * @property {number} [minDc]
 * @property {number} [observerModifier]
 * @property {number} [observerError]
 * @property {boolean} [kit]
 * @property {boolean} [extraBaseCost]
 * @property {Record<string, Partial<DcTableRow>>} [instead]
 */

/**
 * @typedef {object} DcTable
 * @property {string} table The book's number.
 * @property {number} page
 * @property {string[]} checks The "skill.check" keys it serves.
 * @property {boolean} [opposed]
 * @property {{key: string, pick: "one"|"many"|"count", required?: boolean, rows: DcTableRow[]}[]} groups
 */

/** @type {Record<string, DcTable>} */
export const DC_TABLES = Object.freeze({
	// Table 2.10: Balance (p108).
	balance: {
		table: "2.10",
		page: 108,
		checks: ["acrobatics.balance"],
		groups: [
			{
				key: "surface",
				pick: "one",
				required: true,
				rows: [
					{ key: "flat", dc: 5 },
					{ key: "slope10to20", dc: 15 },
					{ key: "slope21to35", dc: 20, error: 1 },
					{ key: "slope36to45", dc: 25, error: 1 },
					{ key: "slope46to60", dc: 30, error: 2 },
					{ key: "slope61plus", useCheck: "athletics.climb", note: true },
					{ key: "ledge7to12in", dc: 15 },
					{ key: "ledge3to6in", dc: 20, error: 1 },
					{ key: "ledge1to3in", dc: 25, error: 1 },
					{ key: "ledgeUnder1in", dc: 30, error: 2 }
				]
			},
			{
				key: "conditions",
				pick: "many",
				rows: [
					{ key: "unstable", dcMod: 5 },
					{ key: "slippery", dcMod: 10, error: 1 }
				]
			},
			{
				key: "speed",
				pick: "one",
				rows: [
					{ key: "upToFull", dcMod: 5, note: true },
					{ key: "upToDouble", dcMod: 10, error: 1, note: true }
				]
			}
		]
	},
	// Table 2.12: Skydiving (p111).
	skydiving: {
		table: "2.12",
		page: 111,
		checks: ["acrobatics.skydiving"],
		groups: [
			{
				key: "dive",
				pick: "one",
				required: true,
				rows: [
					// `deviation`: the landing's base deviation, in d20s of feet (skydiveDeviationDice).
					{ key: "standard", dc: 15, deviation: 8, time: true, note: true },
					{ key: "tier1", dc: 20, deviation: 5, time: true, note: true },
					{ key: "tier2", dc: 25, deviation: 4, time: true, note: true },
					{ key: "tier3", dc: 30, deviation: 3, time: true, note: true },
					{ key: "tier4", dc: 40, deviation: 2, time: true, note: true }
				]
			},
			{
				key: "options",
				pick: "many",
				rows: [
					{ key: "dropDeviationDie", dcMod: 5, per: true, note: true },
					{ key: "chooseDirection", dcMod: 10, note: true }
				]
			}
		]
	},
	// Table 2.13: Tumble (p111).
	tumble: {
		table: "2.13",
		page: 111,
		checks: ["acrobatics.tumble"],
		groups: [
			{
				key: "path",
				pick: "one",
				required: true,
				rows: [
					{ key: "pastEnemy", dc: 15, note: true },
					{ key: "throughEnemy", dc: 25, error: 1, note: true }
				]
			},
			{
				key: "extra",
				pick: "many",
				rows: [
					{ key: "morePastEnemies", dcMod: 5, per: true },
					{ key: "moreThroughEnemies", dcMod: 5, error: 1, errorMax: 4, per: true, note: true }
				]
			}
		]
	},
	// Table 2.14: Appraise (p112).
	appraise: {
		table: "2.14",
		page: 112,
		checks: ["analysis.appraise"],
		groups: [
			{
				key: "obscurity",
				pick: "one",
				required: true,
				rows: [
					{ key: "common", dc: 15, note: true },
					{ key: "uncommon", dc: 20, error: 1, note: true },
					{ key: "rare", dc: 30, error: 2, note: true },
					{ key: "obscure", dc: 40, error: 3, note: true }
				]
			},
			{
				key: "condition",
				pick: "one",
				rows: [
					{ key: "damaged", dcMod: 5 },
					{ key: "broken", dcMod: 10, error: 1 },
					{ key: "destroyed", dcMod: 20, error: 3 }
				]
			}
		]
	},
	// Table 2.15: Authenticate (p112).
	authenticate: {
		table: "2.15",
		page: 112,
		checks: ["analysis.authenticate"],
		groups: [
			{
				key: "obscurity",
				pick: "one",
				required: true,
				rows: [
					{ key: "common", dc: 15 },
					{ key: "uncommon", dc: 20, error: 1 },
					{ key: "rare", dc: 30, error: 2 },
					{ key: "obscure", dc: 40, error: 3 }
				]
			},
			{
				key: "condition",
				pick: "one",
				rows: [
					{ key: "damaged", dcMod: 5 },
					{ key: "broken", dcMod: 10, error: 1 },
					{ key: "destroyed", dcMod: 20, error: 3 }
				]
			}
		]
	},
	// Table 2.16: Decipher Time (p113).
	decipherTime: {
		table: "2.16",
		page: 113,
		checks: ["analysis.decipher"],
		groups: [
			{
				key: "difference",
				pick: "one",
				required: true,
				rows: [
					{ key: "computerPlus5", time: true },
					{ key: "computerPlus4", time: true },
					{ key: "computerPlus3", time: true },
					{ key: "computerPlus2", time: true },
					{ key: "computerPlus1", time: true },
					{ key: "equal", time: true },
					{ key: "codePlus1", time: true },
					{ key: "codePlus2", time: true },
					{ key: "codePlus3", time: true },
					{ key: "codePlus4", time: true },
					{ key: "codePlus5", time: true, note: true }
				]
			}
		]
	},
	// Table 2.17: Examine Media (p113).
	examineMedia: {
		table: "2.17",
		page: 113,
		checks: ["analysis.examineMedia"],
		groups: [
			{
				key: "quality",
				pick: "one",
				required: true,
				rows: [
					{ key: "professional", dc: 15 },
					{ key: "commercial", dc: 20 },
					{ key: "consumer", dc: 30, error: 1 }
				]
			},
			{
				key: "conditions",
				pick: "many",
				rows: [
					{ key: "infrared", note: true },
					{ key: "blackAndWhite", dcMod: 5, error: 1 },
					{ key: "grainyAudio", dcMod: 5, error: 1 },
					{ key: "archaic", dcMod: 5, error: 1, per: true, dcModMax: 20, errorMax: 4, note: true },
					{ key: "moving", dcMod: 5, error: 1 }
				]
			}
		]
	},
	// Table 2.18: Forensics (p114).
	forensics: {
		table: "2.18",
		page: 114,
		checks: ["analysis.forensics"],
		groups: [
			{
				key: "scale",
				pick: "one",
				required: true,
				rows: [
					{ key: "room", dc: 15 },
					{ key: "house", dc: 20, error: 1 },
					{ key: "city", dc: 30, error: 2 },
					{ key: "multiCity", dc: 40, error: 3 }
				]
			},
			{
				key: "complexity",
				pick: "one",
				rows: [
					{ key: "simple" },
					{ key: "basic", dcMod: 5 },
					{ key: "involved", dcMod: 10, error: 1 },
					{ key: "convoluted", dcMod: 15, error: 2 }
				]
			}
		]
	},
	// Table 2.19: Climb (p115).
	climb: {
		table: "2.19",
		page: 115,
		checks: ["athletics.climb"],
		groups: [
			{
				key: "surface",
				pick: "one",
				required: true,
				rows: [
					{ key: "holdsAndBracing", dc: 10 },
					{ key: "holdsOrBracing", dc: 15 },
					{ key: "ledgesWithHolds", dc: 20, error: 1 },
					{ key: "ledgesNoHolds", dc: 25, error: 1 },
					{ key: "holdsNoLedges", dc: 30, error: 2 },
					{ key: "noLedgesNoHolds", dc: 35, error: 2 },
					{ key: "overhang", dc: 40, error: 3 },
					{ key: "sheer", kit: true, note: true }
				]
			},
			{
				key: "conditions",
				pick: "many",
				rows: [
					{ key: "jaggedObstacles", dcMod: 5, error: 1 },
					{ key: "slippery", dcMod: 10, error: 2 }
				]
			}
		]
	},
	// Table 2.23: Sports (p119).
	sports: {
		table: "2.23",
		page: 119,
		checks: ["athletics.sports"],
		groups: [
			{
				key: "danger",
				pick: "one",
				rows: [
					{ key: "safe" },
					{ key: "mild", error: 1 },
					{ key: "moderate", error: 2 },
					{ key: "violent", error: 3 }
				]
			}
		]
	},
	// Table 2.24: Swim (p120).
	swim: {
		table: "2.24",
		page: 120,
		checks: ["athletics.swim"],
		groups: [
			{
				key: "water",
				pick: "one",
				required: true,
				rows: [
					{ key: "calm", dc: 10 },
					{ key: "rough", dc: 20, error: 1 },
					{ key: "stormy", dc: 30, error: 2 },
					{ key: "whitewater", dc: 40, error: 3 }
				]
			},
			{
				key: "encumbrance",
				pick: "one",
				rows: [
					{ key: "light" },
					{ key: "medium", dcMod: 5 },
					{ key: "heavy", dcMod: 10, error: 1 },
					{ key: "extreme", impossible: true },
					{ key: "overloaded", impossible: true }
				]
			},
			{
				key: "towing",
				pick: "one",
				rows: [
					{ key: "one", dcMod: 5 },
					{ key: "two", dcMod: 10, error: 1 }
				]
			},
			{
				key: "underwater",
				pick: "many",
				rows: [
					{ key: "rounds", dcMod: 1, per: true, note: true },
					{ key: "minutes", error: 1, per: true, note: true }
				]
			}
		]
	},
	// Table 2.27: Communication (p125).
	communication: {
		table: "2.27",
		page: 125,
		checks: ["cultures.communication"],
		groups: [
			{
				key: "message",
				pick: "one",
				required: true,
				rows: [
					{ key: "simple", dc: 15, time: true },
					{ key: "average", dc: 20, error: 1, time: true },
					{ key: "detailed", dc: 30, error: 2, time: true },
					{ key: "monologue", dc: 40, error: 3, time: true, note: true }
				]
			},
			{
				key: "region",
				pick: "one",
				required: true,
				rows: [
					{ key: "northernAfrica", dcMod: 10, error: 2 },
					{ key: "southernAfrica", dcMod: 10, error: 2 },
					{ key: "centralAmerica" },
					{ key: "northernAmerica" },
					{ key: "southAmerica", dcMod: 5, error: 1 },
					{ key: "easternAsia", dcMod: 5, error: 1 },
					{ key: "southernAsia", dcMod: 10, error: 2 },
					{ key: "westernAsia" },
					{ key: "easternEurope", dcMod: 5, error: 1 },
					{ key: "westernEurope", dcMod: 10, error: 2 },
					{ key: "oceania", dcMod: 10, error: 2 }
				]
			}
		]
	},
	// Table 2.28: Maneuver (p127).
	maneuver: {
		table: "2.28",
		page: 127,
		checks: ["drive.maneuverVehicle", "acrobatics.maneuverPersonalVehicle", "athletics.maneuverFoot", "survival.maneuverAnimal", "tactics.maneuverCrewedVehicle"],
		groups: [
			{
				key: "room",
				pick: "one",
				required: true,
				rows: [
					{ key: "open", dc: 15 },
					{ key: "close", dc: 20, error: 1 },
					{ key: "crowded", dc: 30, error: 2 },
					{ key: "tight", dc: 40, error: 3 }
				]
			},
			{
				key: "stunt",
				pick: "one",
				rows: [
					{ key: "minor", dcMod: 5 },
					{ key: "moderate", dcMod: 10, error: 1, note: true },
					{ key: "major", dcMod: 15, error: 2 },
					{ key: "deathDefying", dcMod: 20, error: 3 }
				]
			},
			{
				key: "speed",
				pick: "one",
				rows: [
					{ key: "halfOrLess" },
					{ key: "overHalf", dcMod: 5 }
				]
			},
			{
				key: "load",
				pick: "one",
				rows: [
					{ key: "light", note: true },
					{ key: "medium", dcMod: 5, note: true },
					{ key: "heavy", dcMod: 10, error: 1, note: true },
					{ key: "extreme", impossible: true, note: true },
					{ key: "overloaded", impossible: true, note: true }
				]
			},
			{
				key: "flame",
				pick: "one",
				rows: [
					{ key: "within10ft", dcMod: 5 },
					{ key: "within5ft", dcMod: 10, error: 1 },
					{ key: "through", dcMod: 20, error: 3 }
				]
			}
		]
	},
	// Table 2.29: Disguises (p131).
	disguise: {
		table: "2.29",
		page: 131,
		checks: ["falsify.disguise"],
		opposed: true,
		groups: [
			{
				key: "disguise",
				pick: "one",
				required: true,
				rows: [
					{ key: "moderate", time: true },
					{ key: "major", time: true, modifier: -4, error: 1 }
				]
			},
			{
				key: "alterations",
				pick: "many",
				rows: [
					{ key: "height", time: true, modifier: -4, error: 1, kit: true },
					{ key: "weight", time: true, modifier: -4, error: 1 },
					{ key: "age", time: true, modifier: -4, error: 1, per: true, kit: true },
					{ key: "skin", time: true, modifier: -4, error: 1, kit: true },
					{ key: "sex", time: true, modifier: -6, error: 2 }
				]
			},
			{
				key: "familiarity",
				pick: "one",
				rows: [
					{ key: "stranger", observerError: 3 },
					{ key: "bySight" },
					{ key: "friend", observerModifier: 2 },
					{ key: "closeFriend", observerModifier: 6 },
					{ key: "family", observerModifier: 10 }
				]
			},
			{
				key: "attitude",
				pick: "many",
				rows: [
					{ key: "indifferent", observerModifier: -4, observerError: 1 },
					{ key: "suspicious", observerModifier: 4 }
				]
			}
		]
	},
	// Table 2.30: Forgeries (p133).
	forgery: {
		table: "2.30",
		page: 133,
		checks: ["falsify.forgery"],
		groups: [
			{
				key: "forgery",
				pick: "one",
				required: true,
				rows: [
					{ key: "identity1", time: true, dc: 15 },
					{ key: "identity2", time: true, dc: 20, error: 1 },
					{ key: "identity3", time: true, dc: 25, error: 1 },
					{ key: "identity4", time: true, dc: 30, error: 2 },
					{ key: "identity5", time: true, dc: 35, error: 2, kit: true },
					{ key: "identity6", time: true, dc: 40, error: 3, kit: true },
					{ key: "identity7", time: true, dc: 45, error: 3, kit: true },
					{ key: "identity8", time: true, dc: 50, error: 4, kit: true },
					{ key: "identity9", time: true, dc: 55, error: 4, kit: true },
					{ key: "identity10", time: true, dc: 60, error: 5, kit: true },
					{ key: "mediaMinor", time: true },
					{ key: "mediaMinorMany", time: true, modifier: -2 },
					{ key: "mediaModerate", time: true, modifier: -4, error: 1 },
					{ key: "mediaModerateMany", time: true, modifier: -6, error: 2 },
					{ key: "mediaMajor", time: true, modifier: -8, error: 3 },
					{ key: "mediaMajorMany", time: true, modifier: -10, error: 4 },
					{ key: "item15", time: true },
					{ key: "item20", time: true, modifier: -2 },
					{ key: "item30", time: true, modifier: -4, error: 1 },
					{ key: "item40", time: true, modifier: -6, error: 2 },
					{ key: "item50", time: true, modifier: -8, error: 3 }
				]
			},
			{
				key: "knowledge",
				pick: "one",
				required: true,
				rows: [
					{ key: "none", timeFactor: 4, modifier: -10, error: 4 },
					{ key: "fair", timeFactor: 2, modifier: -6, error: 2 },
					{ key: "strong" },
					{ key: "extensive", timeFactor: 0.5, observerModifier: -6, observerError: 2 },
					{ key: "intimate", timeFactor: 0.25, observerModifier: -10, observerError: 4 }
				]
			},
			{
				key: "familiarity",
				pick: "one",
				rows: [
					{ key: "bySight" },
					{ key: "friend", observerModifier: 2 },
					{ key: "closeFriend", observerModifier: 6 },
					{ key: "personal", observerModifier: 10 }
				]
			},
			{
				key: "attitude",
				pick: "many",
				rows: [
					{ key: "indifferent", observerModifier: -4, observerError: 1 },
					{ key: "suspicious", observerModifier: 4 }
				]
			}
		]
	},
	// Table 2.32: Canvass Area (p138).
	canvassArea: {
		table: "2.32",
		page: 138,
		checks: ["investigation.canvassArea"],
		groups: [
			{
				key: "area",
				pick: "one",
				required: true,
				rows: [
					{ key: "confined", time: true, dc: 40, error: 3, cost: 20 },
					{ key: "narrow", time: true, dc: 30, error: 2, cost: 100 },
					{ key: "open", time: true, dc: 20, error: 1, cost: 500 },
					{ key: "wide", time: true, dc: 15, cost: 3000 },
					{ key: "city", time: true, dc: 20, error: 1, cost: 20000 },
					{ key: "nation", time: true, dc: 30, error: 2, cost: 200000 },
					{ key: "continent", time: true, dc: 40, error: 3, cost: 2000000 }
				]
			},
			{
				key: "information",
				pick: "one",
				required: true,
				rows: [
					{ key: "rumors", timeFactor: 0.25 },
					{ key: "broad", timeFactor: 0.5 },
					{ key: "focused", dcMod: 5, error: 1 },
					{ key: "narrow", timeFactor: 2, dcMod: 10, error: 2 },
					{ key: "obscure", timeFactor: 5, dcMod: 10, error: 2 },
					{ key: "unique", timeFactor: 10, dcMod: 20, error: 3 }
				]
			},
			{
				key: "risk",
				pick: "one",
				required: true,
				rows: [
					{ key: "none", dcMod: -10, costFactor: 0.25 },
					{ key: "slight", costFactor: 0.5 },
					{ key: "moderate", dcMod: 5, error: 1 },
					{ key: "extreme", dcMod: 10, error: 2, costFactor: 2 },
					{ key: "deadly", dcMod: 20, error: 3, costFactor: 5 }
				]
			},
			{
				key: "spending",
				pick: "many",
				rows: [
					{ key: "extraMoney", dcMod: -5, error: -1, per: true, extraBaseCost: true, minDc: 20, note: true }
				]
			}
		]
	},
	// Table 2.33: Research (p139).
	research: {
		table: "2.33",
		page: 139,
		checks: ["investigation.research"],
		groups: [
			{
				key: "source",
				pick: "one",
				required: true,
				rows: [
					{ key: "personalLibrary", time: true, dc: 15 },
					{ key: "townLibrary", time: true, dc: 20 },
					{ key: "cityLibrary", time: true, dc: 30 },
					{ key: "nationalLibrary", time: true, dc: 40 },
					{ key: "personalComputer", time: true, dc: 15 },
					{ key: "businessNetwork", time: true, dc: 20 },
					{ key: "governmentNetwork", time: true, dc: 30 },
					{ key: "internet", time: true, dc: 40 }
				]
			},
			{
				key: "information",
				pick: "one",
				required: true,
				rows: [
					{ key: "general", timeFactor: 0.25 },
					{ key: "broad", timeFactor: 0.5 },
					{ key: "focused", dcMod: 5 },
					{ key: "narrow", timeFactor: 2, dcMod: 10 },
					{ key: "obscure", timeFactor: 5, dcMod: 10 },
					{ key: "unique", timeFactor: 10, dcMod: 20 }
				]
			}
		]
	},
	// Table 2.36: Mediation (p147).
	mediation: {
		table: "2.36",
		page: 147,
		checks: ["networking.mediation"],
		opposed: true,
		groups: [
			{
				key: "dispute",
				pick: "one",
				required: true,
				rows: [
					{ key: "minor" },
					{ key: "moderate", modifier: -4, error: 1 },
					{ key: "major", modifier: -8, error: 2 },
					{ key: "extreme", modifier: -12, error: 3 },
					{ key: "incredible", modifier: -16, error: 4 }
				]
			}
		]
	},
	// Table 2.42: Innuendo (p161).
	innuendo: {
		table: "2.42",
		page: 161,
		checks: ["senseMotive.innuendo"],
		groups: [
			{
				key: "message",
				pick: "one",
				required: true,
				rows: [
					{ key: "simple", time: true, dc: 15 },
					{ key: "average", time: true, dc: 20, error: 1 },
					{ key: "detailed", time: true, dc: 30, error: 2 },
					{ key: "monologue", impossible: true }
				]
			}
		]
	},
	// Table 2.47: Foraging (p168).
	foraging: {
		table: "2.47",
		page: 168,
		checks: ["survival.foraging"],
		groups: [
			{
				key: "terrain",
				pick: "one",
				required: true,
				rows: [
					{ key: "fertile" },
					{ key: "moderate", dcMod: 5, error: 1 },
					{ key: "barren", dcMod: 10, error: 2 }
				]
			},
			{
				key: "movement",
				pick: "one",
				required: true,
				rows: [
					{ key: "slow", dc: 15 },
					{ key: "standard", dc: 20, error: 1 },
					{ key: "forced", dc: 30, error: 2 }
				]
			},
			{
				key: "party",
				pick: "many",
				rows: [
					{ key: "perCharacter", dcMod: 5, per: true }
				]
			}
		]
	},
	// Table 2.48: Tracking (p169).
	tracking: {
		table: "2.48",
		page: 169,
		checks: ["survival.tracking"],
		groups: [
			{
				key: "target",
				pick: "many",
				rows: [
					{ key: "largeGroup", dcMod: -5, error: -1, minDc: 15, note: true }
				]
			},
			{
				// The largest quarry's Size, by Table 5.13's hiding column: a bigger one is easier to follow.
				key: "size",
				pick: "one",
				rows: Object.entries(SIZE_MODIFIERS).filter(([size]) => size !== "M").map(([size, { hide }]) => ({ key: size, dcMod: hide }))
			},
			{
				key: "surface",
				pick: "one",
				required: true,
				rows: [
					{ key: "verySoft", dc: 15 },
					{ key: "soft", dc: 20, error: 1 },
					{ key: "firm", dc: 30, error: 2 },
					{ key: "hard", dc: 40, error: 3 }
				]
			},
			{
				key: "time",
				pick: "many",
				rows: [
					{ key: "days", dcMod: 5, error: 1, per: true, dcModMax: 15, errorMax: 3 },
					{ key: "weatherHours", dcMod: 5, error: 1, per: true, dcModMax: 25, errorMax: 5 }
				]
			}
		]
	},
	// Table 2.44: Black Market Checks (p164). The area sets the DC, time, cost and the highest Caliber a dealer
	// there trades in; the rarest item's rarity and the trade's risk change them.
	blackMarket: {
		table: "2.44",
		page: 164,
		checks: ["streetwise.blackMarket"],
		groups: [
			{
				key: "area",
				pick: "one",
				required: true,
				rows: [
					{ key: "confined", dc: 40, error: 3, time: true, cost: 100, caliber: 2 },
					{ key: "narrow", dc: 30, error: 2, time: true, cost: 500, caliber: 2 },
					{ key: "open", dc: 20, error: 1, time: true, cost: 2500, caliber: 3 },
					{ key: "wide", dc: 15, time: true, cost: 15000, caliber: 3 },
					{ key: "city", dc: 20, error: 1, time: true, cost: 100000, caliber: 4 },
					{ key: "nation", dc: 30, error: 2, time: true, cost: 1000000, caliber: 4 },
					{ key: "continent", dc: 40, error: 3, time: true, cost: 10000000, caliber: 5 }
				]
			},
			{
				key: "rarity",
				pick: "one",
				rows: [
					{ key: "common", dcMod: -5, error: -1, timeFactor: 0.25 },
					{ key: "uncommon", timeFactor: 0.5 },
					{ key: "limited", dcMod: 5, error: 1 },
					{ key: "rare", dcMod: 10, error: 2, timeFactor: 2 },
					{ key: "unique", dcMod: 15, error: 3, timeFactor: 5 }
				]
			},
			{
				key: "risk",
				pick: "one",
				rows: [
					{ key: "none", dcMod: -10, costFactor: 0.25 },
					{ key: "slight", costFactor: 0.5 },
					{ key: "moderate", dcMod: 5, error: 1 },
					{ key: "extreme", dcMod: 10, error: 2, costFactor: 2 },
					{ key: "deadly", dcMod: 20, error: 3, costFactor: 5 }
				]
			}
		]
	}
});

/**
 * The tables a check reads.
 * @param {string} skill
 * @param {string|null} check
 * @returns {string[]} Keys of DC_TABLES.
 */
export function tablesFor(skill, check) {
	return (check && TABLES_BY_CHECK.get(`${skill}.${check}`)) || [];
}

/** Each check's tables, by "skill.check", built once. */
const TABLES_BY_CHECK = new Map();
for (const [name, table] of Object.entries(DC_TABLES)) {
	for (const key of table.checks) TABLES_BY_CHECK.set(key, [...(TABLES_BY_CHECK.get(key) ?? []), name]);
}

/**
 * @typedef {object} TablePick
 * @property {string} group
 * @property {string} row
 * @property {number} [count] For a `per` row, how many times it counts.
 */

/**
 * @typedef {object} TableReading
 * @property {number|null} dc         The DC the picks set, or null when no row sets a base DC.
 * @property {number} dcMod           What the picks add to the DC; already in `dc` when it's set.
 * @property {{mod: number, min: number}|null} floored DC modifiers that stop at a floor (`minDc`), already in `dc`.
 * @property {number} error           The error range increase.
 * @property {number} modifier        The check modifier.
 * @property {{modifier: number, error: number}} observer What the observer's check takes.
 * @property {boolean} opposed        The table sets no DC: the result is the other side's.
 * @property {boolean} impossible
 * @property {boolean} kit            Only possible with a kit.
 * @property {"success"|"failure"|null} auto
 * @property {string|null} useCheck   A check to make in its place.
 * @property {number|null} cost       Dollars, after the factors.
 * @property {string[]} times         Rows whose time it takes, added up.
 * @property {number} timeFactor      What the time is multiplied by.
 * @property {number|null} caliber    The highest Caliber allowed.
 * @property {string[]} missing        Required groups left unpicked.
 * @property {TablePick[]} picks      The picks that counted.
 * @property {string[]} notes         Rows with a line of their own.
 */

/**
 * A DC with the floored modifiers on: they can't take it below their floor, nor lower one already below it.
 * @param {number} dc
 * @param {{mod: number, min: number}|null} floored
 * @returns {number}
 */
const withFloor = (dc, floored) => (floored ? Math.max(dc + floored.mod, Math.min(dc, floored.min)) : dc);

/**
 * Read a table's picked rows (Chapter 2): a base DC from the row that sets one, plus every row's DC modifier,
 * error range and check modifier. A `per` row counts as often as its count says, up to its caps. The detection
 * tables (module/rules/detection.js) are read this way too.
 * @param {DcTable} table
 * @param {TablePick[]} picks
 * @param {object} [options]
 * @param {string[]} [options.circumstances] Those that hold, for rows that read otherwise under one (`instead`).
 * @returns {TableReading}
 */
export function readTable(table, picks, { circumstances = [] } = {}) {
	// A row's values under a circumstance that holds take the place of its own.
	const under = (row) => circumstances.reduce((read, circumstance) => (row.instead?.[circumstance] ? { ...read, ...row.instead[circumstance] } : read), row);
	const reading = {
		dc: null, dcMod: 0, floored: null, error: 0, modifier: 0, observer: { modifier: 0, error: 0 }, opposed: Boolean(table.opposed),
		impossible: false, kit: false, auto: null, useCheck: null, cost: null, times: [], timeFactor: 1, caliber: null,
		missing: [], picks: [], notes: []
	};
	let costFactor = 1;
	let extraCosts = 0;
	for (const group of table.groups) {
		const chosen = picks.filter((pick) => pick.group === group.key);
		const rows = (group.pick === "one" ? chosen.slice(0, 1) : chosen)
			.map((pick) => ({ pick, row: group.rows.find((row) => row.key === pick.row) }))
			.filter(({ row }) => row)
			.map(({ pick, row }) => ({ pick, row: under(row) }));
		if (!rows.length && group.required) reading.missing.push(group.key);
		for (const { pick, row } of rows) {
			const count = row.per ? Math.max(0, Math.trunc(Number(pick.count)) || 0) : 1;
			if (!count) continue;
			const capped = (value, max) => (max === undefined ? value * count : Math.sign(value) * Math.min(Math.abs(value * count), max));
			if (row.dc !== undefined) reading.dc = (reading.dc ?? 0) + row.dc;
			const dcMod = capped(row.dcMod ?? 0, row.dcModMax);
			if (row.minDc !== undefined) {
				reading.floored = { mod: (reading.floored?.mod ?? 0) + dcMod, min: Math.max(reading.floored?.min ?? 0, row.minDc) };
			} else reading.dcMod += dcMod;
			reading.error += capped(row.error ?? 0, row.errorMax);
			reading.modifier += (row.modifier ?? 0) * count;
			reading.observer.modifier += (row.observerModifier ?? 0) * count;
			reading.observer.error += (row.observerError ?? 0) * count;
			if (row.impossible) reading.impossible = true;
			if (row.kit) reading.kit = true;
			// A failure without a roll outweighs a success without one.
			if (row.auto && reading.auto !== "failure") reading.auto = row.auto;
			if (row.useCheck) reading.useCheck = row.useCheck;
			if (row.cost !== undefined) reading.cost = (reading.cost ?? 0) + row.cost;
			if (row.costFactor !== undefined) costFactor *= row.costFactor;
			if (row.extraBaseCost) extraCosts += count;
			if (row.time) reading.times.push(row.key);
			if (row.timeFactor !== undefined) reading.timeFactor *= row.timeFactor;
			if (row.caliber !== undefined) reading.caliber = row.caliber;
			if (row.note) reading.notes.push(row.key);
			reading.picks.push({ group: group.key, row: row.key, ...(row.per ? { count } : {}) });
		}
	}
	if (reading.dc !== null) reading.dc = withFloor(reading.dc + reading.dcMod, reading.floored);
	// Each extra spend is the base cost as the risk leaves it, rounded down (p138).
	if (reading.cost !== null) reading.cost = Math.floor(reading.cost * costFactor) * (1 + extraCosts);
	return reading;
}

/**
 * The DC a reading gives a check: its own, or the one typed plus its modifiers when it sets none. An opposed
 * table's check has no DC of its own.
 * @param {TableReading} reading
 * @param {number|null} typed
 * @returns {number|null}
 */
export function tableDc(reading, typed) {
	if (reading.dc !== null) return reading.dc;
	if (typed == null) return null;
	return withFloor(typed + reading.dcMod, reading.floored);
}

/**
 * The reading of a settled card's table, when its roll dialog's picks came from that one.
 * @param {{dcTable?: {name: string, picks?: TablePick[]}}|null|undefined} state
 * @param {string} name
 * @returns {TableReading|null}
 */
export const cardReading = (state, name) => (state?.dcTable?.name === name && DC_TABLES[name] ? readTable(DC_TABLES[name], state.dcTable.picks ?? []) : null);
