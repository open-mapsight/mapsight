import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";

import CloseOverlayButton from "./close-overlay-button";

afterEach(cleanup);

describe("CloseOverlayButton", () => {
	it("is the shared close button with the corner hook class", () => {
		const onClose = vi.fn();
		render(<CloseOverlayButton onClose={onClose} />);
		const button = screen.getByRole("button", {name: "schließen"});
		expect(button.className).toBe(
			"ms3-button ms3-button--close ms3-dialog-close-button",
		);
		expect(button.getAttribute("type")).toBe("button");
		fireEvent.click(button);
		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it("keeps the hook class next to host classes", () => {
		render(<CloseOverlayButton label="Close" className="host-close" />);
		expect(screen.getByRole("button", {name: "Close"}).className).toBe(
			"ms3-button ms3-button--close ms3-dialog-close-button host-close",
		);
	});
});
