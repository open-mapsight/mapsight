import {type ReactElement, cloneElement} from "react";

import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import type * as Recharts from "recharts";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {createTranslate} from "../../lib/i18n.js";
import type {MetricWidgetConfig} from "../types.js";
import TimeSeriesMetricChart from "./time-series-metric-chart.js";

// Give Recharts dimensions in jsdom.
vi.mock("recharts", async (importOriginal) => {
	const recharts = await importOriginal<typeof Recharts>();
	return {
		...recharts,
		ResponsiveContainer: ({
			children,
		}: {
			children: ReactElement<{width: number; height: number}>;
		}) => cloneElement(children, {width: 320, height: 140}),
	};
});

const config: MetricWidgetConfig = {
	kind: "timeSeries",
	chartType: "area",
	resolution: "daily",
	limit: 7,
	decimals: 0,
};

const points = [1604, 1720].map((value, index) => ({
	date: new Date(Date.UTC(2026, 10, 25 + index)),
	value,
}));

describe("TimeSeriesMetricChart", () => {
	beforeEach(() => {
		document.documentElement.lang = "en";
	});
	afterEach(() => {
		cleanup();
		document.documentElement.removeAttribute("lang");
	});

	it("has the name of the measurement and the period", () => {
		render(
			<TimeSeriesMetricChart
				config={config}
				label="Bicycles per day"
				points={points}
				t={createTranslate("en")}
			/>,
		);

		expect(
			screen.getByRole("application", {
				name: "Chart: Bicycles per day; November 25, 2026 to November 26, 2026",
			}),
		).toBeTruthy();
	});

	it("announces date and value apart, once per key press", async () => {
		const {container} = render(
			<TimeSeriesMetricChart
				config={config}
				label="Bicycles per day"
				points={points}
				t={createTranslate("en")}
			/>,
		);
		const chart = screen.getByRole("application");
		const regions = container.querySelectorAll("[aria-live]");
		expect(regions).toHaveLength(1);

		act(() => chart.focus());
		await waitFor(() =>
			expect(regions[0]!.textContent).toBe("11/25/2026: 1,604"),
		);
		fireEvent.keyDown(chart, {key: "ArrowRight"});
		await waitFor(() =>
			expect(regions[0]!.textContent).toBe("11/26/2026: 1,720"),
		);
		// The visible tooltip is no second live region.
		expect(container.querySelectorAll("[aria-live]")).toHaveLength(1);
	});

	it("announces the second reading of a repeated hour", async () => {
		const {container} = render(
			<TimeSeriesMetricChart
				config={{...config, resolution: "hourly"}}
				label="Bicycles per hour"
				points={[1, 2].map(() => ({
					date: new Date(Date.UTC(2026, 9, 25, 2)),
					value: 5,
				}))}
				t={createTranslate("en")}
			/>,
		);
		const chart = screen.getByRole("application");
		const region = container.querySelector("[aria-live]")!;

		act(() => chart.focus());
		await waitFor(() => expect(region.textContent).toMatch(/: 5$/));
		const first = region.textContent;
		fireEvent.keyDown(chart, {key: "ArrowRight"});
		await waitFor(() => expect(region.textContent).not.toBe(first));
		expect(region.textContent?.trim()).toBe(first);
	});

	it("uses overridden texts", () => {
		const {rerender} = render(
			<TimeSeriesMetricChart
				config={config}
				label="Bicycles"
				points={points}
				t={createTranslate("en", {
					"chart.name": "Trend: {subject}",
					"metrics.emptySeries": "Nothing measured",
				})}
			/>,
		);
		expect(
			screen.getByRole("application", {name: /^Trend: Bicycles; /}),
		).toBeTruthy();

		rerender(
			<TimeSeriesMetricChart
				config={config}
				label="Bicycles"
				points={[]}
				t={createTranslate("en", {
					"metrics.emptySeries": "Nothing measured",
				})}
			/>,
		);
		expect(screen.getByText("Nothing measured")).toBeTruthy();
	});
});
