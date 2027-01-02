import {useState} from "react";

import {BottomSheet} from "@mapsight/ui/components/bottom-sheet";
import MapOverlayArea from "@mapsight/ui/components/map-overlay/area";
import AttributionEntries from "@mapsight/ui/components/map-overlay/attribution-entries";
import MapOverlay from "@mapsight/ui/components/map-overlay/index";
import {
	SuggestedLayerPill,
	ViewportBar,
} from "@mapsight/ui/components/viewport-bar";

export function ViewportPage() {
	const [rings, setRings] = useState(true);
	const [lines, setLines] = useState(false);
	return (
		<main className="ms3-safe-area">
			<div
				className="ms3-wrapper ms3-wrapper--mapOnly"
				style={{display: "flex", flexDirection: "column"}}
			>
				<ViewportBar label="Suggested layers">
					<SuggestedLayerPill
						label="All shapes"
						pressed={rings === lines ? rings : "mixed"}
						onPressedChange={(visible) => {
							setRings(visible);
							setLines(visible);
						}}
					/>
					<SuggestedLayerPill
						label="Rings"
						pressed={rings}
						onPressedChange={setRings}
					/>
					<SuggestedLayerPill
						label="Lines"
						pressed={lines}
						onPressedChange={setLines}
					/>
				</ViewportBar>
				<div
					className="ms3-map-wrapper"
					style={{background: "#e8f4ef"}}
				>
					<svg
						width="100%"
						height="100%"
						viewBox="0 0 320 240"
						aria-hidden="true"
						fill="none"
						strokeWidth="5"
						style={{position: "absolute"}}
					>
						{rings && (
							<g stroke="#126354">
								<circle cx="130" cy="128" r="52" />
								<circle cx="227" cy="160" r="26" />
							</g>
						)}
						{lines && (
							<path
								stroke="#803e86"
								d="M0 164L95 105L210 179L320 90 M100 240L220 0"
							/>
						)}
					</svg>
					<MapOverlay>
						<MapOverlayArea position="bottom-left">
							<button
								type="button"
								className="ms3-map-overlay__button"
								onClick={() => {
									setRings(true);
									setLines(false);
								}}
							>
								Reset
							</button>
						</MapOverlayArea>
						<MapOverlayArea position="bottom-right">
							<AttributionEntries>Shape Lab</AttributionEntries>
						</MapOverlayArea>
					</MapOverlay>
				</div>
				<BottomSheet
					className="ms3-feature-selection-sheet"
					label="Layer summary"
					resizeLabel="Resize summary"
					snaps={[64, 96]}
					defaultSnapIndex={0}
				>
					<output>
						{Number(rings) + Number(lines)} of 2 layers visible
					</output>
				</BottomSheet>
			</div>
		</main>
	);
}
