import {Provider} from "react-redux";

import {configureStore} from "@reduxjs/toolkit";
import {render} from "@testing-library/react";
import {describe, expect, it} from "vitest";

import FeatureDetailsContentInner from "../feature-details-content/feature-details-content-inner";
import FeatureListItemHead from "../feature-list-item/head";
import OutboundLink from "./outbound-link";

const dummyStore = configureStore({reducer: (state = {}) => state});

describe("URL scheme sanitization in UI links", () => {
	it("drops executable schemes in OutboundLink while keeping https and geo links", () => {
		const {container: bad} = render(
			<OutboundLink href="javascript:alert(1)">Bad</OutboundLink>,
		);
		expect(bad.querySelector("a")).toBeNull();

		const {container: good} = render(
			<OutboundLink href="geo:52.26,10.52">Map</OutboundLink>,
		);
		expect(good.querySelector("a")?.getAttribute("href")).toBe(
			"geo:52.26,10.52",
		);
	});

	it("does not render executable permanentLink anchors in FeatureListItemHead", () => {
		const feature = {
			id: "f1",
			type: "Feature" as const,
			geometry: {type: "Point" as const, coordinates: [10.52, 52.26]},
			properties: {id: "f1", permanentLink: "javascript:alert(1)"},
		};

		const {container: asSelect} = render(
			<Provider store={dummyStore}>
				<FeatureListItemHead feature={feature} selectOnClick>
					Title
				</FeatureListItemHead>
			</Provider>,
		);
		expect(asSelect.querySelector("a")).toBeNull();
		expect(asSelect.querySelector("button")).not.toBeNull();

		const {container: asLink} = render(
			<Provider store={dummyStore}>
				<FeatureListItemHead feature={feature}>
					Title
				</FeatureListItemHead>
			</Provider>,
		);
		expect(asLink.querySelector("a")).toBeNull();
		expect(asLink.querySelector("span")).not.toBeNull();
	});

	it("does not render an error fallback anchor for javascript: detailsUrl", () => {
		const feature = {
			id: "f2",
			type: "Feature" as const,
			geometry: {type: "Point" as const, coordinates: [10.52, 52.26]},
			properties: {id: "f2"},
		};
		const {container} = render(
			<FeatureDetailsContentInner
				feature={feature}
				url="javascript:alert(1)"
				hasError
				actions={null}
			/>,
		);
		expect(container.querySelector("a")).toBeNull();
	});
});
