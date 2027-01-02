import {compileStyleDeclarations} from "@mapsight/vector-style-compiler";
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

test("fits a list selection when the map expands past its padding", async ({
	page,
}) => {
	await page.goto("/e2e/");
	await page.waitForFunction(() => Boolean(window.fixture));
	await page.evaluate(() => window.fixture.resize(48));
	await page.getByRole("button", {name: "Park"}).click();
	expect(await page.evaluate(() => window.fixture.zoom())).toBeCloseTo(6);
	await page.evaluate(() => window.fixture.resize(480));
	await expect
		.poll(() => page.evaluate(() => window.fixture.zoom()))
		.toBeCloseTo(16);
	await expect
		.poll(() => page.evaluate(() => window.fixture.hits()))
		.toEqual(["park"]);
	await page.evaluate(() => window.fixture.destroy());
	expect(await page.evaluate(() => window.fixture.errors)).toEqual([]);
});

test("uses a compiled stylesheet for actual hit geometry, including selection and zoom", async ({
	page,
}) => {
	const body = compileStyleDeclarations(`
		#features {image-type:circle;circle-fill-color:green;circle-radius:calc(env.zoom);}
		#features [state="select"] {circle-radius:26;circle-fill-color:blue;}
	`);
	await page.route("**/test-style.js*", (route) =>
		route.fulfill({contentType: "text/javascript", body}),
	);
	await page.goto("/e2e/?styled");
	await page.waitForFunction(() => Boolean(window.fixture));
	const hit = (x: number) => page.evaluate((n) => window.fixture.hitAt(n), x);
	await expect.poll(() => hit(320)).toBe(1);
	expect(await hit(340)).toBe(0);
	expect(await hit(329)).toBe(0);
	await page.evaluate(() => window.fixture.move());
	await expect.poll(() => hit(329)).toBe(1);
	await page.mouse.click(320, 240);
	await expect.poll(() => hit(340)).toBe(1);
	await page.evaluate(() => window.fixture.destroy());
	expect(await page.evaluate(() => window.fixture.errors)).toEqual([]);
});

test("draws, reshapes and translates in WebGL with undo and no navigation side effects", async ({
	page,
}) => {
	const failures: string[] = [];
	page.on("pageerror", (error) => failures.push(error.message));
	await page.goto("/e2e/?edit");
	await page.waitForFunction(() => !!window.fixture?.editor);
	const at = (x: number, y: number) =>
		page.evaluate(([a, b]) => window.fixture.at(a!, b!), [x, y]);
	const drag = async (x: number, y: number, dx: number, dy: number) => {
		await page.mouse.move(x, y);
		await page.mouse.down();
		await page.mouse.move(dx, dy, {steps: 5});
		await page.mouse.up();
	};
	const line = () =>
		page.evaluate(() => {
			const shape = window.fixture.data()[2]?.geometry;
			return shape?.type === "LineString"
				? shape.coordinates.map(window.fixture.project)
				: [];
		});
	await expect.poll(() => at(320, 240)).toContain("mapsight:sites");
	await page.evaluate(() =>
		window.fixture.editor!.setMode("DRAW_LINESTRING"),
	);
	await page.mouse.click(100, 140);
	await page.mouse.click(240, 140);
	await expect.poll(() => at(170, 140)).toContain("mapsight-editor");
	expect(await line()).toEqual([]);
	await page.keyboard.press("Enter");
	await expect.poll(line).toEqual([
		[100, 140],
		[240, 140],
	]);
	await expect.poll(() => at(170, 140)).toEqual(["mapsight:sites"]);
	await page.evaluate(() => window.fixture.editor!.setMode("MODIFY"));
	await page.mouse.click(170, 140);
	await expect.poll(() => at(170, 140)).toContain("mapsight-editor");
	await drag(170, 140, 170, 90);
	await expect.poll(line).toEqual([
		[100, 140],
		[170, 90],
		[240, 140],
	]);
	await page.keyboard.press("Control+z");
	await expect.poll(line).toEqual([
		[100, 140],
		[240, 140],
	]);
	await page.keyboard.press("Control+Shift+z");
	await expect.poll(() => at(170, 90)).toContain("mapsight:sites");
	await page.evaluate(() => window.fixture.editor!.setMode("TRANSLATE"));
	await page.mouse.move(170, 90);
	await page.mouse.down();
	await page.mouse.move(190, 120, {steps: 5});
	// The moving outline has no handles, even at its vertices.
	const layersAt = (x: number, y: number) =>
		page.evaluate(([a, b]) => window.fixture.layersAt(a!, b!), [x, y]);
	await expect
		.poll(() => layersAt(120, 170))
		.toContain("mapsight-editor:edge");
	expect(await layersAt(120, 170)).not.toContain("mapsight-editor:handle");
	await page.mouse.up();
	await expect.poll(line).toEqual([
		[120, 170],
		[190, 120],
		[260, 170],
	]);
	expect(await page.evaluate(() => window.fixture.center())).toEqual([0, 0]);
	expect(
		await page.evaluate(() => window.fixture.selected()),
	).toBeUndefined();
	await page.evaluate(() => window.fixture.editor!.setMode("DRAW_POLYGON"));
	await page.mouse.click(320, 240);
	await page.keyboard.press("Escape");
	expect(
		await page.evaluate(() => window.fixture.editor!.getSnapshot().handles),
	).toEqual([]);
	expect(await page.evaluate(() => window.fixture.data().length)).toBe(3);
	await page.evaluate(() => window.fixture.destroy());
	expect(await page.evaluate(() => window.fixture.errors)).toEqual([]);
	expect(failures).toEqual([]);
});

test("double click finishes a closed polygon and releases gestures on mode switch", async ({
	page,
}) => {
	await page.goto("/e2e/?edit");
	await page.waitForFunction(() => !!window.fixture?.hits().length);
	await page.evaluate(() => window.fixture.editor!.setMode("DRAW_POLYGON"));
	await page.mouse.click(100, 100);
	await page.mouse.click(200, 100);
	await page.mouse.dblclick(180, 200);
	await expect
		.poll(() => page.evaluate(() => window.fixture.data().length))
		.toBe(3);
	const polygon = await page.evaluate(
		() => window.fixture.data()[2]?.geometry,
	);
	if (polygon?.type !== "Polygon") throw Error("missing polygon");
	expect(polygon.coordinates[0]).toHaveLength(4);
	expect(polygon.coordinates[0]?.[0]).toEqual(polygon.coordinates[0]?.[3]);
	expect(await page.evaluate(() => window.fixture.zoom())).toBe(6);
	await page.evaluate(() => window.fixture.editor!.setMode("NAVIGATE"));
	await page.mouse.click(320, 240);
	await expect
		.poll(() => page.evaluate(() => window.fixture.selected()))
		.toBe("tree:A");
	await page.evaluate(() => window.fixture.destroy());
	expect(await page.evaluate(() => window.fixture.errors)).toEqual([]);
});

test("pans from an edited feature unless the press starts a drag", async ({
	page,
}) => {
	await page.goto("/e2e/?edit");
	await page.waitForFunction(() => !!window.fixture?.hits().length);
	await page.evaluate(() =>
		window.fixture.editor!.setMode("DRAW_LINESTRING"),
	);
	await page.mouse.click(100, 140);
	await page.mouse.click(240, 140);
	await page.keyboard.press("Enter");
	await page.evaluate(() => window.fixture.editor!.setMode("MODIFY"));
	const before = await page.evaluate(() => window.fixture.data()[2]);
	// Between the vertex and midpoint handles, the press only selects.
	await page.mouse.move(130, 140);
	await page.mouse.down();
	await page.mouse.move(130, 240, {steps: 5});
	await page.mouse.up();
	await expect
		.poll(() => page.evaluate(() => window.fixture.center()[1]))
		.toBeGreaterThan(0);
	expect(await page.evaluate(() => window.fixture.data()[2])).toEqual(before);
	expect(
		await page.evaluate(() => window.fixture.editor!.getSnapshot().placing),
	).toBe(false);
	await page.evaluate(() => window.fixture.destroy());
	expect(await page.evaluate(() => window.fixture.errors)).toEqual([]);
});
