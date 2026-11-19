/** A polished operative who wins on charm, nerve and a well-tailored sidearm. Faceman, a Soldier level at Career Level 3, then Con Artist from Career Level 6. */
export default Object.freeze({
	key: "gentlemanSpy",
	icon: "fa-solid fa-martini-glass",
	// 36 points (Table 1.1, p17); Witty makes them Str 10 and Cha 18, and Gorgeous Cha 19, so Level 4's raise makes 20.
	attributes: { str: 12, dex: 14, con: 12, int: 12, wis: 10, cha: 16 },
	talent: "Witty",
	specialty: "Playboy",
	classes: ["Faceman", "Faceman", "Soldier", "Faceman", "Faceman", "Con Artist", "Con Artist", "Con Artist", "Con Artist", "Con Artist"],
	raises: ["cha", "dex"],
	abilityPicks: { "Fight On": ["feat"], Masks: ["convincing"] },
	// The Faceman's class skills first, filling Level 1's 28 points; Networking brings the contacts, Falsify the disguises.
	skills: ["bluff", "senseMotive", "impress", "manipulate", "networking", "notice", "falsify", "drive", "blend", "athletics", "cultures", "search",
		"sleightOfHand"],
	focuses: {
		cultures: ["Western Europe", "Eastern Europe", "Western Asia", "Eastern Asia"],
		drive: ["Standard Ground Vehicles", "Personal Watercraft", "Personal Aircraft"],
		profession: ["Naval officer", "Diplomat"],
		science: ["Chemistry", "Economy"]
	},
	proficiencies: ["handgun", "unarmed", "edged", "submachineGun", "rifle", "shotgun", "hurled", "blunt"],
	// Mark at Level 1; Gorgeous and, with Fight On, Style Over Caliber at Level 3 (any pistol hits for 1d10+2, p185).
	feats: ["Mark", "Gorgeous", "Style Over Caliber", "Silver Tongue", "The Look", "Charmer", "Not the Face!", "Quick Draw", "Lightning Reflexes",
		"Combat Instincts", "Defensive Driving"],
	interests: ["baccaratHigh", "vintageChampagne", "fastCars", "scubaDiving", "golf"],
	subplots: [{ kind: "nemesis", key: "gotAway" }],
	contacts: ["oldFriend", "quartermasterHeadquarters", "casinoManager", "cousinNaval"],
	wealth: { lifestyle: 3, possessions: 2, spendingCash: 2 },
	possessions: ["Walther PPK, .32 ACP", "Tuxedo liner", "Disguise Kit", "Grapple gun, standard", "Walther P99/Smith & Wesson SW99, 9mm P",
		"Climbing Kit", "First Aid Kit"],
	vehicles: ["Car, sports (luxury)", "Car, sports (classic)", "Car, sports (modern)"],
	commonItems: ["Tailored dinner jacket", "Cigarette case", "Lighter", "Wristwatch", "Cufflinks", "Silk tie", "Passport", "Sunglasses",
		"Fountain pen", "Hip flask", "Wallet", "Keys"],
	// Charisma's picks (G, T, V, R) carry Level 1; the Faceman's T and R and the Soldier's W come later (p220–221).
	missionKit: ["Cover identity", "Car, sports (exotic)", "Car, sports (modern)", "Fiberscope", "Lockpicking Kit",
		"Walther P99/Smith & Wesson SW99, 9mm P", "Dossier", "Work group"]
});
