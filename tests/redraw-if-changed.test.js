import { describe, expect, it } from "vitest";
import { RedrawIfChanged } from "../module/apps/redraw-if-changed.js";

/** A stand-in for HandlebarsApplicationMixin: each part's HTML is what its context shows. */
class Parts {
	shows = { board: "a", head: "x" };

	async _preparePartContext(partId) {
		return { shows: this.shows[partId] };
	}

	async _renderHTML(_context, options) {
		const result = {};
		for (const partId of options.parts) result[partId] = (await this._preparePartContext(partId)).shows;
		return result;
	}
}

class Window extends RedrawIfChanged(Parts) {
	async _preparePartContext(partId) {
		const context = await super._preparePartContext(partId);
		if (partId === "board") this._signPart(partId, { shows: context.shows });
		return context;
	}
}

const render = (app, options) => app._renderHTML({}, { parts: ["board", "head"], ...options });

describe("RedrawIfChanged", () => {
	it("leaves a signed part that comes out the same, only when asked", async () => {
		const app = new Window();
		expect(await render(app, { isFirstRender: true, ifChanged: true })).toEqual({ board: "a", head: "x" });
		const options = { ifChanged: true, parts: ["board", "head"] };
		expect(await app._renderHTML({}, options)).toEqual({ head: "x" });
		expect(options.parts).toEqual(["head"]);
		expect(await render(app, {})).toEqual({ board: "a", head: "x" });
	});

	it("draws a signed part again once what it shows changes", async () => {
		const app = new Window();
		await render(app, { isFirstRender: true });
		app.shows.board = "b";
		expect(await render(app, { ifChanged: true })).toEqual({ board: "b", head: "x" });
		expect(await render(app, { ifChanged: true })).toEqual({ head: "x" });
	});
});
