import { SETTINGS, safeSetting } from "../settings.js";

/**
 * The briefing viewer's sounds (module/apps/BriefingViewer.js), made in code rather than played from files: key
 * clicks, a typewriter's strikes, bell and carriage return, a terminal's beeps, a stamp's thump, a cipher's chirps and
 * a folder's swish. They play on Foundry's interface audio context, through its gain, so they follow the interface
 * volume and the global mute. Each player can turn them off (SETTINGS.briefingSound). Until the player's first click
 * or key press the browser keeps audio locked, and they stay silent.
 */

/** The cues there are. */
export const CUES = Object.freeze(["key", "strike", "ding", "return", "beep", "thump", "chirp", "swish"]);

/** The least time between two of the cues that come with every few letters (ms). */
const THROTTLE = Object.freeze({ key: 35, strike: 35, chirp: 60 });

const lastPlayed = new Map();

/** One second of white noise per context, made once. */
const noiseBuffers = new WeakMap();

/** @returns {boolean} Whether this player hears briefings. */
export const soundOn = () => safeSetting(SETTINGS.briefingSound, false) !== false;

/** @returns {AudioContext|null} The interface context, if audio is unlocked. */
function interfaceContext() {
	const context = game.audio?.interface;
	if (!context || game.audio.locked || context.state !== "running") return null;
	return context;
}

/** @param {AudioContext} context */
function noise(context) {
	let buffer = noiseBuffers.get(context);
	if (!buffer) {
		buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
		const data = buffer.getChannelData(0);
		for (let index = 0; index < data.length; index++) data[index] = Math.random() * 2 - 1;
		noiseBuffers.set(context, buffer);
	}
	return buffer;
}

/**
 * A gain envelope, attack then exponential decay, into the context's output.
 * @param {AudioContext} context
 * @param {number} start
 * @param {number} peak
 * @param {number} length Seconds.
 * @returns {GainNode}
 */
function envelope(context, start, peak, length) {
	const gain = context.createGain();
	gain.gain.setValueAtTime(0.0001, start);
	gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), start + 0.004);
	gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
	gain.connect(context.gainNode ?? context.destination);
	return gain;
}

/** A burst of filtered noise. */
function burst(context, { start, length, peak, type = "bandpass", frequency = 2000, to = null, q = 1 }) {
	const source = context.createBufferSource();
	source.buffer = noise(context);
	const filter = context.createBiquadFilter();
	filter.type = type;
	filter.frequency.setValueAtTime(frequency, start);
	if (to) filter.frequency.exponentialRampToValueAtTime(to, start + length);
	filter.Q.value = q;
	source.connect(filter).connect(envelope(context, start, peak, length));
	source.start(start, Math.random() * 0.5, length + 0.02);
}

/** A tone. */
function tone(context, { start, length, peak, type = "sine", frequency, to = null }) {
	const oscillator = context.createOscillator();
	oscillator.type = type;
	oscillator.frequency.setValueAtTime(frequency, start);
	if (to) oscillator.frequency.exponentialRampToValueAtTime(to, start + length);
	oscillator.connect(envelope(context, start, peak, length));
	oscillator.start(start);
	oscillator.stop(start + length + 0.02);
}

/** How each cue is made, at a volume from 0 to 1. */
const MAKERS = {
	key: (context, start, volume) => burst(context, { start, length: 0.012, peak: 0.12 * volume, frequency: 3200, q: 2 }),
	strike: (context, start, volume) => {
		burst(context, { start, length: 0.03, peak: 0.3 * volume, frequency: 1700, q: 1.5 });
		tone(context, { start, length: 0.04, peak: 0.18 * volume, frequency: 140, to: 70 });
	},
	ding: (context, start, volume) => {
		tone(context, { start, length: 1.1, peak: 0.16 * volume, frequency: 2093 });
		tone(context, { start, length: 0.7, peak: 0.05 * volume, frequency: 4186 });
	},
	return: (context, start, volume) => {
		burst(context, { start, length: 0.28, peak: 0.08 * volume, type: "lowpass", frequency: 400, to: 1600 });
		burst(context, { start: start + 0.28, length: 0.04, peak: 0.25 * volume, frequency: 1200 });
	},
	beep: (context, start, volume) => tone(context, { start, length: 0.07, peak: 0.05 * volume, type: "square", frequency: 880 }),
	thump: (context, start, volume) => {
		tone(context, { start, length: 0.18, peak: 0.45 * volume, frequency: 90, to: 40 });
		burst(context, { start, length: 0.08, peak: 0.2 * volume, type: "lowpass", frequency: 350 });
	},
	chirp: (context, start, volume) => tone(context, { start, length: 0.04, peak: 0.04 * volume, frequency: 1300, to: 2600 }),
	swish: (context, start, volume) => burst(context, { start, length: 0.32, peak: 0.07 * volume, frequency: 700, to: 3200, q: 0.7 })
};

/**
 * Play a cue, if this player hears briefings and the audio is unlocked. Cues that come with the letters are kept to
 * one every few dozen ms.
 * @param {string} name One of CUES.
 * @param {object} [options]
 * @param {number} [options.volume=1]
 * @param {number} [options.delay=0] Seconds from now.
 * @returns {boolean} Whether it played.
 */
export function playCue(name, { volume = 1, delay = 0 } = {}) {
	const make = MAKERS[name];
	if (!make) return false;
	// The throttle first: it drops most of the cues the letters ask for, before the setting and the context are read.
	const now = performance.now();
	const gap = THROTTLE[name];
	if (gap && !delay && now - (lastPlayed.get(name) ?? -Infinity) < gap) return false;
	if (!soundOn()) return false;
	const context = interfaceContext();
	if (!context) return false;
	lastPlayed.set(name, now);
	try {
		make(context, context.currentTime + Math.max(0, delay), Math.max(0, Math.min(1, volume)));
		return true;
	} catch (error) {
		console.warn(error);
		return false;
	}
}
