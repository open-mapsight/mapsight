import throttle from "lodash/throttle";

import {VIEW_DESKTOP, VIEW_MOBILE, type View} from "../../config/constants/app";
import {setViewBreakpoints} from "../../store/actions";
import type {
	MapsightUiContext,
	MapsightUiView,
	PluginInstance,
} from "../../types";

const getViewportWidth = () =>
	Math.max(document.documentElement.clientWidth, window.innerWidth || 0);

const defaultResizeThrottleWait = 100;

function defaultDetermineInitialClientRenderingView(
	currentBreakpoints: string[],
	_context: MapsightUiContext,
): View {
	// NOTE: This will only be used for client side only rendering, otherwise INITIAL view will be determined by server!
	return currentBreakpoints.indexOf("mobile") > -1
		? VIEW_MOBILE
		: VIEW_DESKTOP;
}

/**
 * This plugin will dispatch breakpoint changes for the specified renderBreakpoints (@see {CreateOptions.renderBreakpoints})
 *
 * @param [options] options
 * @param [options.determineInitialView] function to determine the INITIAL view breakpoint for
 *              the given currently active render breakpoints. Used for client-side rendering ONLY! Otherwise the initial view
 *              is determined server side.
 * @param [options.resizeThrottleWait=100] ms to wait between window resize events before updating breakpoints
 * @returns  plugin instance
 */
export default function createPlugin(
	options: {
		determineInitialView?: (
			currentBreakpoints: string[],
			context: MapsightUiContext,
		) => View;
		resizeThrottleWait?: number;
	} = {},
): PluginInstance {
	const {
		determineInitialView = defaultDetermineInitialClientRenderingView,
		resizeThrottleWait = defaultResizeThrottleWait,
	} = options;

	if (typeof window === "undefined") {
		console.error("This plugin will only work as intended in the browser!");
	}

	// Hosts may create several instances with the same plugin object, for example
	// one per visit of a page, so each instance has its own state.
	const initialized = new WeakSet<MapsightUiContext>();
	// The resize listener and the first dispatch must start from the same
	// viewport. During hydration that snapshot belongs to the first commit.
	function initialize(context: MapsightUiContext) {
		initialized.add(context);
		let currentWidth = getViewportWidth();
		let currentBreakpoints = calculateCurrentBreakpoints(
			context,
			currentWidth,
		);

		context.store?.dispatch(setViewBreakpoints(currentBreakpoints));

		window.addEventListener(
			"resize",
			throttle(function handleWindowResize() {
				const widthBefore = currentWidth;
				currentWidth = getViewportWidth();
				if (widthBefore === currentWidth) {
					return;
				}

				const breakpointsBefore = currentBreakpoints;
				currentBreakpoints = calculateCurrentBreakpoints(
					context,
					currentWidth,
				);
				if (
					context.hasRendered &&
					(diffBreakpoints(breakpointsBefore, currentBreakpoints)
						.length ||
						diffBreakpoints(currentBreakpoints, breakpointsBefore)
							.length)
				) {
					context.store?.dispatch(
						setViewBreakpoints(currentBreakpoints),
					);
				}
			}, resizeThrottleWait),
		);
	}

	return {
		afterInit: function viewsInitPlugin(context) {
			if (!context.isStateReHydrated && context.initialState?.app) {
				context.initialState.app.view = determineInitialView(
					calculateCurrentBreakpoints(context, getViewportWidth()),
					context,
				);
			}
		},
		afterCreate: function viewsCreatePlugin(context) {
			if (!context.isStateReHydrated) {
				initialize(context);
			}
		},
		afterRender: function (context) {
			if (!initialized.has(context)) {
				initialize(context);
			}
		},
	};
}

function diffBreakpoints(a: string[], b: string[]): string[] {
	return a.filter((x) => !b.includes(x));
}

function calculateCurrentBreakpoints(
	context: MapsightUiContext,
	currentWidth: number,
) {
	// sorted {label: [min (included), max (included)]}
	// -1 = Infinity
	return Object.entries(context.createOptions.renderBreakpoints ?? {})
		.filter(([, [from, end]]) => {
			return from <= currentWidth && (end === -1 || end >= currentWidth);
		})
		.map(([key]) => key) as MapsightUiView[];
}
