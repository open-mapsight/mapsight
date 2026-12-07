import {useSelector} from "react-redux";

import {featureSelectionInfoUiOptionsSelector} from "../../store/selectors";
import ErrorBoundary from "../error-boundary";
import FeatureSelectionSheet from "../feature-selection-sheet";
import MainPanel from "../main-panel";
import MainPanelContainer from "../main-panel/container";
import {MainPanelContextProvider} from "../main-panel/context";

/**
 * Selected feature details of the map-only view: the docked panel below the
 * map, or a bottom sheet when `featureSelectionInfo.mapOnlyPresentation` is
 * `"bottomSheet"`.
 */
export default function MapOnlyDetails() {
	const presentation = useSelector(
		featureSelectionInfoUiOptionsSelector,
	).mapOnlyPresentation;

	if (presentation === "bottomSheet") {
		return (
			<ErrorBoundary variant="region">
				<FeatureSelectionSheet />
			</ErrorBoundary>
		);
	}

	return (
		<MainPanelContextProvider
			panelPosition="below"
			showSelectionInfo={true}
		>
			<MainPanelContainer>
				<MainPanel />
			</MainPanelContainer>
		</MainPanelContextProvider>
	);
}
