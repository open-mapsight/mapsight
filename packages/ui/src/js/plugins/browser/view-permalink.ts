import type {ViewObjectEventTypes} from "ol/View";
import {getUserProjection, transform} from "ol/proj";
import type Projection from "ol/proj/Projection";

import lodashMerge from "lodash/merge";
import unset from "lodash/unset";
import proj4 from "proj4";

import {merge} from "@mapsight/core/lib/base/actions";
import {setLayerVisibility} from "@mapsight/core/lib/map/actions";
import type {MapController} from "@mapsight/core/lib/map/controller";
import type {LayerState} from "@mapsight/core/lib/map/types";
import type {EnhancedStore} from "@mapsight/core/types";

import {observeState} from "@mapsight/lib-redux/observe-state";

import {MAP} from "../../config/constants/controllers";
import pickPaths from "../../helpers/pick-paths";
import type {MapsightUiContext, PluginInstance} from "../../types";
import {
	isInAddressOnlyHistoryWrite,
	withAddressOnlyHistoryWrite,
} from "./feature-deep-link";
import {
	LIST_QUERY_PATHS,
	TAG_FILTER_PATHS,
	TIME_RANGE_PATHS,
} from "./filter-paths";
import {
	type AddressFilter,
	type FilterState,
	createListQueryFilter,
	createTagsFilter,
	createTimeRangeFilter,
} from "./view-permalink-filters";

const WGS84 = "EPSG:4326";
// The core view definition does not pass a projection to the constructor.
const DEFAULT_VIEW_PROJECTION = "EPSG:3857";

export const DEFAULT_VIEW_PARAMETER = "map";
export const DEFAULT_LAYERS_PARAMETER = "layers";

const MAX_ZOOM = 28;
const MAX_VALUE_LENGTH = 4096;
const NUMBER_PATTERN = /^-?\d+(?:\.\d+)?$/;

export type ParsedView = {
	zoom: number;
	lat: number;
	lon: number;
	/** Clockwise rotation in degrees, 0 when the address names none. */
	rotation: number;
};

/**
 * Read and write access to the part of the address that carries the state.
 * Strings include the leading `#` or `?`; an empty string means no parameters.
 */
export type AddressAdapter = {
	read(): string;
	/**
	 * Wrap a deferred history mutation in `commit` when it runs. If a router
	 * sends a `popstate` for it, it has to do so within `write` or `commit`.
	 * A later one counts as a step back or forward of the visitor.
	 */
	write(
		next: string,
		commit: (write: (latest: string) => void) => void,
	): void;
};

export type LayerTracking =
	string[] | ((layerId: string, layer: LayerState) => boolean);

export type Options = {
	/** Name of the map controller. @default "map" */
	mapControllerName?: string;
	/** Parameter for the view (`zoom/lat/lon[/rotation]`). `false` disables it. @default "map" */
	viewParameter?: string | false;
	/** Parameter for visible layer ids (comma separated). `false` disables it. @default "layers" */
	layersParameter?: string | false;
	/**
	 * Parameter for the tag filter (`group:tag,tag;group:tag`), for example
	 * `"tags"`. `false` disables it. @default false
	 */
	tagFilterParameter?: string | false;
	/**
	 * Parameter for the text in the search field of the list, for example
	 * `"q"`. Visitors can type personal data, which then ends up in the address
	 * and in shared links. `false` disables it. @default false
	 */
	listQueryParameter?: string | false;
	/**
	 * Parameter for the dates of the time filter (`from/to`), for example
	 * `"time"`. `false` disables it. @default false
	 */
	timeFilterParameter?: string | false;
	/** Where the parameters live. @default "hash" */
	location?: "hash" | "search";
	/**
	 * Layers whose visibility is part of the address: an id list or a
	 * predicate. Default: layers the user can toggle in a layer switcher.
	 */
	trackedLayers?: LayerTracking;
	/** Delay in ms before state changes are written. @default 250 */
	debounceMs?: number;
	/** Decimals for latitude and longitude. @default 5 */
	precision?: number;
	/**
	 * Replacement for `window.location` + `history.replaceState`, for hosts
	 * whose router owns the address.
	 */
	adapter?: AddressAdapter;
	/** Apply later `hashchange` / `popstate` address changes. @default true */
	followAddressChanges?: boolean;
};

export type ViewPermalinkPlugin = PluginInstance & {
	/**
	 * Remove listeners and subscriptions and cancel a pending write. The plugin
	 * lifecycle has no teardown phase, so hosts call this themselves.
	 */
	destroy(): void;
};

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

function stripTrailingZeros(fixed: string): string {
	const stripped = fixed.includes(".")
		? fixed.replace(/0+$/, "").replace(/\.$/, "")
		: fixed;
	return stripped === "-0" ? "0" : stripped;
}

function formatNumber(value: number, decimals: number): string {
	return stripTrailingZeros(value.toFixed(decimals));
}

function parseNumber(raw: string | undefined): number | null {
	if (raw === undefined || raw.length > 24 || !NUMBER_PATTERN.test(raw)) {
		return null;
	}
	const value = Number(raw);
	return Number.isFinite(value) ? value : null;
}

/** Longitude of a repeated world mapped into (-180, 180]. */
function normaliseLongitude(lon: number): number {
	const degrees = ((((lon + 180) % 360) + 360) % 360) - 180;
	return degrees === -180 ? 180 : degrees;
}

/**
 * `zoom/lat/lon[/rotation]` with WGS84 degrees; rotation only when non-zero.
 * Longitude and rotation are normalised. Returns `null` for a view the parser
 * would reject (non-finite numbers, zoom or latitude out of range), so that
 * everything produced here reads back.
 */
export function formatViewParameter(
	view: ParsedView,
	precision = 5,
): string | null {
	if (
		![view.zoom, view.lat, view.lon, view.rotation].every(Number.isFinite)
	) {
		return null;
	}
	const zoom = formatNumber(view.zoom, 2);
	const lat = formatNumber(view.lat, precision);
	if (
		Number(zoom) < 0 ||
		Number(zoom) > MAX_ZOOM ||
		Math.abs(Number(lat)) > 90
	) {
		return null;
	}
	const parts = [
		zoom,
		lat,
		formatNumber(normaliseLongitude(view.lon), precision),
	];
	// Normalise to (-180, 180] so equal orientations serialise equally.
	let degrees = ((((view.rotation + 180) % 360) + 360) % 360) - 180;
	if (degrees === -180) {
		degrees = 180;
	}
	const rotation = formatNumber(degrees, 1);
	if (rotation !== "0") {
		parts.push(rotation);
	}
	return parts.join("/");
}

/** Strict parser: malformed or out-of-range values yield `null`. */
export function parseViewParameter(
	value: string | null | undefined,
): ParsedView | null {
	if (!value || value.length > MAX_VALUE_LENGTH) {
		return null;
	}
	const parts = value.split("/");
	if (parts.length < 3 || parts.length > 4) {
		return null;
	}
	const zoom = parseNumber(parts[0]);
	const lat = parseNumber(parts[1]);
	const lon = parseNumber(parts[2]);
	const rotation = parts.length === 4 ? parseNumber(parts[3]) : 0;
	if (zoom === null || lat === null || lon === null || rotation === null) {
		return null;
	}
	if (
		zoom < 0 ||
		zoom > MAX_ZOOM ||
		Math.abs(lat) > 90 ||
		Math.abs(lon) > 180 ||
		Math.abs(rotation) > 360
	) {
		return null;
	}
	return {zoom, lat, lon, rotation};
}

/**
 * Percent-decodes a parameter value once, as a whole. `+` is a space, as in
 * the query serialisation (`URLSearchParams`) routers apply. `null` when the
 * value is malformed.
 */
export function decodeParameterValue(raw: string): string | null {
	try {
		return decodeURIComponent(raw.replace(/\+/g, " "));
	} catch {
		return null;
	}
}

/** Ids that cannot be told apart in a comma separated list are not representable. */
function isRepresentableLayerId(id: string): boolean {
	return id !== "" && !id.includes(",");
}

/**
 * Ids joined with commas, each percent-encoded. `null` when the list cannot be
 * represented: an id contains a comma or the text exceeds what the parser
 * accepts.
 */
export function formatLayersParameter(layerIds: string[]): string | null {
	if (!layerIds.every(isRepresentableLayerId)) {
		return null;
	}
	const text = layerIds.map((id) => encodeURIComponent(id)).join(",");
	return text.length > MAX_VALUE_LENGTH ? null : text;
}

/**
 * The value is percent-decoded once as a whole and then split on commas, so
 * `a,b` and `a%2Cb` mean the same. Returns the listed ids (empty list for an
 * empty value) or `null` if malformed.
 */
export function parseLayersParameter(
	value: string | null | undefined,
): string[] | null {
	if (value === null || value === undefined) {
		return null;
	}
	if (value.length > MAX_VALUE_LENGTH) {
		return null;
	}
	if (value === "") {
		return [];
	}
	const decoded = decodeParameterValue(value);
	if (decoded === null) {
		return null;
	}
	const ids: string[] = [];
	for (const id of decoded.split(",")) {
		if (id === "") {
			return null;
		}
		if (!ids.includes(id)) {
			ids.push(id);
		}
	}
	return ids;
}

/**
 * Percent-encodes a text as a whole but keeps the separators readable. Mail and
 * chat programs drop brackets and punctuation at the end of a link, so encode
 * these, too. `null` if the text is too long or no valid Unicode.
 */
export function encodeFilterText(text: string): string | null {
	const percentEncode = (character: string) =>
		`%${character.charCodeAt(0).toString(16).toUpperCase()}`;
	let encoded: string;
	try {
		encoded = encodeURIComponent(text);
	} catch {
		return null;
	}
	encoded = encoded
		.replace(/[!'()*]/g, percentEncode)
		.replace(/%(?:2C|2F|3A|3B)/g, (code) => decodeURIComponent(code))
		.replace(/[^A-Za-z0-9]$/, percentEncode);
	return encoded.length > MAX_VALUE_LENGTH ? null : encoded;
}

/**
 * An anchor such as `#content`, or the `#` of a link to the top. It carries no
 * parameters at all, unlike an address in which they are missing.
 */
function isPlainAnchor(hash: string): boolean {
	return hash !== "" && !hash.includes("=");
}

function addressBody(address: string): string {
	return address.replace(/^[#?]/, "");
}

function segmentName(segment: string): string {
	const key = segment.split("=", 1)[0] ?? "";
	try {
		return decodeURIComponent(key);
	} catch {
		return key;
	}
}

/** Raw value of the first parameter called `name`, `null` when absent. */
export function readAddressParameter(
	address: string,
	name: string,
): string | null {
	for (const segment of addressBody(address).split("&")) {
		if (segmentName(segment) === name) {
			const equals = segment.indexOf("=");
			return equals === -1 ? "" : segment.slice(equals + 1);
		}
	}
	return null;
}

/**
 * Replace, append (value) or remove (`null`) parameters. Other segments are
 * kept verbatim and in order.
 */
export function writeAddressParameters(
	address: string,
	updates: Record<string, string | null>,
	prefix: "#" | "?",
): string {
	const segments = addressBody(address)
		.split("&")
		.filter((segment) => segment !== "");
	for (const [name, value] of Object.entries(updates)) {
		const encodedName = encodeURIComponent(name);
		let handled = false;
		for (let i = 0; i < segments.length;) {
			if (segmentName(segments[i]!) !== name) {
				i++;
			} else if (value !== null && !handled) {
				segments[i] = `${encodedName}=${value}`;
				handled = true;
				i++;
			} else {
				segments.splice(i, 1);
			}
		}
		if (value !== null && !handled) {
			segments.push(`${encodedName}=${value}`);
		}
	}
	return segments.length ? `${prefix}${segments.join("&")}` : "";
}

function finiteCoordinate(
	coordinate: number[] | undefined,
): [number, number] | null {
	const [x, y] = coordinate ?? [];
	return typeof x === "number" &&
		typeof y === "number" &&
		Number.isFinite(x) &&
		Number.isFinite(y)
		? [x, y]
		: null;
}

/** WGS84 degrees to public view coordinates; `null` when not representable. */
export function lonLatToViewCoordinate(
	lon: number,
	lat: number,
	projection: string | Projection = DEFAULT_VIEW_PROJECTION,
): [number, number] | null {
	try {
		const coordinate = [lon, lat];
		return finiteCoordinate(
			typeof projection === "string"
				? proj4(WGS84, projection, coordinate)
				: transform(coordinate, WGS84, projection),
		);
	} catch {
		return null;
	}
}

/** Public view coordinates to WGS84 degrees; `null` when not representable. */
export function viewCoordinateToLonLat(
	coordinate: number[],
	projection: string | Projection = DEFAULT_VIEW_PROJECTION,
): {lon: number; lat: number} | null {
	try {
		const converted = finiteCoordinate(
			typeof projection === "string"
				? proj4(projection, WGS84, [coordinate[0]!, coordinate[1]!])
				: transform(coordinate, projection, WGS84),
		);
		return converted ? {lon: converted[0], lat: converted[1]} : null;
	} catch {
		return null;
	}
}

/** Layers a user can toggle in a layer switcher (not locked, not derived). */
export function isUserToggleableLayer(layer: LayerState): boolean {
	const meta = layer.metaData;
	return (
		!!(
			meta?.visibleInLayerSwitcher || meta?.visibleInExternalLayerSwitcher
		) &&
		!meta.lockedInLayerSwitcher &&
		!meta.visibleWhenLayerIds?.length
	);
}

export function trackedLayerIds(
	layers: Layers | undefined,
	tracking: LayerTracking | undefined,
): string[] {
	if (!layers) {
		return [];
	}
	const ids: string[] = [];
	for (const [id, layer] of Object.entries(layers)) {
		if (!layer || !isRepresentableLayerId(id)) {
			continue;
		}
		const tracked = Array.isArray(tracking)
			? tracking.includes(id)
			: (tracking?.(id, layer) ?? isUserToggleableLayer(layer));
		if (tracked) {
			ids.push(id);
		}
	}
	return ids;
}

function isLayerVisible(layer: LayerState | undefined): boolean {
	return !!layer && layer.options?.visible !== false;
}

/**
 * Visibility changes that make the tracked layers match `visibleIds`.
 * Unknown ids are ignored, untracked layers are never listed. Of several
 * listed base layers the first one wins and the others count as not listed.
 * Switching base layers must preserve a visible untracked base.
 * Hides come first so that showing a base layer cannot be undone by a later
 * hide.
 */
export function planLayerVisibility(
	layers: Layers | undefined,
	tracked: string[],
	visibleIds: string[],
): Array<{id: string; visible: boolean}> {
	const hide: Array<{id: string; visible: boolean}> = [];
	const show: Array<{id: string; visible: boolean}> = [];
	const isBaseLayer = (id: string) =>
		tracked.includes(id) && !!layers?.[id]?.metaData?.isBaseLayer;
	const firstBaseLayer = visibleIds.find(isBaseLayer);
	const hasVisibleUntrackedBase = Object.entries(layers ?? {}).some(
		([id, layer]) =>
			layer?.metaData?.isBaseLayer &&
			isLayerVisible(layer) &&
			!tracked.includes(id),
	);
	for (const id of tracked) {
		const desired =
			visibleIds.includes(id) &&
			(!isBaseLayer(id) || id === firstBaseLayer);
		const current = isLayerVisible(layers?.[id]);
		if (desired && !current && isBaseLayer(id) && hasVisibleUntrackedBase) {
			continue;
		}
		if (desired !== current) {
			(desired ? show : hide).push({id, visible: desired});
		}
	}
	return [...hide, ...show];
}

export function visibleTrackedLayerIds(
	layers: Layers | undefined,
	tracked: string[],
): string[] {
	return tracked.filter((id) => isLayerVisible(layers?.[id]));
}

function sameSet(a: string[], b: string[]): boolean {
	return a.length === b.length && a.every((id) => b.includes(id));
}

// ---------------------------------------------------------------------------
// Plugin
// ---------------------------------------------------------------------------

type ViewSnapshot = ParsedView;
type Layers = Record<string, LayerState | undefined>;
type MapSlice = {layers?: Layers};
type AnyState = Record<string, unknown>;

const FILTER_PARTS = ["tags", "query", "time"] as const;
const PARTS = ["view", "layers", ...FILTER_PARTS] as const;
type FilterPart = (typeof FILTER_PARTS)[number];
type Part = (typeof PARTS)[number];
/**
 * Parameter values, `null` for a missing one. The state can also have a value
 * that no address can represent (`undefined`).
 */
type Values = Record<Part, string | null | undefined>;

const NO_VALUES: Values = {
	view: null,
	layers: null,
	tags: null,
	query: null,
	time: null,
};

/**
 * The filter to start with. What the browser has stored beats the state, also
 * on a hydrated page, where it would only arrive after the first render and
 * then replace the filter of a link. So take it over from there.
 */
function takeStartState(
	{store, restoredStates = []}: MapsightUiContext,
	paths: string[][],
): FilterState {
	const start = lodashMerge(
		{},
		pickPaths(store?.getState(), paths),
		...restoredStates.map((restored) => pickPaths(restored, paths)),
	);
	for (const restored of restoredStates) {
		for (const path of paths) {
			unset(restored, path);
		}
	}
	return start;
}

function createWindowAdapter(location: "hash" | "search"): AddressAdapter {
	return {
		read() {
			const {hash, search, href} = window.location;
			if (location === "search") {
				return search;
			}
			// `hash` is also empty for the `#` of a link to the top.
			return hash || (href.endsWith("#") ? "#" : "");
		},
		write(next) {
			const {pathname, search, hash} = window.location;
			const url =
				location === "hash"
					? `${pathname}${search}${next}`
					: `${pathname}${next}${hash}`;
			window.history.replaceState(window.history.state, "", url);
		},
	};
}

function getOlMap(store: EnhancedStore, mapControllerName: string) {
	const controller = store.getController(mapControllerName) as
		MapController | undefined;
	return controller?.getMap();
}

function getOlView(store: EnhancedStore, mapControllerName: string) {
	return getOlMap(store, mapControllerName)?.getView();
}

function snapshotView(
	store: EnhancedStore,
	mapControllerName: string,
): ViewSnapshot | null {
	const view = getOlView(store, mapControllerName);
	const center = view?.getCenter();
	const zoom = view?.getZoom();
	if (!view || !center || zoom === undefined) {
		return null;
	}
	const lonLat = viewCoordinateToLonLat(
		center,
		getUserProjection() ?? view.getProjection().getCode(),
	);
	if (!lonLat) {
		return null;
	}
	return {
		zoom,
		...lonLat,
		rotation: ((view.getRotation() ?? 0) * 180) / Math.PI,
	};
}

/** A view from the address, in public view coordinates and radians. */
type LinkedView = {center: [number, number]; zoom: number; rotation: number};

/** `null` when the place cannot be represented or the zoom is out of limits. */
function resolveLinkedView(
	parsed: ParsedView,
	projection: string | Projection,
	minZoom?: number,
	maxZoom?: number,
): LinkedView | null {
	const center = lonLatToViewCoordinate(parsed.lon, parsed.lat, projection);
	if (
		!center ||
		(minZoom !== undefined && parsed.zoom < minZoom) ||
		(maxZoom !== undefined && parsed.zoom > maxZoom)
	) {
		return null;
	}
	return {
		center,
		zoom: parsed.zoom,
		rotation: (parsed.rotation * Math.PI) / 180,
	};
}

/**
 * Keeps the map view, the visibility of layers and, if enabled, the filters in
 * the page address so a copied link reopens the same view. Opt-in: not part of
 * the default plugins.
 *
 * @param options options
 * @returns plugin instance
 */
export default function createPlugin(
	options: Options = {},
): ViewPermalinkPlugin {
	const {
		mapControllerName = MAP,
		viewParameter = DEFAULT_VIEW_PARAMETER,
		layersParameter = DEFAULT_LAYERS_PARAMETER,
		tagFilterParameter = false,
		listQueryParameter = false,
		timeFilterParameter = false,
		location = "hash",
		trackedLayers,
		debounceMs = 250,
		followAddressChanges = true,
	} = options;
	const precision =
		Number.isInteger(options.precision) &&
		options.precision! >= 0 &&
		options.precision! <= 10
			? options.precision!
			: 5;
	const prefix = location === "hash" ? "#" : "?";
	const parameterNames: Record<Part, string | false> = {
		view: viewParameter,
		layers: layersParameter,
		tags: tagFilterParameter,
		query: listQueryParameter,
		time: timeFilterParameter,
	};

	const noop: ViewPermalinkPlugin = {destroy() {}};
	if (typeof window === "undefined") {
		return noop;
	}
	const adapter = options.adapter ?? createWindowAdapter(location);

	let destroyed = false;
	let writingAddress = false;
	let addressRevision = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const cleanups: Array<() => void> = [];
	// Set in `afterInit` when the address names a usable view; applied in
	// `afterCreate`, once the hydration snapshot has been captured.
	let linkedView: LinkedView | null = null;

	// Parameter values last read from or written to the address (percent-decoded,
	// so a router's re-spelling is no change), so that our own writes and
	// unrelated address changes are never applied again.
	let seen = NO_VALUES;
	// Serialisations last observed in the state (change detection for writes).
	let last = NO_VALUES;
	const filters: Partial<Record<FilterPart, AddressFilter>> = {};
	// Texts of the filters before the address was applied. A missing parameter
	// stands for them.
	const start: Partial<Record<FilterPart, string | null>> = {};
	// The same without what this browser has stored: what everyone else gets.
	const defaults: typeof start = {};
	// The last address that got the stored filters added.
	let completedAddress: string | undefined;
	// Keep the last settled state while the adapter has a write in flight, so a
	// later change to one parameter does not forget the other unwritten changes.
	let pending: {baseline: typeof last; retry: boolean} | undefined;

	const readParameter = (name: string | false, address: string) =>
		name === false ? null : readAddressParameter(address, name);
	const decoded = (raw: string | null) =>
		raw === null ? null : (decodeParameterValue(raw) ?? raw);
	const isAnchor = (address: string) =>
		location === "hash" && isPlainAnchor(address);
	const readValues = (address: string): Values => {
		const read = (part: Part) =>
			decoded(readParameter(parameterNames[part], address));
		const readFilter = (part: FilterPart) =>
			isAnchor(address) ? null : read(part);
		return {
			view: read("view"),
			layers: read("layers"),
			tags: readFilter("tags"),
			query: readFilter("query"),
			time: readFilter("time"),
		};
	};

	function cancelPendingWrite() {
		if (timer !== undefined) {
			clearTimeout(timer);
			timer = undefined;
		}
	}

	function applyLayers(store: EnhancedStore, ids: string[]) {
		const mapState = store.getState()[mapControllerName] as
			MapSlice | undefined;
		const layers = mapState?.layers;
		const tracked = trackedLayerIds(layers, trackedLayers);
		for (const {id, visible} of planLayerVisibility(layers, tracked, ids)) {
			store.dispatch(
				setLayerVisibility(mapControllerName, id, visible) as never,
			);
		}
	}

	/**
	 * Without a valid value in the address, the start state applies. An address
	 * without any parameters says nothing about the filters. Returns the filters
	 * that are back in the start state.
	 */
	function applyFilters(address: string, parts: FilterPart[]): FilterPart[] {
		if (isAnchor(address)) {
			return [];
		}
		return parts.filter((part) => {
			const raw = readParameter(parameterNames[part], address);
			const text =
				raw === null || raw.length > MAX_VALUE_LENGTH
					? null
					: decodeParameterValue(raw);
			if (text !== null && filters[part]?.apply(text)) {
				return false;
			}
			filters[part]?.reset();
			return true;
		});
	}

	/**
	 * The state matches the address now, so nothing has to be written. Only a
	 * filter that this browser has stored is missing there. Do not wait for a
	 * change to add it, since the address can be shared before. If the same
	 * address comes again, a router may have removed the filter, so leave it.
	 */
	function settleState(
		store: EnhancedStore,
		address: string,
		resetParts: FilterPart[],
	) {
		cancelPendingWrite();
		last = serialise(store);
		const missing = resetParts.filter((part) => last[part] != null);
		if (missing.length > 0 && address !== completedAddress) {
			completedAddress = address;
			last = {
				...last,
				...Object.fromEntries(missing.map((part) => [part, null])),
			};
			schedule(store);
		}
	}

	/** Without animation, and effective immediately: no render is needed. */
	function applyView(store: EnhancedStore, view: LinkedView) {
		// The state first, so that it is consistent right away ...
		store.dispatch(
			merge([mapControllerName, "view"], {
				zoom: view.zoom,
				center: view.center,
				rotation: view.rotation,
			}) as never,
		);
		// ... then the live view, which the state alone would leave untouched
		// when it already holds these values but the view has moved on.
		const olView = getOlView(store, mapControllerName);
		if (!olView) {
			return;
		}
		if (olView.getZoom() !== view.zoom) {
			olView.setZoom(view.zoom);
		}
		const center = olView.getCenter();
		if (
			!center ||
			center[0] !== view.center[0] ||
			center[1] !== view.center[1]
		) {
			olView.setCenter(view.center);
		}
		if (olView.getRotation() !== view.rotation) {
			olView.setRotation(view.rotation);
		}
	}

	function applyAddress(store: EnhancedStore, traversed: boolean) {
		if (destroyed || writingAddress) {
			return;
		}
		const address = adapter.read();
		const rawView = readParameter(viewParameter, address);
		const rawLayers = readParameter(layersParameter, address);
		const values = readValues(address);
		const {view, layers} = values;
		let applied = false;
		if (traversed || PARTS.some((part) => values[part] !== seen[part])) {
			addressRevision++;
			pending = undefined;
		}
		if (view != null && (traversed || view !== seen.view)) {
			const parsed = parseViewParameter(decodeParameterValue(rawView!));
			const olView = getOlView(store, mapControllerName);
			const snapshot =
				traversed && view === seen.view
					? snapshotView(store, mapControllerName)
					: null;
			const alreadyShown =
				parsed &&
				snapshot &&
				formatViewParameter(snapshot, precision) ===
					formatViewParameter(parsed, precision);
			const linked =
				parsed && olView && !alreadyShown
					? resolveLinkedView(
							parsed,
							getUserProjection() ??
								olView.getProjection().getCode(),
							olView.getMinZoom(),
							olView.getMaxZoom(),
						)
					: null;
			if (linked) {
				applyView(store, linked);
				applied = true;
			}
		}
		if (layers != null && (traversed || layers !== seen.layers)) {
			const ids = parseLayersParameter(rawLayers);
			if (ids) {
				applyLayers(store, ids);
				applied = true;
			}
		}
		const changed = FILTER_PARTS.filter(
			(part) => traversed || values[part] !== seen[part],
		);
		const resetParts = applyFilters(address, changed);
		seen = values;
		if (
			traversed ||
			applied ||
			(changed.length > 0 && !isAnchor(address))
		) {
			// A write scheduled for the previous state must not replace the address
			// that was just followed.
			settleState(store, address, resetParts);
		}
	}

	function serialise(store: EnhancedStore): Values {
		let view: string | null | undefined;
		if (viewParameter !== false) {
			const snapshot = snapshotView(store, mapControllerName);
			view = snapshot && formatViewParameter(snapshot, precision);
		}
		let layers: string | null | undefined;
		if (layersParameter !== false) {
			const mapState = store.getState()[mapControllerName] as
				MapSlice | undefined;
			layers = formatLayersParameter(
				visibleTrackedLayerIds(
					mapState?.layers,
					trackedLayerIds(mapState?.layers, trackedLayers),
				),
			);
		}
		const readFilter = (part: FilterPart) =>
			filters[part] &&
			filterValue(part, filters[part].read(store.getState()));
		return {
			view: view ?? undefined,
			layers: layers ?? undefined,
			tags: readFilter("tags"),
			query: readFilter("query"),
			time: readFilter("time"),
		};
	}

	/**
	 * A filter is left out if everyone who opens the address gets it anyway. One
	 * that this browser has stored is written, so that a shared link has it.
	 */
	function filterValue(part: FilterPart, text: string | null) {
		if (text === start[part] && text === defaults[part]) {
			return null;
		}
		return text === null
			? undefined
			: (encodeFilterText(text) ?? undefined);
	}

	function flush(store: EnhancedStore) {
		timer = undefined;
		if (destroyed) {
			return;
		}
		const next = serialise(store);
		if (
			PARTS.every((part) => next[part] === last[part]) &&
			!pending?.retry
		) {
			return;
		}
		const baseline = pending?.baseline ?? last;
		last = next;
		// Invalidate an older deferred write even if the address already agrees.
		const revision = ++addressRevision;
		pending = undefined;

		const nextIds = parseLayersParameter(next.layers);
		const matches = (part: Part, address: string) => {
			if (part === "layers") {
				const ids = parseLayersParameter(
					readParameter(layersParameter, address),
				);
				return !!ids && !!nextIds && sameSet(ids, nextIds);
			}
			return readValues(address)[part] === decoded(next[part] ?? null);
		};
		const address = adapter.read();
		const stale = PARTS.filter(
			(part) =>
				next[part] !== undefined &&
				next[part] !== baseline[part] &&
				!matches(part, address),
		);
		if (!stale.length) {
			return;
		}
		pending = {baseline, retry: false};
		// One link carries the whole state. Leave an unrepresentable parameter alone.
		const updates: Record<string, string | null> = {};
		for (const part of PARTS) {
			const name = parameterNames[part];
			const value = next[part];
			if (name !== false && value !== undefined) {
				updates[name] = value;
			}
		}
		const runWrite = (write: () => void) => {
			const previous = writingAddress;
			writingAddress = true;
			try {
				withAddressOnlyHistoryWrite(write);
				const current = adapter.read();
				seen = readValues(current);
				if (stale.every((part) => matches(part, current))) {
					pending = undefined;
				}
			} finally {
				writingAddress = previous;
			}
		};
		const commit = (write: (latest: string) => void) => {
			if (destroyed || revision !== addressRevision) {
				return;
			}
			const current = serialise(store);
			if (PARTS.some((part) => current[part] !== next[part])) {
				addressRevision++;
				pending = {baseline, retry: true};
				schedule(store);
				return;
			}
			runWrite(() =>
				write(writeAddressParameters(adapter.read(), updates, prefix)),
			);
		};
		runWrite(() =>
			adapter.write(
				writeAddressParameters(address, updates, prefix),
				commit,
			),
		);
	}

	function schedule(store: EnhancedStore) {
		if (destroyed) {
			return;
		}
		cancelPendingWrite();
		timer = setTimeout(() => flush(store), debounceMs);
	}

	return {
		afterInit(context: MapsightUiContext) {
			if (viewParameter === false) {
				return;
			}
			const rawView = readParameter(viewParameter, adapter.read());
			const parsed =
				rawView === null
					? null
					: parseViewParameter(decodeParameterValue(rawView));
			if (!parsed) {
				return;
			}
			// Read-only: the initial state, and with it the hydration snapshot
			// taken from it, stays as configured. The view is applied in
			// `afterCreate`.
			const mapState = context.initialState?.[
				mapControllerName as never
			] as {view?: Record<string, unknown>} | undefined;
			const configured = mapState?.view ?? {};
			linkedView = resolveLinkedView(
				parsed,
				getUserProjection() ?? DEFAULT_VIEW_PROJECTION,
				typeof configured.minZoom === "number"
					? configured.minZoom
					: undefined,
				typeof configured.maxZoom === "number"
					? configured.maxZoom
					: undefined,
			);
			if (linkedView) {
				context.initialViewFromAddress = true;
			}
		},

		afterCreate(context: MapsightUiContext) {
			const {store} = context;
			if (!store || destroyed) {
				return;
			}
			const address = adapter.read();
			seen = readValues(address);

			const isRestoring = context.restoredStates !== undefined;
			const defaultState =
				context.filtersBeforeRestore ?? store.getState();
			const addFilter = (
				part: FilterPart,
				paths: string[][],
				createFilter: (startState: FilterState) => AddressFilter,
			) => {
				const startState = takeStartState(context, paths);
				const filter = createFilter(startState);
				filters[part] = filter;
				start[part] = filter.read(startState);
				defaults[part] = filter.read(defaultState);
				if (isRestoring) {
					filter.reset();
				}
			};
			if (tagFilterParameter !== false) {
				addFilter("tags", TAG_FILTER_PATHS, (startState) =>
					createTagsFilter(store, startState, (previousText) => {
						// The link stays as it is until the visitor changes something.
						if (filterValue("tags", previousText) === last.tags) {
							last = {...last, tags: serialise(store).tags};
						}
					}),
				);
			}
			if (listQueryParameter !== false) {
				addFilter("query", LIST_QUERY_PATHS, (startState) =>
					createListQueryFilter(store, startState),
				);
			}
			if (timeFilterParameter !== false) {
				addFilter("time", TIME_RANGE_PATHS, (startState) =>
					createTimeRangeFilter(store, startState),
				);
			}
			const isMissing = (part: FilterPart) => seen[part] === null;
			const resetParts = [
				...(isAnchor(address) ? [] : FILTER_PARTS.filter(isMissing)),
				...applyFilters(
					address,
					FILTER_PARTS.filter((part) => !isMissing(part)),
				),
			];

			if (layersParameter !== false && seen.layers !== null) {
				const ids = parseLayersParameter(
					readParameter(layersParameter, address),
				);
				if (ids) {
					applyLayers(store, ids);
				}
			}
			if (linkedView) {
				applyView(store, linkedView);
				linkedView = null;
			}

			settleState(store, address, resetParts);

			const map =
				viewParameter === false
					? null
					: getOlMap(store, mapControllerName);
			if (map) {
				const viewEvents: ViewObjectEventTypes[] = [
					"change:center",
					"change:resolution",
					"change:rotation",
				];
				const onViewChange = () => schedule(store);
				let view = map.getView();
				view?.on(viewEvents, onViewChange);
				const onViewReplaced = () => {
					view?.un(viewEvents, onViewChange);
					view = map.getView();
					view?.on(viewEvents, onViewChange);
					onViewChange();
				};
				map.on("change:view", onViewReplaced);
				cleanups.push(() => {
					map.un("change:view", onViewReplaced);
					view?.un(viewEvents, onViewChange);
				});
			}
			if (layersParameter !== false) {
				let layersRef: unknown;
				let visibleKey: string | null = "";
				cleanups.push(
					observeState(
						store,
						(state) => {
							const layers = (
								(state as AnyState)[mapControllerName] as
									MapSlice | undefined
							)?.layers;
							if (layers !== layersRef) {
								layersRef = layers;
								visibleKey = formatLayersParameter(
									visibleTrackedLayerIds(
										layers,
										trackedLayerIds(layers, trackedLayers),
									),
								);
							}
							return visibleKey;
						},
						() => schedule(store),
					),
				);
			}

			for (const filter of Object.values(filters)) {
				cleanups.push(
					observeState(
						store,
						(state) => filter.read(state),
						() => schedule(store),
					),
				);
				if (filter.destroy) {
					cleanups.push(filter.destroy);
				}
			}

			if (followAddressChanges) {
				const onAddressChange = (event: Event) =>
					// A router can report a write of another embed as a navigation.
					applyAddress(
						store,
						event.type === "popstate" &&
							!isInAddressOnlyHistoryWrite(),
					);
				window.addEventListener("hashchange", onAddressChange);
				window.addEventListener("popstate", onAddressChange);
				cleanups.push(() => {
					window.removeEventListener("hashchange", onAddressChange);
					window.removeEventListener("popstate", onAddressChange);
				});
			}
		},

		destroy() {
			destroyed = true;
			cancelPendingWrite();
			for (const cleanup of cleanups.splice(0)) {
				cleanup();
			}
		},
	};
}
