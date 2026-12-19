import type {ButtonHTMLAttributes, MouseEventHandler} from "react";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";

function CloseButton({
	onClose,
	className = "",
	...attrs
}: ButtonHTMLAttributes<HTMLButtonElement> & {
	onClose?: MouseEventHandler<HTMLButtonElement>;
}) {
	const translate = useTranslate();
	return (
		<button
			type="button"
			className={`ms3-button ms3-feature-selection-info__close-button ${className}`}
			onClick={onClose}
			{...attrs}
		>
			<span className="ms3-visuallyhidden">
				{translate("ui.feature-selection-info.close")}
			</span>
		</button>
	);
}

export default CloseButton;
