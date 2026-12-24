import type {ButtonHTMLAttributes, MouseEventHandler} from "react";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";

import Button from "../button";

function CloseButton({
	onClose,
	className = "",
	...attrs
}: ButtonHTMLAttributes<HTMLButtonElement> & {
	onClose?: MouseEventHandler<HTMLButtonElement>;
}) {
	const translate = useTranslate();
	return (
		<Button
			variant="close"
			label={translate("ui.feature-selection-info.close")}
			className={`ms3-feature-selection-info__close-button ${className}`}
			onClick={onClose}
			{...attrs}
		/>
	);
}

export default CloseButton;
