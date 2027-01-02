import type {PropsWithChildren} from "react";
import {memo, useCallback, useEffect} from "react";
import {useDispatch, useSelector} from "react-redux";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";

import {setOverlayModalVisible} from "../../store/actions";
import {
	isOverlayModalVisibleSelector,
	isViewMobileOrMapOnlySelector,
} from "../../store/selectors";
import ErrorBoundary from "../error-boundary";
import Modal from "../modal";

const InfoOverlayModal = memo(InfoOverlayModel_);

function InfoOverlayModel_({children}: PropsWithChildren) {
	const translate = useTranslate();
	const dispatch = useDispatch();

	const isExpanded = useSelector(isOverlayModalVisibleSelector);
	const isMobileOrMapOnly = useSelector(isViewMobileOrMapOnlySelector);

	// close modals on view-switch to something else than mobile
	useEffect(() => {
		if (!isMobileOrMapOnly) {
			dispatch(setOverlayModalVisible(false));
		}
	}, [dispatch, isMobileOrMapOnly]);

	const collapse = useCallback(() => {
		dispatch(setOverlayModalVisible(false));
	}, [dispatch]);

	return (
		<Modal
			isOpen={isExpanded}
			contentLabel={translate("ui.map-overlay.info.modal.label")}
			closeLabel={
				isMobileOrMapOnly
					? translate("ui.map-overlay.info.closeSources")
					: translate("ui.map-overlay.info.closeLegend")
			}
			headline={translate("ui.map-overlay.info.modal.headline")}
			onRequestClose={collapse}
		>
			<ErrorBoundary variant="region">{children}</ErrorBoundary>
		</Modal>
	);
}

export default InfoOverlayModal;
