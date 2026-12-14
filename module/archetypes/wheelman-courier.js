/** A professional driver who moves packages, asks nothing and keeps to the rules until someone breaks them. Wheelman, then Transporter from Career Level 6. */
export default Object.freeze({
	key: "wheelmanCourier",
	icon: "fa-solid fa-car-side",
	// 35 points (Table 1.1, p17), the last one buying nothing; Fierce makes them Str 15 and Cha 10. Wis 13 is the Transporter's (p84),
	// and the raises make Dex and Str 16.
	attributes: { str: 13, dex: 15, con: 12, int: 12, wis: 13, cha: 12 },
	talent: "Fierce",
	specialty: "Hot Rodder",
	classes: ["Wheelman", "Wheelman", "Wheelman", "Wheelman", "Wheelman", "Transporter", "Transporter", "Transporter", "Transporter", "Transporter"],
	raises: ["dex", "str"],
	abilityPicks: { "Crash Course": ["feat", "feat"] },
	skills: ["drive", "mechanics", "notice", "athletics", "streetwise", "intimidate", "acrobatics", "tactics", "security", "electronics", "impress",
		"senseMotive"],
	focuses: {
		cultures: ["Western Europe", "Eastern Asia"],
		drive: ["Standard Ground Vehicles", "Personal Ground Vehicles", "Personal Watercraft", "Heavy Ground Vehicles"],
		profession: ["Courier", "Mechanic"],
		science: ["Engineering", "Fabrication"]
	},
	proficiencies: ["handgun", "unarmed", "submachineGun", "edged", "blunt", "shotgun", "hurled"],
	// Speed Demon at Level 1 for Drive and Mechanics (p201); Defensive Driving by Level 3 for the Transporter; Crash Course's Chase feats (p53).
	feats: ["Speed Demon", "Defensive Driving", "Offensive Driving", "Jackrabbit Start", "Brawling Basics", "Kicking Basics", "One Hand on the Wheel",
		"Need for Speed", "Baby It", "Relentless Pursuit", "Brawling Moves", "Kicking Moves"],
	interests: ["classicCars", "fineCooking", "martialArts"],
	subplots: [],
	contacts: ["policeInspector", "garageOwner", "formerArmy"],
	wealth: { lifestyle: 3, possessions: 2, spendingCash: 1 },
	// A Caliber I pistol, so the jacket takes the Caliber II pick (Table 4.2, p219).
	possessions: ["SiG-Sauer P239, .40 S&W", "Raid jacket", "Mechanics Kit", "First Aid Kit", "Lockpicking Kit", "GPS unit, commercial"],
	vehicles: ["Car, sports (luxury)", "Car, sports (compact)", "Car, sports (modern)"],
	commonItems: ["Dark suit", "Driving gloves", "Spare shirts", "Sunglasses", "Road maps", "Toolkit", "Cell phone", "Wristwatch", "Water bottle",
		"Wallet", "Keys", "Flashlight", "Tire gauge", "Jumper cables", "Chewing gum"],
	// The Wheelman's V picks, W from Level 3, and the Transporter's T (p220–221).
	missionKit: ["Car, sports (exotic)", "Car, sports (modern)", "Glock 17, 9mm P", "Kel-Tec P3AT, .380 ACP", "Cover identity", "Field glasses"]
});
