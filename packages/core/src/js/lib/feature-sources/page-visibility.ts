/**
 * Whether the visitor cannot see the page, for example because another tab is
 * in front. `false` on a server and in React Native, which have no `document`.
 */
export function isPageHidden(): boolean {
	return (
		typeof document !== "undefined" && document.visibilityState === "hidden"
	);
}
