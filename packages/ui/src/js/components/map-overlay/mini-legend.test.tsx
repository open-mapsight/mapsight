import {Provider} from "react-redux";

import {configureStore} from "@reduxjs/toolkit";
import {fireEvent, render, screen} from "@testing-library/react";
import {describe, expect, it} from "vitest";

import {MAP} from "../../config/constants/controllers";
import FeatureDetailsContent from "../feature-details-content/feature-details-content";
import MiniLegend from "./mini-legend";

describe("MiniLegend accessibility", () => {
	it("exposes an accessible labeled select outside aria-hidden", () => {
		const initialMiniLegendState = {
			app: {
				miniLegendLayer: "layer-a",
				overlayModalVisible: false,
			},
			[MAP]: {
				visibleLayers: ["layer-a", "layer-b"],
				layers: {
					"layer-a": {
						options: {visible: true},
						metaData: {
							title: "Layer A",
							miniLegend: "<span>Legend A</span>",
						},
					},
					"layer-b": {
						options: {visible: true},
						metaData: {
							title: "Layer B",
							miniLegend: "<span>Legend B</span>",
						},
					},
				},
			},
		};
		const store = configureStore({
			reducer: (
				state: typeof initialMiniLegendState = initialMiniLegendState,
			) => state,
		});

		render(
			<Provider store={store}>
				<MiniLegend />
			</Provider>,
		);

		const select = screen.getByRole("combobox");
		expect(select.closest('[aria-hidden="true"]')).toBeNull();
		expect(select.getAttribute("aria-label")).toBeTruthy();
	});
});

describe("FeatureDetailsContent external links", () => {
	it("handles clicks on nested elements inside .js-ms3-feature-link--share and --map", () => {
		const dispatched: unknown[] = [];
		const initialDetailsState = {app: {view: "desktop"}};
		const store = configureStore({
			reducer: (
				state: typeof initialDetailsState = initialDetailsState,
				action,
			) => {
				dispatched.push(action);
				return state;
			},
		});

		const feature = {
			id: "f1",
			type: "Feature" as const,
			geometry: {type: "Point" as const, coordinates: [10.5, 52.2]},
			properties: {id: "f1", detailsUrl: "https://example.org/f1"},
		};

		const {container} = render(
			<Provider store={store}>
				<FeatureDetailsContent
					feature={feature}
					hasError={false}
					html='<a class="js-ms3-feature-link--map" data-ms3-feature="f2" href="#map"><span class="inner-map">Show</span></a>'
					actions={null}
				/>
			</Provider>,
		);

		const nestedSpan = container.querySelector(".inner-map")!;
		fireEvent.click(nestedSpan);

		expect(dispatched).toContainEqual(
			expect.objectContaining({value: ["f2"]}),
		);
	});
});
