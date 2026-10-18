/** A quiet, rumpled intelligence officer who reads people like files and never forgets a detail. Sleuth, then Field Analyst from Career Level 6. */
export default Object.freeze({
	key: "spymaster",
	icon: "fa-solid fa-chess-king",
	// 36 points (Table 1.1, p17); Shrewd makes them Wis 16 and Con 10.
	attributes: { str: 10, dex: 10, con: 12, int: 16, wis: 14, cha: 13 },
	talent: "Shrewd",
	specialty: "Authority",
	classes: ["Sleuth", "Sleuth", "Sleuth", "Sleuth", "Sleuth", "Field Analyst", "Field Analyst", "Field Analyst", "Field Analyst", "Field Analyst"],
	raises: ["int", "wis"],
	skills: ["analysis", "investigation", "senseMotive", "notice", "bureaucracy", "networking", "search", "resolve", "profession", "security",
		"science", "drive", "streetwise"],
	focuses: {
		cultures: ["Eastern Europe", "Western Europe", "Northern America"],
		drive: ["Standard Ground Vehicles"],
		profession: ["Intelligence officer", "Literary scholar", "Academic", "Translator", "Diplomat", "Archivist"],
		science: ["Economy", "Mathematics"]
	},
	proficiencies: ["handgun", "unarmed", "blunt"],
	feats: ["Examiner", "Observer", "Iron Will", "White Collar Contacts", "Government Contacts", "Scholar", "Attention to Detail", "Old School",
		"Career Agent", "Mark", "Polyglot", "Forensic Genius", "Office Gossip"],
	interests: ["Baroque poetry", "Collecting old books", "Opera"],
	subplots: [{ kind: "mystery", name: "The mole", details: "Someone at the top of your own service is working for the other side." }],
	contacts: ["Retired head of research", "Former Special Branch officer", "Archivist at the ministry", "Dealer in rare books"],
	wealth: { lifestyle: 2, possessions: 2, spendingCash: 2 },
	possessions: ["Forensics Kit", "Tape recorder (consumer-grade)", "Camera, still (consumer-grade)", "Authentication Kit",
		"Colt Detective Special, .38 Special", "Field glasses"],
	vehicles: ["Car, mid-size sedan", "Car, antique", "Car, compact"],
	commonItems: ["Overcoat", "Spectacles", "Umbrella", "Pocket diary", "Fountain pen", "Pipe and tobacco", "Briefcase", "Wristwatch", "Wallet",
		"Keys", "Paperback novel", "Newspaper"],
	missionKit: ["Dossier", "Tape recorder (commercial-grade)", "Tap, physical", "Bug, audio (×4)", "Forensics Kit", "Legal help, warrant"]
});
