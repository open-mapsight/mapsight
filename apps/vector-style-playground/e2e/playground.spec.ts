import type {Page} from "@playwright/test";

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
