import type {ColorLike} from "ol/colorlike";
import CircleStyle from "ol/style/Circle";
import type Fill from "ol/style/Fill";
import Icon from "ol/style/Icon";
import RegularShape from "ol/style/RegularShape";
import type Stroke from "ol/style/Stroke";
import type Style from "ol/style/Style";

export type StrokeSummary = {
	color: string | null;
	width: number | undefined;
	lineDash: number[] | null;
};

export type RenderedStyleSummary = {
	zIndex: number | undefined;
	fill: string | null;
	stroke: StrokeSummary | null;
	image: {
		type: "circle" | "shape" | "icon" | "image";
		radius?: number;
		fill?: string | null;
		stroke?: StrokeSummary | null;
		src?: string;
	} | null;
	text: {
		text: string | null;
		font: string | null;
		fill: string | null;
		stroke: StrokeSummary | null;
	} | null;
};

export function formatColor(color: ColorLike | number[] | null | undefined) {
	if (color === null || color === undefined) {
		return null;
	}
	if (typeof color === "string") {
		return color;
	}
	if (Array.isArray(color)) {
		const [r = 0, g = 0, b = 0, a = 1] = color;
		return `rgba(${r}, ${g}, ${b}, ${a})`;
	}
	return "(pattern)";
}

const fillColor = (fill: Fill | null | undefined) =>
	fill ? formatColor(fill.getColor() as ColorLike | null) : null;

function strokeSummary(
	stroke: Stroke | null | undefined,
): StrokeSummary | null {
	if (!stroke) {
		return null;
	}
	return {
		color: formatColor(stroke.getColor()),
		width: stroke.getWidth(),
		lineDash: stroke.getLineDash(),
	};
}

/** Plain summary of the OpenLayers styles a style function returned. */
export function summarizeStyle(style: Style): RenderedStyleSummary {
	const image = style.getImage();
	const text = style.getText();
	const rawText = text?.getText();

	let imageSummary: RenderedStyleSummary["image"] = null;
	if (image instanceof CircleStyle) {
		imageSummary = {
			type: "circle",
			radius: image.getRadius(),
			fill: fillColor(image.getFill()),
			stroke: strokeSummary(image.getStroke()),
		};
	} else if (image instanceof RegularShape) {
		imageSummary = {
			type: "shape",
			radius: image.getRadius(),
			fill: fillColor(image.getFill()),
			stroke: strokeSummary(image.getStroke()),
		};
	} else if (image instanceof Icon) {
		imageSummary = {type: "icon", src: image.getSrc()};
	} else if (image) {
		imageSummary = {type: "image"};
	}

	return {
		zIndex: style.getZIndex(),
		fill: fillColor(style.getFill()),
		stroke: strokeSummary(style.getStroke()),
		image: imageSummary,
		text: text
			? {
					text: Array.isArray(rawText)
						? rawText.join("")
						: (rawText ?? null),
					font: text.getFont() ?? null,
					fill: fillColor(text.getFill()),
					stroke: strokeSummary(text.getStroke()),
				}
			: null,
	};
}
