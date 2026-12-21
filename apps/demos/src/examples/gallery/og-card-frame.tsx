import {useRef, useState} from "react";
import {Link} from "react-router-dom";

import {
	PLACE_OG_CARD_HEIGHT as HEIGHT,
	PLACE_OG_CARD_WIDTH as WIDTH,
} from "@mapsight/ui/components/place-og-card";

import {type ExampleMeta, TRACK_BY_ID} from "../shared/types.ts";
import {triggerDownload} from "../shared/zip.ts";
import {ExampleIllustration} from "./example-illustration.tsx";

function fitTitle(title: string) {
	const context = document.createElement("canvas").getContext("2d")!;
	for (let size = 66; size >= 24; size -= 2) {
		context.font = `bold ${size}px Arial, sans-serif`;
		const lines: string[] = [];
		for (const word of title.split(/\s+/)) {
			const last = lines.at(-1);
			if (last && context.measureText(`${last} ${word}`).width <= 565) {
				lines[lines.length - 1] = `${last} ${word}`;
			} else {
				lines.push(word);
			}
		}
		if (
			lines.length * size * 1.12 < 355 &&
			lines.every((line) => context.measureText(line).width <= 565)
		) {
			return {size, lines};
		}
	}
	return {size: 24, lines: [title]};
}

// Rasterize the very same SVG the user previewed. All pictograms are embedded
// data URLs, independent of tile servers, CORS, or the user's device pixel ratio.
async function exportFrame(frame: SVGSVGElement, filename: string) {
	const image = new Image();
	const svg = new XMLSerializer().serializeToString(frame);
	image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
	await image.decode();
	const canvas = document.createElement("canvas");
	canvas.width = WIDTH;
	canvas.height = HEIGHT;
	const context = canvas.getContext("2d");
	if (!context) throw new Error("Canvas unavailable");
	context.drawImage(image, 0, 0);
	const blob = await new Promise<Blob | null>((resolve) =>
		canvas.toBlob(resolve),
	);
	if (!blob) throw new Error("PNG encoding failed");
	triggerDownload(blob, filename);
}

export function OgCardFrame({
	meta,
	capture = false,
}: {
	meta: ExampleMeta;
	capture?: boolean;
}) {
	const frame = useRef<SVGSVGElement>(null);
	const [failed, setFailed] = useState(false);
	const track = TRACK_BY_ID[meta.track];
	const {lines, size} = fitTitle(meta.featureFocus);

	async function download() {
		setFailed(false);
		try {
			await exportFrame(frame.current!, `mapsight-og-${meta.slug}.png`);
		} catch {
			setFailed(true);
		}
	}

	return (
		<div className={capture ? "ex-capture" : "ex-og"}>
			{!capture && (
				<div className="ex-toolbar">
					<p>
						Open Graph image · {WIDTH} × {HEIGHT} px
					</p>
					<div className="ex-actions">
						<Link
							className="ex-btn"
							to={`/examples/${meta.slug}/og?capture=1`}
							target="_blank"
							rel="noopener noreferrer"
						>
							Image only ↗
						</Link>
						<button
							className="ex-btn ex-btn--primary"
							type="button"
							onClick={() => void download()}
						>
							Download PNG
						</button>
					</div>
				</div>
			)}
			{failed && (
				<p role="alert">
					Couldn’t save the PNG. Open the frame to capture it
					manually.
				</p>
			)}
			<svg
				ref={frame}
				data-og-frame=""
				width={WIDTH}
				height={HEIGHT}
				viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
				fontFamily="Arial, sans-serif"
				role="img"
				aria-label={`Mapsight examples · ${meta.featureFocus}`}
			>
				<rect width={WIDTH} height={HEIGHT} fill="#10223b" />
				<svg x="680" width="520" height={HEIGHT}>
					<ExampleIllustration meta={meta} />
				</svg>
				<path
					fill="#8ad8fa"
					d="M56 61 74 53 92 61 110 53V88L92 96 74 88 56 96Z"
				/>
				<path
					fill="none"
					stroke="#10223b"
					strokeWidth="3"
					d="M74 53V88M92 61V96"
				/>
				<text
					x="126"
					y="87"
					fill="white"
					fontWeight="bold"
					fontSize="36"
				>
					Mapsight
				</text>
				<text
					x="624"
					y="84"
					textAnchor="end"
					fill="#b4cbe9"
					fontSize="24"
				>
					Example #{String(meta.id).padStart(2, "0")}
				</text>
				<text fill="white" fontSize={size} fontWeight="bold">
					{lines.map((line, index) => (
						<tspan
							key={index}
							x="56"
							y={
								315 +
								(index - (lines.length - 1) / 2) * size * 1.12 +
								size * 0.32
							}
						>
							{line}
						</tspan>
					))}
				</text>
				<path d="M56 520H624" stroke="#395270" strokeWidth="2" />
				<text
					x="56"
					y="578"
					fill="#8ad8fa"
					fontWeight="bold"
					fontSize="28"
				>
					{track.shortLabel}
				</text>
			</svg>
		</div>
	);
}
