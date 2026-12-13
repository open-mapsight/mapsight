import {expect, test} from "@playwright/test";

test("renders and updates a headless store in WebGL without a tile service", async ({
	page,
}) => {
	const failures: string[] = [];
	page.on("pageerror", (error) => failures.push(error.message));
	await page.goto("/e2e/");
	await page.waitForFunction(() => Boolean(window.fixture));
	const hits = () => page.evaluate(() => window.fixture.hits());
	await expect.poll(hits).toEqual(["tree:A"]);
	expect(await page.evaluate(() => window.fixture.webgl())).toBe(true);
	expect(await page.evaluate(() => window.fixture.zoom())).toBeCloseTo(6);
	await page.mouse.click(320, 240);
	await expect
		.poll(() => page.evaluate(() => window.fixture.selected()))
		.toBe("tree:A");
	await page.mouse.click(40, 40);
	await expect
		.poll(() => page.evaluate(() => window.fixture.selected()))
		.toBeUndefined();
	await page.evaluate(() => window.fixture.update());
	await expect.poll(hits).toEqual(["tree:B"]);
	await page.evaluate(() => window.fixture.visible(false));
	await expect.poll(hits).toEqual([]);
	await page.evaluate(() => window.fixture.visible(true));
	await expect.poll(hits).toEqual(["tree:B"]);
	await page.evaluate(() => window.fixture.move());
	expect(await page.evaluate(() => window.fixture.zoom())).toBeCloseTo(9);
	// MapLibre rejects a minimum above the current maximum.
	expect(await page.evaluate(() => window.fixture.constrain(19, 22))).toEqual(
		[18, 21],
	);
	expect(await page.evaluate(() => window.fixture.constrain(3, 18))).toEqual([
		2, 17,
	]);
	expect(await page.evaluate(() => window.fixture.userMove())).toMatchObject({
		zoom: 6,
		rotation: -Math.PI / 2,
	});
	await page.evaluate(() => window.fixture.reload());
	await expect.poll(hits).toEqual(["tree:B"]);
	await page.evaluate(() => window.fixture.remove());
	await expect.poll(hits).toEqual([]);
	await page.evaluate(() => window.fixture.destroy());
	expect(await page.evaluate(() => window.fixture.errors)).toEqual([]);
	expect(failures).toEqual([]);
});

test("connects a plain browser list and a real map in both directions", async ({
	page,
}) => {
	await page.goto("/e2e/");
	const tree = page.getByRole("button", {name: "Tree"});
	const park = page.getByRole("button", {name: "Park"});
	await expect(tree).toBeVisible();
	const hits = () => page.evaluate(() => window.fixture.hits());
	await expect.poll(hits).toEqual(["tree:A"]);
	await page.mouse.click(320, 240);
	await expect(tree).toHaveAttribute("aria-pressed", "true");
	await page.getByRole("searchbox").fill("par");
	await expect(tree).toHaveCount(0);
	await park.click();
	await expect(park).toHaveAttribute("aria-pressed", "true");
	await expect.poll(hits).toEqual(["park"]);
	await page.evaluate(() => window.fixture.destroy());
	expect(await page.evaluate(() => window.fixture.errors)).toEqual([]);
});
