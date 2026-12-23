import type {RefObject} from "react";
import {useEffect} from "react";

import type {Dispatch} from "@reduxjs/toolkit";

import type {MainPanelPosition} from "../types";
import useUpdateMapSizeCallback from "./useUpdateMapSizeCallback";

export default function useUpdateMapSizeOnTransitionEnd(
	/** The element, or a ref to an element that stays mounted. */
	target: undefined | Element | RefObject<Element | null | undefined>,
	// TODO: use hook
	dispatch: Dispatch,
	// TODO: why is this a ref?
	positionRef?: RefObject<MainPanelPosition | null>,
	reCenter: boolean = true,
) {
	const updateMapSize = useUpdateMapSizeCallback(
		dispatch,
		positionRef,
		reCenter,
	);

	useEffect(() => {
		const element = target && "current" in target ? target.current : target;
		if (!element) {
			return;
		}

		const handleTransitionEnd = (e: Event) => {
			if (e.target === element) {
				console.log("UPDATE MAP SIZE ON TRANSITION END");
				updateMapSize();
			}
		};

		element.addEventListener("transitionend", handleTransitionEnd);
		return () => {
			element.removeEventListener("transitionend", handleTransitionEnd);
		};
	}, [target, updateMapSize]);
}
