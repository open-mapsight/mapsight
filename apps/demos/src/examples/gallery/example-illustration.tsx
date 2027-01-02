import {memo} from "react";

import {uiIconSrc} from "@mapsight/traffic-style/icon";

import {type ExampleMeta, TRACK_BY_ID} from "../shared/types.ts";
import {InterfacePreview} from "./interface-preview.tsx";

// One Mapsight pictogram per example. These are illustrations, so the gallery
// can render every card and export a PNG without loading a single map tile.
const symbols: Record<number, string> = {
	1: "fa-faucet-drip",
	2: "sehenswuerdigkeit",
	3: "fa-glass-water-droplet",
	4: "museum",
	5: "hochschule",
	6: "fa-campground",
	7: "fa-hospital",
	8: "fa-utensils",
	9: "fa-wrench",
	10: "bike",
	11: "fa-building",
	12: "fa-flag-checkered",
	13: "WM",
	14: "fa-tower-broadcast",
	15: "fa-route",
	16: "01",
	17: "fa-water",
	18: "WM",
	19: "fa-utensils",
	20: "db",
	21: "U1",
	22: "fa-truck-ramp-box",
	23: "fa-truck",
	24: "fa-charging-station",
	25: "fa-car",
	26: "fa-wheelchair",
	27: "fa-bolt",
	28: "Aa",
	29: "UI",
	30: "fa-thunderstorm-sun",
	31: "3D",
	32: "fa-building",
	33: "fa-bicycle",
	34: "fa-users",
	35: "parkanlage",
	36: "fa-tower-broadcast",
	37: "fa-campground",
	38: "Aa",
	39: "fa-truck",
	40: "charging-station",
	41: "fa-plug-circle-bolt",
	42: "bundr",
	43: "fa-bolt",
	44: "fa-tree",
	45: "fa-tree-alt",
	46: "fa-wifi",
	47: "fa-tower-broadcast",
	48: "fa-boxes-packing",
	49: "fa-route",
	50: "fa-bus",
	51: "fa-bicycle",
	52: "fa-cloud-sun",
	53: "fa-umbrella",
	54: "fa-water",
	55: "fa-thunderstorm-sun",
	56: "fa-heart-circle-bolt",
	57: "fa-car-bus",
	58: "info",
	59: "fa-building",
	60: "fa-warehouse",
	61: "fa-cafe",
	62: "fa-shoe-prints",
	63: "marker",
	64: "km",
	65: "fa-users",
	66: "fa-cafe",
	67: "fa-frog",
	68: "bilbiothek_archiv",
	69: "fa-key",
	70: "fa-tree",
	71: "fa-wrench",
	72: "ort",
	73: "fa-marker",
	74: "fa-route",
	75: "fa-tree",
	76: "fa-crow",
	77: "fa-route",
	78: "fa-tree-alt",
	79: "bike",
	80: "fa-person-biking",
	81: "UI",
	82: "fa-chair",
	83: "fa-truck-fast",
	84: "fa-bolt",
	85: "ort",
	86: "Aa",
	87: "fa-wheelchair",
	88: "EN",
	89: "fa-info",
	90: "fa-car-bus",
	91: "UI",
	92: "bilbiothek_archiv",
	93: "fa-route",
	94: "fa-marker",
	95: "OG",
	96: "UI",
	97: "info",
	98: "fa-route",
	99: "sehenswuerdigkeit",
	100: "fa-bus",
	101: "fa-building",
	102: "bilbiothek_archiv",
	103: "fa-flag-checkered",
	104: "fa-bridge-water",
	105: "fa-marker",
	106: "umleitung",
	107: "fa-helicopter",
	108: "fa-route",
	109: "fa-boxes-packing",
	110: "fa-person-walking",
	111: "fa-tower-broadcast",
	112: "fa-water-lower",
	113: "fa-bridge-water",
	114: "fa-route",
	115: "fa-marker",
	116: "fa-recycle",
	117: "bilbiothek_archiv",
	118: "fa-wheelchair",
	119: "fa-bridge-water",
	120: "fa-seedling",
};

export const ExampleIllustration = memo(function ExampleIllustration({
	meta,
	preview = false,
}: {
	meta: ExampleMeta;
	preview?: boolean;
}) {
	const controls = preview && meta.track === "t09";
	const accent = TRACK_BY_ID[meta.track].accentColor;
	const icon = controls
		? undefined
		: uiIconSrc(`${symbols[meta.id] ?? "marker"}/${accent}`);
	const angle = ((meta.id * 17) % 70) - 35;
	const areas = meta.track === "t04" || meta.track === "t08";
	const route = meta.id % 3 === 2 || meta.track === "t07";
	return (
		<svg
			aria-hidden="true"
			viewBox="0 0 360 150"
			width="100%"
			height="100%"
			preserveAspectRatio="xMidYMid slice"
		>
			<rect width="360" height="150" fill="#e7edf1" />
			<g transform={`rotate(${angle} 180 75)`}>
				<path
					fill="#c8e5ce"
					d="M-50 60 41 13 102 73 78 191H-50ZM234 -39H412V48L313 67 258 26Z"
				/>
				<path
					fill="none"
					stroke="#fff"
					strokeWidth="3"
					d="M33 -60V200M63 -48V49L139 105 93 204M108 -62V44L181 75 228 3V-68M136 -66V18H331M157 -44V18M185 -44V18M273 -54V60L218 191M301 52 270 190M332 45 300 180M362 40 330 180M395 29 363 167M-23 4H108M-15 33H107M-38 133 89 109 173 128 270 87 411 122M120 159 203 147 250 155 268 124 401 156"
				/>
				<path
					fill="none"
					stroke="#a3d8ed"
					strokeWidth="18"
					d="M-25 16C79 33 11 158 151 166S241 33 310 23 369 42 407 1"
				/>
				<path
					fill="none"
					stroke="#fff"
					strokeWidth="8"
					d="M-20 91 89 57 180 75 287 38 403 87M201 -65 180 75 228 164 299 238"
				/>
				{!controls && (
					<g stroke={accent} fill={accent} strokeLinejoin="round">
						{areas ? (
							<path
								d="M89 57 174 19 245 45 262 91 196 136 136 105Z"
								fillOpacity=".22"
								strokeWidth="3"
							/>
						) : route ? (
							<path
								d="M-20 91 89 57 180 75 287 38 403 87"
								fill="none"
								strokeWidth="4"
							/>
						) : (
							<circle
								cx="180"
								cy="75"
								r="52"
								strokeDasharray="4 4"
								strokeWidth="1.5"
								fillOpacity=".09"
							/>
						)}
						<g stroke="white" strokeWidth="2.5">
							<circle cx="89" cy="57" r="6" />
							<circle cx="287" cy="38" r="6" />
							<circle cx="136" cy="105" r="5" />
							<circle cx="216" cy="142" r="5" />
						</g>
					</g>
				)}
			</g>
			{controls ? (
				<g fontFamily="system-ui, sans-serif" fill="#122d3b">
					<InterfacePreview id={meta.id} />
				</g>
			) : (
				<image href={icon?.src} x="144" y="39" width="72" height="72" />
			)}
		</svg>
	);
});
