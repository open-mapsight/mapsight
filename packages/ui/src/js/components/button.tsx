import type {ComponentPropsWithRef, ReactElement, ReactNode} from "react";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";

export type ButtonVariant =
	"primary" | "secondary" | "quiet" | "icon" | "close";

export type ButtonProps = ComponentPropsWithRef<"button"> & {
	/**
	 * - `primary`: the main action of a surface
	 * - `secondary` (default): further actions, bordered
	 * - `quiet`: low-emphasis action that reads like a link
	 * - `icon`: square, bordered, icon only
	 * - `close`: square × in the text colour, for a corner of a surface
	 */
	variant?: ButtonVariant;
	/**
	 * Accessible name as visually hidden text, for `icon` and `close` buttons whose visible
	 * content is only an icon. `close` defaults to the translated "close". Alternatively pass
	 * `aria-label`.
	 */
	label?: ReactNode;
};

function classNames(...names: (string | false | null | undefined)[]): string {
	return names.filter(Boolean).join(" ");
}

/**
 * Button for actions on a surface (tool overlays, dialogs, popovers, panels). Renders
 * `ms3-button ms3-button--{variant}`; the look comes from `blocks/button` and is themed with the
 * `--ms3-button-*`, `--ms3-control-border-color` and `--ms3-focus-ring-*` tokens.
 *
 * `type` defaults to `"button"`, so it never submits a host form by accident.
 */
export default function Button({
	variant = "secondary",
	label,
	className,
	type,
	children,
	...attributes
}: ButtonProps): ReactElement {
	const translate = useTranslate();
	const hiddenLabel =
		label ?? (variant === "close" ? translate("close") : undefined);
	return (
		<button
			type={type ?? "button"}
			className={classNames(
				"ms3-button",
				`ms3-button--${variant}`,
				className,
			)}
			{...attributes}
		>
			{children}
			{hiddenLabel != null ? (
				<span className="ms3-visuallyhidden">{hiddenLabel}</span>
			) : null}
		</button>
	);
}
