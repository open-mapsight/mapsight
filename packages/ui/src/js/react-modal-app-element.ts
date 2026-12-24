import {setReactModalAppElement} from "./helpers/react-modal";

/**
 * Configure react-modal for Mapsight host apps without exposing react-modal directly
 * in every starter entry point. react-modal loads with the first Mapsight dialog. A host
 * with react-modal dialogs of its own has to call `ReactModal.setAppElement()` for them.
 */
export function configureReactModalAppElement(element: HTMLElement | string) {
	setReactModalAppElement(element);
}
