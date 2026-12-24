import type {ComponentPropsWithoutRef, FC, MouseEvent} from "react";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";

import Button from "./button";

export type Props = {
	label?: string;
	onClose?: (event: MouseEvent<HTMLButtonElement>) => void;
} & ComponentPropsWithoutRef<"button">;

const CloseOverlayButton: FC<Props> = ({
	label,
	onClose,
	className,
	...attributes
}) => {
	const translate = useTranslate();
	return (
		<Button
			variant="close"
			label={label ?? translate("close")}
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
