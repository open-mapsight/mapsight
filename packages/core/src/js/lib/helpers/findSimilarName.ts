/** Number of characters to add, remove, replace or swap with their neighbour. */
function getDistance(a: string, b: string): number {
	const rows = Array.from({length: a.length + 1}, (_, i) => [i]);
	const at = (i: number, j: number) => rows[i]?.[j] ?? 0;
	for (let j = 1; j <= b.length; j++) {
		rows[0]!.push(j);
	}
	for (let i = 1; i <= a.length; i++) {
		for (let j = 1; j <= b.length; j++) {
			const isSwapped =
				i > 1 &&
				j > 1 &&
				a[i - 1] === b[j - 2] &&
				a[i - 2] === b[j - 1];
			rows[i]!.push(
				Math.min(
					at(i - 1, j) + 1,
					at(i, j - 1) + 1,
					at(i - 1, j - 1) + (a[i - 1] === b[j - 1] ? 0 : 1),
					isSwapped ? at(i - 2, j - 2) + 1 : Infinity,
				),
			);
		}
	}
	return at(a.length, b.length);
}

/** The known name that `name` is most likely a misspelling of, for hints in messages. */
export function findSimilarName(
	name: string,
	knownNames: Iterable<string>,
): string | undefined {
	// Diagnostics should stay inexpensive even for malformed configuration.
	if (typeof name !== "string" || name.length > 128) return undefined;
	let similarName: string | undefined;
	let smallestDistance = Math.max(1, Math.floor(name.length / 3)) + 1;
	for (const knownName of knownNames) {
		if (Math.abs(name.length - knownName.length) >= smallestDistance)
			continue;
		const distance = getDistance(
			name.toLowerCase(),
			knownName.toLowerCase(),
		);
		if (distance < smallestDistance) {
			smallestDistance = distance;
			similarName = knownName;
		}
	}
	return similarName;
}
