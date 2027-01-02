import {composeSvg} from "./compose.ts";
import {type IconVariant, resolveMapsightIconSpec} from "./icon-id.ts";
import {getIconLayout} from "./layout.ts";
import {svgToDataUrl} from "./svg-data-url.ts";

export type UiIconSrc = {
	src: string;
	width: number;
	height: number;
};

/** Sync composed SVG for UI chrome. Does not rasterize. */
export function uiIconSrc(
	mapsightIconId: string,
	variant: IconVariant = "plain",
): UiIconSrc | null {
	const spec = resolveMapsightIconSpec(mapsightIconId, variant);
	if (!spec) {
		return null;
	}

	const {template} = getIconLayout(spec);
	return {
		src: svgToDataUrl(composeSvg(spec)),
		width: template.width,
		height: template.height,
	};
}
