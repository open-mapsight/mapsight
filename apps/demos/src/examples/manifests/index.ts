import {
	type ExampleInfo,
	type ExampleMeta,
	TRACKS,
	type TrackId,
} from "../shared/types.ts";
import {t01Examples} from "./t01.ts";
import {t02Examples} from "./t02.ts";
import {t03Examples} from "./t03.ts";
import {t04Examples} from "./t04.ts";
import {t05Examples} from "./t05.ts";
import {t06Examples} from "./t06.ts";
import {t07Examples} from "./t07.ts";
import {t08Examples} from "./t08.ts";
import {t09Examples} from "./t09.ts";
import {t10Examples} from "./t10.ts";

const tracks: Record<TrackId, readonly ExampleInfo[]> = {
	t01: t01Examples,
	t02: t02Examples,
	t03: t03Examples,
	t04: t04Examples,
	t05: t05Examples,
	t06: t06Examples,
	t07: t07Examples,
	t08: t08Examples,
	t09: t09Examples,
	t10: t10Examples,
};

const demos = import.meta.glob<Awaited<ReturnType<ExampleMeta["loader"]>>>(
	"../demos/**/[0-9]*.tsx",
);

export const ALL_EXAMPLES: readonly ExampleMeta[] = TRACKS.flatMap(
	({id: track}) =>
		tracks[track].map((info) => {
			const sourcePath = `../demos/${track}/${info.slug}.tsx`;
			const loader = demos[sourcePath];
			if (!loader) throw new Error(`Missing example: ${sourcePath}`);
			return {
				...info,
				id: parseInt(info.slug, 10),
				track,
				sourcePath,
				loader,
			};
		}),
);

export function getExampleBySlug(
	slug: string | undefined,
): ExampleMeta | undefined {
	if (!slug) return undefined;
	return ALL_EXAMPLES.find(
		(e) => e.slug === slug || (/^\d+$/.test(slug) && e.id === Number(slug)),
	);
}

/** Lazy raw-source map populated automatically by Vite `?raw` glob. */
export const EXAMPLE_RAW_SOURCES = import.meta.glob<string>(
	"../demos/**/[0-9]*.tsx",
	{query: "?raw", import: "default"},
);
