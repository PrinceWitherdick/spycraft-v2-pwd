import { renderCard } from "../chat/cards.js";
import { t } from "../i18n.js";
import { SYSTEM_ID } from "../system-id.js";

/**
 * The GC approves a player's build (module/apps/AgentBuilder.js): they must
 * agree to every Interest (p55), may turn down any Subplot (p55), and sign
 * off on age and unusual height or weight (p62–63). A build waiting for them
 * is marked in this flag, on whatever holds its draft: the agent, or the
 * player's User for an agent not created yet.
 * `{state, user, name, note, at}`: the state, who sent it, the agent's name
 * then, the GM's note when it's sent back, and when.
 */
export const REVIEW_FLAG = "review";

/** The chat message flag that ties a whisper to the build it's about: `{kind, holder, actor?}`. */
export const REVIEW_CARD_FLAG = "buildReview";

/** Waiting for the GM, or sent back to the player with a note. */
export const REVIEW_STATES = Object.freeze(["pending", "returned"]);

/** Each whisper's icon. */
const CARD_ICONS = Object.freeze({ sent: "fa-paper-plane", returned: "fa-reply", approved: "fa-circle-check" });

/**
 * @param {ClientDocument|null} holder An agent or a User.
 * @returns {{state: string, user: string, name: string, note?: string, at: number}|null} The build's review, if it has one.
 */
export function reviewOf(holder) {
	const review = holder?.getFlag(SYSTEM_ID, REVIEW_FLAG);
	return REVIEW_STATES.includes(review?.state) ? review : null;
}

/**
 * @param {ClientDocument|null} holder
 * @returns {boolean} Whether a build there is waiting for the GM.
 */
export const isPending = (holder) => reviewOf(holder)?.state === "pending";

/**
 * Every build waiting for the GM, oldest first: players' new agents, and
 * agents built from their own sheets.
 * @returns {{holder: ClientDocument, name: string, user: User|undefined}[]}
 */
export function pendingReviews() {
	return [...game.users, ...game.actors.filter((actor) => actor.type === "agent")]
		.filter(isPending)
		.map((holder) => {
			const review = reviewOf(holder);
			return { holder, name: review.name || t("spycraft.builder.unnamed"), user: game.users.get(review.user), at: review.at ?? 0 };
		})
		.sort((a, b) => a.at - b.at);
}

/**
 * Whisper a line about a build to some users.
 * @param {string} kind One of CARD_ICONS.
 * @param {User[]} recipients
 * @param {string} text
 * @param {object} data What the card's buttons need: the holder's UUID, and the agent's once approved.
 * @param {string} [note] The GM's note.
 * @returns {Promise<ChatMessage|null>}
 */
async function whisper(kind, recipients, text, data, note = "") {
	const ids = recipients.filter((user) => user && user !== game.user).map((user) => user.id);
	if (!ids.length) return null;
	return ChatMessage.implementation.create({
		speaker: { alias: game.user.name },
		content: await renderCard("review-card", { icon: CARD_ICONS[kind], text, note }),
		whisper: ids,
		flags: { [SYSTEM_ID]: { [REVIEW_CARD_FLAG]: { kind, ...data } } }
	});
}

/**
 * A player sends a build to the GM, and every GM is told.
 * @param {ClientDocument} holder The agent or User the draft is kept on.
 * @param {string} name The agent's name.
 */
export async function sendForReview(holder, name) {
	await holder.setFlag(SYSTEM_ID, REVIEW_FLAG, { state: "pending", user: game.user.id, name, note: "", at: Date.now() });
	await whisper("sent", game.users.filter((user) => user.isGM), t("spycraft.builder.review.sentCard", { user: game.user.name, name }), { holder: holder.uuid });
}

/**
 * The player takes a build back to change it before the GM has looked.
 * @param {ClientDocument} holder
 */
export async function withdrawReview(holder) {
	await holder.unsetFlag(SYSTEM_ID, REVIEW_FLAG);
}

/**
 * The GM sends a build back with a note, and the player is told.
 * @param {ClientDocument} holder
 * @param {string} note
 */
export async function returnBuild(holder, note) {
	const review = reviewOf(holder);
	if (!review) return;
	await holder.setFlag(SYSTEM_ID, REVIEW_FLAG, { ...review, state: "returned", note, at: Date.now() });
	await whisper("returned", [game.users.get(review.user)], t("spycraft.builder.review.returnedCard", { name: review.name }), { holder: holder.uuid }, note);
}

/**
 * The GM has written an approved build: the review is done, and the player
 * is told. A new agent's holder is the player's User, whose draft Finish
 * has already cleared.
 * @param {{state: string, user: string}} review The review as it was before Finish.
 * @param {ClientDocument} holder
 * @param {Actor} actor The agent written.
 * @param {number} [startingLevel] The level the game starts at, when the agent has levels still to gain before it.
 */
export async function approveBuild(review, holder, actor, startingLevel = 0) {
	if (holder.getFlag(SYSTEM_ID, REVIEW_FLAG)) await holder.unsetFlag(SYSTEM_ID, REVIEW_FLAG);
	const text = startingLevel
		? t("spycraft.builder.review.approvedLevelsCard", { name: actor.name, level: startingLevel })
		: t("spycraft.builder.review.approvedCard", { name: actor.name });
	await whisper("approved", [game.users.get(review.user)], text, { holder: holder.uuid, actor: actor.uuid });
}
