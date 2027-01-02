import {describe, expect, it, vi} from "vitest";

import usePrevious from "./usePrevious";

const refSlots: Array<{current: unknown}> = [];
const pendingEffects: Array<{
	deps: readonly unknown[] | undefined;
	prevDeps: readonly unknown[] | undefined;
	fn: () => void;
}> = [];
let refIndex = 0;
let effectIndex = 0;

vi.mock("react", () => ({
	useRef<T>(initialValue: T) {
		const idx = refIndex++;
		if (!(idx in refSlots)) {
			refSlots[idx] = {current: initialValue};
		}
		return refSlots[idx] as {current: T};
	},
	useEffect(fn: () => void, deps?: readonly unknown[]) {
		const idx = effectIndex++;
		const existing = pendingEffects[idx];
		pendingEffects[idx] = {
			fn,
			deps,
			prevDeps: existing?.deps,
		};
	},
}));

function UsePreviousHarness<T>(value: T): T | null {
	return usePrevious(value);
}

function renderUsePrevious<T>(value: T): T | null {
	refIndex = 0;
	effectIndex = 0;
	const result = UsePreviousHarness(value);
	for (const effect of pendingEffects) {
		const changed =
			effect.deps === undefined ||
			effect.prevDeps === undefined ||
			effect.deps.length !== effect.prevDeps.length ||
			effect.deps.some((dep, i) => !Object.is(dep, effect.prevDeps?.[i]));
		if (changed) {
			effect.fn();
		}
	}
	return result;
}

function resetHookState() {
	refSlots.length = 0;
	pendingEffects.length = 0;
	refIndex = 0;
	effectIndex = 0;
}

describe("usePrevious", () => {
	it("returns the value from the previous committed render across unchanged renders", () => {
		resetHookState();

		const results = [1, 1, 2, 2].map((value) => renderUsePrevious(value));
		expect(results).toEqual([null, 1, 1, 2]);
	});

	it("handles fresh object references on every render without looping", () => {
		resetHookState();

		const first = {id: 1};
		const second = {id: 2};
		const third = {id: 3};

		expect(renderUsePrevious(first)).toBeNull();
		expect(renderUsePrevious(second)).toBe(first);
		expect(renderUsePrevious(third)).toBe(second);
	});
});
