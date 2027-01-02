import {type Page, expect, test} from "@playwright/test";

/**
 * Describes why the focused element's outline is not fully visible (missing,
 * or cut off by an ancestor that clips its overflow); `null` when it is.
 */
function clippedFocusRing(page: Page) {
	return page.evaluate(() => {
		const element = document.activeElement as HTMLElement | null;
		if (!element || element === document.body) return "nothing focused";
		const style = getComputedStyle(element);
		if (style.outlineStyle === "none") return "no outline";
		const grow =
			parseFloat(style.outlineWidth) +
			(parseFloat(style.outlineOffset) || 0);
		const box = element.getBoundingClientRect();
		const ring = {
			left: box.left - grow,
			top: box.top - grow,
			right: box.right + grow,
			bottom: box.bottom + grow,
		};
		const name = `${element.tagName.toLowerCase()}.${element.className}`;
		for (
			let ancestor = element.parentElement;
			ancestor && ancestor !== document.documentElement;
			ancestor = ancestor.parentElement
		) {
			const {overflowX, overflowY} = getComputedStyle(ancestor);
			const rect = ancestor.getBoundingClientRect();
			const left = rect.left + ancestor.clientLeft;
			const top = rect.top + ancestor.clientTop;
			const right = left + ancestor.clientWidth;
			const bottom = top + ancestor.clientHeight;
			const cutX =
				overflowX !== "visible" &&
				(ring.left < left - 0.5 || ring.right > right + 0.5);
			const cutY =
				overflowY !== "visible" &&
				(ring.top < top - 0.5 || ring.bottom > bottom + 0.5);
			if (cutX || cutY) return `${name} clipped by ${ancestor.className}`;
			// A modal dialog renders in the top layer, out of reach of the clipping above it.
			if (ancestor.matches(":modal, :popover-open")) break;
		}
		return null;
	});
}

async function focusWithKeyboard(page: Page, selector: string) {
	// Programmatic focus after a key press matches `:focus-visible`.
	await page.keyboard.press("Shift");
	await page.locator(selector).first().focus();
	await expect(page.locator(selector).first()).toBeFocused();
}

test.beforeEach(async ({page}) => {
	await page.goto("/ui/surfaces");
	await expect(page.locator(".surfaces-demo")).toBeVisible();
});

test("surface buttons and menu rows meet the 36 px target size", async ({
	page,
}) => {
	const targets = page.locator(
		".surfaces-demo [class*='ms3-button--']:visible, .surfaces-demo .ms3-surface__menu-item",
	);
	expect(await targets.count()).toBeGreaterThan(10);
	for (const target of await targets.all()) {
		const bounds = await target.boundingBox();
		expect(bounds?.width).toBeGreaterThanOrEqual(36);
		expect(bounds?.height).toBeGreaterThanOrEqual(36);
	}
});

test("keyboard focus rings on surfaces are drawn and not clipped", async ({
	page,
}) => {
	for (const selector of [
		".surfaces-demo__card .ms3-button--close",
		".surfaces-demo__card .ms3-button--primary",
		".surfaces-demo__card .ms3-button--secondary",
		".surfaces-demo__menu .ms3-surface__menu-item",
		".surfaces-demo .ms3-button--icon",
	]) {
		await focusWithKeyboard(page, selector);
		expect(await clippedFocusRing(page), selector).toBeNull();
	}
});

for (const [name, open, close] of [
	["modal", "Open modal", ".ms3-modal .ms3-dialog-close-button"],
	[
		"native dialog",
		"Open native dialog",
		"dialog[open] .ms3-dialog-close-button",
	],
	["popover", "Open popover", ".ms3-popover-dialog .ms3-dialog-close-button"],
] as const) {
	test(`the ${name} close button takes clicks and keyboard focus`, async ({
		page,
	}) => {
		await page.getByRole("button", {name: open}).click();
		const button = page.locator(close);
		await expect(button).toBeVisible();
		await focusWithKeyboard(page, close);
		expect(await clippedFocusRing(page)).toBeNull();
		// Fails if another element covers the button.
		await button.click();
		await expect(button).toBeHidden();
	});
}
