import {useEffect, useRef, useState} from "react";

import ViewToggleButton from "./index";

/**
 * Stays at the bottom of the screen while the instance reaches that far, then
 * stops at the end of the instance, so that it never covers host content below.
 * (`position: sticky` would do, but not inside a host's `overflow: hidden`.)
 */
function ViewportViewToggleButton() {
	const endRef = useRef<HTMLDivElement>(null);
	const [isEndReached, setIsEndReached] = useState(false);

	useEffect(() => {
		const end = endRef.current;
		if (!end || typeof IntersectionObserver === "undefined") {
			return;
		}
		const observer = new IntersectionObserver((entries) => {
			const entry = entries.at(-1);
			if (entry) {
				const screenBottom =
					entry.rootBounds?.bottom ?? window.innerHeight;
				setIsEndReached(entry.boundingClientRect.top <= screenBottom);
			}
		});
		observer.observe(end);
		return () => observer.disconnect();
	}, []);

	return (
		<div
			ref={endRef}
			className={
				isEndReached
					? "ms3-viewport-button-end ms3-viewport-button-end--reached"
					: "ms3-viewport-button-end"
			}
		>
			<ViewToggleButton
				baseClass="ms3-viewport-button"
				additionalClasses="ms3-viewport-button--bottom-right ms3-viewport-button--mobile-view-toggle"
				viewModifierClassPrefix="ms3-viewport-button--mobile-view-toggle--"
			/>
		</div>
	);
}

export default ViewportViewToggleButton;
