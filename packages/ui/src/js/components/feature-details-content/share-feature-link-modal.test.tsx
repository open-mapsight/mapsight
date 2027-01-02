import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {setDocumentLanguage} from "../../helpers/i18n";
import {configureReactModalAppElement} from "../../react-modal-app-element";
import type {MapsightUiFeature} from "../../types";
import ShareFeatureLinkModal from "./share-feature-link-modal";

let appRoot: HTMLDivElement;

beforeEach(() => {
	appRoot = document.createElement("div");
	document.body.append(appRoot);
	configureReactModalAppElement(appRoot);
});

afterEach(() => {
	cleanup();
	appRoot.remove();
	setDocumentLanguage("de");
});

const feature = {
	id: "place-1",
	type: "Feature",
	geometry: null,
	properties: {
		permanentLink: "https://example.org/place-1",
	},
} as unknown as MapsightUiFeature;

describe("ShareFeatureLinkModal", () => {
	it("exposes a non-empty accessible dialog name linked to its heading", async () => {
		const onRequestClose = vi.fn();
		render(
			<ShareFeatureLinkModal
				isOpen={true}
				onRequestClose={onRequestClose}
				feature={feature}
			/>,
			{container: appRoot},
		);

		const dialog = await screen.findByRole("dialog", {
			name: "Link teilen...",
		});
		const heading = screen.getByRole("heading", {name: "Link teilen..."});
		expect(dialog.getAttribute("aria-labelledby")).toBe(heading.id);
		expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe(
			"https://example.org/place-1",
		);

		const close = screen.getByRole("button", {
			name: "Link-teilen-Dialog schließen",
		});
		expect(close.className).toBe(
			"ms3-button ms3-button--close ms3-dialog-close-button",
		);
		fireEvent.click(close);
		expect(onRequestClose).toHaveBeenCalledOnce();
	});

	it("uses the localized title in English", async () => {
		setDocumentLanguage("en");
		render(<ShareFeatureLinkModal isOpen={true} feature={feature} />, {
			container: appRoot,
		});

		await screen.findByRole("dialog", {name: "share link ..."});
	});
});
