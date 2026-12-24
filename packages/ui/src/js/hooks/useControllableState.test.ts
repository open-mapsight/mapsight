import {act, renderHook} from "@testing-library/react";
import {describe, expect, it, vi} from "vitest";

import useControllableState from "./useControllableState";

describe("useControllableState", () => {
	it("does not invoke onChange on mount for controlled or uncontrolled callers", () => {
		const controlledOnChange = vi.fn();
		const controlled = renderHook(() =>
			useControllableState({
				prop: true,
				defaultProp: false,
				onChange: controlledOnChange,
			}),
		);
		expect(controlled.result.current[0]).toBe(true);
		expect(controlledOnChange).not.toHaveBeenCalled();

		const uncontrolledOnChange = vi.fn();
		const uncontrolled = renderHook(() =>
			useControllableState({
				defaultProp: false,
				onChange: uncontrolledOnChange,
			}),
		);
		expect(uncontrolled.result.current[0]).toBe(false);
		expect(uncontrolledOnChange).not.toHaveBeenCalled();

		act(() => {
			uncontrolled.result.current[1](true);
		});
		expect(uncontrolled.result.current[0]).toBe(true);
		expect(uncontrolledOnChange).toHaveBeenCalledTimes(1);
		expect(uncontrolledOnChange).toHaveBeenCalledWith(true);
	});
});
