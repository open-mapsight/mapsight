import {describe, expect, it} from "vitest";

import type {State} from "@mapsight/core/types";

import {FEATURE_SELECTIONS} from "../config/constants/controllers";
import {
	FEATURE_SELECTION_HIGHLIGHT,
	FEATURE_SELECTION_PRESELECT,
	FEATURE_SELECTION_SELECT,
} from "../config/feature/selections";
import {
	createIsHighlightedSelector,
	createIsPreselectedSelector,
	createIsSelectedSelector,
	hasSelectSelectionSelector,
	highlightSelectionFeatureIdSetSelector,
	preselectSelectionFeatureIdSetSelector,
	selectSelectionFeatureIdSetSelector,
} from "./feature-selection";

function stateWithSelections(options: {
	select?: string[];
	preselect?: string[];
	highlight?: string[];
	selectMax?: number;
	unrelated?: number;
}): State {
	return {
		[FEATURE_SELECTIONS]: {
			[FEATURE_SELECTION_SELECT]: {
				features: options.select ?? [],
				...(options.selectMax !== undefined
					? {max: options.selectMax}
					: null),
			},
			[FEATURE_SELECTION_PRESELECT]: {
				features: options.preselect ?? [],
			},
			[FEATURE_SELECTION_HIGHLIGHT]: {
				features: options.highlight ?? [],
			},
		},
		...(options.unrelated !== undefined
			? {unrelated: options.unrelated}
			: null),
	};
}

describe("feature-selection selectors", () => {
	it("memoizes the backing ReadonlySet across unrelated state updates", () => {
		const sharedSelections = stateWithSelections({
			select: ["a", "b"],
			preselect: ["c"],
			highlight: ["d"],
		})[FEATURE_SELECTIONS];
		const state1: State = {[FEATURE_SELECTIONS]: sharedSelections, tick: 1};
		const state2: State = {[FEATURE_SELECTIONS]: sharedSelections, tick: 2};

		const selectSet1 = selectSelectionFeatureIdSetSelector(state1);
		const selectSet2 = selectSelectionFeatureIdSetSelector(state2);
		expect(selectSet1).toBe(selectSet2);
		expect(selectSet1.has("a")).toBe(true);
		expect(selectSet1.has("b")).toBe(true);
		expect(selectSet1.has("c")).toBe(false);

		expect(preselectSelectionFeatureIdSetSelector(state1)).toBe(
			preselectSelectionFeatureIdSetSelector(state2),
		);
		expect(highlightSelectionFeatureIdSetSelector(state1)).toBe(
			highlightSelectionFeatureIdSetSelector(state2),
		);
	});

	it("returns a stable empty set when selections are empty or absent", () => {
		const empty1 = stateWithSelections({});
		const empty2: State = {};

		const set1 = selectSelectionFeatureIdSetSelector(empty1);
		const set2 = selectSelectionFeatureIdSetSelector(empty2);
		expect(set1).toBe(set2);
		expect(set1.size).toBe(0);
		expect(hasSelectSelectionSelector(empty1)).toBe(false);
	});

	it("updates membership accurately across selection state changes", () => {
		const isASelected = createIsSelectedSelector("a");
		const isBSelected = createIsSelectedSelector("b");
		const isAPreselected = createIsPreselectedSelector("a");
		const isAHighlighted = createIsHighlightedSelector("a");

		const first = stateWithSelections({
			select: ["a"],
			preselect: ["b"],
			highlight: [],
		});
		expect(isASelected(first)).toBe(true);
		expect(isBSelected(first)).toBe(false);
		expect(isAPreselected(first)).toBe(false);
		expect(isAHighlighted(first)).toBe(false);
		expect(hasSelectSelectionSelector(first)).toBe(true);

		const second = stateWithSelections({
			select: ["b"],
			preselect: ["a"],
			highlight: ["a"],
		});
		expect(isASelected(second)).toBe(false);
		expect(isBSelected(second)).toBe(true);
		expect(isAPreselected(second)).toBe(true);
		expect(isAHighlighted(second)).toBe(true);
		expect(selectSelectionFeatureIdSetSelector(second)).not.toBe(
			selectSelectionFeatureIdSetSelector(first),
		);
	});

	it("respects selection max when deriving the backing set", () => {
		const state = stateWithSelections({
			select: ["a", "b", "c"],
			selectMax: 2,
		});
		const set = selectSelectionFeatureIdSetSelector(state);
		expect(set.size).toBe(2);
		expect(createIsSelectedSelector("a")(state)).toBe(true);
		expect(createIsSelectedSelector("b")(state)).toBe(true);
		expect(createIsSelectedSelector("c")(state)).toBe(false);
	});

	it("does not retain per-id selectors in module state across 10,000 distinct IDs", () => {
		const selectedIds = Array.from({length: 10_000}, (_, i) => `f-${i}`);
		const state = stateWithSelections({
			select: selectedIds,
			preselect: ["f-0"],
			highlight: ["f-9999"],
		});

		const backingSet = selectSelectionFeatureIdSetSelector(state);
		expect(backingSet.size).toBe(10_000);

		// Creating selectors for 10,000 distinct IDs returns uncached lightweight
		// closures backed by the memoized Set (no module-global Map retention).
		for (let i = 0; i < 10_000; i += 1) {
			const id = `f-${i}`;
			const selector = createIsSelectedSelector(id);
			expect(selector(state)).toBe(true);
		}
		expect(createIsSelectedSelector("f-0")).not.toBe(
			createIsSelectedSelector("f-0"),
		);
		expect(createIsPreselectedSelector("f-0")).not.toBe(
			createIsPreselectedSelector("f-0"),
		);
		expect(createIsHighlightedSelector("f-9999")).not.toBe(
			createIsHighlightedSelector("f-9999"),
		);
		expect(createIsSelectedSelector("missing")(state)).toBe(false);
		expect(selectSelectionFeatureIdSetSelector(state)).toBe(backingSet);
	});
});
