import {useRef} from "react";
import {Provider} from "react-redux";

import {configureStore} from "@reduxjs/toolkit";
import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, expect, it, vi} from "vitest";

import useMapsightPanel from "./useMapsightPanel";

vi.mock("./useHoldMapSizeDuringTransition", () => ({default: () => {}}));

afterEach(cleanup);

function Panel() {
	const ref = useRef<HTMLDivElement>(null);
	useMapsightPanel(ref, "left", false);
	return (
		<div data-testid="panel" ref={ref}>
			<button type="button">content</button>
		</div>
	);
}

it("updates the map size after the panel's first transition", () => {
	const store = configureStore({reducer: (state: object = {}) => state});
	const dispatch = vi.spyOn(store, "dispatch").mockReturnValue({} as never);
	render(
		<Provider store={store}>
			<Panel />
		</Provider>,
	);

	fireEvent.transitionEnd(screen.getByRole("button"));
	expect(dispatch).not.toHaveBeenCalled();

	fireEvent.transitionEnd(screen.getByTestId("panel"));
	expect(dispatch).toHaveBeenCalledOnce();
});
