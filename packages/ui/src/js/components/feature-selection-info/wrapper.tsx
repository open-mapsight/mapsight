import {type HTMLAttributes, forwardRef} from "react";
import {useObjectRef} from "react-aria";

import useFocusScopeTarget from "../../hooks/useFocusScopeTarget";

type Props = HTMLAttributes<HTMLDivElement> & {
	enableKeyboardControl: boolean;
	/** Move the focus here only if it would get lost otherwise. */
	focusOnlyIfLost?: boolean;
	fallbackFocus?: () => void;
};

const Wrapper = forwardRef<HTMLDivElement, Props>(function Wrapper(
	{
		enableKeyboardControl,
		focusOnlyIfLost,
		fallbackFocus,
		className = "",
		...attrs
	},
	forwardedRef,
) {
	const ref = useObjectRef(forwardedRef);
	useFocusScopeTarget({
		scopeRef: ref,
		initialFocusRef: enableKeyboardControl ? ref : undefined,
		focusAfterPaint: true,
		focusOnlyIfLost,
		fallbackFocus,
	});
	return (
		<div
			ref={ref}
			className={`ms3-feature-selection-info__wrapper ms3-scroll-target ${className}`}
			tabIndex={enableKeyboardControl ? -1 : undefined}
			{...attrs}
		/>
	);
});

export default Wrapper;
