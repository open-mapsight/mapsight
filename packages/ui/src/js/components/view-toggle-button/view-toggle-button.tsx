import type {CSSProperties, MouseEvent} from "react";
import {memo, useCallback} from "react";
import {useSelector} from "react-redux";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";

import type {View} from "../../config/constants/app";
import {pairedView} from "../../helpers/view-pairing";
import {viewSelector} from "../../store/selectors";

export type ViewToggleButtonProps = {
	show?: boolean;
	isMapOutOfViewport?: boolean;
	changeView: (currentView: View, nextView: View) => void;
	additionalClasses?: string;
	baseClass?: string;
	viewModifierClassPrefix?: string;
	style?: CSSProperties;
};

function ViewToggleButton({
	show = true,
	isMapOutOfViewport = false,
	changeView,

	additionalClasses = "",
	baseClass = "button",
	viewModifierClassPrefix = "button--",

	style = {},
}: ViewToggleButtonProps) {
	const translate = useTranslate();
	const view = useSelector(viewSelector);
	const otherView = pairedView(view);

	const onClick = useCallback(
		function onClick(e: MouseEvent<HTMLButtonElement>) {
			e.stopPropagation();
			changeView(view, otherView);
		},
		[changeView, view, otherView],
	);

	if (!show) return null;

	let className = `${baseClass} ${viewModifierClassPrefix}${view} ${additionalClasses}`;
	if (isMapOutOfViewport) {
		className += ` ${viewModifierClassPrefix}map-out-of-view`;
	}

	return (
		<button
			type="button"
			style={style}
			className={className}
			onClick={onClick}
			aria-label={translate(
				"ui.view-toggle-button.ariaLabel" + otherView,
			)}
		>
			<span className={`${baseClass}__label`}>
				{translate("ui.view-toggle-button.label" + otherView)}
			</span>
		</button>
	);
}

export default memo(ViewToggleButton);
