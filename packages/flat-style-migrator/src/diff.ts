/** Minimal line-based unified diff (LCS on the region between common prefix/suffix). */

export type DiffLine = {
	type: " " | "-" | "+";
	text: string;
	oldLine?: number;
	newLine?: number;
};

export function diffLines(before: string, after: string): DiffLine[] {
	const a = before.split("\n");
	const b = after.split("\n");
	let start = 0;
	while (start < a.length && start < b.length && a[start] === b[start]) {
		start++;
	}
	let endA = a.length;
	let endB = b.length;
	while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
		endA--;
		endB--;
	}
	const n = endA - start;
	const m = endB - start;
	const table = new Uint32Array((n + 1) * (m + 1));
	for (let i = n - 1; i >= 0; i--) {
		for (let j = m - 1; j >= 0; j--) {
			table[i * (m + 1) + j] =
				a[start + i] === b[start + j]
					? table[(i + 1) * (m + 1) + j + 1]! + 1
					: Math.max(
							table[(i + 1) * (m + 1) + j]!,
							table[i * (m + 1) + j + 1]!,
						);
		}
	}
	const lines: DiffLine[] = [];
	for (let k = 0; k < start; k++) {
		lines.push({type: " ", text: a[k]!, oldLine: k + 1, newLine: k + 1});
	}
	let i = 0;
	let j = 0;
	while (i < n || j < m) {
		if (i < n && j < m && a[start + i] === b[start + j]) {
			lines.push({
				type: " ",
				text: a[start + i]!,
				oldLine: start + i + 1,
				newLine: start + j + 1,
			});
			i++;
			j++;
		} else if (
			j < m &&
			(i === n ||
				table[i * (m + 1) + j + 1]! >= table[(i + 1) * (m + 1) + j]!)
		) {
			lines.push({
				type: "+",
				text: b[start + j]!,
				newLine: start + j + 1,
			});
			j++;
		} else {
			lines.push({
				type: "-",
				text: a[start + i]!,
				oldLine: start + i + 1,
			});
			i++;
		}
	}
	for (let k = 0; k < a.length - endA; k++) {
		lines.push({
			type: " ",
			text: a[endA + k]!,
			oldLine: endA + k + 1,
			newLine: endB + k + 1,
		});
	}
	const ordered: DiffLine[] = [];
	let run: DiffLine[] = [];
	const flush = () => {
		ordered.push(
			...run.filter((line) => line.type === "-"),
			...run.filter((line) => line.type === "+"),
		);
		run = [];
	};
	for (const line of lines) {
		if (line.type === " ") {
			flush();
			ordered.push(line);
		} else {
			run.push(line);
		}
	}
	flush();
	return ordered;
}

export function unifiedDiff(
	before: string,
	after: string,
	fileA = "a",
	fileB = "b",
	context = 2,
): string {
	if (before === after) {
		return "";
	}
	const lines = diffLines(before, after);
	const out = [`--- ${fileA}`, `+++ ${fileB}`];
	let index = 0;
	while (index < lines.length) {
		if (lines[index]!.type === " ") {
			index++;
			continue;
		}
		const hunkStart = Math.max(0, index - context);
		let hunkEnd = index;
		let cursor = index;
		while (cursor < lines.length) {
			if (lines[cursor]!.type !== " ") {
				hunkEnd = cursor;
				cursor++;
				continue;
			}
			let next = cursor;
			while (next < lines.length && lines[next]!.type === " ") {
				next++;
			}
			if (next < lines.length && next - cursor <= context * 2) {
				cursor = next;
				continue;
			}
			break;
		}
		hunkEnd = Math.min(lines.length - 1, hunkEnd + context);
		const hunk = lines.slice(hunkStart, hunkEnd + 1);
		const oldStart =
			hunk.find((line) => line.oldLine !== undefined)?.oldLine ?? 0;
		const newStart =
			hunk.find((line) => line.newLine !== undefined)?.newLine ?? 0;
		const oldCount = hunk.filter((line) => line.type !== "+").length;
		const newCount = hunk.filter((line) => line.type !== "-").length;
		out.push(`@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`);
		for (const line of hunk) {
			out.push(`${line.type}${line.text}`);
		}
		index = hunkEnd + 1;
	}
	return `${out.join("\n")}\n`;
}
