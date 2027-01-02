import {type RefObject, createRef} from "react";
import {FocusScope} from "react-aria";
import {Provider, useSelector} from "react-redux";

import {configureStore} from "@reduxjs/toolkit";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import {afterEach, describe, expect, it, vi} from "vitest";

import {Heading, type HeadingOptions, HeadingsProvider} from "../../headings";
import {setDocumentLanguage} from "../../helpers/i18n";
import type {MapsightUiFeature} from "../../types";
import BottomSheet from "../bottom-sheet";
import FeatureSelectionSheet from "../feature-selection-sheet";
import FeatureSelectionInfo from "./index";

vi.mock("../feature-details-content", () => ({
	default: () => (
		<>
			<a href="#details">More</a>
			<Heading>Information</Heading>
		</>
	),
}));

const feature = {
	id: "place",
	type: "Feature" as const,
	geometry: null,
	properties: {name: "Place"},
} as unknown as MapsightUiFeature;

function setup({
	stickyHeader = false,
	trapFocus = false,
	autoFocus = undefined as boolean | undefined,
	opener = "origin row",
	enableKeyboardControl = true,
	retain = false,
	headings = undefined as HeadingOptions | undefined,
} = {}) {
	const store = configureStore({
		reducer: (
			state = {
				selected: false,
				app: {
					featureSelectionInfo: {stickyHeader, trapFocus, autoFocus},
				},
			},
			action,
		) =>
			action.type === "select"
				? {...state, selected: true}
				: action.type.includes("REMOVE")
					? {...state, selected: false}
					: state,
	});
	function Contents() {
		const selected = useSelector(
			(state: ReturnType<typeof store.getState>) => state.selected,
		);
		return (
			<FocusScope>
				<div className="ms3-wrapper">
					<div className="ms3-list">
						<button type="button">first row</button>
						<button
							type="button"
							onClick={() => store.dispatch({type: "select"})}
						>
							origin row
						</button>
					</div>
					<div
						className="ms3-map-target"
						tabIndex={-1}
						role="region"
						aria-label="Map"
					/>
					{(selected || retain) && (
						<FeatureSelectionInfo
							feature={feature}
							isOpen={selected}
							enableKeyboardControl={enableKeyboardControl}
						/>
					)}
					<button type="button">after details</button>
				</div>
			</FocusScope>
		);
	}
	const result = render(
		<Provider store={store}>
			<HeadingsProvider
				enabled={headings !== undefined}
				options={headings}
			>
				<Contents />
			</HeadingsProvider>
		</Provider>,
	);
	const origin = screen.getByRole("button", {name: "origin row"});
	if (opener) {
		screen.getByRole("button", {name: opener}).focus();
	}
	fireEvent.click(origin);
	return {origin, store, ...result};
}

async function nextFrames(count = 3) {
	for (let i = 0; i < count; i++) {
		await new Promise(requestAnimationFrame);
	}
}

afterEach(() => {
	cleanup();
	setDocumentLanguage("de");
});

describe("selection details focus", () => {
	it("scopes selection content and keeps one accessible title in the sticky header", () => {
		setup({stickyHeader: true, headings: {baseLevel: 2}});
		const title = screen.getByRole("heading", {name: "Place", level: 2});
		expect(
			screen.getByRole("heading", {name: "Information", level: 3}),
		).toBeTruthy();
		expect(
			screen
				.getByRole("region", {name: "Place"})
				.getAttribute("aria-labelledby"),
		).toBe(title.id);
		expect(document.querySelectorAll(`[id="${title.id}"]`)).toHaveLength(1);
	});
	it("focuses a named region with a sticky header and keeps heading ids unique", async () => {
		const {origin} = setup({stickyHeader: true});
		const region = screen.getByRole("region", {name: "Place"});
		// Not before the first paint: focusing would delay the opening animation.
		expect(document.activeElement).toBe(origin);
		await waitFor(() => expect(document.activeElement).toBe(region));
		const id = region.getAttribute("aria-labelledby");
		expect(document.querySelectorAll(`[id="${id}"]`)).toHaveLength(1);
		expect(screen.getByRole("heading", {name: "Place"}).id).toBe(id);
	});

	it("keeps focus on a control inside that was focused before the first paint", async () => {
		setup();
		const close = screen.getByRole("button", {
			name: "Informationsdialog schließen",
		});
		close.focus();
		await nextFrames();
		expect(document.activeElement).toBe(close);
	});

	it("leaves the focus with the opener if autoFocus is off", async () => {
		const {origin} = setup({autoFocus: false});
		await nextFrames();
		screen.getByRole("region", {name: "Place"});
		expect(document.activeElement).toBe(origin);
	});

	// A browser takes the focus from an element with `visibility: hidden` a little later.
	it.each([
		[
			"before",
			(origin: HTMLElement) =>
				Object.assign(origin, {
					checkVisibility: (options?: CheckVisibilityOptions) =>
						!options?.visibilityProperty,
				}),
		],
		["after", (origin: HTMLElement) => origin.blur()],
	])(
		"takes the focus of an opener that the details hide, even if autoFocus is off (%s the browser did)",
		async (_when, hide) => {
			const {origin} = setup({autoFocus: false});
			hide(origin);
			await nextFrames();
			expect(document.activeElement).toBe(
				screen.getByRole("region", {name: "Place"}),
			);
		},
	);

	// Like in Safari, where a clicked button does not get the focus.
	it("moves no focus if nothing had it and autoFocus is off", async () => {
		const {store} = setup({autoFocus: false, opener: ""});
		await nextFrames();
		screen.getByRole("region", {name: "Place"});
		expect(document.activeElement).toBe(document.body);
		act(() => {
			store.dispatch({type: "REMOVE"});
		});
		await nextFrames();
		expect(document.activeElement).toBe(document.body);
	});

	it.each([
		{opener: "origin row", autoFocus: undefined, inPageOrder: true},
		{opener: "origin row", autoFocus: false, inPageOrder: true},
		{opener: "after details", autoFocus: undefined, inPageOrder: false},
		{opener: "after details", autoFocus: false, inPageOrder: true},
	])(
		"lets Tab leave in page order: $inPageOrder (opener: $opener, autoFocus: $autoFocus)",
		({opener, autoFocus, inPageOrder}) => {
			setup({opener, autoFocus});
			const lastControl = screen.getByRole("link", {name: "More"});
			lastControl.focus();
			const isLeftToTheBrowser = fireEvent.keyDown(lastControl, {
				key: "Tab",
			});
			expect(isLeftToTheBrowser).toBe(inPageOrder);
		},
	);

	it("leaves focus alone when it closes before the first paint", async () => {
		const {origin, store} = setup();
		act(() => {
			store.dispatch({type: "REMOVE"});
		});
		await nextFrames();
		expect(document.activeElement).toBe(origin);
	});

	it.each([undefined, false])(
		"moves focus at once when other details replace the focused ones (autoFocus %s)",
		async (autoFocus) => {
			const store = configureStore({
				reducer: () => ({app: {featureSelectionInfo: {autoFocus}}}),
			});
			const view = (name: string) => (
				<Provider store={store}>
					<FeatureSelectionInfo
						feature={{
							...feature,
							id: name,
							properties: {id: name, name},
						}}
						enableKeyboardControl
					/>
				</Provider>
			);
			const {rerender} = render(view("First"));
			const first = screen.getByRole("region", {name: "First"});
			if (autoFocus === false) {
				first.focus();
			}
			await waitFor(() => expect(document.activeElement).toBe(first));
			rerender(view("Second"));
			const second = screen.getByRole("region", {name: "Second"});
			expect(document.activeElement).toBe(second);
			await nextFrames();
			expect(document.activeElement).toBe(second);
		},
	);

	it("composes details in a named sheet without duplicate landmarks or banners", () => {
		const store = configureStore({
			reducer: () => ({
				app: {featureSelectionInfo: {stickyHeader: true}},
			}),
		});
		render(
			<Provider store={store}>
				<BottomSheet label="Details" title="Place" initialFocus>
					<FeatureSelectionInfo
						feature={feature}
						enableKeyboardControl={false}
						landmark={false}
					/>
				</BottomSheet>
			</Provider>,
		);
		expect(screen.getAllByRole("region", {name: "Place"})).toHaveLength(1);
		expect(screen.queryByRole("banner")).toBeNull();
		expect(
			screen.getByRole("heading", {name: "Place", level: 3}),
		).toBeTruthy();
		expect(document.activeElement).toBe(
			screen.getByRole("heading", {name: "Place", level: 2}),
		);
	});

	it("traps focus only when trapFocus opts in", async () => {
		setup();
		const outside = screen.getByRole("button", {name: "after details"});
		outside.focus();
		expect(document.activeElement).toBe(outside);
		cleanup();
		setup({trapFocus: true});
		screen.getByRole("button", {name: "after details"}).focus();
		await waitFor(() =>
			expect(
				screen
					.getByRole("region", {name: "Place"})
					.contains(document.activeElement),
			).toBe(true),
		);
		cleanup();
		// The details do not get the focus here, so a trap would lock it outside.
		setup({trapFocus: true, autoFocus: false});
		const elsewhere = screen.getByRole("button", {name: "after details"});
		elsewhere.focus();
		await nextFrames();
		expect(document.activeElement).toBe(elsewhere);
	});

	it.each([undefined, false])(
		"returns to the originating row after closing with Escape (autoFocus %s)",
		async (autoFocus) => {
			const {origin, store} = setup({autoFocus});
			const region = screen.getByRole("region", {name: "Place"});
			region.focus();
			fireEvent.keyDown(region, {key: "Escape"});
			expect(store.getState().selected).toBe(false);
			await waitFor(() => expect(document.activeElement).toBe(origin));
		},
	);

	it("returns focus on button close without autofocus and keeps the closing snapshot inert", async () => {
		const {origin, container} = setup({
			enableKeyboardControl: false,
			retain: true,
		});
		expect(document.activeElement).toBe(origin);
		const close = screen.getByRole("button", {
			name: "Informationsdialog schließen",
		});
		close.focus();
		fireEvent.click(close);
		expect(
			container
				.querySelector(".ms3-feature-selection-info__wrapper")
				?.hasAttribute("inert"),
		).toBe(true);
		await waitFor(() => expect(document.activeElement).toBe(origin));
	});

	it("falls back to the first remaining control in the parent scope when the original row disappears", async () => {
		const {origin} = setup();
		origin.remove();
		fireEvent.click(
			screen.getByRole("button", {name: "Informationsdialog schließen"}),
		);
		await waitFor(() =>
			expect(document.activeElement).toBe(
				screen.getByRole("button", {name: "first row"}),
			),
		);
	});

	it("causes no error if the app is removed while the details have the focus", async () => {
		const {unmount} = setup();
		await waitFor(() =>
			expect(document.activeElement).toBe(
				screen.getByRole("region", {name: "Place"}),
			),
		);
		const onError = vi.fn();
		window.addEventListener("error", onError);
		unmount();
		await nextFrames();
		window.removeEventListener("error", onError);
		expect(onError).not.toHaveBeenCalled();
	});

	it("falls back to the map when the list is inert", async () => {
		setup();
		await waitFor(() =>
			expect(document.activeElement).toBe(
				screen.getByRole("region", {name: "Place"}),
			),
		);
		const list = document.querySelector<HTMLElement>(".ms3-list")!;
		list.inert = true;
		list.setAttribute("inert", "");
		fireEvent.click(
			screen.getByRole("button", {name: "Informationsdialog schließen"}),
		);
		await waitFor(() =>
			expect(document.activeElement).toBe(
				screen.getByRole("region", {name: "Map"}),
			),
		);
	});

	it("respects FeatureSelectionSheet restoreFocus=false and custom restoreFocus ref when closing from details", async () => {
		function renderSheet(
			restoreFocus: boolean | RefObject<HTMLButtonElement | null>,
		) {
			type SheetState = {
				featureSelections: {select: {features: string[]}};
				featureSources: {
					places: {
						ids: ["place"];
						featuresById: {place: typeof feature};
						data: {
							type: "FeatureCollection";
							features: [typeof feature];
						};
					};
				};
				app: {
					activeFeatureSource: string;
					featureSelectionInfo: {stickyHeader: boolean};
				};
			};
			const initialState: SheetState = {
				featureSelections: {select: {features: []}},
				featureSources: {
					places: {
						ids: ["place"],
						featuresById: {place: feature},
						data: {type: "FeatureCollection", features: [feature]},
					},
				},
				app: {
					activeFeatureSource: "places",
					featureSelectionInfo: {stickyHeader: false},
				},
			};
			const store = configureStore({
				reducer: (
					state: SheetState = initialState,
					action,
				): SheetState => {
					if (action.type === "select") {
						return {
							...state,
							featureSelections: {select: {features: ["place"]}},
						};
					}
					if (action.type.includes("REMOVE")) {
						return {
							...state,
							featureSelections: {select: {features: []}},
						};
					}
					return state;
				},
			});
			const customTarget = createRef<HTMLButtonElement>();
			const targetProp =
				typeof restoreFocus === "boolean" ? restoreFocus : customTarget;
			render(
				<Provider store={store}>
					<div className="ms3-wrapper">
						<button
							type="button"
							onClick={() => store.dispatch({type: "select"})}
						>
							sheet opener
						</button>
						<button type="button" ref={customTarget}>
							custom target
						</button>
						<FeatureSelectionSheet restoreFocus={targetProp} />
					</div>
				</Provider>,
			);
			const opener = screen.getByRole("button", {name: "sheet opener"});
			opener.focus();
			fireEvent.click(opener);
			return {opener, customTarget};
		}

		// restoreFocus={false}: Escape on the close button inside details does NOT return focus to opener.
		const disabled = renderSheet(false);
		const closeBtn = screen.getByRole("button", {
			name: "Informationsdialog schließen",
		});
		closeBtn.focus();
		fireEvent.keyDown(closeBtn, {key: "Escape"});
		await new Promise((resolve) => requestAnimationFrame(resolve));
		expect(document.activeElement).not.toBe(disabled.opener);
		cleanup();

		// restoreFocus={customRef}: Escape on the close button inside details moves focus to customTarget.
		const custom = renderSheet(createRef<HTMLButtonElement>());
		const closeBtn2 = screen.getByRole("button", {
			name: "Informationsdialog schließen",
		});
		closeBtn2.focus();
		fireEvent.keyDown(closeBtn2, {key: "Escape"});
		await waitFor(() =>
			expect(document.activeElement).toBe(custom.customTarget.current),
		);
	});
});
