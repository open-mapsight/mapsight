import assert from "node:assert/strict";
import {describe, it} from "node:test";

import {diffLines} from "./diff.ts";

/** Checks that the diff turns `a` into `b` and numbers the lines correctly. */
function checkedDiff(a: string[], b: string[]) {
	const diff = diffLines(a, b);
	const before = diff.filter((line) => line.type !== "add");
	const after = diff.filter((line) => line.type !== "remove");
	assert.deepEqual(
		before.map((line) => [line.oldLine, line.text]),
		a.map((text, index) => [index + 1, text]),
	);
	assert.deepEqual(
		after.map((line) => [line.newLine, line.text]),
		b.map((text, index) => [index + 1, text]),
	);
	return diff.map((line) => line.type);
}

const numbered = (count: number, prefix: string) =>
	Array.from({length: count}, (_, index) => `${prefix} ${index}`);

describe("diffLines", () => {
	it("keeps all old lines if lines are only added", () => {
		assert.deepEqual(
			checkedDiff(
				["a {", "}", "b {", "}"],
				["// 1", "a {", "}", "b {", "// 2", "}", "end"],
			),
			["add", "equal", "equal", "equal", "add", "equal", "add"],
		);
		assert.deepEqual(checkedDiff([], ["a"]), ["add"]);
		assert.deepEqual(checkedDiff([], []), []);
	});

	it("is fast for many added lines", () => {
		const lines = numbered(5000, "line");
		const started = performance.now();
		const types = checkedDiff(
			lines,
			lines.flatMap((line) => [`// ${line}`, line, `// end ${line}`]),
		);
		assert.ok(performance.now() - started < 1000);
		assert.equal(types.filter((type) => type === "add").length, 10_000);
	});

	it("finds the shortest diff if lines are also removed", () => {
		const types = checkedDiff([..."abcabba"], [..."cbabac"]);
		assert.equal(types.filter((type) => type !== "equal").length, 5);
		assert.deepEqual(checkedDiff(["a"], []), ["remove"]);
	});

	it("shows one replaced block if too much is different", () => {
		const types = checkedDiff(
			["same", ...numbered(3000, "old"), "same"],
			["same", ...numbered(2000, "new"), "same"],
		);
		assert.deepEqual(types, [
			"equal",
			...Array.from({length: 3000}, () => "remove"),
			...Array.from({length: 2000}, () => "add"),
			"equal",
		]);
	});
});
