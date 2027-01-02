import {type PropsWithChildren, type ReactNode, useId} from "react";
import {useSelector} from "react-redux";

import {
	APP_EVENT_FOCUS_MAP,
	useAppChannelDispatchEvent,
} from "@mapsight/ui/app-channel";
import App from "@mapsight/ui/components/app";
import Button from "@mapsight/ui/components/button";
import {FEATURE_SOURCES} from "@mapsight/ui/config/constants/controllers";
import useAppView from "@mapsight/ui/hooks/useAppView";
import useFeatureSelection from "@mapsight/ui/hooks/useFeatureSelection";
import useLayerVisibility from "@mapsight/ui/hooks/useLayerVisibility";
import type {CreateOptions} from "@mapsight/ui/types";

import {createFilteredFeatureSourceSelector} from "@mapsight/core/lib/feature-sources/selectors";

import {
	baseMapsightConfig,
	huts,
	styleFunction,
} from "../../ui-demos/host-slots-config.ts";
import {UiDemoShell} from "./ui-demo-shell.tsx";

const selectFilteredHuts = createFilteredFeatureSourceSelector(
	FEATURE_SOURCES,
	"huts",
);

/** Selects the next of the huts that the filter leaves. */
function useSelectNextHut() {
	const {selectedId, select} = useFeatureSelection();
	const shown = useSelector(selectFilteredHuts)?.data?.features ?? [];
	return () => {
		const index = shown.findIndex(({id}) => id === selectedId);
		const next = shown[(index + 1) % shown.length]?.id;
		if (next !== undefined) {
			select(next);
		}
	};
}

function Header() {
	const {isOverlay, toggleView} = useAppView();
	const dispatchAppEvent = useAppChannelDispatchEvent();
	const selectNext = useSelectNextHut();
	return (
		<div className="host-slots-demo__bar">
			<h2>Hut finder</h2>
			{/* Safari focuses a clicked button only if it has a tabIndex. */}
			<Button tabIndex={0} onClick={selectNext}>
				Next hut
			</Button>
			<Button
				onClick={() => dispatchAppEvent(new Event(APP_EVENT_FOCUS_MAP))}
			>
				Go to the map
			</Button>
			<Button variant="primary" onClick={toggleView}>
				{isOverlay ? "Back to the page" : "Enlarge the map"}
			</Button>
		</div>
	);
}

/** Says which hut is selected, because the focus stays on "Next hut". */
function Footer() {
	const {selectedId} = useFeatureSelection();
	const hut = huts.features.find(({id}) => id === selectedId);
	return (
		<div className="host-slots-demo__bar">
			<p role="status">
				{hut
					? `Selected: ${hut.properties.name}, ${hut.properties.listInformation}`
					: "No hut selected"}
			</p>
			<a href="https://open-mapsight.org/legal/">Legal notice</a>
		</div>
	);
}

function Column({title, children}: PropsWithChildren<{title: string}>) {
	const id = useId();
	return (
		<section aria-labelledby={id} className="host-slots-demo__column">
			<h3 id={id}>{title}</h3>
			{children}
		</section>
	);
}

/** The built-in filters, with a heading. */
function HutFilters({children}: PropsWithChildren) {
	return <Column title="Filter huts">{children}</Column>;
}

function TrailConditions() {
	return (
		<Column title="Trail conditions">
			<ul>
				<li>Ridge path: snow above 2000 m</li>
				<li>Valley path: clear</li>
			</ul>
		</Column>
	);
}

/** The built-in content of this corner, and one more control. */
function MapControls({fallback}: {fallback?: ReactNode}) {
	const [isVisible, setVisible] = useLayerVisibility("huts");
	return (
		<>
			{fallback}
			<label className="ms3-map-overlay__item host-slots-demo__switch">
				<input
					type="checkbox"
					checked={isVisible}
					onChange={(event) => setVisible(event.target.checked)}
				/>{" "}
				Show huts
			</label>
		</>
	);
}

const createOptions: CreateOptions = {
	lang: "en",
	imagesUrl: "/img/",
	components: {
		AppHeader: Header,
		AppFooter: Footer,
		SidebarLeft: HutFilters,
		SidebarRight: TrailConditions,
		MapOverlayTopLeft: MapControls,
	},
	uiState: {
		searchInMap: false,
		map: {show: true},
		list: {show: true},
		tagSwitcher: {show: true, featureSourceId: "huts"},
		// "Next hut" selects places one after the other.
		featureSelectionInfo: {autoFocus: false},
	},
};

export function HostSlotsPage() {
	return (
		<UiDemoShell
			baseMapsightConfig={baseMapsightConfig}
			createOptions={createOptions}
			styleFunction={styleFunction}
			controls={
				<p className="host-slots-demo" lang="en">
					The header, the two columns, “Show huts” and the status line
					belong to this page. The built-in app shows them as{" "}
					<code>createOptions.components</code>. All but the columns
					stay while the map covers the page.
				</p>
			}
		>
			<App />
		</UiDemoShell>
	);
}
