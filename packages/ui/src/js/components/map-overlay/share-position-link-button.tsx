import {
	Fragment,
	useCallback,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import {useDispatch, useSelector, useStore} from "react-redux";

import {
	useMapsightRuntimeScope,
	useTranslate,
} from "@mapsight/ui-headless/runtime/react";

import {removeAllFeatures} from "@mapsight/core/lib/feature-sources/actions";
import {createFilteredFeatureSourceSelector} from "@mapsight/core/lib/feature-sources/selectors";
import {runWithFilterRegistry} from "@mapsight/core/lib/filter/selectors";
import type {MapController} from "@mapsight/core/lib/map/controller";
import type {EnhancedStore, State} from "@mapsight/core/types";

import {FEATURE_SOURCES, MAP} from "../../config/constants/controllers";
import useControllableState from "../../hooks/useControllableState";
import {lonLatFromMapCoordinate} from "../../plugins/browser/marked-point";
import {
	createActivateAction,
	createDeactivateAction,
	formatLinkMarkerHash,
} from "../../plugins/browser/share-position-link";
import Button from "../button";
import LinkShare from "../link-share";
import ToolKeyboardHelp from "./tool-keyboard-help";
import ToolOverlay from "./tool-overlay";

type SharePositionLinkButtonProps = {
	pluginName?: string;
	opened?: boolean;
	onOpenedChange?: (opened: boolean) => void;
};

const SharePositionLinkButton = ({
	pluginName = "sharePositionLink",
	opened,
	onOpenedChange,
}: SharePositionLinkButtonProps) => {
	const translate = useTranslate();
	const [isOpened = false, setIsOpened] = useControllableState({
		prop: opened,
		defaultProp: false,
		onChange: onOpenedChange,
	});

	const activate = useMemo(
		() => createActivateAction(MAP, pluginName),
		[pluginName],
	);
	const deactivate = useMemo(
		() => createDeactivateAction(MAP, pluginName),
		[pluginName],
	);
	const resetAction = useMemo(
		() => removeAllFeatures(FEATURE_SOURCES, `${pluginName}_featureSource`),
		[pluginName],
	);
	const scope = useMapsightRuntimeScope();
	const filterRegistry = scope?.filterRegistry;
	const filteredSourceSelector = useMemo(
		() =>
			createFilteredFeatureSourceSelector(
				FEATURE_SOURCES,
				`${pluginName}_featureSource`,
				MAP,
			),
		[pluginName],
	);
	const featureSelector = useMemo(() => {
		const select = (state: State) =>
			filteredSourceSelector(state)?.data?.features?.[0];
		if (!filterRegistry) {
			return select;
		}
		return (state: State) =>
			runWithFilterRegistry(filterRegistry, () => select(state));
	}, [filteredSourceSelector, filterRegistry]);

	const store = useStore() as EnhancedStore;
	const keyboardDrawing = useSelector(
		(state: {
			map?: {
				interactions?: Record<
					string,
					{options?: {keyboardTool?: string}}
				>;
			};
		}) =>
			state.map?.interactions?.[`${pluginName}_drawInteraction`]?.options
				?.keyboardTool === pluginName,
	);
	const dispatch = useDispatch();
	const feature = useSelector(featureSelector);

	// Without a marked place the link shares the map centre, following the map.
	const [center, setCenter] = useState<{lon: number; lat: number} | null>(
		null,
	);
	useEffect(() => {
		if (!isOpened) return;
		const map = (store.getController(MAP) as MapController).getMap();
		if (!map) return;
		const update = () => {
			const viewCenter = map.getView().getCenter();
			setCenter(viewCenter ? lonLatFromMapCoordinate(viewCenter) : null);
		};
		update();
		map.on("moveend", update);
		return () => map.un("moveend", update);
	}, [isOpened, store]);

	const markedCoords =
		feature?.geometry?.type === "Point"
			? feature.geometry.coordinates
			: undefined;
	const shareUrl = useMemo(() => {
		const lat = markedCoords ? markedCoords[1] : center?.lat;
		const lon = markedCoords ? markedCoords[0] : center?.lon;
		if (typeof lat === "number" && typeof lon === "number") {
			const url = new URL(location.href);
			url.protocol = "https:";
			url.hash = formatLinkMarkerHash(lat, lon);
			return url.href;
		}

		return null;
	}, [markedCoords, center]);

	const toggle = useCallback(() => {
		setIsOpened(!isOpened);
	}, [isOpened, setIsOpened]);

	const close = useCallback(() => {
		setIsOpened(false);
	}, [setIsOpened]);

	useEffect(() => {
		dispatch(isOpened ? activate : deactivate);
	}, [dispatch, deactivate, isOpened, activate]);

	// The plugin stops drawing after a marked place; keep it on while the tool
	// is open so another click moves the place.
	useEffect(() => {
		if (isOpened && feature) dispatch(activate);
	}, [dispatch, activate, isOpened, feature]);

	const overlayId = useId();
	const triggerRef = useRef<HTMLButtonElement>(null);

	const closeAndReset = useCallback(
		function () {
			dispatch(resetAction);
			close();
			triggerRef.current?.focus();
		},
		[close, dispatch, resetAction],
	);

	return (
		<Fragment>
			<button
				ref={triggerRef}
				className="ms3-map-overlay__button ms3-map-overlay__button--with-icon ms3-map-overlay__button--share-link"
				type="button"
				onClick={toggle}
				aria-expanded={isOpened}
				aria-controls={isOpened ? overlayId : undefined}
			>
				<span className="ms3-map-overlay__button__label">
					{translate("ui.share-position-link.title")}
				</span>
			</button>

			{isOpened && (
				<ToolOverlay
					id={overlayId}
					label={translate("ui.share-position-link.title")}
					onClose={closeAndReset}
					mapJump={keyboardDrawing}
					text={translate(
						feature
							? "ui.share-position-link.instructions-marked"
							: "ui.share-position-link.instructions",
					)}
				>
					<LinkShare
						label={translate(
							feature
								? "ui.share-position-link.link-marked"
								: "ui.share-position-link.link-center",
						)}
						url={shareUrl}
						title={translate("ui.share-position-link.shareTitle")}
						buttonLabel={translate(
							"ui.share-position-link.shareButtonLabel",
						)}
						onFinished={close}
						onError={undefined}
					/>
					{feature && (
						<Button
							variant="quiet"
							className="ms3-map-tool-action ms3-map-tool-action--secondary"
							onClick={() => dispatch(resetAction)}
						>
							{translate("ui.share-position-link.remove-marker")}
						</Button>
					)}
					{keyboardDrawing && (
						<ToolKeyboardHelp
							items={[
								{
									keys: [
										translate("ui.keys.space"),
										translate("ui.keys.enter"),
									],
									action: translate(
										"ui.share-position-link.keyboard.select",
									),
								},
								{
									keys: [translate("ui.keys.backspace")],
									action: translate(
										"ui.share-position-link.keyboard.remove",
									),
								},
								{
									keys: [translate("ui.keys.arrows")],
									action: translate(
										"ui.tool-overlay.keyboard.pan",
									),
								},
							]}
						/>
					)}
				</ToolOverlay>
			)}
		</Fragment>
	);
};

export default SharePositionLinkButton;
