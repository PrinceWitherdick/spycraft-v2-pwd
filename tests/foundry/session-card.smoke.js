/**
 * The session card (module/chat/session-card.js): as the GC opens the world, a card whispered to the GCs with Start
 * session on it, never two in a row.
 */
import { offerSessionCard } from "../../module/chat/session-card.js";
import { postNote } from "../../module/chat/cards.js";
import { answerDialog, describe, expect, it, waitFor } from "./harness.js";
import { clickCard, flagOf, setting } from "./helpers.js";

const cards = () => game.messages.filter((message) => flagOf(message, "sessionCard"));

describe("session-card", () => {
	it("is whispered to the GCs as the world opens", () => {
		expect(cards().length, "a session card").toBeGreaterThanOrEqual(1);
		const gcs = game.users.filter((user) => user.isGM).map((user) => user.id);
		expect(cards()[0].whisper.toSorted()).toEqual(gcs.toSorted());
	});

	it("isn't posted again while it's the chat's last message", async () => {
		// Last or not now, after one offer a card is last, and the next offer adds none.
		await offerSessionCard();
		const count = cards().length;
		expect(await offerSessionCard(), "a second card in a row").toBe(undefined);
		expect(cards().length).toBe(count);
		// With a message after it, the world's next opening posts a fresh one.
		await postNote(null, "Smoke session-card note");
		const fresh = await offerSessionCard();
		expect(fresh, "a fresh card").toBeTruthy();
		expect(cards().length).toBe(count + 1);
	});

	it("starts the session from its button", async () => {
		const card = (await offerSessionCard()) ?? cards().at(-1);
		const session = setting("session");
		answerDialog(() => "yes");
		await clickCard(card, "[data-session-action='start']");
		await waitFor(() => setting("session") === session + 1, { message: "the new session" });
	});
});
