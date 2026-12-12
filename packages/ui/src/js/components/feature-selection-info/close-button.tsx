import type {ButtonHTMLAttributes, MouseEventHandler} from "react";

import {translate} from "../../helpers/i18n";
import Button from "../button";

function CloseButton({
	onClose,
	className = "",
	...attrs
}: ButtonHTMLAttributes<HTMLButtonElement> & {
	onClose?: MouseEventHandler<HTMLButtonElement>;
}) {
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
