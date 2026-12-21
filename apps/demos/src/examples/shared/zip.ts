import {strToU8, zipSync} from "fflate";

import type {ScaffoldFile} from "./types.ts";

export function createZipBlob(files: readonly ScaffoldFile[]): Blob {
	const entries = Object.fromEntries(
		files.map(({path, content}) => [path, strToU8(content)]),
	);
	return new Blob([new Uint8Array(zipSync(entries))], {
		type: "application/zip",
	});
}

export function triggerDownload(blob: Blob, filename: string): void {
	const url = URL.createObjectURL(blob);
	const anchor = document.createElement("a");
	anchor.href = url;
	anchor.download = filename;
	document.body.append(anchor);
	anchor.click();
	anchor.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}
