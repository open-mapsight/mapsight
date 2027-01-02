import type {ChangeEvent, ReactNode} from "react";
import {
	forwardRef,
	useCallback,
	useImperativeHandle,
	useLayoutEffect,
	useRef,
} from "react";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";

/* NOTE: for attribute not required because of nesting */

export type Props = {
	label: ReactNode;
	placeholder?: string;
	className?: string;
	groupClassName?: string;
	resetButtonClassName?: string;
	name?: string;
	query: string;
	onChange: (query: string) => void;
	autoFocus?: boolean;
};

const QueryInput = forwardRef<HTMLInputElement, Props>(function QueryInput(
	{
		label,
		placeholder,
		className,
		groupClassName,
		resetButtonClassName,
		name,
		query,
		onChange,
		autoFocus,
	},
	forwardedRef,
) {
	const translate = useTranslate();
	const inputRef = useRef<HTMLInputElement>(null);
	useImperativeHandle(forwardedRef, () => inputRef.current!, []);

	// React's `autoFocus` focuses on mount but does not always set the HTML
	// `autofocus` attribute. Native `<dialog showModal>` (and useNativeDialog)
	// look for that attribute when choosing initial focus.
	useLayoutEffect(() => {
		const input = inputRef.current;
		if (!input) {
			return;
		}
		if (autoFocus) {
			input.setAttribute("autofocus", "");
		} else {
			input.removeAttribute("autofocus");
		}
	}, [autoFocus]);

	const handleInput = useCallback(
		(e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value),
		[onChange],
	);

	const handleReset = useCallback(() => {
		onChange("");
		inputRef.current?.focus();
	}, [onChange, inputRef]);

	return (
		<fieldset className={groupClassName}>
			<label>
				<span className="ms3-visuallyhidden">{label}</span>

				<input
					ref={inputRef}
					className={className}
					placeholder={placeholder}
					type="search"
					name={name}
					value={query}
					onChange={handleInput}
					autoComplete="off"
					autoFocus={autoFocus}
				/>
			</label>

			{query !== "" && (
				<button
					className={resetButtonClassName}
					type="button"
					onClick={handleReset}
				>
					<span className="ms3-visuallyhidden">
						{translate("ui.query-input.reset")}
					</span>
				</button>
			)}
		</fieldset>
	);
});

export default QueryInput;
