import {createRef} from "react";

import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";

import {setDocumentLanguage} from "../helpers/i18n";
import Button from "./button";

afterEach(() => {
	cleanup();
	setDocumentLanguage("de");
});

describe("Button", () => {
	it("renders a secondary, non-submitting button by default", () => {
		const onClick = vi.fn<(source: string) => void>();
		render(
			<form onSubmit={() => onClick("submit")}>
				<Button onClick={() => onClick("click")}>Weiter</Button>
			</form>,
		);
		const button = screen.getByRole("button", {name: "Weiter"});
		expect(button.getAttribute("type")).toBe("button");
		expect(button.className).toBe("ms3-button ms3-button--secondary");
		fireEvent.click(button);
		expect(onClick.mock.calls).toEqual([["click"]]);
	});

	it.each(["primary", "secondary", "quiet", "icon", "close"] as const)(
		"adds the %s variant class next to host classes",
		(variant) => {
			render(
				<Button
					variant={variant}
					className="host-action"
					label="Aktion"
				>
					{variant === "close" ? null : "Aktion"}
				</Button>,
			);
			expect(screen.getByRole("button").className).toBe(
				`ms3-button ms3-button--${variant} host-action`,
			);
		},
	);

	it("names a close button after the translated close label", () => {
		setDocumentLanguage("en");
		render(<Button variant="close" />);
		expect(screen.getByRole("button", {name: "close"})).toBeTruthy();
	});

	it("gives icon-only buttons a visually hidden label", () => {
		render(
			<Button variant="icon" label="Teilen">
				<svg aria-hidden="true" />
			</Button>,
		);
		const button = screen.getByRole("button", {name: "Teilen"});
		expect(button.querySelector(".ms3-visuallyhidden")?.textContent).toBe(
			"Teilen",
		);
	});

	it("passes refs, aria-disabled and submit types through", () => {
		const ref = createRef<HTMLButtonElement>();
		render(
			<Button ref={ref} type="submit" variant="primary" aria-disabled>
				Senden
			</Button>,
		);
		expect(ref.current).toBe(screen.getByRole("button", {name: "Senden"}));
		expect(ref.current!.type).toBe("submit");
		expect(ref.current!.getAttribute("aria-disabled")).toBe("true");
	});
});
