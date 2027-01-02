import {type Browser, chromium} from "playwright";
import {afterAll, beforeAll, expect, it} from "vitest";

import {spatialNavigationChecks} from "./checks/spatial-navigation.ts";
import {resolveConfig} from "./config.ts";
import {installInPage} from "./page/instrument.ts";
import type {RawFinding} from "./types.ts";

type Variant =
	| "working"
	| "silent"
	| "assertive"
	| "focus-steal"
	| "no-focus-return"
	| "stuck";

/**
 * A minimal explorer over three stops (west, east, south). Each variant breaks
 * one part of the contract.
 */
function installExplorer(variant: Variant) {
	const control = document.querySelector<HTMLElement>(".explorer")!;
	const main = control.querySelector<HTMLButtonElement>(".explorer__main")!;
	const live = control.querySelector<HTMLElement>(".explorer__live")!;
	const details = document.querySelector<HTMLElement>(".details")!;
	const outside = document.querySelector<HTMLElement>(".outside")!;
	if (variant === "assertive") {
		live.setAttribute("aria-live", "assertive");
	}
	const moves: Record<string, Record<string, string>> = {
		west: {ArrowRight: "east", ArrowDown: "south"},
		east: {ArrowLeft: "west"},
		south: {ArrowUp: "west"},
	};
	const announce = (text: string) => {
		if (variant === "silent") return;
		live.textContent = live.textContent === text ? `${text}\u00A0` : text;
	};
	const current = () => control.dataset.ms3SpatialNavCurrent ?? "";
	const setCurrent = (id: string) => {
		control.dataset.ms3SpatialNavCurrent = id;
		main.textContent = `Current stop: ${id}`;
		announce(`${id}.`);
		if (variant === "focus-steal") outside.focus();
	};
	main.addEventListener("keydown", (event) => {
		if (event.key === "Home") {
			if (variant === "stuck") announce("No stop found.");
			else setCurrent("west");
			event.preventDefault();
			return;
		}
		if (event.key.startsWith("Arrow")) {
			event.preventDefault();
			const next = moves[current()]?.[event.key];
			if (next && variant !== "stuck") setCurrent(next);
			else announce(`No stop ${event.key.slice(5).toLowerCase()}.`);
		}
	});
	main.addEventListener("click", () => {
		if (!current()) return;
		details.hidden = false;
		details.querySelector<HTMLElement>("button")!.focus();
	});
	details.addEventListener("keydown", (event) => {
		if (event.key !== "Escape") return;
		details.hidden = true;
		if (variant !== "no-focus-return") main.focus();
	});
}

const FIXTURE = `<main id="app">
	<div class="explorer" role="group" aria-label="Explore by direction"
		data-ms3-spatial-nav-visible="3" data-ms3-spatial-nav-current="">
		<button type="button" class="explorer__main">Start at the nearest stop</button>
		<div class="explorer__live" role="status" aria-live="polite" aria-atomic="true"></div>
	</div>
	<button type="button" class="outside">Outside</button>
	<div class="details" role="dialog" aria-label="Stop details" hidden>
		<button type="button">Close</button>
	</div>
</main>`;

let browser: Browser;

beforeAll(async () => {
	browser = await chromium.launch({
		executablePath: process.env.MAPSIGHT_A11Y_BROWSER,
	});
});

afterAll(async () => {
	await browser?.close();
});

async function audit(variant: Variant) {
	const page = await browser.newPage({viewport: {width: 800, height: 600}});
	try {
		await page.setContent(FIXTURE);
		await page.evaluate(installInPage, {
			root: "#app",
			owners: [],
			hostOwner: "fixture",
			mapViewport: ".ol-viewport",
			mapControls: "button",
		});
		await page.evaluate(installExplorer, variant);
		const target = {id: "explorer", title: "Explorer", url: "about:blank"};
		const findings: RawFinding[] = [];
		const notes: string[] = [];
		await spatialNavigationChecks({
			page,
			cdp: await page.context().newCDPSession(page),
			target: {...target, root: "#app"},
			viewport: {id: "desktop", width: 800, height: 600},
			config: resolveConfig({name: "spatial", targets: [target]}),
			reload: async () => {},
			report: (finding) => findings.push(finding),
			note: (message) => notes.push(message),
		});
		return {
			rules: findings.map(
				(finding) => `${finding.rule}:${finding.status}`,
			),
			notes,
			current: await page
				.locator(".explorer")
				.getAttribute("data-ms3-spatial-nav-current"),
		};
	} finally {
		await page.close();
	}
}

it("passes a working explorer", async () => {
	const result = await audit("working");
	expect(result.rules).toEqual([]);
	expect(result.notes).toEqual([]);
	expect(result.current).toBe("east");
});

it.each<[Variant, string[]]>([
	["silent", ["map/spatial-nav-announcement:fail"]],
	["assertive", ["map/spatial-nav-announcement:fail"]],
	["focus-steal", ["map/spatial-nav-focus:fail"]],
	["no-focus-return", ["map/spatial-nav-focus-return:fail"]],
	["stuck", ["map/spatial-nav-move:fail"]],
])("reports the %s explorer", async (variant, rules) => {
	const result = await audit(variant);
	expect(result.rules).toEqual(rules);
});

it("skips pages without an explorer", async () => {
	const page = await browser.newPage();
	try {
		await page.setContent(`<main id="app"><button>Map</button></main>`);
		await page.evaluate(installInPage, {
			root: "#app",
			owners: [],
			hostOwner: "fixture",
			mapViewport: ".ol-viewport",
			mapControls: "button",
		});
		const target = {id: "none", title: "None", url: "about:blank"};
		const findings: RawFinding[] = [];
		await spatialNavigationChecks({
			page,
			cdp: await page.context().newCDPSession(page),
			target: {...target, root: "#app"},
			viewport: {id: "desktop", width: 800, height: 600},
			config: resolveConfig({name: "spatial", targets: [target]}),
			reload: async () => {},
			report: (finding) => findings.push(finding),
			note: () => {},
		});
		expect(findings).toEqual([]);
	} finally {
		await page.close();
	}
});
