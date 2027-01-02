import type {ReactNode} from "react";

export type ViewportBarProps = {
	label: string;
	children: ReactNode;
	className?: string;
};

/** A named group with native tab order. Mount once per viewport. */
export function ViewportBar({label, children, className}: ViewportBarProps) {
	return (
		<div
			role="group"
			aria-label={label}
			className={
				className ? `ms3-viewport-bar ${className}` : "ms3-viewport-bar"
			}
		>
			{children}
		</div>
	);
}

export type SuggestedLayerPillProps = {
	label: string;
	/** Mixed when only some of the represented layers are visible. */
	pressed: boolean | "mixed";
	onPressedChange: (pressed: boolean) => void;
	disabled?: boolean;
};

export function SuggestedLayerPill({
	label,
	pressed,
	onPressedChange,
	disabled,
}: SuggestedLayerPillProps) {
	return (
		<button
			type="button"
			className="ms3-suggested-layer-pill"
			aria-pressed={pressed}
			disabled={disabled}
			onClick={() => onPressedChange(pressed !== true)}
		>
			<span aria-hidden="true">
				{pressed === "mixed" ? "−" : pressed ? "✓" : "+"}
			</span>
			{label}
		</button>
	);
}
