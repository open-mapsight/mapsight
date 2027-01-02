import {describe, expect, it, vi} from "vitest";

import type {MapsightUiContext} from "../../types";
import createLocalStoragePlugin from "./local-storage";

describe("local-storage plugin", () => {
	it("restores saved state only once across repeated afterRender calls on hydrated apps", async () => {
		const storageKey = "mapsight-test-local-storage-once";
		const storage = Reflect.get(window, "localStorage");
		storage.setItem(
			storageKey,
			JSON.stringify({app: {userPreferenceListVisible: false}}),
		);

		try {
			const plugin = createLocalStoragePlugin({
				localStorageKey: storageKey,
			});
			const dispatch = vi.fn();
			const context = {
				initialState: {},
				isStateReHydrated: true,
				store: {dispatch},
			} as unknown as MapsightUiContext;

			await plugin.afterInit?.(context);
			await plugin.afterRender?.(context);
			await plugin.afterRender?.(context);

			expect(dispatch).toHaveBeenCalledTimes(1);
		} finally {
			storage.removeItem(storageKey);
		}
	});
});
