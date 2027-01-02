import {useDispatch, useSelector} from "react-redux";

import {MAP} from "@mapsight/ui/config/constants/controllers";

import {setViewRotation} from "@mapsight/core/lib/map/actions";
import {viewRotationSelector} from "@mapsight/core/lib/map/selectors";
import type {MapState} from "@mapsight/core/lib/map/types";

const QUARTER_TURN = Math.PI / 2;

/** Demo control: rotate the map a quarter turn clockwise and back. */
export function RotationToggle() {
	const dispatch = useDispatch();
	const rotation = useSelector((state: Record<string, unknown>) =>
		state[MAP] ? viewRotationSelector(state[MAP] as MapState) : 0,
	);
	const rotated = Math.abs(rotation) > 0.01;
	return (
		<button
			type="button"
			className="spatial-nav-demo__toggle"
			aria-pressed={rotated}
			onClick={() =>
				dispatch(setViewRotation(MAP, rotated ? 0 : QUARTER_TURN))
			}
		>
			Rotate map 90° clockwise
		</button>
	);
}
