import type {RawSourceMap, SourcePosition} from "./types.ts";

const BASE64 =
	"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const BASE64_VALUES = new Map(
	[...BASE64].map((char, index) => [char, index] as const),
);

/**
 * [generatedColumn, sourceIndex, originalLine, originalColumn], all 0-based.
 * Only the column is given where a region without a source starts.
 */
export type MappingSegment = [number] | [number, number, number, number];

/** Decodes the Base64 VLQ `mappings` field into absolute segments per generated line. */
export function decodeMappings(mappings: string): MappingSegment[][] {
	const lines: MappingSegment[][] = [];
	let sourceIndex = 0;
	let originalLine = 0;
	let originalColumn = 0;

	for (const line of mappings.split(";")) {
		const segments: MappingSegment[] = [];
		let generatedColumn = 0;

		for (const segment of line.split(",")) {
			if (!segment) {
				continue;
			}
			const fields = decodeVlqSegment(segment);
			generatedColumn += fields[0] ?? 0;
			if (fields.length < 4) {
				segments.push([generatedColumn]);
				continue;
			}
			sourceIndex += fields[1]!;
			originalLine += fields[2]!;
			originalColumn += fields[3]!;
			segments.push([
				generatedColumn,
				sourceIndex,
				originalLine,
				originalColumn,
			]);
		}

		segments.sort((a, b) => a[0] - b[0]);
		lines.push(segments);
	}

	return lines;
}

function decodeVlqSegment(segment: string): number[] {
	const values: number[] = [];
	let value = 0;
	let shift = 0;

	for (const char of segment) {
		const digit = BASE64_VALUES.get(char);
		if (digit === undefined) {
			throw new Error(`Invalid Base64 VLQ character "${char}"`);
		}
		value += (digit & 31) << shift;
		if (digit & 32) {
			shift += 5;
			continue;
		}
		const negative = value & 1;
		value >>>= 1;
		values.push(negative ? -value : value);
		value = 0;
		shift = 0;
	}

	return values;
}

export type OriginalPosition = SourcePosition & {
	sourceIndex: number;
	source: string;
};

export type SourceMapLookup = {
	sources: string[];
	sourcesContent: Array<string | null>;
	/** Maps a 1-based generated position to the closest original position on that line. */
	originalPositionFor(position: SourcePosition): OriginalPosition | null;
};

/**
 * Creates a lookup for a Source Map v3 that maps generated (CSS) positions
 * to original (SCSS) positions. Lookups use the last mapping at or before
 * the requested column on the same generated line.
 */
export function createSourceMapLookup(map: RawSourceMap): SourceMapLookup {
	if (map.version !== 3) {
		throw new Error(`Unsupported source map version ${map.version}`);
	}
	const lines = decodeMappings(map.mappings);
	const sourceRoot = map.sourceRoot ?? "";
	const sources = map.sources.map((source) =>
		sourceRoot && !/^[a-z][\w+.-]*:/i.test(source)
			? sourceRoot.replace(/\/?$/, "/") + source
			: source,
	);

	return {
		sources,
		sourcesContent: sources.map(
			(_, index) => map.sourcesContent?.[index] ?? null,
		),
		originalPositionFor({line, column}) {
			const segments = lines[line - 1];
			if (!segments?.length) {
				return null;
			}
			const target = column - 1;
			let low = 0;
			let high = segments.length - 1;
			let found = -1;
			while (low <= high) {
				const middle = (low + high) >> 1;
				if (segments[middle]![0] <= target) {
					found = middle;
					low = middle + 1;
				} else {
					high = middle - 1;
				}
			}
			if (found === -1) {
				return null;
			}
			const segment = segments[found]!;
			if (segment.length === 1) {
				return null;
			}
			const [, sourceIndex, originalLine, originalColumn] = segment;
			const source = sources[sourceIndex];
			if (source === undefined) {
				return null;
			}
			return {
				sourceIndex,
				source,
				line: originalLine + 1,
				column: originalColumn + 1,
			};
		},
	};
}
