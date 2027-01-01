import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";

import {translate} from "../../../helpers/i18n";
import FeatureListOptionsPopover from "./FeatureListOptionsPopover";

const controller = vi.hoisted(() => {
	const idle = {
		featureCount: 2,
		totalFeatureCount: 2,
		sorting: "",
		places: {},
		geolocationStatus: "",
		activeFilterCount: 0,
		canResetOptions: false,
		hasCustomSorting: false,
	};
	return {idle, current: {...idle}};
});

vi.mock("./useListOptionsController", () => ({
	default: () => ({
		...controller.current,
		setSorting: vi.fn(),
		reset: vi.fn(),
	}),
}));

afterEach(() => {
	cleanup();
	controller.current = {...controller.idle};
});

describe("FeatureListOptionsPopover", () => {
	it("names the dialog with its heading on every opening", async () => {
		render(<FeatureListOptionsPopover />);
		const title = translate("ui.feature-list.options.title");
		const trigger = screen.getByRole("button", {
			name: translate("ui.feature-list.options.trigger"),
		});
		for (let i = 0; i < 2; i++) {
			fireEvent.click(trigger);
			const dialog = await screen.findByRole("dialog", {name: title});
			expect(dialog.getAttribute("aria-labelledby")).toBe(
				screen.getByRole("heading", {name: title}).id,
			);
			fireEvent.click(
				screen.getByRole("button", {
					name: translate("ui.feature-list.options.close"),
				}),
			);
			await waitFor(() =>
				expect(screen.queryByRole("dialog")).toBeNull(),
			);
		}
	});

	it("shows the sorting section by default", async () => {
		render(<FeatureListOptionsPopover />);
		fireEvent.click(
			screen.getByRole("button", {
				name: translate("ui.feature-list.options.trigger"),
			}),
		);
		await screen.findByRole("dialog");
		expect(
			screen.getByRole("heading", {
				name: translate("ui.feature-list.options.sorting"),
			}),
		).toBeTruthy();
		expect(screen.getByRole("combobox")).toBeTruthy();
		expect(
			screen.getByRole("button", {
				name: translate("ui.feature-list.options.reset"),
			}).className,
		).toBe("ms3-button ms3-button--secondary ms3-list-options__reset");
	});

	it("offers filters only without showSorting", async () => {
		controller.current = {
			...controller.idle,
			sorting: "center",
			hasCustomSorting: true,
		};
		render(<FeatureListOptionsPopover showSorting={false} />);
		const trigger = screen.getByRole("button", {
			name: translate("ui.feature-list.options.filterTrigger"),
		});
		expect(trigger.className).toContain(
			"ms3-filter-button--icon-sort-filter",
		);
		expect(trigger.className).not.toContain("-active");

		fireEvent.click(trigger);
		await screen.findByRole("dialog", {
			name: translate("ui.feature-list.options.filterTitle"),
		});
		expect(
			screen.queryByRole("heading", {
				name: translate("ui.feature-list.options.sorting"),
			}),
		).toBeNull();
		expect(screen.queryByRole("combobox")).toBeNull();
	});
});
