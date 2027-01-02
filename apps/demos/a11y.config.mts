/**
 * Accessibility audit of the developer demos, i.e. @mapsight/ui and
 * @mapsight/count-aggregator-ui.
 *
 *   pnpm --filter @mapsight/demos build && pnpm --filter @mapsight/demos start
 *   node packages/a11y-audit/src/cli.ts run --config apps/demos/a11y.config.mts \
 *     --base-url http://localhost:4173 --out a11y-report/demos
 */
import type {AuditConfig, ScenarioContext} from "@mapsight/a11y-audit";

const MAPSIGHT_ROOT = ".ms3-wrapper";

async function selectFirstListEntry(context: ScenarioContext) {
	const {root, page} = context;
	const entry = root.locator(".ms3-list__item button").first();
	await entry.waitFor({state: "visible", timeout: 20_000});
	context.step(
		`focus "${(await entry.innerText()).trim().slice(0, 60)}" and press Enter`,
	);
	await entry.focus();
	await entry.press("Enter");
	await page.waitForTimeout(1500);
}

async function selectAndCloseDetails(context: ScenarioContext) {
	await selectFirstListEntry(context);
	context.step("close details");
	await context.root
		.getByRole("button", {
			name: "Informationsdialog schließen",
		})
		.click();
}

const config: AuditConfig = {
	name: "Developer demos",
	baseUrl: "http://localhost:4173",
	locale: "en-US",
	preset: "mapsight",
	hostOwner: "demo page",
	owners: [
		{
			id: "@mapsight/count-aggregator-ui",
			selector: '[class^="msca"], [class*=" msca"]',
		},
	],
	targets: [
		{
			id: "ui-full",
			title: "Full UI (map, list, search, layers, details)",
			url: "/ui/full",
			root: MAPSIGHT_ROOT,
			readySelector: `${MAPSIGHT_ROOT} .ms3-list__item`,
			features: ["map", "list", "search", "details", "filters", "layers"],
			scenarios: [
				{
					id: "select-list-entry",
					title: "Select the first list entry with Enter",
					viewports: ["desktop", "mobile"],
					run: selectFirstListEntry,
					expectFocusWithin: ".ms3-feature-selection-info",
					checks: ["axe", "keyboard"],
				},
				{
					id: "select-and-close",
					title: "Close details and return to the list",
					viewports: ["desktop"],
					run: selectAndCloseDetails,
					expectFocusWithin: ".ms3-list",
					checks: ["axe", "keyboard"],
				},
				{
					id: "select-and-close-mobile",
					title: "Close details and keep focus in the map overlay",
					viewports: ["mobile"],
					run: selectAndCloseDetails,
					expectFocusWithin: ".ms3-wrapper--mapOnly",
					checks: ["axe", "keyboard"],
				},
				{
					id: "return-to-list-mobile",
					title: "Return from the map to the opened list entry",
					viewports: ["mobile"],
					run: async (context) => {
						await selectAndCloseDetails(context);
						context.step("return to the list with Escape");
						await context.page.keyboard.press("Escape");
					},
					expectFocusWithin: ".ms3-list__item",
					checks: ["axe", "keyboard"],
				},
			],
		},
		{
			id: "ui-combined-list",
			title: "Combined list from several sources",
			url: "/ui/combined-list",
			root: MAPSIGHT_ROOT,
			readySelector: `${MAPSIGHT_ROOT} .ms3-list__item`,
			features: ["map", "list", "details"],
		},
		{
			id: "ui-point-input",
			title: "Keyboard point input",
			url: "/ui/point-input",
			root: MAPSIGHT_ROOT,
			readySelector: `${MAPSIGHT_ROOT} .ms3-point-input-controls button:enabled`,
			features: ["map"],
			scenarios: [
				{
					id: "confirm-with-keyboard",
					title: "Focus the map, pan and confirm the centre with Enter",
					viewports: ["desktop", "mobile"],
					run: async (context) => {
						const map = context.root.locator(".ms3-map-target");
						context.step(
							"focus the map, press ArrowRight, then Enter",
						);
						await map.focus();
						await map.press("ArrowRight");
						await map.press("Enter");
						await context.root
							.getByRole("status")
							.filter({
								hasText: /Punkt gesetzt|Point set/,
							})
							.waitFor({timeout: 5000});
					},
					expectAnnouncement: /Punkt gesetzt|Point set/,
					expectFocusWithin: ".ms3-map-target",
					checks: ["axe", "keyboard"],
				},
			],
		},
		{
			id: "ui-host-slots",
			title: "Host header, columns, map control and footer",
			url: "/ui/host-slots",
			root: MAPSIGHT_ROOT,
			readySelector: `${MAPSIGHT_ROOT} .ms3-list__item`,
			features: ["map", "list", "details", "filters", "layers"],
			scenarios: [
				{
					id: "select-from-header",
					title: "Enlarge the map and select a place from the host header",
					run: async (context) => {
						const button = (name: string) =>
							context.root.getByRole("button", {name});
						context.step("press Enter on “Enlarge the map”");
						await button("Enlarge the map").press("Enter");
						await button("Back to the page").waitFor({
							timeout: 5000,
						});
						context.step("press Enter on “Next hut”");
						await button("Next hut").press("Enter");
						await context.page.waitForTimeout(1000);
					},
					expectAnnouncement: /Selected: Larch Hut/,
					expectFocusWithin: ".ms3-app-header",
					checks: ["axe", "keyboard"],
				},
			],
		},
		{
			id: "ui-surfaces",
			title: "Shared surfaces, buttons and dialogs",
			url: "/ui/surfaces",
			root: ".surfaces-demo",
			readySelector: ".surfaces-demo .ms3-button--primary",
			viewports: ["desktop", "reflow"],
			scenarios: [
				{
					id: "open-native-dialog",
					title: "Open the native dialog with Enter",
					viewports: ["desktop"],
					run: async (context) => {
						const trigger = context.root.getByRole("button", {
							name: "Open native dialog",
						});
						context.step(
							'focus "Open native dialog" and press Enter',
						);
						await trigger.focus();
						await trigger.press("Enter");
						await context.page
							.locator("dialog[open]")
							.waitFor({timeout: 5000});
					},
					expectFocusWithin: "dialog[open]",
					checks: ["axe", "keyboard"],
				},
			],
		},
		{
			id: "count-aggregator",
			title: "Count aggregator dashboard",
			url: "/count-aggregator",
			root: "main",
			readySelector: '[class^="msca"], [class*=" msca"]',
			viewports: ["desktop", "reflow"],
			features: ["live-data"],
			scenarios: [
				{
					id: "read-chart-with-keyboard",
					title: "Open the result, its table and a value of the chart",
					run: async (context) => {
						const {root} = context;
						context.step("select a station and open the result");
						const stations = root.getByRole("combobox").first();
						await stations.fill("Example");
						await stations.press("Enter");
						await root
							.getByRole("button", {name: "Next", exact: true})
							.press("Enter");
						context.step("open the table with Enter");
						await root
							.getByRole("button", {name: "Show as table"})
							.press("Enter");
						await root.getByRole("table").waitFor({timeout: 5000});
						context.step("focus the chart and press ArrowRight");
						const chart = root.getByRole("application", {
							name: /^Chart: /,
						});
						await chart.focus();
						await chart.press("ArrowRight");
						await context.page.waitForTimeout(500);
					},
					expectAnnouncement: /\d{4}\. Example Counter A: [\d,]+$/,
					expectFocusWithin: ".recharts-wrapper",
					checks: ["axe", "keyboard"],
				},
			],
		},
	],
};

export default config;
