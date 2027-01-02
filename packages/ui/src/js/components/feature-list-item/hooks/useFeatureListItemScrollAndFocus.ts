import type {RefObject} from "react";
import {useEffect} from "react";
import {useStore} from "react-redux";

import isFocusLost from "../../../helpers/is-focus-lost";
import scrollBehavior from "../../../helpers/scroll-behavior";
import usePrevious from "../../../hooks/usePrevious";
import type {RootStateSlice} from "../../../store/selectors";
import {featureSelectionInfoUiOptionsSelector} from "../../../store/selectors";

type FeatureListItemScrollAndFocusOptions = {
	scrollOnSelection?: boolean;
	scrollOnPreselection?: boolean;
	enableKeyboardControl?: boolean;
};

export default function useFeatureListItemScrollAndFocus(
	ref: RefObject<HTMLElement | null>,
	showDetails: boolean,
	isPreselectedOnly: boolean,
	{
		scrollOnSelection,
		scrollOnPreselection,
		enableKeyboardControl,
	}: FeatureListItemScrollAndFocusOptions,
) {
	const store = useStore<RootStateSlice>();
	const lastShowDetails = usePrevious(showDetails);
	const lastIsPreselectedOnly = usePrevious(isPreselectedOnly);
	// Read before this update can remove what has the focus. Often nothing has
	// it, because Safari does not focus clicked buttons.
	const hadFocus =
		typeof document !== "undefined" &&
		document.activeElement !== document.body;

	useEffect(() => {
		if (typeof window === "undefined" || ref.current === null) {
			return;
		}

		/*
		 * There are two cases where we want to scroll to the item
		 * 1. On selection, if enabled and if details are expanded
		 * 2. On preselection, if enabled and only if not already selected
		 *
		 * Case 2 may occur if the project code preselects the feature without also
		 * immediately selecting it. In that case we may also want to focus the
		 * item, if enabled.
		 */
		let shouldScroll = false;
		if (scrollOnSelection && showDetails && !lastShowDetails) {
			// case 1: scroll on selection with details
			shouldScroll = true;
		} else if (
			scrollOnPreselection &&
			isPreselectedOnly &&
			!lastIsPreselectedOnly
		) {
			// case 2: scroll on preselection
			shouldScroll = true;
		}

		if (shouldScroll) {
			const keepsFocus =
				featureSelectionInfoUiOptionsSelector(store.getState())
					.autoFocus === false;
			const active = document.activeElement;
			const isLost = isFocusLost();
			if (
				keepsFocus &&
				!isLost &&
				!ref.current.contains(active) &&
				!active?.closest(".ms3-map-target")
			) {
				// Keep the control in view that selected the place.
				return;
			}

			ref.current.scrollIntoView({
				block: "start",
				behavior: scrollBehavior(),
			});

			if (
				enableKeyboardControl &&
				(!keepsFocus || (isLost && hadFocus))
			) {
				ref.current
					.querySelector<HTMLElement>("[data-ms3-list-nav]")
					?.focus({preventScroll: true});
			}
		}
	}, [
		enableKeyboardControl,
		hadFocus,
		isPreselectedOnly,
		lastIsPreselectedOnly,
		lastShowDetails,
		ref,
		scrollOnPreselection,
		scrollOnSelection,
		showDetails,
		store,
	]);
}
