import {act, cleanup, render, waitFor} from "@testing-library/react";
import type {Instance} from "flatpickr-ce/dist/types/instance";
import {afterEach, expect, it, vi} from "vitest";

import {CountAggregatorProvider} from "../../context/count-aggregator-provider.js";
import {CountAggregatorRoot} from "../../context/count-aggregator-root.js";
import {TimeRangeSelection} from "./time-range-selection.js";

afterEach(cleanup);

it("uses the real picker with German locale and date-range bounds", async () => {
	const start = new Date(2026, 0, 3);
	const end = new Date(2026, 0, 10);
	const setStartDate = vi.fn();
	const setEndDate = vi.fn();
	const {container} = render(
		<CountAggregatorProvider
			config={{
				locale: "de",
				apps: {},
				links: {
					calendarUrl: (dateYmd) => `/calendar/${dateYmd}`,
					eventUrl: (dateYmd, eventId) =>
						`/calendar/${dateYmd}/${eventId}`,
				},
			}}
		>
			<CountAggregatorRoot>
				<TimeRangeSelection
					startDate={start}
					setStartDate={setStartDate}
					endDate={end}
					setEndDate={setEndDate}
				/>
			</CountAggregatorRoot>
		</CountAggregatorProvider>,
	);

	const input = () =>
		container.querySelector<HTMLInputElement & {_flatpickr?: Instance}>(
			"input[name=date]",
		);
	await waitFor(() => expect(input()?._flatpickr).toBeDefined());
	const picker = input()?._flatpickr;
	if (!picker) throw new Error("Flatpickr did not initialize");
	expect(picker.altInput?.value).toBe("03.01.2026");
	expect(picker.config.maxDate).toEqual(end);
	const next = new Date(2026, 0, 5);
	act(() => picker.setDate(next, true));
	expect(setStartDate).toHaveBeenLastCalledWith(next);
});
