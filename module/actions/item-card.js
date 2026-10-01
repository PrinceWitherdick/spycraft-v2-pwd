import { postCard, renderCard } from "../chat/cards.js";

/**
 * Show an owned item in chat: its name, a few tags and its description, spoken by its actor.
 * @param {Item} item
 * @param {string[]} [tags] Short labels under the name, such as a feat's tree.
 * @returns {Promise<ChatMessage>}
 */
export async function postItemCard(item, tags = []) {
	const { description } = item.system;
	const content = await renderCard("item-card", {
		name: item.name,
		img: item.img,
		tags: tags.filter(Boolean),
		// Everyone who sees the card sees the text, so secrets stay hidden.
		description: description && await foundry.applications.ux.TextEditor.implementation.enrichHTML(description, { secrets: false, relativeTo: item })
	});
	return postCard(item.actor ?? null, content);
}
