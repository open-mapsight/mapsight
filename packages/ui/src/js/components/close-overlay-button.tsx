import type {ComponentPropsWithoutRef, FC, MouseEvent} from "react";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";

export type Props = {
	label?: string;
	onClose?: (event: MouseEvent<HTMLButtonElement>) => void;
} & ComponentPropsWithoutRef<"button">;

const CloseOverlayButton: FC<Props> = ({label, onClose, ...attributes}) => {
	const translate = useTranslate();
	const resolvedLabel = label ?? translate("close");
	return (
		<button
			className="ms3-dialog-close-button"
			type="button"
			onClick={onClose}
			{...attributes}
		>
			<span className="ms3-visuallyhidden">{resolvedLabel}</span>
		</button>
	);
};

export default CloseOverlayButton;
