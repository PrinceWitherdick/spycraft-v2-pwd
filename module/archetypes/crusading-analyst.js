/** A desk analyst with a conscience who keeps getting pulled into the field, and into the halls of power. Advocate, then Politico from Career Level 6. */
export default Object.freeze({
	key: "crusadingAnalyst",
	icon: "fa-solid fa-landmark",
	// 36 points (Table 1.1, p17); Resolute makes them Wis 14 and Dex 10, and the raises make Cha 16 by Level 8.
	attributes: { str: 10, dex: 12, con: 12, int: 16, wis: 12, cha: 14 },
	talent: "Resolute",
	specialty: "Financier",
	classes: ["Advocate", "Advocate", "Advocate", "Advocate", "Advocate", "Politico", "Politico", "Politico", "Politico", "Politico"],
	raises: ["cha", "cha"],
	// Networks gives Gear feats (p32); By Any Means sharpens the skill she leans on most.
	abilityPicks: { Networks: ["feat", "feat"], "By Any Means": ["bureaucracy"] },
	skills: ["bureaucracy", "networking", "notice", "impress", "profession", "manipulate", "resolve", "science", "cultures", "bluff", "intimidate",
		"medicine"],
	focuses: {
		cultures: ["Eastern Europe", "Western Asia", "Western Europe", "Northern America"],
		drive: ["Standard Ground Vehicles"],
		profession: ["Intelligence analyst", "Stockbroker", "Historian", "Lecturer", "Marine officer", "Author"],
		science: ["Economy", "Mathematics"]
	},
	proficiencies: ["handgun", "unarmed", "rifle", "blunt", "edged", "submachineGun", "shotgun", "hurled"],
	// Government Contacts at Level 1 on Financier's Diplomat; Political Clout at Level 3 for the Politico (p78); Networks' Gear feats on
	// Silver Spoon and Well-Funded (p199–200).
	feats: ["Government Contacts", "Political Clout", "Silver Spoon", "Well-Funded", "Iron Will", "Charmer", "Scholar", "Academic Contacts", "Polyglot",
		"Attention to Detail", "Lucky Break", "Silver Tongue"],
	interests: ["navalHistory", "baseball", "writingBook"],
	subplots: [{ kind: "romance", key: "familyProtect" }],
	contacts: ["retiredAdmiral", "senatorIntelligence", "analystEmbassy", "navySeal"],
	wealth: { lifestyle: 2, possessions: 1, spendingCash: 2 },
	possessions: ["Computer, laptop", "SiG-Sauer P229, 9mm P", "First Aid Kit", "Authentication Kit", "Tape recorder (consumer-grade)"],
	vehicles: ["Car, full-size sedan", "Car, mid-size sedan", "SUV, light"],
	commonItems: ["Briefcase", "Reading glasses", "Government ID", "Wedding ring", "Cell phone", "Legal pad", "Pen", "Raincoat", "Wristwatch",
		"Wallet", "Keys", "Family photo", "Laptop bag", "Umbrella"],
	// Charisma's picks at Level 1, then the Advocate's and Politico's R and T, and the Politico's V (p220–221; Work group, p232).
	missionKit: ["Dossier", "Legal help, immunity", "Work group", "Reconnaissance, broad", "Legal help, warrant", "SUV, light"]
});
