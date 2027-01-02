import {
	type Key,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import {useDispatch, useStore} from "react-redux";

import type OlMap from "ol/Map";
import type {Coordinate} from "ol/coordinate";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";

import type {EnhancedStore} from "@mapsight/core/types";

import {MAP} from "../../config/constants/controllers";
import {announceStatus} from "../../helpers/announce-status";
import {makeReplaceableComponent} from "../../helpers/components";
import {createLazyModule} from "../../helpers/lazy-module";
import {MODIFIER_KEYS} from "../../helpers/modifier-keys";
import {fetchNearestAddress} from "../../helpers/nearest-address";
import useLazyModule from "../../hooks/useLazyModule";
import {
	DEFAULT_MARKED_POINT_PLUGIN,
	createMarkedPointFeature,
	eventPointIsOverMap,
	eventTargetIsInMap,
	eventTargetIsInMapMenu,
	eventTargetIsInteractiveOverlay,
	formatCoordinateSpellings,
	isMapContextMenuKeyboardEvent,
	lonLatFromMapCoordinate,
	setMarkedPoint,
	shouldOpenMapContextMenu,
} from "../../plugins/browser/marked-point";
import {resolvePlaceActions} from "../place-actions/resolve-place-actions";
import type {
	PlaceActionsConfig,
	ResolvedNavTarget,
} from "../place-actions/types";

const LONG_PRESS_MS = 500;
/** Pressed alone, they do not mean that the visitor went on. */

/** The menu is big and most visitors never open it. */
const mapPointMenu = createLazyModule(
	"context menu of the map",
	() => import("./map-point-menu"),
);

/**
 * Without the code of the menu, the browser's own menu is better than nothing.
 * It may be there for the next request.
 */
function leaveToBrowser(): boolean {
	if (!mapPointMenu.hasFailed()) {
		return false;
	}
	void mapPointMenu.load();
	return true;
}

type MapPoint = {
	x: number;
	y: number;
	lon: number;
	lat: number;
	showCrosshair: boolean;
};

export type MapPointContextMenuProps = {
	pluginName?: string;
	mapControllerName?: string;
	featureSourcesControllerName?: string;
	featureSelectionsControllerName?: string;
	navigation?: PlaceActionsConfig["navigation"];
	/** Same-origin geo-search `nearest.php`. When set, the pin drops first, then the label updates. */
	nearestUrl?: string;
};

function getOlMap(
	store: EnhancedStore,
	mapControllerName: string,
): OlMap | null {
	const controller = store.getController(mapControllerName) as
		{getMap?: () => OlMap | null} | undefined;
	return controller?.getMap?.() ?? null;
}

function lonLatFromEvent(
	map: OlMap,
	event: MouseEvent | PointerEvent,
): {lon: number; lat: number} | null {
	const coordinate = map.getEventCoordinate(event) as Coordinate | undefined;
	if (!coordinate) {
		return null;
	}
	return lonLatFromMapCoordinate(coordinate);
}

function clientPointFromCoordinate(
	map: OlMap,
	coordinate: Coordinate,
): {x: number; y: number} | null {
	const pixel = map.getPixelFromCoordinate(coordinate);
	const target = map.getTargetElement();
	const x = pixel?.[0];
	const y = pixel?.[1];
	if (x == null || y == null || !target) {
		return null;
	}
	const rect = target.getBoundingClientRect();
	return {x: rect.left + x, y: rect.top + y};
}

function navTargetsForPoint(
	lon: number,
	lat: number,
	navigation: PlaceActionsConfig["navigation"] | undefined,
	translate: (key: string) => string,
): ResolvedNavTarget[] {
	const actions = resolvePlaceActions(
		createMarkedPointFeature(lon, lat),
		{
			permalink: () => null,
			showOnMap: false,
			copyCoords: false,
			navigation: {
				...navigation,
				fromGeometry: true,
			},
		},
		translate,
	);
	const navigate = actions.find((action) => action.kind === "navigate");
	return navigate?.targets ?? [];
}

export function originNavHref(
	targetId: string,
	lon: number,
	lat: number,
): string | null {
	if (targetId === "google") {
		return `https://www.google.com/maps/dir/?api=1&origin=${lat},${lon}`;
	}
	if (targetId === "apple") {
		return `https://maps.apple.com/?saddr=${lat},${lon}`;
	}
	return null;
}

function fromHereTargets(
	lon: number,
	lat: number,
	targets: ResolvedNavTarget[],
): ResolvedNavTarget[] {
	const next: ResolvedNavTarget[] = [];
	for (const target of targets) {
		const href = target.originHref ?? originNavHref(target.id, lon, lat);
		if (!href) {
			continue;
		}
		next.push({...target, href});
	}
	return next;
}

async function copyCoordinates(
	lat: number,
	lon: number,
	translate: (key: string) => string,
): Promise<void> {
	try {
		await window.navigator.clipboard.writeText(
			formatCoordinateSpellings(lat, lon).text,
		);
		announceStatus(translate("ui.map-point.copied"));
	} catch {
		// HTTP, missing clipboard, or permission denial — keep the pin.
	}
}

function MapPointContextMenu({
	pluginName = DEFAULT_MARKED_POINT_PLUGIN,
	mapControllerName = MAP,
	featureSourcesControllerName,
	featureSelectionsControllerName,
	navigation,
	nearestUrl,
}: MapPointContextMenuProps) {
	const translate = useTranslate();
	const store = useStore() as EnhancedStore;
	const dispatch = useDispatch();
	const [open, setOpen] = useState(false);
	const [point, setPoint] = useState<MapPoint | null>(null);
	const [menuKey, setMenuKey] = useState(0);
	const pointerDownRef = useRef<{x: number; y: number} | null>(null);
	const lastPointerButtonRef = useRef(0);
	const lastPointerClientRef = useRef<{x: number; y: number} | null>(null);
	const relocatingRef = useRef(false);
	const lastPointerRef = useRef<MapPoint | null>(null);
	const longPressTimerRef = useRef<number | null>(null);
	const geocodeAbortRef = useRef<AbortController | null>(null);
	const dropGenerationRef = useRef(0);
	const openerRef = useRef<Element | null>(null);

	const closeMenu = useCallback(() => {
		lastPointerRef.current = null;
		setOpen(false);
		setPoint(null);
	}, []);

	const MapPointMenu = useLazyModule(
		mapPointMenu,
		point !== null,
		closeMenu,
	)?.default;
	const isWaiting = point !== null && !MapPointMenu;

	const dropPin = useCallback(
		(next: MapPoint) => {
			dispatch(
				setMarkedPoint({
					pluginName,
					mapControllerName,
					featureSourcesControllerName,
					featureSelectionsControllerName,
					lon: next.lon,
					lat: next.lat,
				}) as never,
			);
			announceStatus(translate("ui.map-point.marked"));

			geocodeAbortRef.current?.abort();
			if (!nearestUrl) {
				return;
			}
			const generation = ++dropGenerationRef.current;
			const abort = new AbortController();
			geocodeAbortRef.current = abort;
			void fetchNearestAddress(
				nearestUrl,
				next.lat,
				next.lon,
				abort.signal,
			)
				.then((address) => {
					if (!address || generation !== dropGenerationRef.current) {
						return;
					}
					dispatch(
						setMarkedPoint({
							pluginName,
							mapControllerName,
							featureSourcesControllerName,
							featureSelectionsControllerName,
							lon: next.lon,
							lat: next.lat,
							featureName: address.name,
							listInformation: address.listInformation,
						}) as never,
					);
					announceStatus(
						translate("ui.map-point.geocoded").replace(
							"{name}",
							address.name,
						),
					);
				})
				.catch(() => {
					// Keep the immediate pin; nearest is optional.
				});
		},
		[
			dispatch,
			featureSelectionsControllerName,
			featureSourcesControllerName,
			mapControllerName,
			nearestUrl,
			pluginName,
			translate,
		],
	);

	const openAt = useCallback(
		(next: MapPoint) => {
			lastPointerRef.current = next;
			relocatingRef.current = true;
			openerRef.current ??= document.activeElement;
			setMenuKey((key) => key + 1);
			setPoint(next);
			setOpen(true);
			dropPin(next);
		},
		[dropPin],
	);

	const clearLongPress = useCallback(() => {
		if (longPressTimerRef.current != null) {
			window.clearTimeout(longPressTimerRef.current);
			longPressTimerRef.current = null;
		}
	}, []);

	useEffect(() => {
		const rememberPointer = (event: PointerEvent) => {
			const map = getOlMap(store, mapControllerName);
			if (
				!map ||
				!eventTargetIsInMap(
					event.target,
					map.getTargetElement() ?? null,
				)
			) {
				return;
			}
			const lonLat = lonLatFromEvent(map, event);
			if (!lonLat) {
				return;
			}
			lastPointerRef.current = {
				x: event.clientX,
				y: event.clientY,
				lon: lonLat.lon,
				lat: lonLat.lat,
				showCrosshair: false,
			};
		};

		const onPointerDown = (event: PointerEvent) => {
			lastPointerButtonRef.current = event.button;
			lastPointerClientRef.current = {
				x: event.clientX,
				y: event.clientY,
			};
			const map = getOlMap(store, mapControllerName);
			if (
				!map ||
				!eventTargetIsInMap(
					event.target,
					map.getTargetElement() ?? null,
				)
			) {
				pointerDownRef.current = null;
				return;
			}
			pointerDownRef.current = {x: event.clientX, y: event.clientY};
			rememberPointer(event);
			clearLongPress();
			if (event.pointerType !== "touch" && event.pointerType !== "pen") {
				return;
			}
			const start = {x: event.clientX, y: event.clientY};
			longPressTimerRef.current = window.setTimeout(() => {
				const current = lastPointerRef.current;
				if (
					!current ||
					!shouldOpenMapContextMenu(start, {
						x: current.x,
						y: current.y,
					}) ||
					leaveToBrowser()
				) {
					return;
				}
				openAt({...current, showCrosshair: false});
			}, LONG_PRESS_MS);
		};

		const onPointerMove = (event: PointerEvent) => {
			rememberPointer(event);
			if (
				pointerDownRef.current &&
				!shouldOpenMapContextMenu(pointerDownRef.current, {
					x: event.clientX,
					y: event.clientY,
				})
			) {
				clearLongPress();
			}
		};

		const onContextMenu = (event: MouseEvent) => {
			const map = getOlMap(store, mapControllerName);
			const mapTarget = map?.getTargetElement() ?? null;
			if (!map || !mapTarget) {
				return;
			}
			if (eventTargetIsInMapMenu(event.target)) {
				return;
			}
			const overMap =
				eventTargetIsInMap(event.target, mapTarget) ||
				(eventPointIsOverMap(
					{x: event.clientX, y: event.clientY},
					mapTarget,
				) &&
					!eventTargetIsInteractiveOverlay(event.target));
			if (!overMap) {
				return;
			}
			if (
				eventTargetIsInMap(event.target, mapTarget) &&
				!shouldOpenMapContextMenu(pointerDownRef.current, {
					x: event.clientX,
					y: event.clientY,
				})
			) {
				return;
			}
			const lonLat = lonLatFromEvent(map, event);
			if (!lonLat || leaveToBrowser()) {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
			clearLongPress();
			openAt({
				x: event.clientX,
				y: event.clientY,
				lon: lonLat.lon,
				lat: lonLat.lat,
				showCrosshair: false,
			});
		};

		const onKeyDown = (event: KeyboardEvent) => {
			if (!isMapContextMenuKeyboardEvent(event)) {
				return;
			}
			const map = getOlMap(store, mapControllerName);
			const mapTarget = map?.getTargetElement() ?? null;
			if (
				!map ||
				!mapTarget ||
				!eventTargetIsInMap(document.activeElement, mapTarget) ||
				leaveToBrowser()
			) {
				return;
			}
			event.preventDefault();
			const center = map.getView().getCenter();
			if (!center) {
				return;
			}
			const lonLat = lonLatFromMapCoordinate(center);
			const client = clientPointFromCoordinate(map, center);
			if (!lonLat || !client) {
				return;
			}
			openAt({
				...client,
				lon: lonLat.lon,
				lat: lonLat.lat,
				showCrosshair: true,
			});
		};

		document.addEventListener("pointerdown", onPointerDown, true);
		document.addEventListener("pointermove", onPointerMove, true);
		document.addEventListener("pointerup", clearLongPress, true);
		document.addEventListener("pointercancel", clearLongPress, true);
		document.addEventListener("contextmenu", onContextMenu, true);
		document.addEventListener("keydown", onKeyDown);

		return () => {
			document.removeEventListener("pointerdown", onPointerDown, true);
			document.removeEventListener("pointermove", onPointerMove, true);
			document.removeEventListener("pointerup", clearLongPress, true);
			document.removeEventListener("pointercancel", clearLongPress, true);
			document.removeEventListener("contextmenu", onContextMenu, true);
			document.removeEventListener("keydown", onKeyDown);
			clearLongPress();
			geocodeAbortRef.current?.abort();
		};
	}, [clearLongPress, mapControllerName, openAt, store]);

	useEffect(() => {
		if (!isWaiting) {
			relocatingRef.current = false;
		}
	}, [isWaiting, menuKey, point]);

	// The info panel of the marked point may take the focus while the menu loads.
	// The menu returns the focus to where it is when its popover opens.
	useLayoutEffect(() => {
		if (isWaiting) {
			return;
		}
		if (open && openerRef.current instanceof HTMLElement) {
			openerRef.current.focus({preventScroll: true});
		}
		openerRef.current = null;
	}, [isWaiting, open]);

	useEffect(() => {
		if (!isWaiting) {
			return;
		}
		// Do not open the menu late, when the visitor already went on or the
		// map moved away from its place.
		const cancel = () => {
			setOpen(false);
			setPoint(null);
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				// As with the open menu, nothing else closes with it.
				event.stopPropagation();
				if (openerRef.current instanceof HTMLElement) {
					openerRef.current.focus({preventScroll: true});
				}
			}
			if (!MODIFIER_KEYS.includes(event.key)) {
				cancel();
			}
		};
		// The finger of the long press starts to drag the map.
		const onPointerMove = (event: PointerEvent) => {
			if (
				event.buttons !== 0 &&
				!shouldOpenMapContextMenu(pointerDownRef.current, {
					x: event.clientX,
					y: event.clientY,
				})
			) {
				cancel();
			}
		};
		document.addEventListener("pointerdown", cancel, true);
		document.addEventListener("pointermove", onPointerMove, true);
		document.addEventListener("wheel", cancel, true);
		document.addEventListener("keydown", onKeyDown, true);
		return () => {
			document.removeEventListener("pointerdown", cancel, true);
			document.removeEventListener("pointermove", onPointerMove, true);
			document.removeEventListener("wheel", cancel, true);
			document.removeEventListener("keydown", onKeyDown, true);
		};
	}, [isWaiting]);

	const onOpenChange = useCallback(
		(nextOpen: boolean) => {
			if (!nextOpen) {
				if (relocatingRef.current) {
					return;
				}
				closeMenu();
				return;
			}
			setOpen(true);
		},
		[closeMenu],
	);

	const onAction = useCallback(
		(key: Key) => {
			if (!point) {
				return;
			}
			if (key === "copy-coords") {
				void copyCoordinates(point.lat, point.lon, translate);
			}
		},
		[point, translate],
	);

	if (!point || !MapPointMenu) {
		return null;
	}

	const toTargets = navTargetsForPoint(
		point.lon,
		point.lat,
		navigation,
		translate,
	);

	return (
		<MapPointMenu
			x={point.x}
			y={point.y}
			showCrosshair={point.showCrosshair}
			fromTargets={fromHereTargets(point.lon, point.lat, toTargets)}
			toTargets={toTargets}
			menuKey={menuKey}
			isOpen={open}
			onOpenChange={onOpenChange}
			shouldCloseOnInteractOutside={() => {
				if (lastPointerButtonRef.current !== 2) {
					return true;
				}
				const map = getOlMap(store, mapControllerName);
				const client = lastPointerClientRef.current;
				return (
					!client ||
					!eventPointIsOverMap(
						client,
						map?.getTargetElement() ?? null,
					)
				);
			}}
			onAction={onAction}
		/>
	);
}

declare module "../../helpers/components" {
	interface ComponentProps {
		MapPointContextMenu: MapPointContextMenuProps;
	}
}

export default makeReplaceableComponent(
	"MapPointContextMenu",
	MapPointContextMenu,
);
export {MapPointContextMenu as NonReplaceableMapPointContextMenu};
