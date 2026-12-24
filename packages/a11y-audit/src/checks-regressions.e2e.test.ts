import {mkdtemp, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {pathToFileURL} from "node:url";

import {chromium} from "playwright";
import {afterAll, beforeAll, describe, expect, it} from "vitest";

import {dialogContract} from "./checks/dialogs.ts";
import {reflowCheck, textSpacingCheck} from "./checks/layout.ts";
import {resolveConfig} from "./config.ts";
import {installInPage} from "./page/instrument.ts";
import {runAudit} from "./runner.ts";
import type {RawFinding} from "./types.ts";

let workDir: string;

beforeAll(async () => {
	workDir = await mkdtemp(path.join(tmpdir(), "a11y-audit-regressions-"));
});

afterAll(async () => {
	await rm(workDir, {recursive: true, force: true});
});

async function writeHtml(name: string, html: string): Promise<string> {
	const file = path.join(workDir, name);
	await writeFile(file, html, "utf8");
	return pathToFileURL(file).href;
}

describe("dialogs check in scenarios", () => {
	it("preserves scenario state instead of unconditionally reloading and re-runs scenario setup after dirty recovery", async () => {
		const url = await writeHtml(
			"scenario-dialogs.html",
			`<!doctype html>
			<html lang="en">
			<head><meta charset="utf-8"><title>Scenario dialogs</title></head>
			<body>
				<main id="app">
					<button type="button" id="enter-step">Enter step</button>
					<div id="step-content" hidden>
						<button type="button" id="sticky-trigger" aria-haspopup="dialog" aria-expanded="false">Sticky</button>
						<div id="sticky-dialog" role="dialog" aria-label="Sticky" hidden>
							<button type="button">Inside sticky</button>
						</div>
						<button type="button" id="unnamed-trigger" aria-haspopup="dialog" aria-expanded="false">Unnamed</button>
						<div id="unnamed-dialog" role="dialog" hidden>
							<button type="button" id="unnamed-first">Inside unnamed</button>
						</div>
					</div>
				</main>
				<script>
					document.getElementById("enter-step").addEventListener("click", () => {
						document.getElementById("step-content").hidden = false;
					});
					const stickyTrigger = document.getElementById("sticky-trigger");
					const stickyDialog = document.getElementById("sticky-dialog");
					stickyTrigger.addEventListener("click", () => {
						// Leaves the page dirty (cannot close via Escape or second activation)
						stickyDialog.hidden = false;
						stickyTrigger.setAttribute("aria-expanded", "true");
					});
					const unnamedTrigger = document.getElementById("unnamed-trigger");
					const unnamedDialog = document.getElementById("unnamed-dialog");
					unnamedTrigger.addEventListener("click", () => {
						unnamedDialog.hidden = false;
						unnamedTrigger.setAttribute("aria-expanded", "true");
						document.getElementById("unnamed-first").focus();
					});
					unnamedDialog.addEventListener("keydown", (event) => {
						if (event.key === "Escape") {
							unnamedDialog.hidden = true;
							unnamedTrigger.setAttribute("aria-expanded", "false");
							unnamedTrigger.focus();
						}
					});
				</script>
			</body>
			</html>`,
		);
		const outDir = path.join(workDir, "out-scenario-dialogs");
		let runCount = 0;
		const report = await runAudit({
			outDir,
			browserPath: process.env.MAPSIGHT_A11Y_BROWSER,
			config: {
				name: "scenario-dialogs",
				preset: "none",
				viewports: [
					{id: "desktop", width: 1024, height: 800, checks: []},
				],
				targets: [
					{
						id: "scenario-target",
						title: "Scenario target",
						url,
						root: "#app",
						settleMs: 50,
						scenarios: [
							{
								id: "revealed-dialogs",
								title: "Reveal dialogs inside scenario",
								checks: ["axe", "dialogs"],
								run: async (context) => {
									runCount += 1;
									context.step("reveal step content");
									await context.root
										.locator("#enter-step")
										.click();
								},
							},
						],
					},
				],
			},
		});

		const scenarioState = report.targets[0]!.states.find(
			(state) => state.scenario === "revealed-dialogs",
		);
		expect(scenarioState?.errors).toEqual([]);
		// Recorded once for the initial scenario setup, not duplicated on recovery reload
		expect(scenarioState?.steps).toEqual(["reveal step content"]);
		// Initial setup + 1 recovery reload after #sticky-trigger failed to restore
		expect(runCount).toBe(2);
		expect(
			report.findings.some(
				(finding) =>
					finding.rule === "dialog/escape" &&
					finding.examples[0]?.name === "Sticky",
			),
		).toBe(true);
		expect(
			report.findings.some((finding) => finding.rule === "dialog/name"),
		).toBe(true);
	});
});

describe("expectFocusWithin in runAudit", () => {
	it("fails on missing selector and focus outside, and passes when focus is inside any matched container", async () => {
		const url = await writeHtml(
			"focus-within.html",
			`<!doctype html>
			<html lang="en">
			<head><meta charset="utf-8"><title>Focus within</title></head>
			<body>
				<main id="app">
					<button type="button" id="outside">Outside</button>
					<div class="panel" id="panel-one"><button type="button" id="in-one">One</button></div>
					<div class="panel" id="panel-two"><button type="button" id="in-two">Two</button></div>
				</main>
			</body>
			</html>`,
		);
		const outDir = path.join(workDir, "out-focus-within");
		const report = await runAudit({
			outDir,
			browserPath: process.env.MAPSIGHT_A11Y_BROWSER,
			config: {
				name: "focus-within",
				preset: "none",
				viewports: [
					{id: "desktop", width: 1024, height: 800, checks: []},
				],
				targets: [
					{
						id: "focus-target",
						title: "Focus target",
						url,
						root: "#app",
						settleMs: 50,
						scenarios: [
							{
								id: "missing-selector",
								title: "Missing selector",
								checks: [],
								expectFocusWithin: ".does-not-exist",
								run: async (context) => {
									await context.root
										.locator("#outside")
										.focus();
								},
							},
							{
								id: "outside-focus",
								title: "Focus outside panel",
								checks: [],
								expectFocusWithin: ".panel",
								run: async (context) => {
									await context.root
										.locator("#outside")
										.focus();
								},
							},
							{
								id: "inside-second-match",
								title: "Focus inside second matched panel",
								checks: [],
								expectFocusWithin: ".panel",
								run: async (context) => {
									await context.root
										.locator("#in-two")
										.focus();
								},
							},
						],
					},
				],
			},
		});

		const focusFindings = report.findings.filter(
			(finding) => finding.rule === "focus/expected-target",
		);
		expect(
			focusFindings.some(
				(finding) =>
					finding.scenarios.includes("missing-selector") &&
					finding.description.includes(
						'expectFocusWithin selector ".does-not-exist" matched no elements',
					),
			),
		).toBe(true);
		expect(
			focusFindings.some(
				(finding) =>
					finding.scenarios.includes("outside-focus") &&
					finding.description.includes("instead of inside .panel"),
			),
		).toBe(true);
		expect(
			focusFindings.some((finding) =>
				finding.scenarios.includes("inside-second-match"),
			),
		).toBe(false);
	});
});

describe("initially expanded triggers in dialogs check", () => {
	it("avoids false positives on valid initially expanded disclosures and popovers, restores state, and still catches stale aria-expanded", async () => {
		const browser = await chromium.launch({
			executablePath: process.env.MAPSIGHT_A11Y_BROWSER,
		});
		try {
			const page = await browser.newPage({
				viewport: {width: 1024, height: 800},
			});
			await page.setContent(`<!doctype html>
				<html lang="en">
				<head><meta charset="utf-8"><title>Initially expanded</title></head>
				<body>
					<main id="app">
						<button type="button" id="good-disclosure" aria-expanded="true" aria-controls="good-panel">Section</button>
						<div id="good-panel">Visible section</div>

						<button type="button" id="good-popover-trigger" aria-expanded="true" aria-haspopup="dialog" aria-controls="good-popover">Menu</button>
						<div id="good-popover" role="dialog" aria-label="Menu dialog">
							<button type="button" id="good-popover-item">Item</button>
						</div>

						<button type="button" id="broken-disclosure" aria-expanded="true" aria-controls="broken-panel">Broken</button>
						<div id="broken-panel">Broken section</div>
					</main>
					<script>
						const goodDisclosure = document.getElementById("good-disclosure");
						const goodPanel = document.getElementById("good-panel");
						goodDisclosure.addEventListener("click", () => {
							goodPanel.hidden = !goodPanel.hidden;
							goodDisclosure.setAttribute("aria-expanded", String(!goodPanel.hidden));
						});

						const popoverTrigger = document.getElementById("good-popover-trigger");
						const popover = document.getElementById("good-popover");
						const popoverItem = document.getElementById("good-popover-item");
						popoverTrigger.addEventListener("click", () => {
							popover.hidden = !popover.hidden;
							popoverTrigger.setAttribute("aria-expanded", String(!popover.hidden));
							if (!popover.hidden) {
								popoverItem.focus();
							}
						});
						popover.addEventListener("keydown", (event) => {
							if (event.key === "Escape") {
								popover.hidden = true;
								popoverTrigger.setAttribute("aria-expanded", "false");
								popoverTrigger.focus();
							}
						});

						const brokenDisclosure = document.getElementById("broken-disclosure");
						const brokenPanel = document.getElementById("broken-panel");
						brokenDisclosure.addEventListener("click", () => {
							// Hides panel but leaves aria-expanded stuck at "true"
							brokenPanel.hidden = !brokenPanel.hidden;
						});
					</script>
				</body>
				</html>`);
			await page.evaluate(installInPage, {
				root: "#app",
				owners: [],
				hostOwner: "fixture",
				mapViewport: ".ol-viewport",
				mapControls: "button",
			});

			const target = {
				id: "expanded",
				title: "Expanded",
				url: "about:blank",
				root: "#app",
			};
			const findings: RawFinding[] = [];
			const notes: string[] = [];
			let reloads = 0;
			const cdp = await page.context().newCDPSession(page);
			await cdp.send("Accessibility.enable");

			await dialogContract(
				{
					page,
					cdp,
					target,
					viewport: {id: "desktop", width: 1024, height: 800},
					config: resolveConfig({
						name: "expanded",
						preset: "none",
						targets: [target],
					}),
					reload: () => {
						reloads += 1;
						return Promise.resolve();
					},
					report: (finding) => findings.push(finding),
					note: (message) => notes.push(message),
				},
				() => Promise.resolve(),
			);

			expect(notes).toEqual([]);
			expect(reloads).toBe(0);
			// No false positives for the valid initially-expanded disclosure or popover
			expect(
				findings.filter(
					(finding) =>
						finding.element.name === "Section" ||
						finding.element.name === "Menu",
				),
			).toEqual([]);
			// Still catches the broken initially-expanded disclosure whose aria-expanded never changes
			expect(findings).toHaveLength(1);
			expect(findings[0]?.rule).toBe("dialog/expanded-state");
			expect(findings[0]?.element.name).toBe("Broken");
			// Initial expanded state is restored cleanly for all controls
			const finalState = await page.evaluate(() => ({
				goodDisclosureExpanded: document
					.getElementById("good-disclosure")
					?.getAttribute("aria-expanded"),
				goodPanelHidden: document.getElementById("good-panel")?.hidden,
				popoverExpanded: document
					.getElementById("good-popover-trigger")
					?.getAttribute("aria-expanded"),
				popoverHidden: document.getElementById("good-popover")?.hidden,
				brokenPanelHidden:
					document.getElementById("broken-panel")?.hidden,
			}));
			expect(finalState).toEqual({
				goodDisclosureExpanded: "true",
				goodPanelHidden: false,
				popoverExpanded: "true",
				popoverHidden: false,
				brokenPanelHidden: false,
			});
		} finally {
			await browser.close();
		}
	});
});

describe("disabled axe rules in coverage", () => {
	it("excludes disabled axe rules from report.axeRules and WCAG coverage", async () => {
		const url = await writeHtml(
			"disabled-axe.html",
			`<!doctype html>
			<html lang="en">
			<head><meta charset="utf-8"><title>Disabled axe</title></head>
			<body>
				<main id="app">
					<p style="color:#cccccc;background:#ffffff">Low contrast text</p>
				</main>
			</body>
			</html>`,
		);
		const outDir = path.join(workDir, "out-disabled-axe");
		const report = await runAudit({
			outDir,
			browserPath: process.env.MAPSIGHT_A11Y_BROWSER,
			config: {
				name: "disabled-axe",
				preset: "none",
				axeDisableRules: ["color-contrast"],
				viewports: [
					{id: "desktop", width: 1024, height: 800, checks: ["axe"]},
				],
				targets: [
					{
						id: "contrast-target",
						title: "Contrast target",
						url,
						root: "#app",
						settleMs: 50,
					},
				],
			},
		});

		expect(
			report.axeRules.some((entry) => entry.id === "color-contrast"),
		).toBe(false);
		expect(
			report.axeRules.some((entry) => entry.id === "audio-caption"),
		).toBe(false);
		expect(
			report.findings.some(
				(finding) => finding.rule === "axe/color-contrast",
			),
		).toBe(false);
		expect(report.coverage.find((row) => row.sc === "1.4.3")).toMatchObject(
			{
				automated: [],
				automatedResult: "not-covered",
			},
		);
	});
});

describe("layout textSpacingCheck with comma-separated roots", () => {
	it("applies text spacing to all comma-separated roots and cleans up the style tag", async () => {
		const browser = await chromium.launch({
			executablePath: process.env.MAPSIGHT_A11Y_BROWSER,
		});
		try {
			const page = await browser.newPage({
				viewport: {width: 1024, height: 800},
			});
			await page.setContent(`<!doctype html>
				<html lang="en">
				<head>
					<meta charset="utf-8">
					<title>Multi-root text spacing</title>
					<style>
						body { font: 16px/1.2 sans-serif; margin: 0; }
						.tight { height: 1.2em; overflow: hidden; width: 320px; }
					</style>
				</head>
				<body>
					<div id="mapsight-a11y-audit-text-spacing">Page-owned element</div>
					<section class="root-a"><p class="tight" id="clip-a">Text in first root</p></section>
					<section class="root-b"><p class="tight" id="clip-b">Text in second root</p></section>
				</body>
				</html>`);
			await page.evaluate(installInPage, {
				root: ".root-a, .root-b",
				owners: [],
				hostOwner: "fixture",
				mapViewport: ".ol-viewport",
				mapControls: "button",
			});

			const target = {
				id: "multi-root",
				title: "Multi root",
				url: "about:blank",
				root: ".root-a, .root-b",
			};
			const findings: RawFinding[] = [];
			await textSpacingCheck({
				page,
				cdp: await page.context().newCDPSession(page),
				target,
				viewport: {id: "desktop", width: 1024, height: 800},
				config: resolveConfig({
					name: "multi-root",
					preset: "none",
					targets: [target],
				}),
				reload: async () => {},
				report: (finding) => findings.push(finding),
				note: () => {},
			});

			const selectors = findings
				.filter((finding) => finding.rule === "text-spacing/clipped")
				.map((finding) => finding.element.selector);
			expect(selectors).toContain("p#clip-a");
			expect(selectors).toContain("p#clip-b");
			expect(
				await page.evaluate(() => ({
					injected: document.querySelectorAll(
						"style[data-mapsight-a11y-audit-text-spacing]",
					).length,
					// an unrelated page element with the old reserved id survives
					pageOwned:
						document.getElementById(
							"mapsight-a11y-audit-text-spacing",
						)?.textContent ?? null,
				})),
			).toEqual({injected: 0, pageOwned: "Page-owned element"});
		} finally {
			await browser.close();
		}
	});
});

describe("layout reflowCheck with control roots", () => {
	it("checks a matched root that is itself a control", async () => {
		const browser = await chromium.launch({
			executablePath: process.env.MAPSIGHT_A11Y_BROWSER,
		});
		try {
			const page = await browser.newPage({
				viewport: {width: 320, height: 640},
			});
			await page.setContent(`<!doctype html>
				<html lang="en">
				<head><meta charset="utf-8"><title>Control root</title></head>
				<body>
					<div style="width: 0; height: 0; overflow: hidden">
						<button type="button" class="root-control">Clipped</button>
					</div>
				</body>
				</html>`);
			await page.evaluate(installInPage, {
				root: ".root-control",
				owners: [],
				hostOwner: "fixture",
				mapViewport: ".ol-viewport",
				mapControls: "button",
			});
			const target = {
				id: "control-root",
				title: "Control root",
				url: "about:blank",
				root: ".root-control",
			};
			const findings: RawFinding[] = [];
			await reflowCheck({
				page,
				cdp: await page.context().newCDPSession(page),
				target,
				viewport: {id: "mobile", width: 320, height: 640},
				config: resolveConfig({
					name: "control-root",
					preset: "none",
					targets: [target],
				}),
				reload: async () => {},
				report: (finding) => findings.push(finding),
				note: () => {},
			});
			expect(
				findings.filter(
					(finding) => finding.rule === "reflow/clipped-control",
				),
			).toHaveLength(1);
		} finally {
			await browser.close();
		}
	});
});

interface DialogContractRun {
	findings: RawFinding[];
	notes: string[];
	reloads: number;
	state: unknown;
}

/**
 * Runs dialogContract against a fixture file. `reload` really navigates, so
 * recovery restores the initial DOM like the runner does.
 */
async function runDialogContractOn(
	name: string,
	html: string,
	inspect: () => unknown = () => null,
): Promise<DialogContractRun> {
	const url = await writeHtml(name, html);
	const browser = await chromium.launch({
		executablePath: process.env.MAPSIGHT_A11Y_BROWSER,
	});
	try {
		const page = await browser.newPage({
			viewport: {width: 1024, height: 800},
		});
		await page.addInitScript(installInPage, {
			root: "#app",
			owners: [],
			hostOwner: "fixture",
			mapViewport: ".ol-viewport",
			mapControls: "button",
		});
		const load = async () => {
			await page.goto(url, {waitUntil: "domcontentloaded"});
			await page.locator("#app").waitFor({state: "attached"});
			await page.waitForTimeout(100);
		};
		await load();
		const target = {id: "dialogs", title: "Dialogs", url, root: "#app"};
		const findings: RawFinding[] = [];
		const notes: string[] = [];
		let reloads = 0;
		const cdp = await page.context().newCDPSession(page);
		await cdp.send("Accessibility.enable");
		await dialogContract(
			{
				page,
				cdp,
				target,
				viewport: {id: "desktop", width: 1024, height: 800},
				config: resolveConfig({
					name: "dialogs",
					preset: "none",
					targets: [target],
				}),
				reload: async () => {
					reloads += 1;
					await load();
				},
				report: (finding) => findings.push(finding),
				note: (message) => notes.push(message),
			},
			() => Promise.resolve(),
		);
		return {findings, notes, reloads, state: await page.evaluate(inspect)};
	} finally {
		await browser.close();
	}
}

describe("dialogs check with initially open popups", () => {
	it("audits an initially open native modal whose external trigger is inert", async () => {
		const {findings} = await runDialogContractOn(
			"initially-open-modal.html",
			`<!doctype html>
			<html lang="en">
			<head><meta charset="utf-8"><title>Initially open modal</title></head>
			<body>
				<main id="app">
					<button type="button" id="open-settings" aria-haspopup="dialog">Settings</button>
				</main>
				<dialog id="settings"><button type="button">Inside</button></dialog>
				<script>
					const settings = document.getElementById("settings");
					settings.addEventListener("cancel", (event) => event.preventDefault());
					settings.showModal();
				</script>
			</body>
			</html>`,
		);
		const rules = findings.map((finding) => finding.rule);
		expect(rules).toContain("dialog/name");
		expect(rules).toContain("dialog/escape");
		// the inert trigger is not blamed for the unrelated modal
		expect(
			findings.filter((finding) => finding.element.name === "Settings"),
		).toEqual([]);
	});

	it("reports an initially expanded, non-focusable click-only trigger", async () => {
		const {findings, reloads, state} = await runDialogContractOn(
			"click-only-expanded.html",
			`<!doctype html>
			<html lang="en">
			<head><meta charset="utf-8"><title>Click-only trigger</title></head>
			<body>
				<main id="app">
					<div role="button" id="filters" aria-expanded="true" aria-controls="filter-panel">Filters</div>
					<div id="filter-panel">Filter panel</div>
				</main>
				<script>
					const filters = document.getElementById("filters");
					const panel = document.getElementById("filter-panel");
					filters.addEventListener("click", () => {
						panel.hidden = !panel.hidden;
						filters.setAttribute("aria-expanded", String(!panel.hidden));
					});
				</script>
			</body>
			</html>`,
			() =>
				document
					.getElementById("filters")
					?.getAttribute("aria-expanded"),
		);
		expect(
			findings.some(
				(finding) =>
					finding.rule === "dialog/activation-key" &&
					finding.element.name === "Filters",
			),
		).toBe(true);
		expect(reloads).toBe(0);
		expect(state).toBe("true");
	});

	it("audits all initially open sibling dialogs even when stableSelector collides", async () => {
		const {findings} = await runDialogContractOn(
			"sibling-open-dialogs.html",
			`<!doctype html>
			<html lang="en">
			<head><meta charset="utf-8"><title>Sibling open dialogs</title></head>
			<body>
				<main id="app">
					<dialog id="d1" open aria-label="First dialog">
						<button type="button" id="d1-btn">First action</button>
					</dialog>
					<dialog id="d2" open>
						<button type="button" id="d2-btn">Second action</button>
					</dialog>
				</main>
				<script>
					for (const id of ["d1", "d2"]) {
						const dialog = document.getElementById(id);
						dialog.addEventListener("keydown", (event) => {
							if (event.key === "Escape") {
								dialog.close();
							}
						});
					}
				</script>
			</body>
			</html>`,
		);
		const nameFindings = findings.filter(
			(finding) => finding.rule === "dialog/name",
		);
		expect(nameFindings).toHaveLength(1);
		expect(nameFindings[0]?.element.html).toContain('id="d2"');
	});

	it("reports missing initial focus on an initially open modal before testing internal triggers", async () => {
		const {findings} = await runDialogContractOn(
			"initially-open-modal-body-focus.html",
			`<!doctype html>
			<html lang="en">
			<head><meta charset="utf-8"><title>Modal body focus</title></head>
			<body>
				<main id="app">
					<dialog id="welcome" aria-label="Welcome">
						<button type="button" id="details-toggle" aria-expanded="false" aria-controls="details-panel">Details</button>
						<div id="details-panel" hidden>More information</div>
					</dialog>
				</main>
				<script>
					const dialog = document.getElementById("welcome");
					dialog.showModal();
					if (document.activeElement instanceof HTMLElement) {
						document.activeElement.blur();
					}
					const toggle = document.getElementById("details-toggle");
					const panel = document.getElementById("details-panel");
					toggle.addEventListener("click", () => {
						panel.hidden = !panel.hidden;
						toggle.setAttribute("aria-expanded", String(!panel.hidden));
					});
				</script>
			</body>
			</html>`,
		);
		expect(
			findings.some(
				(finding) =>
					finding.rule === "dialog/initial-focus" &&
					finding.element.html.includes('id="welcome"'),
			),
		).toBe(true);
		expect(
			findings.filter((finding) => finding.element.name === "Details"),
		).toEqual([]);
	});

	it("does not attribute an unrelated open dialog to an expanded control with aria-controls", async () => {
		const {findings} = await runDialogContractOn(
			"expanded-section-with-unrelated-chat.html",
			`<!doctype html>
			<html lang="en">
			<head><meta charset="utf-8"><title>Expanded section and chat</title></head>
			<body>
				<main id="app">
					<button type="button" id="section-btn" aria-expanded="true" aria-controls="section-panel">Section</button>
					<div id="section-panel">Always-open section content</div>
					<div id="chat" role="dialog" aria-label="Chat">
						<button type="button" id="chat-msg">Reply</button>
					</div>
				</main>
				<script>
					const chat = document.getElementById("chat");
					chat.addEventListener("keydown", (event) => {
						if (event.key === "Escape") {
							chat.hidden = true;
						}
					});
				</script>
			</body>
			</html>`,
		);
		expect(
			findings.filter((finding) => finding.element.name === "Section"),
		).toEqual([]);
		expect(findings).toEqual([]);
	});
});

describe("dialogs check restoration", () => {
	it("requests recovery when another control drifted (single-select accordion)", async () => {
		const {findings, notes, reloads, state} = await runDialogContractOn(
			"single-select-accordion.html",
			`<!doctype html>
			<html lang="en">
			<head><meta charset="utf-8"><title>Accordion</title></head>
			<body>
				<main id="app">
					<button type="button" id="acc-a" aria-expanded="true" aria-controls="panel-a">Section A</button>
					<div id="panel-a">A content</div>
					<button type="button" id="acc-b" aria-expanded="false" aria-controls="panel-b">Section B</button>
					<div id="panel-b" hidden>B content</div>
				</main>
				<script>
					const items = [
						[document.getElementById("acc-a"), document.getElementById("panel-a")],
						[document.getElementById("acc-b"), document.getElementById("panel-b")],
					];
					for (const [button, panel] of items) {
						button.addEventListener("click", () => {
							const expand = button.getAttribute("aria-expanded") !== "true";
							for (const [otherButton, otherPanel] of items) {
								const open = expand && otherButton === button;
								otherButton.setAttribute("aria-expanded", String(open));
								otherPanel.hidden = !open;
							}
						});
					}
				</script>
			</body>
			</html>`,
			() => ({
				a: document
					.getElementById("acc-a")
					?.getAttribute("aria-expanded"),
				b: document
					.getElementById("acc-b")
					?.getAttribute("aria-expanded"),
			}),
		);
		expect(notes).toEqual([]);
		expect(findings).toEqual([]);
		expect(reloads).toBeGreaterThanOrEqual(1);
		expect(state).toEqual({a: "true", b: "false"});
	});

	it("reports stale aria-expanded and lost focus when Escape hides the dialog", async () => {
		const {findings} = await runDialogContractOn(
			"stale-expanded.html",
			`<!doctype html>
			<html lang="en">
			<head><meta charset="utf-8"><title>Stale expanded</title></head>
			<body>
				<main id="app">
					<button type="button" id="share" aria-haspopup="dialog" aria-expanded="false" aria-controls="share-dialog">Share</button>
					<div id="share-dialog" role="dialog" aria-label="Share options" hidden>
						<button type="button" id="copy">Copy link</button>
					</div>
				</main>
				<script>
					const share = document.getElementById("share");
					const shareDialog = document.getElementById("share-dialog");
					share.addEventListener("click", () => {
						shareDialog.hidden = !shareDialog.hidden;
						share.setAttribute("aria-expanded", String(!shareDialog.hidden));
						if (!shareDialog.hidden) {
							document.getElementById("copy").focus();
						}
					});
					shareDialog.addEventListener("keydown", (event) => {
						if (event.key === "Escape") {
							// hides the dialog but leaves aria-expanded="true" and drops focus
							shareDialog.hidden = true;
						}
					});
				</script>
			</body>
			</html>`,
		);
		const rules = findings.map((finding) => finding.rule);
		expect(rules).not.toContain("dialog/escape");
		expect(rules).toContain("dialog/expanded-state");
		expect(rules).toContain("dialog/focus-return");
	});

	it("reports stale aria-expanded added dynamically on open and not reset on Escape", async () => {
		const {findings} = await runDialogContractOn(
			"dynamic-stale-expanded.html",
			`<!doctype html>
			<html lang="en">
			<head><meta charset="utf-8"><title>Dynamic stale expanded</title></head>
			<body>
				<main id="app">
					<button type="button" id="dynamic-open" aria-haspopup="dialog">Open</button>
					<div id="dynamic-dialog" role="dialog" aria-label="Dynamic dialog" hidden>
						<button type="button" id="dynamic-inside">Inside</button>
					</div>
				</main>
				<script>
					const trigger = document.getElementById("dynamic-open");
					const dialog = document.getElementById("dynamic-dialog");
					const inside = document.getElementById("dynamic-inside");
					trigger.addEventListener("click", () => {
						dialog.hidden = false;
						trigger.setAttribute("aria-expanded", "true");
						inside.focus();
					});
					dialog.addEventListener("keydown", (event) => {
						if (event.key === "Escape") {
							dialog.hidden = true;
							// returns focus but leaves dynamically added aria-expanded="true" stale
							trigger.focus();
						}
					});
				</script>
			</body>
			</html>`,
		);
		const rules = findings.map((finding) => finding.rule);
		expect(rules).not.toContain("dialog/escape");
		expect(rules).not.toContain("dialog/focus-return");
		expect(rules).toContain("dialog/expanded-state");
		expect(
			findings.some(
				(finding) =>
					finding.rule === "dialog/expanded-state" &&
					finding.element.name === "Open",
			),
		).toBe(true);
	});
});

describe("runner state isolation", () => {
	it("restores clean scenario state before dialogs when keyboard ran first", async () => {
		const url = await writeHtml(
			"keyboard-then-dialogs.html",
			`<!doctype html>
			<html lang="en">
			<head><meta charset="utf-8"><title>Keyboard then dialogs</title></head>
			<body>
				<main id="app">
					<button type="button" id="enter-step">Enter step</button>
					<div id="step" hidden>
						<button type="button" id="mutator">Mutator</button>
						<button type="button" id="unnamed-trigger" aria-haspopup="dialog" aria-expanded="false">Unnamed</button>
						<div id="unnamed-dialog" role="dialog" hidden>
							<button type="button" id="unnamed-first">Inside unnamed</button>
						</div>
					</div>
				</main>
				<script>
					document.getElementById("enter-step").addEventListener("click", () => {
						document.getElementById("step").hidden = false;
					});
					const trigger = document.getElementById("unnamed-trigger");
					const dialog = document.getElementById("unnamed-dialog");
					// the keyboard walk focusing this button mutates the page
					document.getElementById("mutator").addEventListener("focus", () => {
						trigger.remove();
					});
					trigger.addEventListener("click", () => {
						dialog.hidden = false;
						trigger.setAttribute("aria-expanded", "true");
						document.getElementById("unnamed-first").focus();
					});
					dialog.addEventListener("keydown", (event) => {
						if (event.key === "Escape") {
							dialog.hidden = true;
							trigger.setAttribute("aria-expanded", "false");
							trigger.focus();
						}
					});
				</script>
			</body>
			</html>`,
		);
		let runCount = 0;
		const report = await runAudit({
			outDir: path.join(workDir, "out-keyboard-then-dialogs"),
			browserPath: process.env.MAPSIGHT_A11Y_BROWSER,
			config: {
				name: "keyboard-then-dialogs",
				preset: "none",
				viewports: [
					{id: "desktop", width: 1024, height: 800, checks: []},
				],
				targets: [
					{
						id: "keyboard-dialogs",
						title: "Keyboard then dialogs",
						url,
						root: "#app",
						settleMs: 50,
						scenarios: [
							{
								id: "step",
								title: "Step",
								checks: ["keyboard", "dialogs"],
								run: async (context) => {
									runCount += 1;
									context.step("reveal step content");
									await context.root
										.locator("#enter-step")
										.click();
								},
							},
						],
					},
				],
			},
		});
		const state = report.targets[0]!.states.find(
			(candidate) => candidate.scenario === "step",
		);
		expect(state?.errors).toEqual([]);
		expect(state?.steps).toEqual(["reveal step content"]);
		// initial setup + one replay before the dialogs check
		expect(runCount).toBe(2);
		expect(
			report.findings.some(
				(finding) =>
					finding.rule === "dialog/name" &&
					finding.scenarios.includes("step"),
			),
		).toBe(true);
	});

	it("loads a fresh document for #fragment target URLs", async () => {
		const url = `${await writeHtml(
			"fragment.html",
			`<!doctype html>
			<html lang="en">
			<head><meta charset="utf-8"><title>Fragment</title></head>
			<body><main id="app"><ul id="list"></ul></main></body>
			</html>`,
		)}#app`;
		const observed: Array<{dirty: boolean; items: number}> = [];
		const report = await runAudit({
			outDir: path.join(workDir, "out-fragment"),
			browserPath: process.env.MAPSIGHT_A11Y_BROWSER,
			config: {
				name: "fragment",
				preset: "none",
				viewports: [
					{id: "desktop", width: 1024, height: 800, checks: []},
				],
				targets: [
					{
						id: "fragment",
						title: "Fragment",
						url,
						root: "#app",
						settleMs: 50,
						scenarios: [
							{
								id: "dirty",
								title: "Dirty",
								checks: [],
								run: async ({page}) => {
									await page.evaluate(() => {
										(
											window as unknown as {
												dirty?: boolean;
											}
										).dirty = true;
										document
											.getElementById("list")!
											.append(
												document.createElement("li"),
											);
									});
								},
							},
							{
								id: "check",
								title: "Check",
								checks: [],
								run: async ({page}) => {
									observed.push(
										await page.evaluate(() => ({
											dirty:
												(
													window as unknown as {
														dirty?: boolean;
													}
												).dirty ?? false,
											items: document.getElementById(
												"list",
											)!.children.length,
										})),
									);
								},
							},
						],
					},
				],
			},
		});
		expect(
			report.targets[0]!.states.flatMap((state) => state.errors),
		).toEqual([]);
		expect(observed).toEqual([{dirty: false, items: 0}]);
	});
});

describe("axe coverage from executed rules", () => {
	it("records no axe rules when the scenario setup failed", async () => {
		const url = await writeHtml(
			"failed-setup.html",
			`<!doctype html>
			<html lang="en">
			<head><meta charset="utf-8"><title>Failed setup</title></head>
			<body><main id="app"><p>Content</p></main></body>
			</html>`,
		);
		const report = await runAudit({
			outDir: path.join(workDir, "out-failed-setup"),
			browserPath: process.env.MAPSIGHT_A11Y_BROWSER,
			config: {
				name: "failed-setup",
				preset: "none",
				viewports: [
					{id: "desktop", width: 1024, height: 800, checks: []},
				],
				targets: [
					{
						id: "failed-setup",
						title: "Failed setup",
						url,
						root: "#app",
						settleMs: 50,
						scenarios: [
							{
								id: "broken",
								title: "Broken",
								checks: ["axe"],
								run: () =>
									Promise.reject(new Error("setup failed")),
							},
						],
					},
				],
			},
		});
		const state = report.targets[0]!.states.find(
			(candidate) => candidate.scenario === "broken",
		);
		expect(state?.errors).toContain("scenario: setup failed");
		expect(report.axeRules).toEqual([]);
		expect(report.coverage.find((row) => row.sc === "1.4.3")).toMatchObject(
			{automatedResult: "not-covered"},
		);
	});

	it("omits page-level rules a scoped run did not evaluate", async () => {
		const url = await writeHtml(
			"scoped-axe.html",
			`<!doctype html>
			<html lang="en">
			<head><meta charset="utf-8"><title>Scoped axe</title></head>
			<body><main id="app"><p>Content</p></main></body>
			</html>`,
		);
		const report = await runAudit({
			outDir: path.join(workDir, "out-scoped-axe"),
			browserPath: process.env.MAPSIGHT_A11Y_BROWSER,
			config: {
				name: "scoped-axe",
				preset: "none",
				viewports: [
					{id: "desktop", width: 1024, height: 800, checks: ["axe"]},
				],
				targets: [
					{
						id: "scoped-axe",
						title: "Scoped axe",
						url,
						root: "#app",
						settleMs: 50,
					},
				],
			},
		});
		const ids = report.axeRules.map((entry) => entry.id);
		expect(ids).toContain("color-contrast");
		expect(ids).not.toContain("bypass");
	});
});
