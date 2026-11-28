/**
 * The system's own Create Actor window (module/apps/create-actor.js), after stonetop-pwd's: a list of what can be
 * made, each row naming the flow that makes it. Keys, not words; the window localizes them under
 * `spycraft.createActor.options.<id>`.
 */

/** Every row the window can offer, in the order it draws them. */
export const CREATE_ACTOR_OPTIONS = Object.freeze([
	{ id: "agent", type: "agent", icon: "fa-solid fa-user-plus" },
	{ id: "agentBlank", type: "agent", icon: "fa-solid fa-file" },
	{ id: "agentPremade", type: "agent", icon: "fa-solid fa-users" },
	{ id: "npc", type: "npc", icon: "fa-solid fa-user-secret" },
	{ id: "vehicle", type: "vehicle", icon: "fa-solid fa-car" },
	{ id: "organization", type: "organization", icon: "fa-solid fa-building" },
	{ id: "gmToolkit", type: "gmToolkit", icon: "fa-solid fa-toolbox" }
]);

/**
 * The rows this person is offered. A player makes an agent through the builder and nothing else; a GC gets every row,
 * the GC Toolkit only while the world has none (one per world), and only types they may create.
 * @param {{isGM: boolean, haveToolkit?: boolean, canCreate?: (type: string) => boolean}} who
 * @returns {{id: string, type: string, icon: string, label: string, hint: string}[]}
 */
export function actorOptions({ isGM, haveToolkit = false, canCreate = () => true }) {
	return CREATE_ACTOR_OPTIONS
		.filter((option) => (isGM ? option.id !== "gmToolkit" || !haveToolkit : option.id === "agent"))
		.filter((option) => canCreate(option.type))
		.map((option) => ({
			...option,
			label: `spycraft.createActor.options.${option.id}.label`,
			hint: `spycraft.createActor.options.${option.id}.hint`
		}));
}
