import type {PropsWithChildren} from "react";

import MapFrame from "@mapsight/ui/components/map-frame";
import ZoomButtons from "@mapsight/ui/components/map-overlay/zoom-buttons";
import useFeatureSelection from "@mapsight/ui/hooks/useFeatureSelection";
import useMapActions from "@mapsight/ui/hooks/useMapActions";

export function initialFit(maxZoom: number) {
	return {
		fitAllFeaturesInView: "once" as const,
		fitFeaturesInViewOptions: {
			maxZoom,
			padding: [42, 48, 42, 48],
			skipIfInView: false,
			duration: 0,
		},
	};
}

export function OverviewButton({
	layer,
	maxZoom,
}: {
	layer: string;
	maxZoom: number;
}) {
	const {fitLayer} = useMapActions();
	const {clear} = useFeatureSelection();
	function reset() {
		clear();
		fitLayer(layer, {
			...initialFit(maxZoom).fitFeaturesInViewOptions,
			duration: 300,
		});
	}
	return (
		<button
			type="button"
			className="ml-auto rounded-md bg-slate-800 px-3 py-1.5 font-semibold text-white"
			onClick={reset}
		>
			Overview
		</button>
	);
}

// Shared layout for a toolbar and a map that fills the remaining space.
export function MapPanel({
	children,
	padding,
}: PropsWithChildren<{padding?: number}>) {
	return (
		<div className="flex h-full min-h-[420px] flex-col bg-white text-[13px]">
			<div className="flex flex-wrap items-center gap-3 border-b border-slate-200 p-3">
				{children}
			</div>
			<MapFrame className="min-h-0 flex-1 bg-slate-100" mapTitle="Map">
				{padding && (
					<div
						className="pointer-events-none absolute border-2 border-dashed border-emerald-700/70"
						style={{inset: padding}}
					/>
				)}
				<div className="absolute top-3 right-0">
					<ZoomButtons />
				</div>
			</MapFrame>
		</div>
	);
}
