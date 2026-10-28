/**
 * The archetypes the builder offers (module/rules/archetypes.js), at least
 * one for each base class. Each is data: what it's called and how it's
 * described live in languages/en.json under `spycraft.archetypes.<key>`, in
 * our own words, and so do its Interests, subplots and contacts, which the
 * archetype names by key; class, Talent, Specialty, feat and gear names are
 * the compendiums' own, which the tests check.
 */
import adventurerArchaeologist from "./adventurer-archaeologist.js";
import amnesiacOperative from "./amnesiac-operative.js";
import crusadingAnalyst from "./crusading-analyst.js";
import deepCoverAgent from "./deep-cover-agent.js";
import digitalGhost from "./digital-ghost.js";
import fieldGadgeteer from "./field-gadgeteer.js";
import gentlemanSpy from "./gentleman-spy.js";
import impossibleOperative from "./impossible-operative.js";
import jungleCommando from "./jungle-commando.js";
import retiredHitman from "./retired-hitman.js";
import spymaster from "./spymaster.js";
import surveillanceExpert from "./surveillance-expert.js";
import teamLeader from "./team-leader.js";
import wheelmanCourier from "./wheelman-courier.js";

/** Every archetype, in the order the builder shows them. */
export const ARCHETYPES = Object.freeze([
	gentlemanSpy, amnesiacOperative, impossibleOperative, deepCoverAgent, retiredHitman, digitalGhost, fieldGadgeteer, wheelmanCourier,
	spymaster, surveillanceExpert, teamLeader, adventurerArchaeologist, jungleCommando, crusadingAnalyst
]);

/**
 * @param {string} key
 * @returns {object|undefined} The archetype with that key.
 */
export const archetypeByKey = (key) => ARCHETYPES.find((archetype) => archetype.key === key);
