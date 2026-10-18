/** The team's infiltrator, who climbs, leaps and hangs off things nobody else would. Intruder, then Stuntman from Career Level 6. */
export default Object.freeze({
	key: "impossibleOperative",
	icon: "fa-solid fa-mask",
	// 36 points (Table 1.1, p17); Daring makes them Dex 17 and Int 11.
	attributes: { str: 11, dex: 15, con: 14, int: 13, wis: 12, cha: 12 },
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
	feats: ["Equilibrium Basics", "Fortunate", "Spider Basics", "Ghost Basics", "Lucky Break", "Equilibrium Mastery", "Spider Mastery",
		"Bail Out!", "Combat Instincts", "Fortune Favors the Bold", "Dash", "Sprint", "Get Radical!"],
	interests: ["Free climbing", "Motorcycle racing", "Sleight-of-hand magic"],
	subplots: [{ kind: "discredited", name: "Disavowed", details: "Framed for a job gone wrong, and hunted by your own agency." }],
	contacts: ["Retired mask maker", "Old teammate in logistics", "Black-market arms broker"],
	wealth: { lifestyle: 2, possessions: 3, spendingCash: 1 },
	possessions: ["Climbing Kit", "Disguise Kit", "Lockpicking Kit", "Glock 17, 9mm P", "Grapple gun, standard", "Electronics Kit", "Fiberscope"],
	vehicles: ["Motorcycle, racing", "Motorcycle, touring", "Car, sports (modern)"],
	commonItems: ["Climbing chalk", "Sunglasses", "Gloves", "Cell phone", "Lighter", "Earpiece", "Pocketknife", "Flashlight", "Duct tape",
		"Change of clothes", "Wallet", "Keys"],
	missionKit: ["Grapple gun, winch", "Disguise Kit", "Climbing Kit", "Bug, video (×4)", "Fiberscope", "Glock 17, 9mm P", "Motorcycle, racing"]
});
