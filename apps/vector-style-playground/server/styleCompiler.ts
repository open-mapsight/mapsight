import {once} from "node:events";
import {Worker} from "node:worker_threads";

import {
	type CompileFailure,
	type CompiledStyle,
	compileFailure,
} from "../src/lib/protocol.ts";
import type {CompileStyleOptions} from "./compileStyle.ts";

/**
 * Compiles styles one after another in a worker thread. An endless loop in a
 * style blocks only this thread. The thread is stopped at the limits, or as
 * soon as nobody waits for the result any more. The largest style in this
 * repository needs half a second. Node.js ignores `maxMemoryMb` if its option
 * `--max-old-space-size` is set.
 */
export function createStyleCompiler(
	options: CompileStyleOptions,
	{timeoutMs = 5000, maxMemoryMb = 512} = {},
) {
	let current: Promise<Worker> | undefined;
	let queue: Promise<unknown> = Promise.resolve();

	function start() {
		const worker = new Worker(
			new URL("./compileWorker.ts", import.meta.url),
			{
				workerData: options,
				resourceLimits: {maxOldGenerationSizeMb: maxMemoryMb},
			},
		);
		const ready = once(worker, "message").then(() => worker);
		// An error event without a listener would end the dev server.
		worker.on("error", () => {});
		worker.on("exit", () => {
			if (current === ready) {
				current = undefined;
			}
		});
		return ready;
	}

	/** Stops the thread. The next style gets a new one. */
	async function close() {
		const worker = current;
		current = undefined;
		await (await worker?.catch(() => undefined))?.terminate();
	}

	async function run(source: string, signal: AbortSignal) {
		const worker = await (current ??= start());
		signal.throwIfAborted();
		const timeout = AbortSignal.timeout(timeoutMs);
		worker.postMessage(source);
		try {
			const [result] = (await once(worker, "message", {
				signal: AbortSignal.any([signal, timeout]),
			})) as [CompiledStyle | CompileFailure];
			return result;
		} catch (error) {
			await close();
			if (signal.aborted) {
				throw error;
			}
			if (timeout.aborted) {
				return compileFailure(
					"limit",
					`Stopped after ${timeoutMs / 1000} seconds. Does the style contain an endless or very long loop?`,
				);
			}
			if (
				(error as NodeJS.ErrnoException).code ===
				"ERR_WORKER_OUT_OF_MEMORY"
			) {
				return compileFailure(
					"limit",
					`Stopped because the style needs more than ${maxMemoryMb} MB of memory. Does a loop or a mixin repeat too much?`,
				);
			}
			throw error;
		}
	}

	return {
		/** Rejects when `signal` aborts or when the compiler cannot be loaded. */
		compile(source: string, signal: AbortSignal) {
			const result = queue.then(() => run(source, signal));
			queue = result.catch(() => {});
			return result;
		},
		close,
	};
}
