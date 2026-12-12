import type {ComponentPropsWithoutRef, FC, MouseEvent} from "react";

import {translate} from "../helpers/i18n";
import Button from "./button";

export type Props = {
	label?: string;
	onClose?: (event: MouseEvent<HTMLButtonElement>) => void;
} & ComponentPropsWithoutRef<"button">;

const CloseOverlayButton: FC<Props> = ({
	label = translate("close"),
	onClose,
	className,
	...attributes
}) => {
	return (
		<Button
			variant="close"
			label={label}
			className={
				className
					? `ms3-dialog-close-button ${className}`
					: "ms3-dialog-close-button"
			}
			onClick={onClose}
			{...attributes}
		/>
	);
};

export default CloseOverlayButton;
