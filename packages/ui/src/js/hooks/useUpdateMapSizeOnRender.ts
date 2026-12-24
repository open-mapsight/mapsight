import {useEffect} from "react";

import type {Dispatch} from "@reduxjs/toolkit";

import useUpdateMapSizeCallback from "./useUpdateMapSizeCallback";

export default function useUpdateMapSizeOnRender(
	// TODO: use hook
	dispatch: Dispatch<any>,
) {
	const updateMapSize = useUpdateMapSizeCallback(dispatch, undefined, false);
	useEffect(() => updateMapSize(), [updateMapSize]);
}
