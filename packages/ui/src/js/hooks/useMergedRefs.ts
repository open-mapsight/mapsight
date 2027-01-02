import type {Ref, RefCallback} from "react";
import {useCallback} from "react";
import {mergeRefs} from "react-aria";

/** Stable callback ref for two refs. Merges on attach, not during render. */
export default function useMergedRefs<T>(
	first: Ref<T> | undefined,
	second: Ref<T> | undefined,
): RefCallback<T> {
	return useCallback(
		(instance: T | null) =>
			// Given two refs, mergeRefs always returns a callback.
			(mergeRefs(first, second) as RefCallback<T>)(instance),
		[first, second],
	);
}
