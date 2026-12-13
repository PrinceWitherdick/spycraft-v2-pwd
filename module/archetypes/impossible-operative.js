/** The team's infiltrator, who climbs, leaps and hangs off things nobody else would. Intruder, then Stuntman from Career Level 6. */
export default Object.freeze({
	key: "impossibleOperative",
	icon: "fa-solid fa-mask",
	// 35 points (Table 1.1, p17), the last one buying nothing; Daring makes them Dex 17 and Int 10, and Level 4 raises Dex to 18.
	attributes: { str: 12, dex: 15, con: 14, int: 12, wis: 12, cha: 12 },
	talent: "Daring",
	specialty: "Thrill-Seeker",
	classes: ["Intruder", "Intruder", "Intruder", "Intruder", "Intruder", "Stuntman", "Stuntman", "Stuntman", "Stuntman", "Stuntman"],
	raises: ["dex", "con"],
	skills: ["acrobatics", "athletics", "sneak", "security", "notice", "drive", "electronics", "bluff", "blend", "search", "sleightOfHand",
		"mechanics", "tactics"],
	focuses: {
		cultures: ["Eastern Europe", "Western Asia", "Western Europe"],
		drive: ["Personal Ground Vehicles", "Standard Ground Vehicles", "Rotary-Wing Aircraft"],
		profession: ["Field operative", "Stage magician"],
		science: ["Engineering", "Chemistry"]
	},
	proficiencies: ["handgun", "unarmed", "edged", "submachineGun", "hurled", "blunt"],
	// Burglar at Level 1 for her best skills (p200); Fortunate at Level 3 and Equilibrium Basics from the Intruder's bonus feat, for the
	// Stuntman at Level 6 (p82), then a line of Chance feats, which Life on the Edge rewards.
	feats: ["Burglar", "Fortunate", "Equilibrium Basics", "Spider Basics", "Fortune Favors the Bold", "Lucky Break", "Ghost Basics", "Spider Mastery",
		"Equilibrium Mastery", "Bail Out!", "Dash", "Sprint"],
	interests: ["freeClimbing", "motorcycleRacing", "sleightHand"],
	// A Mystery, not Discredited: Discredited's fall of 10 Reputation (p57) would leave a new agent burned, with no
	// mission gear (p442).
	subplots: [{ kind: "mystery", key: "setUp" }],
	contacts: ["retiredMask", "oldTeammate", "blackMarket"],
	wealth: { lifestyle: 2, possessions: 3, spendingCash: 1 },
	// A Caliber I pistol first, so the climbing kit takes the Caliber II pick (Table 4.2, p219).
	possessions: ["SiG-Sauer P239, .40 S&W", "Climbing Kit", "Grapple gun, standard", "Lockpicking Kit", "Electronics Kit", "Fiberscope"],
	vehicles: ["Motorcycle, racing", "Motorcycle, touring", "Car, sports (modern)"],
	commonItems: ["Climbing chalk", "Sunglasses", "Gloves", "Cell phone", "Lighter", "Earpiece", "Pocketknife", "Flashlight", "Duct tape",
		"Change of clothes", "Wallet", "Keys", "Rope", "Water bottle"],
	// The Intruder's G picks and Charisma's at Level 1, the Intruder's S from Level 3 and the Stuntman's V (p220–221).
	missionKit: ["Mechanics Kit", "Fiberscope", "Field glasses", "Grapple gun, winch", "Medical gear, stimulant shot (×3)", "Car, sports (modern)"]
});
