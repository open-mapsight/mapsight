/**
 * Whether nothing has the focus, or only a control that is hidden or disabled by
 * now. Browsers take the focus from such a control, but not at once.
 */
export default function isFocusLost(): boolean {
	const active = document.activeElement;
	return (
		!active ||
		active === document.body ||
		active.matches(":disabled") ||
		// jsdom has no `checkVisibility`.
		(typeof active.checkVisibility === "function" &&
			!active.checkVisibility({visibilityProperty: true}))
	);
}
