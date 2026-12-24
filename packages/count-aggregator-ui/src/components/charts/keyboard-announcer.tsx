import {type RefObject, useEffect, useRef, useState} from "react";

import {useActiveTooltipDataPoints} from "recharts";

/**
 * Announces the data point that the arrow keys select, but never a point under the pointer.
 *
 * Render it as a child of a Recharts chart. `regionRef` is an empty live region next to the chart
 * in the same container: it has to exist before its text changes, and writing to it directly keeps
 * large charts from rendering again with every key press.
 */
export function KeyboardAnnouncer<DataPoint>({
	regionRef,
	getId,
	describe,
}: {
	regionRef: RefObject<HTMLElement | null>;
	/** Tells data points apart, also if they have the same description. */
	getId: (dataPoint: DataPoint) => number;
	describe: (dataPoint: DataPoint) => string;
}): null {
	const dataPoint = useActiveTooltipDataPoints<DataPoint>()?.[0];
	const [usesKeyboard, setUsesKeyboard] = useState(false);
	// Ahead of the state, which may change only after Recharts has selected the point under the pointer.
	const usesKeyboardRef = useRef(false);
	// Whether Recharts can still show a point that was under the pointer.
	const hasPointerRef = useRef(false);
	const isAnnounced = usesKeyboard && dataPoint !== undefined;
	const id = isAnnounced ? getId(dataPoint) : undefined;
	const text = isAnnounced ? describe(dataPoint) : "";

	useEffect(() => {
		const region = regionRef.current;
		const container = region?.parentElement;
		if (!region || !container) {
			return;
		}

		const listeners = new AbortController();
		const options = {signal: listeners.signal};

		const startAnnouncing = (event: Event) => {
			usesKeyboardRef.current = true;
			setUsesKeyboard(true);
			if (!hasPointerRef.current) {
				return;
			}
			hasPointerRef.current = false;
			// Recharts prefers a point under the pointer over the keyboard, so take the pointer away.
			// It keeps a tapped point until the next pointer event outside of the chart, which it
			// looks for in the document, so the event has to leave a shadow root.
			region.dispatchEvent(
				new PointerEvent("pointermove", {composed: true}),
			);
			event.target?.dispatchEvent(
				new MouseEvent("mouseout", {
					bubbles: true,
					relatedTarget: container,
				}),
			);
		};
		const stopAnnouncing = () => {
			usesKeyboardRef.current = false;
			setUsesKeyboard(false);
			region.textContent = "";
		};

		const handlePointer = () => {
			hasPointerRef.current = true;
			stopAnnouncing();
		};

		container.addEventListener(
			"keydown",
			(event) => {
				// The keys that move the selection. Recharts ignores them with a modifier, too.
				if (
					(event.key === "ArrowLeft" || event.key === "ArrowRight") &&
					!event.altKey &&
					!event.ctrlKey &&
					!event.metaKey
				) {
					startAnnouncing(event);
				}
			},
			options,
		);
		container.addEventListener(
			"focusin",
			(event) => {
				if (
					event.target instanceof Element &&
					event.target.matches(":focus-visible")
				) {
					startAnnouncing(event);
				}
			},
			options,
		);
		container.addEventListener(
			"mouseover",
			(event) => {
				// Also without a move, when scrolling puts the chart under the pointer.
				if (!container.contains(event.relatedTarget as Node | null)) {
					handlePointer();
				}
			},
			options,
		);
		container.addEventListener("pointermove", handlePointer, options);
		container.addEventListener("pointerdown", handlePointer, options);
		container.addEventListener("focusout", stopAnnouncing, options);

		return () => listeners.abort();
	}, [regionRef]);

	useEffect(() => {
		// Wait for the end of the event: one key press can select an old point before the new one.
		const timeout = setTimeout(() => {
			const region = regionRef.current;
			if (region && usesKeyboardRef.current) {
				// Screen readers may skip a text that stays the same, so make a repeated one differ.
				region.textContent =
					text !== "" && text === region.textContent
						? `${text}\u00A0`
						: text;
			}
		});

		return () => clearTimeout(timeout);
	}, [id, regionRef, text]);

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
