/** A polished operative who wins on charm, nerve and a well-tailored sidearm. Faceman, then Con Artist from Career Level 6. */
export default Object.freeze({
	key: "gentlemanSpy",
	icon: "fa-solid fa-martini-glass",
	// 36 points (Table 1.1, p17); Witty makes them Str 10 and Cha 18.
	attributes: { str: 12, dex: 14, con: 12, int: 12, wis: 10, cha: 16 },
	talent: "Witty",
	specialty: "Playboy",
	classes: ["Faceman", "Faceman", "Soldier", "Faceman", "Faceman", "Con Artist", "Con Artist", "Con Artist", "Con Artist", "Con Artist"],
	raises: ["cha", "dex"],
	abilityPicks: { "Fight On": ["feat"] },
	skills: ["bluff", "senseMotive", "impress", "manipulate", "notice", "athletics", "drive", "blend", "cultures", "search", "networking", "falsify", "sleightOfHand"],
	focuses: {
		cultures: ["Western Europe", "Eastern Europe", "Western Asia", "Eastern Asia"],
		drive: ["Standard Ground Vehicles", "Personal Watercraft", "Personal Aircraft"],
		profession: ["Naval officer", "Diplomat"],
		science: ["Chemistry", "Economy"]
	},
	proficiencies: ["handgun", "unarmed", "edged", "submachineGun", "rifle", "shotgun", "hurled", "blunt"],
	feats: ["Mark", "Quick Draw", "Charmer", "Gorgeous", "Silver Tongue", "Combat Instincts", "Defensive Driving", "Style Over Caliber",
		"Card Shark", "Not the Face!", "Lightning Reflexes", "The Look"],
	interests: ["Baccarat and high-stakes cards", "Vintage champagne", "Fast cars", "Scuba diving", "Golf"],
	subplots: [{ kind: "nemesis", name: "The one who got away", details: "A rival operative who knows every trick you do, and keeps turning up." }],
	contacts: ["Old friend in the service", "Quartermaster at headquarters", "Casino manager on the Riviera", "Cousin in naval intelligence"],
	wealth: { lifestyle: 3, possessions: 2, spendingCash: 2 },
	possessions: ["Walther PPK, .32 ACP", "Tuxedo liner", "Disguise Kit", "Walther P99/Smith & Wesson SW99, 9mm P", "Lockpicking Kit",
		"Climbing Kit", "First Aid Kit"],
	vehicles: ["Car, sports (luxury)", "Car, sports (classic)", "Car, sports (modern)"],
	commonItems: ["Tailored dinner jacket", "Cigarette case", "Lighter", "Wristwatch", "Cufflinks", "Silk tie", "Passport", "Sunglasses",
		"Fountain pen", "Hip flask", "Wallet", "Keys"],
	missionKit: ["Walther P99/Smith & Wesson SW99, 9mm P", "Tuxedo liner", "Cover identity", "Bug, audio (×4)", "Grapple gun, standard",
		"Invitation, local gathering", "Car, sports (exotic)"]
});
