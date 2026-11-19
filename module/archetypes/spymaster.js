/** A quiet, rumpled intelligence officer who reads people like files and never forgets a detail. Sleuth, then Field Analyst from Career Level 6. */
export default Object.freeze({
	key: "spymaster",
	icon: "fa-solid fa-chess-king",
	// 36 points (Table 1.1, p17); Shrewd makes them Wis 16 and Con 10, and the raises make Int 18 by Level 8.
	attributes: { str: 10, dex: 12, con: 12, int: 16, wis: 14, cha: 12 },
	talent: "Shrewd",
	specialty: "Authority",
	classes: ["Sleuth", "Sleuth", "Sleuth", "Sleuth", "Sleuth", "Field Analyst", "Field Analyst", "Field Analyst", "Field Analyst", "Field Analyst"],
	raises: ["int", "int"],
	// The interrogation control the mole hunt wants (p48).
	abilityPicks: { "It's Elementary": ["theTruthWillSetYouFree"] },
	skills: ["analysis", "investigation", "senseMotive", "notice", "bureaucracy", "networking", "search", "resolve", "profession", "security",
		"science"],
	focuses: {
		cultures: ["Eastern Europe", "Western Europe", "Northern America"],
		drive: ["Standard Ground Vehicles"],
		profession: ["Intelligence officer", "Literary scholar", "Academic", "Translator", "Diplomat", "Archivist"],
		science: ["Economy", "Mathematics"]
	},
	proficiencies: ["handgun", "unarmed", "blunt", "edged", "rifle", "shotgun", "submachineGun"],
	// Examiner for the Field Analyst (p72); Mark from the Sleuth's Basic Skill or Style bonus feat (p205); Personal Lieutenant at Level 9.
	feats: ["Examiner", "Observer", "Mark", "Forensic Genius", "Personal Lieutenant", "Research Contacts", "Career Agent", "Old School", "Iron Will",
		"Scholar", "Attention to Detail"],
	interests: ["baroquePoetry", "collectingOld", "opera"],
	subplots: [{ kind: "mystery", key: "mole" }],
	contacts: ["retiredHead", "formerSpecial", "archivistMinistry", "dealerRare"],
	wealth: { lifestyle: 2, possessions: 2, spendingCash: 2 },
	possessions: ["Forensics Kit", "Colt Detective Special, .38 Special", "Tape recorder (consumer-grade)", "Camera, still (consumer-grade)",
		"Authentication Kit", "Field glasses"],
	vehicles: ["Car, mid-size sedan", "Car, antique", "Car, compact"],
	commonItems: ["Overcoat", "Spectacles", "Umbrella", "Pocket diary", "Fountain pen", "Pipe and tobacco", "Briefcase", "Wristwatch", "Wallet",
		"Keys", "Paperback novel", "Newspaper", "Pencil", "Library card", "Reading lamp", "Spare spectacles"],
	// The Sleuth's R picks, W from Level 3, and the Field Analyst's E and T (p220–221; Work group, p232).
	missionKit: ["Dossier", "Work group", "Legal help, warrant", "Tape recorder (commercial-grade)", "Tap, physical", "Bug, audio (×4)"]
});
