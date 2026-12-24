/**
 * The sample Common Items the book names (p215, under "Sample Common Items"; the heading's rules are on p214): things
 * that take no gear pick, which a character lists as free text. These are offered as suggestions where Common Items
 * are typed; anything else may still be typed, as the GC decides what counts (p214–215). The book's grouped entries
 * are listed with their examples (a computer peripheral, and the AV feed, modem or printer it gives as some), and the
 * three it counts out by the Common Item keep their number: matches by the box, torches by 5, zip ties by 20.
 *
 * Keys only: the names are in languages/en.json under spycraft.loadout.commonSamples. Pure: no Foundry globals.
 */
export const COMMON_ITEM_SAMPLES = Object.freeze([
	"altimeter", "airConditioner", "artSupplies", "batteries", "binoculars", "blanket", "cane", "cameraTripod", "camelback",
	"canteen", "cavingLadder", "cellPhone", "chemicalBodyWarmer", "compass", "computerPeripheral", "avFeed", "blackBox",
	"cdBurner", "dvdRomBurner", "faxMachine", "modem", "printer", "projector", "scanner", "container", "attacheCase",
	"backpack", "luggage", "courierPouch", "crowbar", "deadDropSpike", "depthGauge", "dice", "documentShredder", "ductTape",
	"entrenchingTool", "facePaint", "fireExtinguisher", "flare", "flashlight", "geigerCounter", "glassCutter", "glowStick",
	"gogglesClear", "handcuffs", "heater", "ionizedWater", "leathermanMultitool", "loadBearingGear", "magnifyingGlass",
	"matches1Box", "media", "cds", "dvds", "filmRolls", "videoTapes", "paper", "metalDetector", "microphoneStandard",
	"microscope", "mp3Player", "mreMealReadyToEat", "musicalInstrument", "netting", "nettingCamouflage", "notebook",
	"ovenCleaner", "padlock", "pda", "pocketKnife", "radiationMonitor", "ramPortable", "rcCar", "roadFlare", "rope",
	"chain", "rollerblades", "seismometer", "signalMirror", "skates", "skis", "snowshoes", "sleepingBag", "slimJimCarDoorOpener",
	"snacksAndVices", "chewingGum", "cigars", "cigarettes", "lollipops", "bookPubliclyAvailable", "snorkel", "snowboard",
	"sportsEquipment", "sunglasses", "surfboard", "stretcher", "swimmingFinsAndMask", "swissArmyKnife", "telescopeLowMagnification",
	"tent", "torchesX5", "videoGameSystem", "watch", "waterFiltrationTablets", "weightBelt", "wireBarbed", "wireConcertina",
	"wireRazor", "zipTiesX20"
]);

/**
 * The samples' names, in alphabetical order, without those already listed.
 * @param {(key: string) => string} name A sample's name by its key.
 * @param {Iterable<string>} [held=[]] The Common Items already listed.
 * @returns {string[]}
 */
export function commonItemSuggestions(name, held = []) {
	const have = new Set([...held].map((item) => String(item).trim().toLocaleLowerCase()));
	return COMMON_ITEM_SAMPLES.map((key) => name(key)).filter((label) => label && !have.has(label.toLocaleLowerCase()))
		.sort((a, b) => a.localeCompare(b));
}
