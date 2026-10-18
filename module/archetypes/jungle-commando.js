/** A haunted veteran of jungle wars who disappears into the trees and comes out with a bow and a knife. Scout throughout. */
export default Object.freeze({
	key: "jungleCommando",
	icon: "fa-solid fa-tree",
	// 36 points (Table 1.1, p17); Fit makes them Str 17 and Int 8.
	attributes: { str: 15, dex: 14, con: 14, int: 10, wis: 13, cha: 9 },
	talent: "Fit",
	specialty: "Hunter",
	classes: ["Scout", "Scout", "Scout", "Scout", "Scout", "Scout", "Scout", "Scout", "Scout", "Scout"],
	raises: ["str", "con"],
	skills: ["survival", "sneak", "athletics", "notice", "search", "resolve", "tactics", "drive", "cultures"],
	focuses: {
		cultures: ["Southern Asia", "Northern America"],
		drive: ["Rotary-Wing Aircraft", "Personal Ground Vehicles"],
		profession: ["Soldier"],
		science: ["Chemistry"]
	},
	proficiencies: ["edged", "exoticHurled", "rifle", "unarmed", "handgun", "tactical", "explosives", "hurled", "submachineGun", "blunt"],
	feats: ["Jungle Training", "Toughness", "Knife Basics", "Ghost Basics", "Ambush Basics", "Tracking Basics", "Guts", "Forest Training",
		"Great Fortitude", "Quick Healer", "Combat Instincts", "Battle Hardened", "Night Training", "Bludgeon"],
	interests: ["Solitude", "Survival crafts"],
	subplots: [{ kind: "compulsion", name: "First blood", details: "When cornered or pushed around, you fight back far harder than you should." }],
	contacts: ["Old colonel who trained you", "Monk at a mountain monastery"],
	wealth: { lifestyle: 1, possessions: 3, spendingCash: 1 },
	possessions: ["Knife, survival (dagger)", "Bow, compound", "Climbing Kit", "First Aid Kit", "Machete", "Field glasses", "Flare gun"],
	vehicles: ["Motorcycle, dirt (×2)", "Pickup truck, light"],
	commonItems: ["Headband", "Army jacket", "Canteen", "Rope", "Fishing line", "Matches", "Compass", "Poncho", "Needle and thread", "Dog tags",
		"Water purification tablets", "Camouflage paint"],
	missionKit: ["Colt M16A1, 5.56x45mm NATO", "Bow, compound", "Demolitions Kit", "Knife, survival (dagger)", "Helicopter, light transport"]
});
