import { describe, expect, it } from "vitest";
import { keyedQueue } from "../module/queries.js";

describe("keyedQueue", () => {
	it("runs one key's tasks in turn, failed or not, and other keys alongside", async () => {
		const queue = keyedQueue();
		const order = [];
		let release;
		const first = queue("a", () => new Promise((resolve) => { release = resolve; }).then(() => order.push("a1")));
		const failing = queue("a", async () => {
			order.push("a2");
			throw new Error("no");
		});
		const third = queue("a", async () => order.push("a3"));
		await queue("b", async () => order.push("b1"));
		expect(order).toEqual(["b1"]);
		release();
		await first;
		await expect(failing).rejects.toThrow("no");
		await third;
		expect(order).toEqual(["b1", "a1", "a2", "a3"]);
	});

	it("gives a task's answer back", async () => {
		const queue = keyedQueue();
		expect(await queue("a", async () => 7)).toBe(7);
	});
});
