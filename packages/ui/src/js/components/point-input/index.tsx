import {useCallback, useEffect, useId, useRef, useState} from "react";
import {useSelector, useStore} from "react-redux";

import type OlMap from "ol/Map";
import GeoJSON from "ol/format/GeoJSON";
import {
	equivalent,
	get as getProjection,
	getUserProjection,
	transform,
} from "ol/proj";
import type {ProjectionLike} from "ol/proj";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";

import {setData} from "@mapsight/core/lib/feature-sources/actions";
import type {
	FeatureSourceData,
	FeatureSourcesState,
} from "@mapsight/core/lib/feature-sources/types";
import type {MapController} from "@mapsight/core/lib/map/controller";
import type {EnhancedStore} from "@mapsight/core/types";

import {FEATURE_SOURCES, MAP} from "../../config/constants/controllers";
import {
	type MapTargetKeyboard,
	bindMapTargetKeyboard,
	whenViewSettled,
} from "../../helpers/map-target-keyboard";
import Button from "../button";
import Modal from "../modal";

export type PointInputControlsProps = {
	featureSourceId: string;
	mapControllerName?: string;
	featureSourcesControllerName?: string;
	/**
	 * Projection of the editor's GeoJSON source. Defaults to the projection of
	 * the VectorFeatureSource bound to `featureSourceId` in map state.
	 */
	featureProjection?: ProjectionLike;
	featureId?: string;
	/** Render only for point input, or disable when another editor mode is active. */
	enabled?: boolean;
	/**
	 * - `"always"` (default): the controls are always visible.
	 * - `"keyboard"`: hidden like a skip link until the map has keyboard focus
	 *   (`:focus-visible`, not a pointer click) or focus moves into the
	 *   controls. They stay in the tab order and the accessibility tree, so the
	 *   instructions still describe the map and the status is still announced.
	 *   Pointer users click the map instead.
	 */
	visibility?: "always" | "keyboard";
	/**
	 * Where sighted users find the instructions. They always remain the
	 * focused map's accessible description.
	 * - `"dialog"` (default): a help button opens them in a dialog.
	 * - `"inline"`: shown above the buttons, no help button.
	 * - `"none"`: not shown; the host explains the input elsewhere.
	 */
	help?: "dialog" | "inline" | "none";
	/**
	 * - `"card"` (default): instructions, buttons and status on a card.
	 * - `"compact"`: the buttons alone, for small maps where the card would
	 *   cover the crosshair. Instructions and status stay for assistive
	 *   technology.
	 */
	layout?: "card" | "compact";
};

const GEOGRAPHIC = "EPSG:4326";
const geoJson = new GeoJSON();

function centerIn(map: OlMap | null, projection: ProjectionLike) {
	const view = map?.getView();
	const center = view?.getCenter();
	if (!view || !center) return undefined;
	const point = transform(
		center,
		getUserProjection() ?? view.getProjection(),
		projection,
	);
	return point.length >= 2 && point.every(Number.isFinite)
		? point
		: undefined;
}

const latLon = (point: number[]) =>
	`${point[1]!.toFixed(5)}, ${point[0]!.toFixed(5)}`;

/** Lat/lon of the single stored point: a named `crs`, else the source projection. */
function storedLatLon(
	data: FeatureSourceData | null | undefined,
	projection: ProjectionLike,
) {
	const geometry =
		data?.features?.length === 1 ? data.features[0]?.geometry : undefined;
	if (geometry?.type !== "Point") return undefined;
	try {
		const dataProjection =
			data!.crs !== undefined ? geoJson.readProjection(data) : projection;
		return latLon(
			transform(geometry.coordinates, dataProjection, GEOGRAPHIC),
		);
	} catch {
		return undefined;
	}
}

type Described = {
	options?: {
		source?: {
			type?: string;
			options?: {featureSourceId?: string; projection?: ProjectionLike};
		};
	} | null;
} | null;

/** Projection of the VectorFeatureSource that map state binds to the source id. */
function sourceProjection(mapState: unknown, featureSourceId: string) {
	const {layers, interactions} = (mapState ?? {}) as {
		layers?: Record<string, Described>;
		interactions?: Record<string, Described>;
	};
	for (const entry of [
		...Object.values(layers ?? {}),
		...Object.values(interactions ?? {}),
	]) {
		const source = entry?.options?.source;
		if (
			source?.type === "VectorFeatureSource" &&
			source.options?.featureSourceId === featureSourceId
		)
			return source.options.projection;
	}
	return undefined;
}

/** Opt-in point editor controls. Pointer drawing can keep using the same source. */
export default function PointInputControls({
	featureSourceId,
	mapControllerName = MAP,
	featureSourcesControllerName = FEATURE_SOURCES,
	featureProjection,
	featureId = `${featureSourceId}-point`,
	enabled = true,
	visibility = "always",
	help = "dialog",
	layout = "card",
}: PointInputControlsProps) {
	const translate = useTranslate();
	const store = useStore() as EnhancedStore;
	const map = (
		store.getController(mapControllerName) as MapController
	).getMap();
	const usageId = useId();
	const [position, setPosition] = useState("");
	const [available, setAvailable] = useState(false);
	const [showHelp, setShowHelp] = useState(false);
	// The map shows its keyboard crosshair (keyboard focus, not a click).
	const [mapKeyboardFocus, setMapKeyboardFocus] = useState(false);
	// Keyboard focus in these controls keeps the crosshair the buttons refer to.
	const [controlsKeyboardFocus, setControlsKeyboardFocus] = useState(false);
	const controlsKeyboardFocusRef = useRef(false);
	const keyboardRef = useRef<MapTargetKeyboard | undefined>(undefined);
	const projection = useSelector(
		(state: Record<string, unknown>) =>
			featureProjection ??
			sourceProjection(state[mapControllerName], featureSourceId) ??
			GEOGRAPHIC,
	);
	const stored = useSelector((state: Record<string, unknown>) =>
		storedLatLon(
			(
				state[featureSourcesControllerName] as
					FeatureSourcesState | undefined
			)?.[featureSourceId]?.data,
			projection,
		),
	);
	const pending = useRef<(() => void) | undefined>(undefined);

	const commit = useCallback(() => {
		pending.current = undefined;
		const target = getProjection(projection);
		const coordinates = target && centerIn(map, target);
		if (!target || !coordinates) return;
		const previous = (
			store.getState()[featureSourcesControllerName] as
				FeatureSourcesState | undefined
		)?.[featureSourceId]?.data;
		// OL Draw.appendCoordinates supports lines/polygons only. Commit a Point
		// through the same Redux source used by the pointer editor instead.
		const data: FeatureSourceData = {
			...previous,
			type: "FeatureCollection",
			features: [
				{
					type: "Feature",
					id: featureId,
					geometry: {type: "Point", coordinates},
					properties: {},
				},
			],
		};
		// A named `crs` must describe the coordinates written here. Older core
		// readers also assume EPSG:4326 without one, so name other projections.
		if (
			previous?.crs !== undefined ||
			!equivalent(target, getProjection(GEOGRAPHIC)!)
		)
			data.crs = {type: "name", properties: {name: target.getCode()}};
		store.dispatch(
			setData(featureSourcesControllerName, featureSourceId, data),
		);
		const point = centerIn(map, GEOGRAPHIC);
		if (point) setPosition(latLon(point));
	}, [
		map,
		projection,
		featureSourcesControllerName,
		featureSourceId,
		featureId,
		store,
	]);

	// Commit where the crosshair comes to rest, not mid-animation.
	const confirm = useCallback(() => {
		if (!enabled || !map) return;
		pending.current?.();
		pending.current = whenViewSettled(map.getView(), commit);
	}, [enabled, map, commit]);

	useEffect(() => {
		if (!map || !enabled) return;
		// Announce on moveend only; the live region must not change per frame.
		const updatePosition = () => {
			const point = centerIn(map, GEOGRAPHIC);
			setAvailable(Boolean(point));
			setPosition(point ? latLon(point) : "");
		};
		const keyboard = bindMapTargetKeyboard(map, {
			crosshairClass: "ms3-map-target--point-input",
			pinCrosshair: () => controlsKeyboardFocusRef.current,
			onCrosshairChange: setMapKeyboardFocus,
			describedBy: usageId,
			onKey: ({key}) =>
				key === "Enter" || key === " " ? commit : undefined,
		});
		keyboardRef.current = keyboard;
		map.on("moveend", updatePosition);
		updatePosition();
		return () => {
			pending.current?.();
			pending.current = undefined;
			keyboardRef.current = undefined;
			keyboard.dispose();
			map.un("moveend", updatePosition);
		};
	}, [map, enabled, usageId, commit]);

	useEffect(() => {
		controlsKeyboardFocusRef.current = controlsKeyboardFocus;
		keyboardRef.current?.update();
	}, [controlsKeyboardFocus]);

	if (!enabled) return null;
	const confirmed = position !== "" && position === stored;
	const helpDialog = help === "dialog";
	const className = [
		"ms3-point-input-controls",
		visibility === "keyboard" && "ms3-point-input-controls--keyboard",
		visibility === "keyboard" &&
			mapKeyboardFocus &&
			"ms3-point-input-controls--revealed",
		layout === "compact" && "ms3-point-input-controls--compact",
	]
		.filter(Boolean)
		.join(" ");
	return (
		<>
			<div
				className={className}
				onFocus={(event) => {
					let visible = true;
					try {
						visible = event.target.matches(":focus-visible");
					} catch {
						// no :focus-visible support: treat focus as keyboard focus
					}
					setControlsKeyboardFocus(visible);
				}}
				onBlur={(event) => {
					if (!event.currentTarget.contains(event.relatedTarget))
						setControlsKeyboardFocus(false);
				}}
			>
				<p
					id={usageId}
					className={
						help === "inline" && layout !== "compact"
							? "ms3-point-input-controls__instructions"
							: "ms3-visuallyhidden"
					}
				>
					{translate("ui.point-input.instructions")}
				</p>
				<div className="ms3-point-input-controls__actions">
					<Button
						variant="primary"
						className="ms3-point-input-controls__confirm"
						disabled={!available}
						onClick={confirm}
					>
						{translate("ui.point-input.confirm")}
					</Button>
					{helpDialog ? (
						<Button
							variant="icon"
							className="ms3-point-input-controls__help"
							aria-label={translate("ui.point-input.help")}
							aria-haspopup="dialog"
							onClick={() => setShowHelp(true)}
						>
							<svg
								aria-hidden="true"
								focusable="false"
								width="16"
								height="16"
								viewBox="0 0 16 16"
							>
								<path
									d="M5.75 5.75a2.25 2.25 0 1 1 3.3 2c-.65.38-1.05.92-1.05 1.75v.5"
									fill="none"
									stroke="currentColor"
									strokeWidth="1.75"
									strokeLinecap="round"
									strokeLinejoin="round"
								/>
								<circle
									cx="8"
									cy="12.75"
									r="1"
									fill="currentColor"
								/>
							</svg>
						</Button>
					) : null}
				</div>
				<p role="status" className="ms3-point-input-controls__status">
					{position &&
						`${translate(confirmed ? "ui.point-input.confirmed" : "ui.point-input.position")} ${position}`}
				</p>
			</div>
			{helpDialog ? (
				<Modal
					isOpen={showHelp}
					contentLabel={translate("ui.point-input.help")}
					onRequestClose={() => setShowHelp(false)}
					headline={translate("ui.point-input.help")}
					closeLabel={translate("ui.point-input.close-help")}
				>
					<p>{translate("ui.point-input.instructions")}</p>
				</Modal>
			) : null}
		</>
	);
}
