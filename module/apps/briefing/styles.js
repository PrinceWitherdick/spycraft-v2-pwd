import { playCue } from "../../audio/synth.js";

/**
 * How each briefing style plays beyond its pace (module/rules/briefing.js STYLE_TIMING): its cursor, and the sounds
 * of its opening, its letters, the end of each block and each whole piece. The look is styles/briefing.css's.
 */

/** Whether a stretch of letters has anything but spaces in it. */
const printed = (text) => /\S/.test(text);

/**
 * @typedef {object} StyleDriver
 * @property {boolean} cursor Show a block cursor where the text lands.
 * @property {(stage: HTMLElement) => void} intro The opening, as the text waits to start.
 * @property {(text: string) => void} onChars
 * @property {() => void} onBlockEnd
 * @property {(element: Element) => void} onAtomic
 */

/** @type {Record<string, StyleDriver>} */
export const STYLE_DRIVERS = Object.freeze({
	// Green phosphor: a chirp as the link comes up, quiet key clicks, a beep at each line's end.
	terminal: {
		cursor: true,
		intro: () => {
			playCue("beep");
			playCue("chirp", { delay: 0.25 });
		},
		onChars: (text) => printed(text) && playCue("key", { volume: 0.6 }),
		onBlockEnd: () => playCue("beep", { volume: 0.5 }),
		onAtomic: () => playCue("chirp")
	},
	// Paper in the machine: each letter struck, the bell near each line's end and the carriage return.
	typewriter: {
		cursor: false,
		intro: () => playCue("return", { volume: 0.6 }),
		onChars: (text) => printed(text) && playCue("strike"),
		onBlockEnd: () => {
			playCue("ding", { volume: 0.7 });
			playCue("return", { delay: 0.12 });
		},
		onAtomic: () => playCue("strike")
	},
	// A folder opened and stamped, then the memo typed; redaction bars sweep on.
	dossier: {
		cursor: false,
		intro: (stage) => {
			playCue("swish");
			const stamps = stage.querySelectorAll(".spycraft-briefing__stamp");
			stamps.forEach((_stamp, index) => playCue("thump", { delay: 0.55 + index * 0.35 }));
		},
		onChars: (text) => printed(text) && playCue("key", { volume: 0.5 }),
		onBlockEnd: () => {},
		onAtomic: (element) => playCue(element.matches(".spycraft-redact") ? "swish" : "thump", { volume: 0.6 })
	},
	// Packets arriving: chirps as each block decrypts.
	cipher: {
		cursor: false,
		intro: () => {
			playCue("chirp");
			playCue("chirp", { delay: 0.12 });
			playCue("chirp", { delay: 0.24 });
		},
		onChars: (text) => printed(text) && playCue("chirp", { volume: 0.5 }),
		onBlockEnd: () => playCue("beep", { volume: 0.4 }),
		onAtomic: () => playCue("chirp")
	}
});
