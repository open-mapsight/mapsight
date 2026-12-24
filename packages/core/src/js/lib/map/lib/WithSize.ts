import {rotate} from "ol/coordinate";
import type {Size} from "ol/size";

import {async, controlled, quiet, set} from "../../base/actions";
import type {ViewportAnchor} from "../state";
import WithMap from "./WithMap";
import reportMissingMap from "./reportMissingMap";

/** Relative position of the anchored edge, from the top left. */
const ANCHORS: Record<ViewportAnchor, [number, number]> = {
	left: [0, 0.5],
	right: [1, 0.5],
	top: [0.5, 0],
	bottom: [0.5, 1],
};

export default class WithSize extends WithMap {
	/** Set while the size is held. */
	_releaseSize: (() => void) | undefined;
	/** Set while the size is held and the view may move. */
	_restorePadding: (() => void) | undefined;
	/** See WithAnimations. */
	_runPendingAnimation?(): void;

	override init() {
		const map = this.getMap();
		if (!map) {
			reportMissingMap("WithSize");
			return;
		}

		const name = this.getName();

		map.on("change:size", ({oldValue}) => {
			const newValue = map.getSize();
			if (
				newValue &&
				(!oldValue ||
					oldValue[0] !== newValue[0] ||
					oldValue[1] !== newValue[1])
			) {
				this.dispatch(
					quiet(controlled(async(set([name, "size"], newValue)))),
				);

				// OpenLayers draws a resize one frame late. Until then the old
				// canvas is off-centre and leaves a blank strip in a larger
				// container. Resizes are observed before paint, so draw now.
				if (oldValue?.[0] && oldValue[1]) {
					map.renderSync();
				}
			}
		});
	}

	/**
	 * Keep the map at a fixed size while an animation resizes its container. The
	 * drawn map then moves with the container instead of being redrawn in every
	 * frame. Pass the largest size of the container during the animation, so that
	 * no blank area shows.
	 *
	 * `anchor` is the edge of the container that stays in place. The map then
	 * stays in place too, instead of keeping its centre.
	 *
	 * While the view is animating, the map is redrawn in every frame anyway. It
	 * then follows its container as usual. An animation of the view requested
	 * during the hold starts after it.
	 *
	 * To let the view move along instead, pass the space that the container loses
	 * in the end as `padding`. Requested animations then start at once and aim at
	 * the space that remains. The hold lasts at least until they end.
	 *
	 * Call the returned function when the animation ends: the map then takes the
	 * size of its container again. A later hold replaces the current one.
	 */
	holdSize(
		size: Size,
		anchor: ViewportAnchor,
		padding?: [top: number, right: number, bottom: number, left: number],
	): () => void {
		const map = this.getMap();
		const target = map?.getTargetElement();
		const oldSize = map?.getSize();
		const layers = map
			?.getViewport()
			?.querySelector<HTMLElement>(".ol-layers");
		if (!map || !target || !oldSize || !layers) {
			return () => {};
		}

		const view = map.getView();
		if (view.getAnimating()) {
			this._releaseSize?.();
			return () => {};
		}

		this._restorePadding?.();
		const [x, y] = ANCHORS[anchor];
		// OpenLayers keeps the centre on a resize. Keep the anchor instead.
		const resizeAroundAnchor = (from: Size, to: Size) => {
			const resolution = view.getResolution() ?? 0;
			const dx = (0.5 - x) * (to[0]! - from[0]!) * resolution;
			const dy = (0.5 - y) * (to[1]! - from[1]!) * resolution;
			if (dx || dy) {
				view.adjustCenter(rotate([dx, -dy], view.getRotation()));
			}
		};

		resizeAroundAnchor(oldSize, size);
		// Shadows the method for OpenLayers' own resize observer.
		map.updateSize = () => {};
		// Margins instead of a transform: layout snaps them to whole pixels.
		Object.assign(layers.style, {
			left: `${x * 100}%`,
			top: `${y * 100}%`,
			width: `${size[0]}px`,
			height: `${size[1]}px`,
			marginLeft: `${-x * size[0]!}px`,
			marginTop: `${-y * size[1]!}px`,
		});
		view.setViewportSize(size);
		map.setSize(size);
		if (padding) {
			const oldPadding = view.padding;
			// Changes the centre of the view, but not what the map shows.
			view.padding = padding.map(
				(value, i) => value + (oldPadding?.[i] ?? 0),
			);
			this._restorePadding = () => {
				this._restorePadding = undefined;
				view.padding = oldPadding;
			};
		}

		const release = () => {
			if (this._releaseSize !== release) {
				return;
			}
			if (padding && view.getAnimating()) {
				map.once("postrender", release);
				return;
			}
			this._releaseSize = undefined;
			this._restorePadding?.();
			resizeAroundAnchor(size, [target.offsetWidth, target.offsetHeight]);
			Object.assign(layers.style, {
				left: "",
				top: "",
				width: "100%",
				height: "100%",
				marginLeft: "",
				marginTop: "",
			});
			delete (map as Partial<typeof map>).updateSize;
			map.updateSize();
			if (map.getSize()?.join() === size.join()) {
				// Nothing to redraw, but an animation may be waiting for a frame.
				map.render();
			}
		};
		this._releaseSize = release;
		if (padding) {
			// After this frame: the container's animation has just started.
			setTimeout(() => this._runPendingAnimation?.());
		}
		return release;
	}
}
