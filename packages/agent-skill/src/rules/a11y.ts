import {
	accessibleName,
	isControl,
	isHidden,
	roleOf,
} from "../accessible-name.ts";
import {
	type Element,
	attr,
	descendants,
	describe,
	hasClass,
	ownText,
	quote,
	selfAndAncestors,
} from "../html.ts";
import type {Context, Problem, Rule} from "./types.ts";

const understanding = (criterion: string) =>
	`https://www.w3.org/WAI/WCAG22/Understanding/${criterion}.html`;

/** Labels that OpenLayers, MapLibre and Leaflet use until the page translates them. */
const ENGLISH_LABELS = [
	"Attributions",
	"Close popup",
	"Collapse attribution",
	"Drag to rotate map, click to reset north",
	"Enter fullscreen",
	"Exit fullscreen",
	"Expand attribution",
	"Find my location",
	"Fit to extent",
	"Layers",
	"Map",
	"Map marker",
	"Overview map",
	"Reset bearing to north",
	"Reset rotation",
	"Toggle attribution",
	"Toggle full-screen",
	"Zoom in",
	"Zoom out",
].map((label) => label.toLowerCase());

/** Leaflet and MapLibre give every marker this name. */
const DEFAULT_MARKER = /^(?:map )?marker$/i;

/** The part of a started map that people can move: OpenLayers, Leaflet, MapLibre. */
const MOVABLE = ["ol-viewport", "leaflet-grab", "maplibregl-interactive"];

/** These rules never report success: they only find some barriers, and a person has to check the rest. */
export const a11yRules: Rule[] = [
	{
		id: "a11y/page-language",
		expects: "The page names its language",
		fix: 'Add the language to the html element, for example <html lang="de">.',
		wcag: ["3.1.1"],
		source: understanding("language-of-page"),
		check: ({page}) => {
			const html = page.elements.find(({tagName}) => tagName === "html");
			return page.isDocument && html
				? /^[a-z]{2,3}(?:-|$)/i.test(attr(html, "lang")?.trim() ?? "")
					? []
					: [
							{
								status: "fail",
								message:
									"The html element has no valid lang attribute.",
								evidence: [describe(html)],
							},
						]
				: undefined;
		},
	},
	{
		id: "a11y/page-title",
		expects: "The page has a title",
		fix: "Write what this page is about into the title element.",
		wcag: ["2.4.2"],
		source: understanding("page-titled"),
		check: ({page}) =>
			page.isDocument
				? page.elements.some(
						(element) =>
							element.tagName === "title" &&
							// An icon can have a title, too.
							!selfAndAncestors(element).some(
								({tagName}) => tagName === "svg",
							) &&
							ownText(element).trim(),
					)
					? []
					: [
							{
								status: "fail",
								message:
									"The title element is missing or empty.",
							},
						]
				: undefined,
	},
	{
		id: "a11y/zoom",
		expects: "People can enlarge the page",
		fix: "Remove user-scalable and maximum-scale from the viewport. Maps can still handle gestures on their own area.",
		wcag: ["1.4.4"],
		source: understanding("resize-text"),
		check: ({page}) =>
			page.elements
				.filter(
					(element) =>
						element.tagName === "meta" &&
						attr(element, "name")?.toLowerCase() === "viewport",
				)
				.filter((element) => {
					const settings = new Map(
						(attr(element, "content") ?? "")
							.toLowerCase()
							.split(/[,;]/)
							.map((entry) =>
								entry.split("=").map((part) => part.trim()),
							)
							.map(([name = "", value = ""]) => [name, value]),
					);
					return (
						["no", "0"].includes(
							settings.get("user-scalable") ?? "",
						) ||
						Number.parseFloat(settings.get("maximum-scale") ?? "") <
							2
					);
				})
				.map((element) => ({
					status: "fail",
					message: "The viewport stops people from zooming to 200 %.",
					evidence: [describe(element)],
				})),
	},
	{
		id: "a11y/main-landmark",
		expects: "The map is inside the main content",
		fix: "Put the content of the page, including the map, into a main element.",
		wcag: ["1.3.1", "2.4.1"],
		source: understanding("bypass-blocks"),
		check: ({page, embed}) => {
			if (!page.isDocument || embed.mapAreas.length === 0) {
				return undefined;
			}
			if (!page.elements.some(isMain)) {
				return [
					{
						status: "warn",
						message:
							"The page has no main landmark, so screen reader users cannot jump to the content.",
					},
				];
			}
			return embed.mapAreas
				.filter((area) => !selfAndAncestors(area).some(isMain))
				.map((area) => ({
					status: "warn",
					message: "The map is outside the main landmark.",
					evidence: [describe(area)],
				}));
		},
	},
	{
		id: "a11y/heading",
		expects: "A heading introduces the map",
		fix: "Put a heading before the map that says what it shows, for example “Parking garages on the map”.",
		wcag: ["1.3.1", "2.4.6"],
		source: understanding("headings-and-labels"),
		check: ({page, embed}) => {
			if (!page.isDocument || embed.mapAreas.length === 0) {
				return undefined;
			}
			const firstHeading = page.elements.findIndex(
				(element) =>
					(/^h[1-6]$/.test(element.tagName) ||
						roleOf(element) === "heading") &&
					!isHidden(element),
			);
			return embed.mapAreas
				.filter(
					(area) =>
						firstHeading === -1 ||
						page.position.get(area)! < firstHeading,
				)
				.map((area) => ({
					status: "warn",
					message: "There is no heading before the map.",
					evidence: [describe(area)],
				}));
		},
	},
	{
		id: "a11y/map-hidden",
		expects: "Screen readers can find the map",
		fix: "Remove aria-hidden and give the map a name and a text alternative.",
		wcag: ["1.1.1", "4.1.2"],
		source: understanding("name-role-value"),
		check: ({embed}) =>
			embed.mapAreas.length > 0
				? embed.mapAreas.flatMap((area): Problem[] => {
						const hiding = selfAndAncestors(area).find(
							(element) =>
								attr(element, "aria-hidden") === "true",
						);
						if (!hiding) {
							return [];
						}
						const focusable = [
							hiding,
							...descendants(hiding),
						].filter(isFocusable);
						return [
							focusable.length > 0
								? {
										status: "fail",
										message:
											"The map is hidden from screen readers, but the keyboard still reaches parts of it.",
										evidence: [
											hiding,
											...focusable.slice(0, 3),
										].map(describe),
									}
								: {
										status: "incomplete",
										message:
											"The map is hidden from screen readers. Check that the same information is available next to it and that the keyboard does not reach the map.",
										evidence: [describe(hiding)],
									},
						];
					})
				: undefined,
	},
	{
		id: "a11y/map-keyboard",
		expects: "The keyboard reaches the map",
		fix: 'In OpenLayers, give the target element tabindex="0", role="region" and an aria-label. Leaflet and MapLibre make the map focusable unless the page turns that off.',
		wcag: ["2.1.1"],
		source: understanding("keyboard"),
		check: ({embed}) =>
			visibleIn(embed.mapAreas)
				.filter((element) =>
					MOVABLE.some((name) => hasClass(element, name)),
				)
				.filter(
					(element) =>
						![
							...selfAndAncestors(element),
							...descendants(element).filter(
								(inner) => !isControl(inner),
							),
						].some(isFocusable),
				)
				.map((element) => ({
					status: "warn",
					message:
						"The keyboard does not reach the map itself, so it can only be moved with a mouse or a finger.",
					evidence: [describe(element)],
				})),
	},
	{
		id: "a11y/map-name",
		expects: "The map has a role and a name",
		fix: 'Give the element that gets the focus role="region" and an aria-label that says what the map shows. Mapsight does this itself, and mapTitle changes the name.',
		wcag: ["4.1.2"],
		source: understanding("name-role-value"),
		check: ({page, embed}) =>
			visibleIn(embed.mapAreas)
				.filter(
					(element) => isFocusable(element) && !isControl(element),
				)
				.filter(
					(element) =>
						!roleOf(element) || !accessibleName(element, page),
				)
				.map((element) => ({
					status: "fail",
					message:
						"The keyboard reaches this part of the map, but screen readers do not say what it is.",
					evidence: [describe(element)],
				})),
	},
	{
		id: "a11y/control-name",
		expects: "Every control of the map has a name",
		fix: "Add an aria-label in the language of the page that says what the control does, for example “Karte vergrößern”. For a marker, say which place it is: in Leaflet with the option alt.",
		wcag: ["4.1.2"],
		source: understanding("name-role-value"),
		check: ({page, embed}) =>
			visibleIn(embed.mapAreas)
				.filter(isControl)
				.flatMap((element): Problem[] => {
					const name = accessibleName(element, page);
					if (
						/\p{L}{2}|\p{N}/u.test(name) &&
						!DEFAULT_MARKER.test(name)
					) {
						return [];
					}
					return [
						{
							status: name ? "warn" : "fail",
							message: name
								? "The name of this control does not say what it does."
								: "This control has no name.",
							evidence: [
								describe(element),
								...(name ? [`name: ${quote(name)}`] : []),
							],
						},
					];
				}),
	},
	{
		id: "a11y/control-language",
		expects: "Names of controls are in the language of the page",
		fix: "Translate the labels: in Mapsight with its translations, in OpenLayers with tipLabel, in MapLibre with locale, in Leaflet with the titles of each control.",
		wcag: ["3.1.2"],
		source: understanding("language-of-parts"),
		check: ({page, embed}) =>
			visibleIn(embed.mapAreas)
				.filter((element) => isControl(element) || isFocusable(element))
				.flatMap((element): Problem[] => {
					const language = selfAndAncestors(element)
						.map((node) => attr(node, "lang"))
						.find((value) => value !== undefined);
					const label = [
						accessibleName(element, page),
						attr(element, "title") ?? "",
					].find((text) =>
						ENGLISH_LABELS.includes(text.trim().toLowerCase()),
					);
					return !label || !language || /^en(?:-|$)/i.test(language)
						? []
						: [
								{
									status: "warn",
									message: `“${label}” is English, but the page is marked as another language.`,
									evidence: [
										describe(element),
										`lang="${quote(language, 20)}"`,
									],
								},
							];
				}),
	},
	{
		id: "a11y/iframe-title",
		expects: "Every iframe has a title",
		fix: "Add a title attribute that says what the iframe shows, for example “Map of construction sites”.",
		wcag: ["4.1.2"],
		source: understanding("name-role-value"),
		check: ({page}) =>
			page.elements
				.filter(
					(element) =>
						element.tagName === "iframe" &&
						!isHidden(element) &&
						!accessibleName(element, page),
				)
				.map((element) => ({
					status: "fail",
					message: "This iframe has no title.",
					evidence: [describe(element)],
				})),
	},
	{
		id: "a11y/tab-order",
		expects: "The keyboard follows the order of the page",
		fix: "Replace positive tabindex values with 0 and put the elements into the right order in the HTML.",
		wcag: ["2.4.3"],
		source: understanding("focus-order"),
		check: ({page}) =>
			page.elements
				.filter(
					(element) =>
						Number.parseInt(attr(element, "tabindex") ?? "", 10) >
						0,
				)
				.map((element) => ({
					status: "warn",
					message:
						"A positive tabindex moves this element ahead of all others.",
					evidence: [describe(element)],
				})),
	},
	{
		id: "a11y/skip-link",
		expects: "Keyboard users can skip the map",
		fix: "Add a link before the map that leads behind it, or turn on the skip links of Mapsight with createOptions.uiState.skipLinks.",
		wcag: ["2.4.1"],
		source: understanding("bypass-blocks"),
		check: (context) =>
			context.page.isDocument && context.embed.mapAreas.length > 0
				? hasSkipLink(context)
					? []
					: [
							{
								status: "incomplete",
								message:
									"No link leads past the map. Check how many tab stops the map has.",
							},
						]
				: undefined,
	},
	{
		id: "a11y/text-alternative",
		expects: "Everything on the map is also available as text",
		fix: "Offer the places as a list, a table or a search next to the map. Mapsight has a list for this.",
		wcag: ["1.1.1"],
		source: understanding("non-text-content"),
		check: ({embed}) =>
			embed.mapAreas.length > 0
				? [
						{
							status: "incomplete",
							message:
								"Check that all information on the map is also available as text.",
						},
					]
				: undefined,
	},
	{
		id: "a11y/rendered-map",
		expects: "The HTML contains the map with its controls",
		fix: "Save the HTML from a browser after the map has started and check that, or run @mapsight/a11y-audit.",
		source: "https://github.com/open-mapsight/mapsight/blob/main/packages/a11y-audit/README.md",
		check: ({embed}) =>
			embed.mapAreas.length > 0 &&
			!embed.mapAreas
				.flatMap(descendants)
				.some(
					(element) =>
						element.tagName === "canvas" || isControl(element),
				)
				? [
						{
							status: "incomplete",
							message:
								"The map starts in the browser, so its controls are not in this HTML and were not checked.",
							evidence: embed.mapAreas.map(describe),
						},
					]
				: undefined,
	},
];

function isMain(element: Element): boolean {
	return element.tagName === "main" || roleOf(element) === "main";
}

function isFocusable(element: Element): boolean {
	const tabindex = Number.parseInt(attr(element, "tabindex") ?? "", 10);
	return Number.isNaN(tabindex)
		? isControl(element) &&
				!roleOf(element) &&
				attr(element, "disabled") === undefined
		: tabindex >= 0;
}

function visibleIn(areas: Element[]): Element[] {
	return areas
		.flatMap((area) => [area, ...descendants(area)])
		.filter((element) => !isHidden(element));
}

/** A link inside or before a map that leads to something inside or after it, or the setting of Mapsight. */
function hasSkipLink({page, embed}: Context): boolean {
	if (
		embed.blocks.some(({element}) =>
			/"skipLinks"\s*:\s*true/.test(ownText(element)),
		) ||
		embed.inlineScripts.some(({text}) =>
			/\bskipLinks["']?\s*:\s*true/.test(text),
		)
	) {
		return true;
	}
	/** From the link to its target, both as positions in the page. */
	const jumps = page.elements.flatMap((link, from) => {
		const id = /^#(.+)$/.exec(attr(link, "href") ?? "")?.[1];
		const target = id && page.byId.get(id)?.[0];
		return link.tagName === "a" && target
			? {from, to: page.position.get(target)!}
			: [];
	});
	return embed.mapAreas.every((area) => {
		const start = page.position.get(area)!;
		const end = start + descendants(area).length;
		return jumps.some(({from, to}) => from <= end && to > start);
	});
}
