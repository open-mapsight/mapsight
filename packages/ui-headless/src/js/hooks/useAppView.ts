import {useCallback, useMemo} from "react";
import {useDispatch, useSelector} from "react-redux";

import type {View} from "../config/constants/app";
import {isOverlayChromeView} from "../helpers/view-pairing";
import {toggleView} from "../store/actions";
import {viewSelector} from "../store/selectors";
import type {MapsightUiStore} from "../types";

export type UseAppViewResult = {
	/** `desktop`, `mobile`, `fullscreen` or `mapOnly`. */
	view: View;
	/** The app covers the page, as in `fullscreen` and `mapOnly`. */
	isOverlay: boolean;
	/** Switches to the other view like the built-in button. */
	toggleView: () => void;
};

/** View of the app, for host controls that depend on it or switch it. */
function useAppView(): UseAppViewResult {
	const dispatch = useDispatch<MapsightUiStore["dispatch"]>();
	const view = useSelector(viewSelector);
	const toggle = useCallback(() => {
		dispatch(toggleView());
	}, [dispatch]);

	return useMemo(
		() => ({
			view,
			isOverlay: isOverlayChromeView(view),
			toggleView: toggle,
		}),
		[view, toggle],
	);
}

export default useAppView;
