import {createLazyModule} from "./lazy-module";

type AppElement = HTMLElement | NodeListOf<Element>;

let appElement: AppElement | undefined;

/** react-modal comes with the first dialog that opens. */
export const reactModal = createLazyModule(
	"dialog",
	async () => (await import("react-modal")).default,
);

/**
 * The app element of the Mapsight dialogs. They get it as a prop, because the
 * global one of react-modal belongs to the host: changing it while a dialog of
 * the host is open would leave the page behind it hidden.
 */
export const getReactModalAppElement = () =>
	// The types do not know that react-modal takes a list as well.
	appElement as HTMLElement | undefined;

export function setReactModalAppElement(element: HTMLElement | string) {
	if (typeof document === "undefined") {
		return;
	}
	if (typeof element !== "string") {
		appElement = element;
		return;
	}
	const elements = document.querySelectorAll(element);
	if (elements.length === 0) {
		throw new Error(
			`react-modal: No elements were found for selector ${element}.`,
		);
	}
	appElement = elements;
}
