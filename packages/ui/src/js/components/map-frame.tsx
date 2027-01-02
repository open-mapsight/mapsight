"use client";

import type {HTMLAttributes} from "react";

import MapsightMap from "./map";
import Attribution from "./map-overlay/attribution";

export type MapFrameProps = HTMLAttributes<HTMLDivElement> & {
	/** Accessible name of the map region. */
	mapTitle: string;
	enableKeyboardControl?: boolean;
};

/**
 * A map with credits from visible layers. Size the frame with CSS and place
 * custom controls inside it. The controls are siblings of the OpenLayers
 * target, so interacting with them does not trigger map gestures.
 */
export default function MapFrame({
	mapTitle,
	enableKeyboardControl,
	children,
	style,
	...frame
}: MapFrameProps) {
	return (
		<div {...frame} style={{position: "relative", ...style}}>
			<MapsightMap
				style={{position: "absolute", inset: 0}}
				mapTitle={mapTitle}
				enableKeyboardControl={enableKeyboardControl}
			/>
			{children}
			<div
				style={{
					position: "absolute",
					right: 0,
					bottom: 0,
					maxWidth: "100%",
					display: "flex",
					justifyContent: "flex-end",
				}}
			>
				<Attribution />
			</div>
		</div>
	);
}
