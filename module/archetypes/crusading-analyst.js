/** A desk analyst with a conscience who keeps getting pulled into the field, and into the halls of power. Advocate, then Politico from Career Level 6. */
export default Object.freeze({
	key: "crusadingAnalyst",
	icon: "fa-solid fa-landmark",
	// 36 points (Table 1.1, p17); Resolute makes them Wis 14 and Dex 10.
	attributes: { str: 11, dex: 12, con: 13, int: 15, wis: 12, cha: 14 },
	talent: "Resolute",
	specialty: "Financier",
	classes: ["Advocate", "Advocate", "Advocate", "Advocate", "Advocate", "Politico", "Politico", "Politico", "Politico", "Politico"],
	raises: ["int", "cha"],
	skills: ["bureaucracy", "networking", "notice", "impress", "manipulate", "resolve", "science", "cultures", "bluff", "profession", "intimidate",
		"medicine"],
	focuses: {
		cultures: ["Eastern Europe", "Western Asia", "Western Europe", "Northern America"],
		drive: ["Standard Ground Vehicles"],
		profession: ["Intelligence analyst", "Stockbroker", "Historian", "Lecturer", "Marine officer", "Author"],
		science: ["Economy", "Mathematics"]
	},
	proficiencies: ["handgun", "unarmed", "rifle", "blunt"],
	feats: ["Political Clout", "Government Contacts", "Iron Will", "Charmer", "Polyglot", "Attention to Detail", "Scholar", "Political Favors",
		"White Collar Contacts", "Military Contacts", "Lucky Break", "Silver Tongue"],
	interests: ["Naval history", "Baseball", "Writing a book"],
	subplots: [{ kind: "romance", name: "A family to protect", details: "Your spouse and children don't know half of what you do, and you want to keep it that way." }],
	contacts: ["Retired admiral and mentor", "Senator on the intelligence committee", "Analyst at the embassy", "Navy SEAL you once saved"],
	wealth: { lifestyle: 2, possessions: 1, spendingCash: 2 },
	possessions: ["Computer, laptop", "SiG-Sauer P229, 9mm P", "First Aid Kit", "Authentication Kit", "Tape recorder (consumer-grade)"],
	vehicles: ["Car, full-size sedan", "Car, mid-size sedan", "SUV, light"],
	commonItems: ["Briefcase", "Reading glasses", "Government ID", "Wedding ring", "Cell phone", "Legal pad", "Pen", "Raincoat", "Wristwatch",
		"Wallet", "Keys", "Family photo"],
	missionKit: ["Dossier", "Legal help, immunity", "Invitation, local gathering", "Computer, laptop", "SiG-Sauer P229, 9mm P", "Translator"]
});
