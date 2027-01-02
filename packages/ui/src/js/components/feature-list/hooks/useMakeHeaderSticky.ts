import type {RefObject} from "react";
import {useLayoutEffect} from "react";

import {useSiteConfig} from "@mapsight/ui-headless/runtime/react";

import type {View} from "../../../config/constants/app";
import {VIEW_FULLSCREEN, VIEW_MOBILE} from "../../../config/constants/app";
import makeSticky from "../../../helpers/sticky";
import {useAppChannelDispatchEvent} from "../../helping/app-channel";

export function useMakeHeaderSticky(
	enabled: boolean,
	scrollContainerRef: RefObject<HTMLElement | null>,
	stickyElementRef: RefObject<HTMLElement | null>,
	view: View,
) {
	const dispatchAppChannelEvent = useAppChannelDispatchEvent();
	const siteConfig = useSiteConfig();

	useLayoutEffect(() => {
		if (enabled && scrollContainerRef.current && stickyElementRef.current) {
			const stickyElement = stickyElementRef.current;

			return makeSticky(
				stickyElement,
				// use `view === VIEW_MOBILE` here because `isViewMobile` is checking view
				// for mobile or mapOnly
				view === VIEW_MOBILE ? window : scrollContainerRef.current,
				{
					// The app covers the page and its header in fullscreen.
					offset:
						view === VIEW_FULLSCREEN
							? 0
							: siteConfig.topOffsetForView(view),
					onChange: () => {
						dispatchAppChannelEvent(
							new CustomEvent("stickyHeaderChange"),
						);
					},
				},
			);
		}

		return undefined;
	});
}
