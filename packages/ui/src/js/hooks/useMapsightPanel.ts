import type {RefObject} from "react";
import {useEffect, useRef} from "react";
import {useDispatch} from "react-redux";

import {setViewportAnchor} from "@mapsight/core/lib/map/actions";

import {MAP} from "../config/constants/controllers";
import type {MainPanelPosition} from "../types";
import useHoldMapSizeDuringTransition from "./useHoldMapSizeDuringTransition";
import useUpdateMapSizeOnTransitionEnd from "./useUpdateMapSizeOnTransitionEnd";

function useMapsightPanel(
	containerRef: RefObject<HTMLElement | null>,
	panelPosition: MainPanelPosition,
	collapsed: boolean,
	/** Whether the panel is about to open. */
	opening = false,
) {
	const previousPositionRef = useRef<MainPanelPosition | null>(null);
	const previousCollapsedRef = useRef<boolean>(false);
	const dispatch = useDispatch();

	useEffect(() => {
		if (
			previousPositionRef.current &&
			(previousPositionRef.current !== panelPosition ||
				previousCollapsedRef.current !== collapsed)
		) {
			dispatch(setViewportAnchor(MAP, "right"));
		}

		previousPositionRef.current = panelPosition;
		previousCollapsedRef.current = collapsed;
	}, [collapsed, dispatch, panelPosition]);

	useHoldMapSizeDuringTransition(
		containerRef,
		panelPosition === "left" ? "left" : "bottom",
		{opening},
	);
	useUpdateMapSizeOnTransitionEnd(
		containerRef.current ?? undefined,
		dispatch,
		previousPositionRef,
	);
}

export default useMapsightPanel;
