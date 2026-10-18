/** A professional driver who moves packages, asks nothing and keeps to the rules until someone breaks them. Wheelman, then Transporter from Career Level 6. */
export default Object.freeze({
	key: "wheelmanCourier",
	icon: "fa-solid fa-car-side",
	// 36 points (Table 1.1, p17); Fierce makes them Str 15 and Cha 11.
	attributes: { str: 13, dex: 15, con: 12, int: 11, wis: 13, cha: 13 },
	talent: "Fierce",
	specialty: "Hot Rodder",
	classes: ["Wheelman", "Wheelman", "Wheelman", "Wheelman", "Wheelman", "Transporter", "Transporter", "Transporter", "Transporter", "Transporter"],
	raises: ["dex", "str"],
	skills: ["drive", "mechanics", "notice", "athletics", "acrobatics", "intimidate", "streetwise", "tactics", "security", "electronics", "impress",
		"senseMotive"],
	focuses: {
		cultures: ["Western Europe", "Eastern Asia"],
		drive: ["Standard Ground Vehicles", "Personal Ground Vehicles", "Personal Watercraft", "Heavy Ground Vehicles"],
		profession: ["Courier", "Mechanic"],
		science: ["Engineering", "Fabrication"]
	},
	proficiencies: ["handgun", "unarmed", "submachineGun", "edged", "blunt", "shotgun", "hurled"],
	feats: ["Defensive Driving", "Brawling Basics", "Offensive Driving", "Jackrabbit Start", "Kicking Basics", "Baby It", "One Hand on the Wheel",
		"Combat Instincts", "Need for Speed", "Relentless Pursuit", "Brawling Moves", "Kicking Moves"],
	interests: ["Classic cars", "Fine cooking", "Martial arts"],
	subplots: [],
	contacts: ["Police inspector who likes you", "Garage owner by the docks", "Former army buddy"],
	wealth: { lifestyle: 3, possessions: 2, spendingCash: 1 },
	possessions: ["Mechanics Kit", "Walther P99/Smith & Wesson SW99, 9mm P", "First Aid Kit", "Raid jacket", "GPS unit, commercial",
		"Lockpicking Kit"],
	vehicles: ["Car, sports (luxury)", "Car, full-size sedan", "Car, sports (modern)"],
	commonItems: ["Dark suit", "Driving gloves", "Spare shirts", "Sunglasses", "Road maps", "Toolkit", "Cell phone", "Wristwatch", "Water bottle",
		"Wallet", "Keys", "Flashlight"],
	missionKit: ["Car, sports (exotic)", "Glock 17, 9mm P", "Mechanics Kit", "Radio, tactical or headset", "GPS unit, commercial", "Tactical vest"]
});
