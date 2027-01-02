import {type IncomingHttpHeaders, createServer} from "node:http";
import type {AddressInfo} from "node:net";

import {onTestFinished} from "vitest";

export interface Answer {
	status?: number;
	headers?: Record<string, string | string[]>;
	body?: string | Buffer;
}

/** Runs a local server until the test ends. Paths without an entry answer 404. */
export async function serve(
	answers: Record<
		string,
		string | Answer | ((headers: IncomingHttpHeaders) => Answer)
	>,
): Promise<string> {
	const server = createServer((request, response) => {
		const path = new URL(request.url!, "http://localhost").pathname;
		const found = answers[path] ?? {status: 404};
		const {
			status = 200,
			headers = {},
			body = "",
		} = typeof found === "function"
			? found(request.headers)
			: typeof found === "string"
				? {body: found}
				: found;
		response.writeHead(status, {"content-type": typeOf(path), ...headers});
		response.end(body);
	});
	await new Promise<void>((resolve) => {
		server.listen(0, "127.0.0.1", resolve);
	});
	onTestFinished(() => {
		server.closeAllConnections();
		server.close();
	});
	return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

function typeOf(path: string): string {
	return path.endsWith(".js")
		? "text/javascript"
		: path.endsWith(".css")
			? "text/css"
			: "text/html; charset=utf-8";
}
