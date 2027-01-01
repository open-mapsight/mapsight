import type {Page} from "@playwright/test";

import type {CompileFailure} from "../src/lib/protocol.ts";
import {COMPILE_ENDPOINT} from "../src/lib/protocol.ts";
import {expect, test} from "./fixtures.ts";

type Rgba = [number, number, number, number];

const BRAND: Rgba = [0x0b, 0x6e, 0x99, 255];
const SELECT: Rgba = [0xe4, 0x57, 0x2e, 255];
const TEAL: Rgba = [0x2a, 0x9d, 0x8f, 255];

const revisionOf = async (page: Page) =>
	Number(await page.getByTestId("app").getAttribute("data-revision"));

/** Waits until a compile newer than `previousRevision` finished successfully. */
async function waitForCompile(page: Page, previousRevision = 0) {
	const app = page.getByTestId("app");
	await expect.poll(() => revisionOf(page)).toBeGreaterThan(previousRevision);
	await expect(app).toHaveAttribute("data-compiling", "false");
	await expect(app).toHaveAttribute("data-compile-status", "ok");
}

async function openPlayground(page: Page) {
	await page.goto("/");
	await waitForCompile(page);
	await page.getByTestId("allow-editing").check();
}

/** Selects the unique occurrence of `search` in the editor. */
async function selectInEditor(page: Page, search: string) {
	await page.getByTestId("scss-editor").evaluate((element, text) => {
		const textarea = element as HTMLTextAreaElement;
		const start = textarea.value.indexOf(text);
		if (start < 0 || textarea.value.includes(text, start + 1)) {
			throw new Error(
				`Expected exactly one occurrence of ${JSON.stringify(text)}`,
			);
		}
		textarea.focus();
		textarea.setSelectionRange(start, start + text.length);
	}, search);
}

/** Replaces the unique occurrence of `search` in the editor. */
async function replaceInEditor(page: Page, search: string, text: string) {
	await selectInEditor(page, search);
	await page.keyboard.insertText(text);
}

/** Inserts `text` before the unique occurrence of `search`. */
const insertInEditor = (page: Page, text: string, search: string) =>
	replaceInEditor(page, search, text + search);

const editorValue = (page: Page) =>
	page.getByTestId("scss-editor").inputValue();

/** Caret/selection of the editor as 1-based line and column. */
const caret = (page: Page) =>
	page.getByTestId("scss-editor").evaluate((element) => {
		const textarea = element as HTMLTextAreaElement;
		const lines = textarea.value
			.slice(0, textarea.selectionStart)
			.split("\n");
		return {
			line: lines.length,
			column: lines.at(-1)!.length + 1,
			selected: textarea.value.slice(
				textarea.selectionStart,
				textarea.selectionEnd,
			),
			focused: document.activeElement === textarea,
		};
	});

/** 1-based line of the unique occurrence of `search` in the editor. */
const lineOf = async (page: Page, search: string) => {
	const value = await editorValue(page);
	return value.slice(0, value.indexOf(search)).split("\n").length;
};

const featurePixel = (page: Page, id: string) =>
	page.evaluate(
		(featureId) => window.__styleDebugger?.featurePixel(featureId) ?? null,
		id,
	);

async function expectPixel(page: Page, id: string, expected: Rgba) {
	await expect
		.poll(
			async () => {
				const pixel = await featurePixel(page, id);
				return (
					pixel !== null &&
					pixel.every(
						(value, i) => Math.abs(value - expected[i]!) <= 2,
					)
				);
			},
			{message: `pixel of ${id} ≈ rgba(${expected.join(", ")})`},
		)
		.toBe(true);
}

async function clickFeature(page: Page, id: string) {
	const position = await page.evaluate(
		(featureId) =>
			window.__styleDebugger?.featureScreenPosition(featureId) ?? null,
		id,
	);
	expect(position, `screen position of ${id}`).not.toBeNull();
	await page.mouse.click(position!.x, position!.y);
}

test("a missing image-type warning jumps to its SCSS line and clears after the repair", async ({
	page,
}) => {
	await openPlayground(page);
	const original = await editorValue(page);
	const inlineWarnings = page.locator(
		'[data-testid="inline-diagnostic"][data-code="missing-image-type"]',
	);
	await expect(page.getByTestId("problems-empty")).toBeVisible();
	await expect(inlineWarnings).toHaveCount(0);
	await expectPixel(page, "point", BRAND);

	// Remove the image-type declaration of the point rule.
	let revision = await revisionOf(page);
	await selectInEditor(page, "\timage-type: circle;\n");
	await page.keyboard.press("Delete");
	await waitForCompile(page, revision);

	// The existing compiler warning shows up inline and in the problems list,
	// located at the first declaration that needs an image.
	const warningLine = await lineOf(page, "circle-radius: 9;");
	await expect(inlineWarnings).toHaveCount(1);
	await expect(inlineWarnings).toHaveAttribute(
		"data-line",
		String(warningLine),
	);
	await expect(
		page.locator(
			'[data-testid="diagnostic-item"][data-code="missing-image-type"]',
		),
	).toContainText(`playground.scss:${warningLine}:2`);
	await expect(page.locator(".gutter-line").nth(warningLine - 1)).toHaveClass(
		/gutter-warning/,
	);
	// Without an image the point is not drawn at all.
	await expectPixel(page, "point", [0, 0, 0, 0]);

	// The inspector explains it for the point, too.
	await page.getByTestId("legend-point").click();
	await expect(page.getByTestId("inspector")).toHaveAttribute(
		"data-feature",
		"point",
	);
	await expect(
		page.locator(
			'[data-testid="inspector-warning"][data-code="missing-image-type"]',
		),
	).toBeVisible();
	await expect(page.getByTestId("rendered-style").first()).toHaveAttribute(
		"data-image-type",
		"none",
	);

	// Clicking the warning moves the cursor to the exact SCSS line and column.
	await page.getByTestId("tab-indents").check();
	await selectInEditor(page, "$brand: #0b6e99;");
	await inlineWarnings.click();
	await expect
		.poll(() => caret(page))
		.toMatchObject({
			line: warningLine,
			column: 2,
			focused: true,
			selected: "circle-radius: 9;",
		});
	await expect(page.locator(".underlay-line.is-flash")).toHaveCount(1);

	// Repair it by typing at the cursor.
	revision = await revisionOf(page);
	await page.keyboard.press("ArrowLeft");
	await page.keyboard.type("image-type: circle;");
	await page.keyboard.press("Enter");
	await page.keyboard.press("Tab");
	await waitForCompile(page, revision);
	expect(await editorValue(page)).toBe(original);

	await expect(inlineWarnings).toHaveCount(0);
	await expect(page.getByTestId("problems-empty")).toBeVisible();
	await expect(page.getByTestId("inspector-warning")).toHaveCount(0);
	await expect(page.getByTestId("rendered-style").first()).toHaveAttribute(
		"data-image-type",
		"circle",
	);
	// The legend click selected the point, so it renders in its selected color.
	await expectPixel(page, "point", SELECT);
});

test("a new selected-state color updates the map and the winning declaration", async ({
	page,
}) => {
	await openPlayground(page);
	const winningFill = page.locator(
		'[data-testid="winning-declaration"][data-property="circle-fill-color"]',
	);
	const renderedStyle = page.getByTestId("rendered-style").first();

	// Baseline: the selected point uses $select from the nested select rule.
	await clickFeature(page, "point");
	await expect(page.getByTestId("inspector")).toHaveAttribute(
		"data-feature",
		"point",
	);
	await expect(page.getByTestId("state-select")).toBeChecked();
	const selectLine = await lineOf(page, "circle-fill-color: $select;");
	await expect(winningFill).toHaveAttribute("data-value", "#e4572e");
	await expect(winningFill).toHaveAttribute("data-line", String(selectLine));
	await expect(renderedStyle).toHaveAttribute("data-image-fill", "#e4572e");
	await expect(renderedStyle).toHaveAttribute("data-z-index", "20");
	await expectPixel(page, "point", SELECT);

	// Change the selected-state color of the point.
	const revision = await revisionOf(page);
	await selectInEditor(page, "circle-fill-color: $select;");
	await page.keyboard.insertText("circle-fill-color: #2a9d8f;");
	await waitForCompile(page, revision);

	// The inspector and the map follow the live recompile.
	await expect(winningFill).toHaveAttribute("data-value", "#2a9d8f");
	await expectPixel(page, "point", TEAL);

	// Select another feature, then select the point again on the map.
	await clickFeature(page, "polygon");
	await expect(page.getByTestId("inspector")).toHaveAttribute(
		"data-feature",
		"polygon",
	);
	await expectPixel(page, "point", BRAND);
	await clickFeature(page, "point");
	await expect(page.getByTestId("inspector")).toHaveAttribute(
		"data-feature",
		"point",
	);
	await expect(page.getByTestId("legend-point")).toContainText("select");

	await expect(renderedStyle).toHaveAttribute("data-image-fill", "#2a9d8f");
	await expect(winningFill).toHaveAttribute("data-value", "#2a9d8f");
	await expect(winningFill).toHaveAttribute("data-line", String(selectLine));
	await expect(
		page.locator(
			'[data-testid="overridden-declaration"][data-property="circle-fill-color"]',
		),
	).toHaveAttribute("data-value", "#0b6e99");
	await expectPixel(page, "point", TEAL);

	// The winning declaration links back to its SCSS line.
	await selectInEditor(page, "$brand: #0b6e99;");
	await winningFill.getByTestId("source-link").click();
	await expect
		.poll(() => caret(page))
		.toMatchObject({
			line: selectLine,
			column: 3,
			selected: "circle-fill-color: #2a9d8f;",
		});
});

test("the generated JS view compares diagnostics: false with diagnostics: true", async ({
	page,
}) => {
	await openPlayground(page);
	await page.getByTestId("tab-code").click();

	// Default view: the diff, which only adds comments and the provenance export.
	const summary = page.getByTestId("diff-summary");
	await expect(page.getByTestId("code-diff")).toBeVisible();
	await expect(summary).toHaveAttribute("data-removed", "0");
	await expect(summary).toContainText("additions only");
	expect(Number(await summary.getAttribute("data-added"))).toBeGreaterThan(
		10,
	);
	const added = page.locator('[data-testid="code-diff"] [data-diff="add"]');
	await expect(
		added.filter({hasText: "export const mapsightStyleDiagnostics"}),
	).toHaveCount(1);
	await expect(
		added.filter({
			hasText: "circle-fill-color: #e4572e <- playground.scss:43:3",
		}),
	).toHaveCount(1);
	await expect(
		page.locator('[data-testid="code-diff"] [data-diff="remove"]'),
	).toHaveCount(0);

	// Production output: no provenance.
	await page.getByTestId("code-mode-production").click();
	const production = page.getByTestId("code-production");
	await expect(production).toContainText("export default");
	await expect(production).not.toContainText("mapsightStyleDiagnostics");
	await expect(production).not.toContainText("playground.scss");

	await page.getByTestId("code-mode-diagnostics").click();
	await expect(page.getByTestId("code-diagnostics")).toContainText(
		"export const mapsightStyleDiagnostics",
	);

	// Both outputs follow a live edit.
	const revision = await revisionOf(page);
	await selectInEditor(page, "stroke-width: 5;");
	await page.keyboard.insertText("stroke-width: 7;");
	await waitForCompile(page, revision);
	await page.getByTestId("code-mode-production").click();
	await expect(production).toContainText("7");
	await page.getByTestId("code-mode-diff").click();
	await expect(summary).toHaveAttribute("data-removed", "0");
	await expect(
		added.filter({hasText: "stroke-width: 7 <- playground.scss:27:2"}),
	).toHaveCount(1);
});

test("editing has to be allowed first, and the Tab key leaves the editor", async ({
	page,
}) => {
	await page.goto("/");
	await waitForCompile(page);
	const editor = page.getByTestId("scss-editor");
	const original = await editorValue(page);

	// The reader learns that a style can run code before changing it.
	await expect(editor).not.toBeEditable();
	await expect(editor).toHaveAccessibleDescription(
		/can run JavaScript in this page, so only use styles that you trust/,
	);
	await page.getByTestId("allow-editing").check();
	await expect(editor).toBeEditable();

	await editor.press("Tab");
	await expect(editor).not.toBeFocused();
	expect(await editorValue(page)).toBe(original);

	// The Tab key only indents on request. Shift+Tab still leaves the editor.
	await page.getByTestId("tab-indents").check();
	await selectInEditor(page, "$brand: #0b6e99;");
	await page.keyboard.press("ArrowLeft");
	await page.keyboard.press("Tab");
	await expect(editor).toBeFocused();
	expect(await editorValue(page)).toContain("\t$brand: #0b6e99;");
	await page.keyboard.press("Shift+Tab");
	await expect(editor).not.toBeFocused();
});

test("an endless loop is stopped and does not block the dev server", async ({
	page,
	request,
}) => {
	const loop = "@while true {}\n";
	const startLoop = async () => {
		const sent = page.waitForRequest(`**${COMPILE_ENDPOINT}`);
		await insertInEditor(page, loop, "$brand: #0b6e99;");
		await sent;
	};
	const removeLoop = async () => {
		await selectInEditor(page, loop);
		await page.keyboard.press("Delete");
	};
	await openPlayground(page);
	const revision = await revisionOf(page);

	await startLoop();
	expect((await request.get("/", {timeout: 2000})).ok()).toBe(true);
	await expect(page.getByTestId("compile-error")).toContainText(
		"Stopped after 5 seconds.",
	);
	await expect(page.getByTestId("compile-status")).toContainText(
		"compile error",
	);
	await removeLoop();
	await waitForCompile(page, revision);
	await expect(page.getByTestId("compile-error")).toHaveCount(0);

	// A repaired style does not wait until the broken one is stopped.
	await startLoop();
	const repaired = Date.now();
	await removeLoop();
	await waitForCompile(page, revision + 1);
	expect(Date.now() - repaired).toBeLessThan(4000);
});

test("an invalid selector jumps to its rule", async ({page}) => {
	await openPlayground(page);
	await insertInEditor(
		page,
		"#features :not(#features) {\n\tfill-color: red;\n}\n\n",
		"#features [cluster] {",
	);
	const problem = page.getByTestId("diagnostic-item");
	await expect(problem).toContainText("Compiler:");
	const line = await lineOf(page, "#features :not(#features)");
	await expect(problem).toContainText(`playground.scss:${line}:1`);
	await problem.click();
	await expect.poll(() => caret(page)).toMatchObject({line, focused: true});
});

test("only the page of the playground can compile", async ({
	request,
	baseURL,
}) => {
	const status = async (headers: Record<string, string>, source = "") => {
		const response = await request.post(COMPILE_ENDPOINT, {
			headers,
			data: {source},
		});
		return response.status();
	};
	const origin = {Origin: baseURL!};
	expect(await status(origin)).toBe(200);
	expect(await status({})).toBe(403);
	expect(await status({Origin: "https://example.com"})).toBe(403);
	expect(await status({Origin: "http://127.0.0.1:5173"})).toBe(403);
	expect(await status({...origin, "Content-Type": "text/plain"})).toBe(415);
	expect(await status(origin, "/".repeat(600_000))).toBe(413);
	expect((await request.get(COMPILE_ENDPOINT)).status()).toBe(405);
});

test("source positions are only links while they fit the text", async ({
	page,
}) => {
	await openPlayground(page);
	await page.getByTestId("legend-point").click();
	const links = page.getByTestId("inspector").getByTestId("source-link");
	const winningRadius = page.locator(
		'[data-testid="winning-declaration"][data-property="circle-radius"]',
	);
	const problem = page.getByTestId("diagnostic-item");
	const badge = page.getByTestId("inline-diagnostic");
	const line = await lineOf(page, "circle-radius: 9;");
	await expect(links).not.toHaveCount(0);

	// The inspector keeps the last working style, whose lines are now wrong.
	await insertInEditor(page, "$broken: ;\n", "$brand: #0b6e99;");
	await expect(problem).toContainText("Sass:");
	await expect(problem).toHaveRole("button");
	await expect(badge).toHaveCount(1);
	await expect(winningRadius).toContainText(`playground.scss:${line}:2`);
	await expect(links).toHaveCount(0);

	// A position in another file is not a position in this text.
	await page.route(`**${COMPILE_ENDPOINT}`, async (route) => {
		const response = await route.fetch();
		const failure = (await response.json()) as CompileFailure;
		failure.error.source!.source = "theme/_colors.scss";
		await route.fulfill({response, json: failure});
	});
	await replaceInEditor(page, "$broken: ;", "$broken2: ;");
	await expect(problem).toContainText("theme/_colors.scss:");
	await expect(problem).not.toHaveRole("button");
	await expect(badge).toHaveCount(0);
	await page.unroute(`**${COMPILE_ENDPOINT}`);

	const revision = await revisionOf(page);
	await selectInEditor(page, "$broken2: ;\n");
	await page.keyboard.press("Delete");
	await waitForCompile(page, revision);
	await expect(links).not.toHaveCount(0);
});

test("a failed request is not shown as compiled", async ({
	page,
	pageErrors,
}) => {
	pageErrors.ignore(/Failed to (fetch|load resource)/);
	await page.route(`**${COMPILE_ENDPOINT}`, (route) => route.abort());
	await page.goto("/");
	const app = page.getByTestId("app");
	await expect(app).toHaveAttribute("data-compiling", "false");
	await expect(app).toHaveAttribute("data-compile-status", "error");
	await expect(page.getByTestId("compile-status")).toHaveText(
		"request failed",
	);
	await expect(page.getByTestId("compile-error")).toBeVisible();
	await expect(page.getByTestId("problems-empty")).toHaveCount(0);

	await page.unroute(`**${COMPILE_ENDPOINT}`);
	await page.getByTestId("allow-editing").check();
	await insertInEditor(page, "\n", "$brand: #0b6e99;");
	await waitForCompile(page);
	await expect(page.getByTestId("compile-error")).toHaveCount(0);
});

test("the arrow keys change the feature state", async ({page}) => {
	await openPlayground(page);
	await page.getByTestId("legend-polygon").click();
	const states = page.getByRole("group", {name: "Feature state"});
	await expect(states.getByRole("radio")).toHaveCount(3);
	await states.getByLabel("Selected").focus();
	await page.keyboard.press("ArrowLeft");
	await expect(states.getByLabel("Hover")).toBeFocused();
	await expect(states.getByLabel("Hover")).toBeChecked();
	await expect(page.getByTestId("legend-polygon")).toContainText("highlight");

	// The group is one Tab stop.
	await page.keyboard.press("Tab");
	await expect(
		states.getByRole("radio").and(page.locator(":focus")),
	).toHaveCount(0);
});

test("rendered styles are labelled with the group that drew them", async ({
	page,
}) => {
	await openPlayground(page);
	const rendered = page.getByTestId("rendered-style");
	const groups = () =>
		rendered.evaluateAll((elements) =>
			elements.map((element) => element.getAttribute("data-group")),
		);
	await page.getByTestId("legend-cluster").click();
	await expect.poll(groups).toEqual(["default", "clusterLabel"]);

	// A hidden group gives no style.
	await insertInEditor(page, "display: none;\n\t", "circle-radius: 18;");
	await expect.poll(groups).toEqual(["clusterLabel"]);

	// A group with derived geometries gives several, here for both ends of the
	// three segments.
	const vertex = (name: string) =>
		`.${name} {\n\t\tgeometry: vertices;\n\t\timage-type: circle;\n\t\tcircle-radius: 4;\n\t}\n\t`;
	await page.getByTestId("legend-line").click();
	await insertInEditor(page, vertex("vertex"), "stroke-color: $accent;");
	await expect
		.poll(groups)
		.toEqual(["default", ...Array.from({length: 6}, () => "vertex")]);

	// Two such groups cannot be told apart.
	await insertInEditor(page, vertex("other"), "stroke-color: $accent;");
	await expect.poll(groups).toEqual(Array.from({length: 13}, () => ""));
	await expect(rendered.first()).toContainText("Style 1");
	await expect(rendered.first()).not.toContainText("group");
});

test("runtime icons are drawn as soon as they are ready", async ({page}) => {
	await openPlayground(page);
	// The background and the symbol have the same color, so each pixel has it.
	const icon = (color: string) =>
		`icon-src: calc(mapsightRuntimeIcon("museum/${color}/${color}", "default"));`;
	await replaceInEditor(
		page,
		"image-type: circle;",
		`image-type: icon;\n\t${icon("#e4572e")}`,
	);
	await expectPixel(page, "point", SELECT);
	// OpenLayers draws again when the first transparent placeholder is loaded.
	// For a second icon, only the icon itself can ask for that.
	await replaceInEditor(page, icon("#e4572e"), icon("#2a9d8f"));
	await expectPixel(page, "point", TEAL);

	await page.getByTestId("legend-point").click();
	await expect(page.getByTestId("rendered-style").first()).toHaveAttribute(
		"data-image-type",
		"icon",
	);
});

test("the network guard blocks and reports requests leaving loopback", async ({
	page,
	networkGuard,
	pageErrors,
}) => {
	await openPlayground(page);
	pageErrors.ignore(/ERR_BLOCKED_BY_CLIENT|Failed to fetch/);
	const outcome = await page.evaluate(async () => {
		try {
			await fetch("https://tiles.example.com/0/0/0.png");
			return "loaded";
		} catch {
			return "blocked";
		}
	});
	expect(outcome).toBe("blocked");
	expect(networkGuard.blocked).toEqual([
		"https://tiles.example.com/0/0/0.png",
	]);
	// This test provokes the request on purpose; every other test fails on it.
	networkGuard.blocked.length = 0;
});
