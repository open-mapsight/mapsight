import {renderToString} from "react-dom/server";

import {cleanup, render} from "@testing-library/react";
import {afterEach, describe, expect, it} from "vitest";

import AttributionEntries from "./attribution-entries";

afterEach(cleanup);

const INJECTION = "<img src=x onerror=alert(1)>";

function renderEntries(
	attributions: React.ComponentProps<
		typeof AttributionEntries
	>["attributions"],
) {
	return render(<AttributionEntries attributions={attributions} />);
}

describe("AttributionEntries", () => {
	it("renders attribution as plain text", () => {
		const {container} = renderEntries({
			a: {text: INJECTION},
			b: {text: "Fish &amp; <b>Chips</b>"},
		});
		const entries = container.querySelectorAll(".ms3-attribution__entry");
		expect(entries).toHaveLength(2);
		expect(entries[0]?.textContent).toBe(INJECTION);
		expect(entries[1]?.textContent).toBe("Fish &amp; <b>Chips</b>");
		expect(container.querySelector("img")).toBeNull();
		expect(container.querySelector("b")).toBeNull();
	});

	it("renders the HTML field as HTML", () => {
		const {container} = renderEntries({
			a: {html: 'By <a href="https://example.org/">Example</a>'},
		});
		const link = container.querySelector(".ms3-attribution__entry a");
		expect(link?.getAttribute("href")).toBe("https://example.org/");
	});

	it("renders the HTML field when both fields are set", () => {
		const {container} = renderEntries({
			a: {text: "Plain form", html: "<em>HTML form</em>"},
		});
		const entry = container.querySelector(".ms3-attribution__entry");
		expect(entry?.querySelector("em")?.textContent).toBe("HTML form");
		expect(entry?.textContent).toBe("HTML form");
	});

	it("renders plain string entries as HTML", () => {
		const {container} = renderEntries({a: "<b>Legend</b>"});
		expect(container.querySelector("b")?.textContent).toBe("Legend");
	});

	it("treats an empty HTML field as not set", () => {
		const {container} = renderEntries({a: {text: INJECTION, html: ""}});
		const entry = container.querySelector(".ms3-attribution__entry");
		expect(entry?.textContent).toBe(INJECTION);
		expect(container.querySelector("img")).toBeNull();
	});

	it("leaves no markup behind when the HTML field is removed from an entry", () => {
		const {container, rerender} = render(
			<AttributionEntries
				attributions={{a: {text: INJECTION, html: "<b>Trusted</b>"}}}
			/>,
		);
		expect(container.querySelector("b")).not.toBeNull();

		rerender(<AttributionEntries attributions={{a: {text: INJECTION}}} />);
		expect(container.querySelector("b")).toBeNull();
		expect(container.querySelector("img")).toBeNull();
		expect(
			container.querySelector(".ms3-attribution__entry")?.textContent,
		).toBe(INJECTION);
	});

	it("escapes attribution text in server-rendered markup", () => {
		const markup = renderToString(
			<AttributionEntries attributions={{a: {text: INJECTION}}} />,
		);
		expect(markup).not.toContain("<img");
		expect(markup).toContain("&lt;img");
	});

	it("renders children as an additional entry", () => {
		const {container} = render(
			<AttributionEntries attributions={{a: {text: "A"}}}>
				<span id="extra" />
			</AttributionEntries>,
		);
		expect(
			container.querySelector(
				".ms3-attribution__entry--additional #extra",
			),
		).not.toBeNull();
	});
});
