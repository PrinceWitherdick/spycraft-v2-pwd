/** A haunted veteran of jungle wars who disappears into the trees and comes out with a bow and a knife. Scout throughout. */
export default Object.freeze({
	key: "jungleCommando",
	icon: "fa-solid fa-tree",
	// 36 points (Table 1.1, p17); Fit makes them Str 16 and Int 10, so the Scout has 4 skill points a level. Level 4 raises Wis to 14.
	attributes: { str: 14, dex: 14, con: 14, int: 12, wis: 13, cha: 10 },
	talent: "Fit",
	specialty: "Hunter",
	classes: ["Scout", "Scout", "Scout", "Scout", "Scout", "Scout", "Scout", "Scout", "Scout", "Scout"],
	raises: ["wis", "str"],
	// Each Huntsman option may be chosen once (p45); Woodcraft adds to Jungle and Forest Training.
	abilityPicks: { Huntsman: ["woodcraft", "keenSenses"] },
	skills: ["survival", "sneak", "notice", "tactics", "athletics", "search", "resolve", "drive", "cultures"],
	focuses: {
		cultures: ["Southern Asia", "Northern America"],
		drive: ["Rotary-Wing Aircraft", "Personal Ground Vehicles"],
		profession: ["Soldier"],
		science: ["Chemistry"]
	},
	proficiencies: ["edged", "exoticHurled", "rifle", "unarmed", "handgun", "tactical", "explosives", "hurled", "submachineGun", "blunt"],
	// The free feats go to the knife and the ambush; the Scout's Basic Combat or Terrain feats to staying alive (p45).
	feats: ["Jungle Training", "Knife Basics", "Ambush Basics", "Toughness", "Tracking Basics", "Ghost Basics", "Night Training", "Survivalist", "Guts",
		"Forest Training", "Great Fortitude", "Quick Healer", "Bludgeon", "Battle Hardened"],
	interests: ["solitude", "survivalCrafts"],
	subplots: [{ kind: "compulsion", key: "firstBlood" }],
	contacts: ["oldColonel", "monkMountain"],
	wealth: { lifestyle: 1, possessions: 3, spendingCash: 1 },
	// A rifle in the Caliber II pick, which the bow can't yet be without arrows (Table 4.2, p219).
	possessions: ["Weatherby Mk. V, 5.56×45mm NATO", "Knife, survival (dagger)", "Bow, compound", "Machete", "Climbing Kit", "First Aid Kit",
		"Field glasses"],
	vehicles: ["Motorcycle, dirt (×2)", "Pickup truck, light"],
	commonItems: ["Headband", "Army jacket", "Canteen", "Rope", "Fishing line", "Matches", "Compass", "Poncho", "Needle and thread", "Dog tags",
		"Water purification tablets", "Camouflage paint", "Mosquito net", "Insect repellent", "Bandana", "Wristwatch"],
	// The Scout's S picks from Level 2, W from 4 and V from 9 (p220–221).
	missionKit: ["Colt M16A1, 5.56x45mm NATO", "Ruger Mini-14, 5.56×45mm NATO", "Knife, throwing", "Medical gear, antivenin shot (×3)",
		"Demolitions Kit", "Grapple gun, standard", "Helicopter, light transport"]
});
