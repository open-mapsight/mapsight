import {useState} from "react";

import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";

import Modal from "./modal";

function ModalHarness() {
	const [isOpen, setIsOpen] = useState(false);

	return (
		<>
			<button type="button" onClick={() => setIsOpen(true)}>
				open
			</button>
			<Modal
				ariaHideApp={false}
				closeLabel="close"
				headline="Legend"
				isOpen={isOpen}
				onRequestClose={() => setIsOpen(false)}
			>
				content
			</Modal>
		</>
	);
}

afterEach(cleanup);

describe("Modal", () => {
	it("returns focus to its opener without scrolling the page", () => {
		render(<ModalHarness />);
		const opener = screen.getByRole("button", {name: "open"});
		opener.focus();
		fireEvent.click(opener);
		expect(document.activeElement).toBe(screen.getByRole("dialog"));

		const focus = vi.spyOn(opener, "focus");
		fireEvent.click(screen.getByRole("button", {name: "close"}));

		expect(screen.queryByRole("dialog")).toBeNull();
		expect(document.activeElement).toBe(opener);
		expect(focus.mock.calls).toEqual([[{preventScroll: true}]]);
	});
});
