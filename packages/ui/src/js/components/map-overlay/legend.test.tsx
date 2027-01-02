import {Provider} from "react-redux";

import {configureStore} from "@reduxjs/toolkit";
import {cleanup, render} from "@testing-library/react";
import {afterEach, describe, expect, it} from "vitest";

import Legend from "./legend";

afterEach(cleanup);

describe("Legend", () => {
	it("renders legends as HTML", () => {
		const store = configureStore({
			reducer: () => ({
				map: {
					layers: {
						streets: {metaData: {legend: "<b>Streets</b>"}},
					},
					visibleLayers: ["streets"],
				},
			}),
		});
		const {container} = render(
			<Provider store={store}>
				<Legend />
			</Provider>,
		);
		expect(container.querySelector("b")?.textContent).toBe("Streets");
	});
});
