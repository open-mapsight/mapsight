import path from "node:path";

import {expect, test} from "@playwright/test";
import type {Page} from "@playwright/test";

import type * as Rasterize from "../../packages/traffic-style/src/lib/icon/rasterize";

const TRAFFIC_STYLE = path.resolve(
	__dirname,
	"../../packages/traffic-style/dist",
);
const TILE_SERVER = "https://tile.openstreetmap.org";

/** Serves the pages of the starter with a policy that allows no `blob:` URL. */
async function enforcePolicy(page: Page, otherImageSources = "") {
	const policy = `default-src 'self'; img-src 'self' data: ${otherImageSources}; object-src 'none'`;
	await page.route(
		(url) => ["/", "/about"].includes(url.pathname),
		async (route) => {
			const response = await route.fetch();
			await route.fulfill({
				response,
				headers: {
					...response.headers(),
					"content-security-policy": policy,
				},
			});
		},
	);
	await page.addInitScript(() => {
		const blockedImages: string[] = [];
		Object.assign(window, {blockedImages});
		document.addEventListener("securitypolicyviolation", (event) => {
			if (event.effectiveDirective === "img-src") {
				blockedImages.push(event.blockedURI);
			}
		});
	});
}

const getBlockedImages = (page: Page) =>
	page.evaluate(
		() => (window as unknown as {blockedImages: string[]}).blockedImages,
	);

test("a strict policy does not hide the symbols on the map", async ({page}) => {
	await enforcePolicy(page, TILE_SERVER);
	await page.route(`${TILE_SERVER}/**`, (route) => route.abort());
	await page.goto("/");
	await expect(page.locator(".ms3-list__item")).toHaveCount(3);

	// Without tiles, only a symbol has opaque pixels. The placeholder that stands
	// in until the symbol is drawn is translucent.
	await expect
		.poll(() =>
			page.evaluate(() =>
				[
					...document.querySelectorAll<HTMLCanvasElement>(
						".ol-viewport canvas",
					),
				].some((canvas) =>
					canvas
						.getContext("2d")
						?.getImageData(0, 0, canvas.width, canvas.height)
						.data.some(
							(value, index) => index % 4 === 3 && value === 255,
						),
				),
			),
		)
		.toBe(true);
	expect(await getBlockedImages(page)).toEqual([]);
});

test("rasterizeSvg draws any SVG under a strict policy", async ({page}) => {
	await enforcePolicy(page);
	await page.route("/traffic-style/**", (route) =>
		route.fulfill({
			path: path.join(
				TRAFFIC_STYLE,
				new URL(route.request().url()).pathname.replace(
					"/traffic-style/",
					"",
				),
			),
		}),
	);
	await page.goto("/about");

	const result = await page.evaluate(async () => {
		// Characters that have a meaning in a URL, or more than one byte.
		const svg =
			`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20">
			<title>100 % "Grün" & 'größer' – 駐車場 🅿️ + ?a=b#c</title>
			<linearGradient id="grün"><stop stop-color="#00ff00"/></linearGradient>
			<rect width="50%" height="100%" fill="#ff0000"/>
			<rect x="50%" width="50%" height="100%" fill='url(#grün)'/>
		</svg>`.replace("&", "&amp;");
		const url = "/traffic-style/lib/icon/rasterize.js";
		const {rasterizeSvg} = (await import(url)) as typeof Rasterize;
		const {dataUrl, width, height} = await rasterizeSvg(svg, 20, 20, 2);

		const image = new Image();
		image.src = dataUrl;
		await image.decode();
		const canvas = document.createElement("canvas");
		canvas.width = image.naturalWidth;
		canvas.height = image.naturalHeight;
		const context = canvas.getContext("2d")!;
		context.drawImage(image, 0, 0);
		return {
			type: dataUrl.slice(0, dataUrl.indexOf(",")),
			size: [width, height, canvas.width, canvas.height],
			left: [...context.getImageData(10, 20, 1, 1).data],
			right: [...context.getImageData(30, 20, 1, 1).data],
		};
	});
	expect(result).toEqual({
		type: "data:image/png;base64",
		size: [40, 40, 40, 40],
		left: [255, 0, 0, 255],
		right: [0, 255, 0, 255],
	});
	expect(await getBlockedImages(page)).toEqual([]);

	// The policy is active: it blocks the same kind of image as a blob.
	await page.evaluate(() => {
		new Image().src = URL.createObjectURL(
			new Blob(["<svg/>"], {type: "image/svg+xml"}),
		);
	});
	await expect.poll(() => getBlockedImages(page)).toEqual(["blob"]);
});
