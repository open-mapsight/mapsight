import {parentPort, workerData} from "node:worker_threads";

import compileStyle, {type CompileStyleOptions} from "./compileStyle.ts";

const options = workerData as CompileStyleOptions;

parentPort!.on("message", (source: string) =>
	parentPort!.postMessage(compileStyle(source, options)),
);
// The compiler is loaded now.
parentPort!.postMessage("ready");
