import {Provider} from "react-redux";

import {configureStore} from "@reduxjs/toolkit";
import {cleanup, render} from "@testing-library/react";
import {afterEach, describe, expect, it} from "vitest";

import Attribution from "./attribution";

afterEach(cleanup);

function renderAttribution() {
	const store = configureStore({
		reducer: () => ({
			map: {
				layers: {
					plain: {
						metaData: {attribution: "<img src=x onerror=alert(1)>"},
					},
					rich: {
						metaData: {
							attribution: "Rich",
							dangerouslySetAttributionHtml: "<b>Rich</b>",
						},
					},
					hidden: {metaData: {attribution: "Hidden"}},
				},
				visibleLayers: ["plain", "rich"],
			},
		}),
	});
	return render(
		<Provider store={store}>
			<Attribution />
		</Provider>,
	);
}

describe("Attribution", () => {
	it("renders visible layers' attribution as text and the HTML field as HTML", () => {
		const {container} = renderAttribution();
		const entries = container.querySelectorAll(".ms3-attribution__entry");
		expect(entries).toHaveLength(2);
		expect(entries[0]?.textContent).toBe("<img src=x onerror=alert(1)>");
		expect(container.querySelector("img")).toBeNull();
		expect(entries[1]?.querySelector("b")?.textContent).toBe("Rich");
	});
});
