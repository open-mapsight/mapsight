import {Provider} from "react-redux";

import {configureStore} from "@reduxjs/toolkit";
import {cleanup, render, screen} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";

import MapOnlyDetails from "./map-only-details";

vi.mock("../main-panel", () => ({default: () => <div>docked panel</div>}));
vi.mock("../main-panel/container", () => ({
	default: ({children}: {children: React.ReactNode}) => children,
}));
vi.mock("../main-panel/context", () => ({
	MainPanelContextProvider: ({
		children,
		panelPosition,
	}: {
		children: React.ReactNode;
		panelPosition: string;
	}) => <div data-position={panelPosition}>{children}</div>,
}));
vi.mock("../feature-selection-sheet", () => ({
	default: () => <div>feature sheet</div>,
}));

function setup(featureSelectionInfo?: object) {
	const store = configureStore({
		reducer: () => ({app: {featureSelectionInfo}}),
	});
	return render(
		<Provider store={store}>
			<MapOnlyDetails />
		</Provider>,
	);
}

afterEach(cleanup);

describe("MapOnlyDetails", () => {
	it("keeps the docked panel below the map by default", () => {
		const {container} = setup();
		expect(screen.getByText("docked panel")).toBeTruthy();
		expect(
			container
				.querySelector("[data-position]")
				?.getAttribute("data-position"),
		).toBe("below");
		expect(screen.queryByText("feature sheet")).toBeNull();
	});

	it("keeps the panel for an explicit panel presentation", () => {
		setup({stickyHeader: true, mapOnlyPresentation: "panel"});
		expect(screen.getByText("docked panel")).toBeTruthy();
	});

	it("renders the bottom sheet when opted in", () => {
		setup({mapOnlyPresentation: "bottomSheet"});
		expect(screen.getByText("feature sheet")).toBeTruthy();
		expect(screen.queryByText("docked panel")).toBeNull();
	});
});
