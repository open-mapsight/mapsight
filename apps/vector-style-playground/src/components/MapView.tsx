import {useEffect, useEffectEvent, useRef, useState} from "react";

import type Feature from "ol/Feature";
import type Geometry from "ol/geom/Geometry";

import type {MapsightStyleFunction} from "@mapsight/lib-ol/style/styleFunction";

import {
	type FeatureState,
	type PlaygroundFeature,
	STATE_VALUES,
	type StyleRunner,
	createPlaygroundMap,
	representativeCoordinate,
} from "../lib/playgroundMap.ts";

type MapViewProps = {
	features: PlaygroundFeature[];
	styleFunction: MapsightStyleFunction | null;
	revision: number;
	states: Record<string, FeatureState>;
	selectedId: string | null;
	onHover: (id: string | null) => void;
	onSelect: (id: string | null) => void;
};

type PlaygroundMap = ReturnType<typeof createPlaygroundMap>;

declare global {
	interface Window {
		/** Hooks for local end-to-end tests. */
		__styleDebugger?: {
			featureScreenPosition(id: string): {x: number; y: number} | null;
			featurePixel(id: string): [number, number, number, number] | null;
		};
	}
}

function readPixel(map: PlaygroundMap["map"], feature: Feature<Geometry>) {
	map.renderSync();
	const size = map.getSize();
	const canvas = map
		.getViewport()
		?.querySelector<HTMLCanvasElement>(".ol-layer canvas");
	const context = canvas?.getContext("2d");
	if (!size || !canvas || !context) {
		return null;
	}
	const pixel = map.getPixelFromCoordinate(representativeCoordinate(feature));
	const scale = canvas.width / size[0]!;
	const data = context.getImageData(
		Math.round(pixel[0]! * scale),
		Math.round(pixel[1]! * scale),
		1,
		1,
	).data;
	return [data[0]!, data[1]!, data[2]!, data[3]!] as [
		number,
		number,
		number,
		number,
	];
}

export default function MapView({
	features,
	styleFunction,
	revision,
	states,
	selectedId,
	onHover,
	onSelect,
}: MapViewProps) {
	const targetRef = useRef<HTMLDivElement>(null);
	const mapRef = useRef<PlaygroundMap | null>(null);
	const runnerRef = useRef<StyleRunner>({style: null, onError: () => {}});
	const revisionRef = useRef(revision);
	const lastError = useRef<string | null>(null);
	// Errors are kept per style revision, so a new revision hides older ones.
	const [runtimeError, setRuntimeError] = useState<{
		revision: number;
		message: string;
	} | null>(null);
	const shownError =
		runtimeError?.revision === revision ? runtimeError.message : null;
	const hover = useEffectEvent((id: string | null) => onHover(id));
	const selectFeature = useEffectEvent((id: string | null) => onSelect(id));

	useEffect(() => {
		const target = targetRef.current;
		if (!target) {
			return;
		}
		runnerRef.current.onError = (_feature, error) => {
			const errorRevision = revisionRef.current;
			const message = String(error);
			const key = `${errorRevision}:${message}`;
			if (lastError.current !== key) {
				lastError.current = key;
				queueMicrotask(() =>
					setRuntimeError({revision: errorRevision, message}),
				);
			}
		};
		const playground = createPlaygroundMap(
			target,
			features,
			runnerRef.current,
		);
		mapRef.current = playground;
		const {map} = playground;

		const featureAt = (pixel: number[]) =>
			map.forEachFeatureAtPixel(pixel, (feature) => feature, {
				hitTolerance: 4,
			});
		map.on("pointermove", (event) => {
			if (event.dragging) {
				return;
			}
			const feature = featureAt(event.pixel);
			const target = map.getTargetElement();
			if (target) {
				target.style.cursor = feature ? "pointer" : "";
			}
			hover((feature?.getId() as string | undefined) ?? null);
		});
		map.on("click", (event) => {
			selectFeature(
				(featureAt(event.pixel)?.getId() as string | undefined) ?? null,
			);
		});
		map.getViewport()?.addEventListener("pointerleave", () => hover(null));

		const resizeObserver = new ResizeObserver(() => playground.fit());
		resizeObserver.observe(target);

		const byId = (id: string) => features.find((f) => f.id === id)?.feature;
		window.__styleDebugger = {
			featureScreenPosition(id) {
				const feature = byId(id);
				if (!feature) {
					return null;
				}
				map.renderSync();
				const pixel = map.getPixelFromCoordinate(
					representativeCoordinate(feature),
				);
				const rect = map.getViewport()?.getBoundingClientRect();
				return rect
					? {x: rect.left + pixel[0]!, y: rect.top + pixel[1]!}
					: null;
			},
			featurePixel(id) {
				const feature = byId(id);
				return feature ? readPixel(map, feature) : null;
			},
		};

		return () => {
			resizeObserver.disconnect();
			map.setTarget(undefined);
			mapRef.current = null;
			delete window.__styleDebugger;
		};
	}, [features]);

	useEffect(() => {
		runnerRef.current.style = styleFunction;
		revisionRef.current = revision;
		mapRef.current?.layer.changed();
	}, [styleFunction, revision]);

	useEffect(() => {
		for (const {id, feature} of features) {
			feature.set("state", STATE_VALUES[states[id] ?? "normal"]);
		}
	}, [features, states]);

	return (
		<div className="map-wrap">
			<div
				ref={targetRef}
				className="map"
				data-testid="map"
				data-revision={revision}
				aria-label="Synthetic map with the playground features"
				role="application"
			/>
			{shownError && (
				<div className="banner banner-error map-banner" role="alert">
					The style function threw: <code>{shownError}</code>
				</div>
			)}
			<ul className="legend" aria-label="Features">
				{features.map(({id, label}) => (
					<li key={id}>
						<button
							type="button"
							className={`legend-item${selectedId === id ? " is-selected" : ""}`}
							data-testid={`legend-${id}`}
							onClick={() => onSelect(id)}
							onMouseEnter={() => onHover(id)}
							onMouseLeave={() => onHover(null)}
						>
							<span
								className={`legend-dot legend-${id}`}
								aria-hidden="true"
							/>
							{label}
							<span className="legend-state">
								{states[id] ?? "normal"}
							</span>
						</button>
					</li>
				))}
			</ul>
		</div>
	);
}
