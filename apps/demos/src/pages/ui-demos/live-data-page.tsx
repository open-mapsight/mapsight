import {useId, useMemo, useRef, useState} from "react";

import App from "@mapsight/ui/components/app";

import {delay, useMockFeeds} from "../../examples/demos/t05/mock-feeds.ts";
import {
	baseMapsightConfig,
	createFeed,
	createOptions,
	feedUrl,
	styleFunction,
} from "../../ui-demos/live-data-config.ts";
import {UiDemoShell} from "./ui-demo-shell.tsx";

const SHOWN_REQUESTS = 5;

type LoggedRequest = {id: number; time: number; isAnswered: boolean};

const seconds = (ms: number) => `${Math.round(ms / 1000)} s`;

/** The demo server: answers the feed, or fails while `isDown`. */
function useDemoServer(isDown: boolean) {
	const [requests, setRequests] = useState<LoggedRequest[]>([]);
	const count = useRef(0);
	const feeds = useMemo(
		() => ({
			[feedUrl]: async () => {
				const id = ++count.current;
				setRequests((previous) =>
					[
						{id, time: Date.now(), isAnswered: !isDown},
						...previous,
					].slice(0, SHOWN_REQUESTS + 1),
				);
				await delay(200);
				return isDown
					? new Response(null, {status: 503})
					: Response.json(createFeed(id));
			},
		}),
		[isDown],
	);
	useMockFeeds(feeds);
	return requests;
}

function RequestLog({requests}: {requests: LoggedRequest[]}) {
	return (
		<table className="live-data-demo__log">
			<caption>Last requests</caption>
			<thead>
				<tr>
					<th scope="col">Time</th>
					<th scope="col">After</th>
					<th scope="col">Answer</th>
				</tr>
			</thead>
			<tbody>
				{requests
					.slice(0, SHOWN_REQUESTS)
					.map(({id, time, isAnswered}, index) => {
						const previous = requests[index + 1];
						return (
							<tr key={id}>
								<td>
									{new Date(time).toLocaleTimeString("en-GB")}
								</td>
								<td>
									{previous
										? seconds(time - previous.time)
										: "–"}
								</td>
								<td>{isAnswered ? "Data" : "Error 503"}</td>
							</tr>
						);
					})}
			</tbody>
		</table>
	);
}

/** Keeps its state to itself, because a new shell would start a new map. */
function DemoServer() {
	const [isDown, setDown] = useState(false);
	const hintId = useId();
	const requests = useDemoServer(isDown);

	return (
		<section className="live-data-demo" aria-label="Demo server" lang="en">
			<div>
				<p>
					The map loads new data every 5 seconds. Open another tab for
					a while: no requests are sent until you come back.
				</p>
				<label>
					<input
						type="checkbox"
						checked={isDown}
						onChange={(event) => setDown(event.target.checked)}
						aria-describedby={hintId}
					/>{" "}
					The server is down
				</label>
				<p id={hintId}>
					The map then waits longer after every failed request. After
					20 seconds without new data, it says that the data may be
					out of date.
				</p>
			</div>
			<RequestLog requests={requests} />
		</section>
	);
}

export function LiveDataPage() {
	return (
		<UiDemoShell
			baseMapsightConfig={baseMapsightConfig}
			createOptions={createOptions}
			styleFunction={styleFunction}
			controls={<DemoServer />}
		>
			<App />
		</UiDemoShell>
	);
}
