import {type RefObject, useEffect} from "react";

/**
 * Keeps a full-screen fixed element's content inside the visible area.
 *
 * Phones keep the layout viewport when the on-screen keyboard opens and only
 * shrink (on iOS also pan) the visual viewport, so fixed content slides under
 * the keyboard and the browser's toolbars. While `active`, this writes the
 * visual viewport's top and height relative to the layout viewport as
 * `--ms3-visual-viewport-top` and `--ms3-visual-viewport-height` on the
 * element. CSS falls back to the full element while they are unset, and
 * during pinch zoom, so the zoomed page can still be panned.
 */
export default function useVisualViewportFit(
	ref: RefObject<HTMLElement | null>,
	active: boolean,
): void {
	useEffect(() => {
		const element = ref.current;
		const viewport = window.visualViewport;
		if (!active || !element || !viewport) {
			return;
		}

		const clear = () => {
			element.style.removeProperty("--ms3-visual-viewport-top");
			element.style.removeProperty("--ms3-visual-viewport-height");
		};
		const update = () => {
			if (Math.abs(viewport.scale - 1) > 0.01) {
				clear();
				return;
			}
			element.style.setProperty(
				"--ms3-visual-viewport-top",
				`${Math.max(0, viewport.offsetTop)}px`,
			);
			element.style.setProperty(
				"--ms3-visual-viewport-height",
				`${viewport.height}px`,
			);
		};

		update();
		viewport.addEventListener("resize", update);
		viewport.addEventListener("scroll", update);
		return () => {
			viewport.removeEventListener("resize", update);
			viewport.removeEventListener("scroll", update);
			clear();
		};
	}, [active, ref]);
}
