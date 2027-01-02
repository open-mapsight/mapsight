import type {MouseEventHandler} from "react";
import {memo, useCallback} from "react";
import {useDispatch, useSelector} from "react-redux";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";

import {toggleUserPreferenceListVisible} from "../../store/actions";
import {userPreferenceListVisibleSelector} from "../../store/selectors";
import {useMainPanelContext} from "./context";

export type ListToggleButtonProps = {
	active?: boolean;
	onClick?: MouseEventHandler<HTMLButtonElement>;
};

/**
 * Presentational list/fullscreen toggle for host overlays that pass
 * `active` + `onClick` explicitly.
 *
 * @deprecated Prefer {@link MainPanelListToggleButton} inside the main panel,
 *   or a host-owned control. Scheduled for removal in the next major of
 *   `@mapsight/ui`.
 */
export const ListToggleButton = memo(function ListToggleButton({
	active,
	onClick,
}: ListToggleButtonProps) {
	const translate = useTranslate();
	return (
		<button
			className={`ms3-button [ ms3-list-toggle-button ${
				active ? "ms3-list-toggle-button--active" : ""
			} ]`}
			type="button"
			role="switch"
			aria-checked={!!active}
			onClick={onClick}
		>
			<span className="ms3-visuallyhidden">
				{translate(
					active
						? "ui.main-panel.list-toggle.close"
						: "ui.main-panel.list-toggle.open",
				)}
			</span>
		</button>
	);
});

/**
 * Context-aware toggle used inside {@link MainPanelContainer}.
 */
export function MainPanelListToggleButton() {
	const {collapsible, contentType} = useMainPanelContext();
	const dispatch = useDispatch();
	const active = useSelector(userPreferenceListVisibleSelector);
	const handleClick = useCallback(() => {
		dispatch(toggleUserPreferenceListVisible());
	}, [dispatch]);

	if (collapsible && contentType === "list") {
		return <ListToggleButton active={active} onClick={handleClick} />;
	}

	return null;
}

/**
 * @deprecated Use named {@link MainPanelListToggleButton} (or
 *   {@link ListToggleButton} only while migrating). Default export removed in
 *   the next major of `@mapsight/ui`.
 */
export default ListToggleButton;
