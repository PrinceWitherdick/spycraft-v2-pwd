/**
 * A description as HTML, enriched once while its text stays the same.
 * @param {Map<string, {text: string, html: string}>} cache The window's own, kept while it's open.
 * @param {string} key What the text belongs to.
 * @param {string} [text]
 * @returns {Promise<string>}
 */
export async function enrichOnce(cache, key, text) {
	if (!text) return "";
	const cached = cache.get(key);
	if (cached?.text === text) return cached.html;
	const html = await foundry.applications.ux.TextEditor.implementation.enrichHTML(text);
	cache.set(key, { text, html });
	return html;
}
