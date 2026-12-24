/**
 * Reports that a part of the map controller has no map to work with. Without a
 * document, for example during server rendering, that is expected.
 */
export default function reportMissingMap(part: string) {
	if (typeof document !== "undefined") {
		console.error(
			`[mapsight] Could not initialize ${part}: there is no map.`,
		);
	}
}
