export type DiffLine = {
	type: "equal" | "add" | "remove";
	text: string;
	/** 1-based line in the old text (equal/remove). */
	oldLine?: number;
	/** 1-based line in the new text (equal/add). */
	newLine?: number;
};

/** More changes than this are shown as one replaced block. */
const MAX_EDITS = 1000;

/** The diff if all lines of `a` are in `b` in the same order, otherwise null. */
function diffAdditions(a: string[], b: string[]): DiffLine[] | null {
	let matched = 0;
	const result = b.map((text, index): DiffLine => {
		const newLine = index + 1;
		return text === a[matched]
			? {type: "equal", text, oldLine: ++matched, newLine}
			: {type: "add", text, newLine};
	});
	return matched === a.length ? result : null;
}

type Snapshot = {base: number; values: Int32Array};

/**
 * Line diff with Myers' O((N+M)·D) algorithm. Keeps a window of the
 * furthest-reaching paths per edit distance for backtracking, so the memory
 * grows with the square of the edit distance. Null above `MAX_EDITS`.
 */
function diffEdits(a: string[], b: string[]): DiffLine[] | null {
	const n = a.length;
	const m = b.length;
	const max = Math.min(n + m, MAX_EDITS);
	const offset = max + 1;
	const v = new Int32Array(2 * max + 3);
	const trace: Snapshot[] = [];
	const at = (snapshot: Snapshot, k: number) =>
		snapshot.values[k - snapshot.base] ?? 0;

	let found = -1;
	for (let d = 0; d <= max && found === -1; d++) {
		trace.push({
			base: -d - 1,
			values: v.slice(offset - d - 1, offset + d + 2),
		});
		for (let k = -d; k <= d; k += 2) {
			let x =
				k === -d || (k !== d && v[offset + k - 1]! < v[offset + k + 1]!)
					? v[offset + k + 1]!
					: v[offset + k - 1]! + 1;
			let y = x - k;
			while (x < n && y < m && a[x] === b[y]) {
				x++;
				y++;
			}
			v[offset + k] = x;
			if (x >= n && y >= m) {
				found = d;
				break;
			}
		}
	}
	if (found === -1) {
		return null;
	}

	const result: DiffLine[] = [];
	let x = n;
	let y = m;
	for (let d = found; d >= 0; d--) {
		const snapshot = trace[d]!;
		const k = x - y;
		const previousK =
			k === -d || (k !== d && at(snapshot, k - 1) < at(snapshot, k + 1))
				? k + 1
				: k - 1;
		const previousX = at(snapshot, previousK);
		const previousY = previousX - previousK;
		while (x > previousX && y > previousY) {
			result.push({
				type: "equal",
				text: a[x - 1]!,
				oldLine: x,
				newLine: y,
			});
			x--;
			y--;
		}
		if (d > 0) {
			if (x === previousX) {
				result.push({type: "add", text: b[y - 1]!, newLine: y});
			} else {
				result.push({type: "remove", text: a[x - 1]!, oldLine: x});
			}
		}
		x = previousX;
		y = previousY;
	}

	return result.reverse();
}

/** Replaces everything between the first and the last difference. */
function diffBlock(a: string[], b: string[]): DiffLine[] {
	const shortest = Math.min(a.length, b.length);
	let start = 0;
	while (start < shortest && a[start] === b[start]) {
		start++;
	}
	let end = 0;
	while (end < shortest - start && a.at(-end - 1) === b.at(-end - 1)) {
		end++;
	}
	const equal = (text: string, oldIndex: number): DiffLine => ({
		type: "equal",
		text,
		oldLine: oldIndex + 1,
		newLine: oldIndex + 1 + (oldIndex < start ? 0 : b.length - a.length),
	});
	return [
		...a.slice(0, start).map(equal),
		...a.slice(start, a.length - end).map((text, index): DiffLine => ({
			type: "remove",
			text,
			oldLine: start + index + 1,
		})),
		...b.slice(start, b.length - end).map((text, index): DiffLine => ({
			type: "add",
			text,
			newLine: start + index + 1,
		})),
		...a
			.slice(a.length - end)
			.map((text, index) => equal(text, a.length - end + index)),
	];
}

/** Line diff from `a` to `b`. Diagnostics normally only add lines. */
export function diffLines(a: string[], b: string[]): DiffLine[] {
	return diffAdditions(a, b) ?? diffEdits(a, b) ?? diffBlock(a, b);
}

export type DiffHunk = {
	oldStart: number;
	oldLength: number;
	newStart: number;
	newLength: number;
	lines: DiffLine[];
};

/** Groups a diff into unified-diff hunks with `context` unchanged lines around changes. */
export function toHunks(diff: DiffLine[], context = 3): DiffHunk[] {
	const ranges: Array<[number, number]> = [];
	diff.forEach((line, index) => {
		if (line.type === "equal") {
			return;
		}
		const start = Math.max(0, index - context);
		const end = Math.min(diff.length - 1, index + context);
		const last = ranges.at(-1);
		if (last && start <= last[1] + 1) {
			last[1] = Math.max(last[1], end);
		} else {
			ranges.push([start, end]);
		}
	});

	return ranges.map(([start, end]) => {
		const lines = diff.slice(start, end + 1);
		const firstOld = lines.find((l) => l.oldLine !== undefined)?.oldLine;
		const firstNew = lines.find((l) => l.newLine !== undefined)?.newLine;
		return {
			oldStart: firstOld ?? 0,
			oldLength: lines.filter((l) => l.type !== "add").length,
			newStart: firstNew ?? 0,
			newLength: lines.filter((l) => l.type !== "remove").length,
			lines,
		};
	});
}
