import {observeState} from "@mapsight/lib-redux/observe-state";

import type {View} from "../../config/constants/app";
import {viewSelector} from "../../store/selectors";
import type {PluginInstance} from "../../types";

/**
 * This plugin will request native fullscreen when entering one of the
 * specified views.
 *
 * @param [options] options
 * @param [options.views=['fullscreen']] views to enable native fullscreen on
 * @param [options.checkInitially=true] if set the view will be checked on init and depending on the specified list may request native fullscreen
 * @returns plugin
 */
export default function createNativeFullscreenPlugin(
	options: {
		elementSelector?: string;
		views?: View[];
		checkInitially?: boolean;
	} = {},
): PluginInstance {
	if (typeof window === "undefined") {
		throw new Error(
			"Cannot use native fullscreen plugin outside of browser!",
		);
	}

	const {
		elementSelector = ".ms3-wrapper",
		views = ["fullscreen"],
		checkInitially = true,
	} = options;

	type WebkitDocument = Document & {
		webkitExitFullscreen?: () => Promise<void> | void;
		webkitFullscreenElement?: Element | null;
	};
	type WebkitElement = Element & {
		webkitRequestFullscreen?: () => Promise<void> | void;
	};

	let requestFullscreen: (element: Element) => void;
	let exitFullscreen: () => void;
	let getFullscreenElement: () => Element | null;
	if ("requestFullscreen" in document.documentElement) {
		requestFullscreen = (element) => {
			void element.requestFullscreen();
		};
		exitFullscreen = () => {
			void document.exitFullscreen();
		};
		getFullscreenElement = () => document.fullscreenElement;
	} else if ("webkitRequestFullscreen" in document.documentElement) {
		requestFullscreen = (element) => {
			void (element as WebkitElement).webkitRequestFullscreen?.();
		};
		exitFullscreen = () => {
			void (document as WebkitDocument).webkitExitFullscreen?.();
		};
		getFullscreenElement = () =>
			(document as WebkitDocument).webkitFullscreenElement ?? null;
	} else {
		return {}; // nothing to do
	}

	const handleState = (view: View) => {
		const element = document.querySelector(elementSelector);
		if (!element) {
			return;
		}

		const fullscreenElement = getFullscreenElement();
		const elementIsFullscreen = fullscreenElement
			? element === fullscreenElement
			: false;
		const viewIsFullscreen = views.includes(view);

		if (elementIsFullscreen !== viewIsFullscreen) {
			if (viewIsFullscreen) {
				requestFullscreen(element);
			} else {
				exitFullscreen();
			}
		}
	};

	return {
		afterCreate: function nativeFullscreenPlugin({store}) {
			if (!store) return;

			if (checkInitially) {
				handleState(viewSelector(store.getState()));
			}

			observeState(store, viewSelector, handleState);
		},
	};
}
