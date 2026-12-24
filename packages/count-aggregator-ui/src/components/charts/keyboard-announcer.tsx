import {type RefObject, useEffect, useState} from "react";

import {useActiveTooltipDataPoints} from "recharts";

/**
 * Announces the data point that the arrow keys select, but not the points under the pointer.
 *
 * Render it as a child of a Recharts chart. `regionRef` is an empty live region next to the chart
 * in the same container: it has to exist before its text changes, and writing to it directly keeps
 * large charts from rendering again with every key press.
 */
export function KeyboardAnnouncer<DataPoint>({
	regionRef,
	describe,
}: {
	regionRef: RefObject<HTMLElement | null>;
	describe: (dataPoint: DataPoint) => string;
}): null {
	const dataPoint = useActiveTooltipDataPoints<DataPoint>()?.[0];
	const [usesKeyboard, setUsesKeyboard] = useState(false);
	const text =
		usesKeyboard && dataPoint !== undefined ? describe(dataPoint) : "";

	useEffect(() => {
		const container = regionRef.current?.parentElement;
		if (!container) {
			return;
		}

		const listeners = new AbortController();
		const options = {signal: listeners.signal};

		container.addEventListener(
			"keydown",
			(event) => {
				setUsesKeyboard(true);
				// Recharts prefers the point under a resting pointer over the arrow keys.
				if (
					(event.key === "ArrowLeft" || event.key === "ArrowRight") &&
					container.matches(":hover")
				) {
					event.target?.dispatchEvent(
						new MouseEvent("mouseout", {
							bubbles: true,
							relatedTarget: container,
						}),
					);
				}
			},
			options,
		);
		container.addEventListener(
			"focusin",
			(event) =>
				setUsesKeyboard(
					event.target instanceof Element &&
						event.target.matches(":focus-visible"),
				),
			options,
		);
		for (const type of ["focusout", "pointermove", "pointerdown"]) {
			container.addEventListener(
				type,
				() => setUsesKeyboard(false),
				options,
			);
		}

		return () => listeners.abort();
	}, [regionRef]);

	useEffect(() => {
		if (regionRef.current) {
			regionRef.current.textContent = text;
		}
	}, [regionRef, text]);

	return null;
}

export function KeyboardAnnouncerRegion({
	ref,
}: {
	ref: RefObject<HTMLDivElement | null>;
}) {
	return (
		<div
			ref={ref}
			className="msca:sr-only"
			aria-live="polite"
			aria-atomic="true"
		/>
	);
}
