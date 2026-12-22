import type {Coordinate} from "ol/coordinate";
import {rotate} from "ol/coordinate";
import type {Size} from "ol/size";

import {async, controlled, quiet, set} from "../../base/actions";
import WithMap from "./WithMap";

export default class WithSize extends WithMap {
	private _releaseSize: (() => void) | undefined;

	override init() {
		const map = this.getMap();
		if (!map) {
			console.error("Could not initialize WithSize: map is not set");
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
	 * `anchor` is a coordinate that keeps its relative position in the visible
	 * part of the map, and so stays visible. Without one, or outside the map, the
	 * centre of the map takes its place.
	 *
	 * While the view is animating, the map is redrawn in every frame anyway. It
	 * then follows its container as usual.
	 *
	 * Call the returned function when the animation ends: the map then takes the
	 * size of its container again. A later hold replaces the current one.
	 */
	holdSize(size: Size, anchor?: Coordinate): () => void {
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

		const pixel = anchor && map.getPixelFromCoordinate(anchor);
		const [x, y] =
			pixel &&
			// Rounding may put a coordinate on the edge slightly outside.
			[0, 1].every((i) => pixel[i]! > -1 && pixel[i]! < oldSize[i]! + 1)
				? [pixel[0]! / oldSize[0]!, pixel[1]! / oldSize[1]!]
				: [0.5, 0.5];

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

		const release = () => {
			if (this._releaseSize !== release) {
				return;
			}
			this._releaseSize = undefined;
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
		};
		this._releaseSize = release;
		return release;
	}
}
