import {createLazyModule} from "./lazy-module";

type AppElement = HTMLElement | NodeListOf<Element>;

let appElement: AppElement | undefined;

/** react-modal comes with the first dialog that opens. */
export const reactModal = createLazyModule("dialog", async () => {
	const {default: ReactModal} = await import("react-modal");
	if (appElement) {
		// The types do not know that it takes a list as well.
		ReactModal.setAppElement(appElement as HTMLElement);
	}
	return ReactModal;
});

/** `ReactModal.setAppElement`, also before react-modal is there. */
export function setReactModalAppElement(element: HTMLElement | string) {
	if (typeof document === "undefined") {
		return;
	}
	if (typeof element === "string") {
		const elements = document.querySelectorAll(element);
		if (elements.length === 0) {
			throw new Error(
				`react-modal: No elements were found for selector ${element}.`,
			);
		}
		appElement = elements;
	} else {
		appElement = element;
	}
	reactModal.get()?.setAppElement(appElement as HTMLElement);
}
