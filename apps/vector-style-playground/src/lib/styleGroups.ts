import type {StyleExplanation} from "@mapsight/vector-style-compiler/explainFeatureStyle";

/**
 * The style group of each style that the style function returned. A group gives
 * one style, none with `display: none`, or any number with `geometry`. All
 * entries are null if several groups can have any number.
 */
export function groupOfStyles(
	{groups, winning}: Pick<StyleExplanation, "groups" | "winning">,
	styleCount: number,
): Array<string | null> {
	const counts = groups.map((group) => {
		const winner = (property: string) =>
			winning.find((d) => d.group === group && d.property === property);
		if (winner("display")?.evaluated === "none") {
			return 0;
		}
		return winner("geometry") ? null : 1;
	});
	const rest =
		styleCount - counts.reduce<number>((sum, n) => sum + (n ?? 0), 0);
	const unknown = counts.filter((count) => count === null).length;
	if (rest < 0 || unknown > 1 || (unknown === 0 && rest > 0)) {
		return Array.from({length: styleCount}, () => null);
	}
	return groups.flatMap((group, index) =>
		Array.from({length: counts[index] ?? rest}, () => group),
	);
}
