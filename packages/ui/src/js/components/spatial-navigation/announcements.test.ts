import {afterEach, describe, expect, it} from "vitest";

// Read the dictionaries through the i18n module: importing `en.ts` first
// would enter its import cycle with the switcher component.
import {
	getDictionary,
	setDocumentLanguage,
	translate,
} from "../../helpers/i18n";
import {
	compassOfScreenDirection,
	createAnnouncements,
	formatDistance,
} from "./announcements";

// `translate` reads the page language at each call, see `setDocumentLanguage()`.
const {
	countText,
	cycledAnnouncement,
	directionLabel,
	emptyAnnouncement,
	hiddenAnnouncement,
	moveAnnouncement,
	nearestAnnouncement,
	noneVisibleAnnouncement,
	notReadyAnnouncement,
	originText,
	singleAnnouncement,
} = createAnnouncements(translate, "de");

const QUARTER = Math.PI / 2;

afterEach(() => setDocumentLanguage("de"));

function prefixed(dictionary: Record<string, string>) {
	return Object.keys(dictionary)
		.filter((key) => key.startsWith("ui.spatial-navigation."))
		.sort();
}

describe("dictionaries", () => {
	const {en = {}, de = {}} = getDictionary();

	it("define the same spatial navigation keys in English and German", () => {
		expect(prefixed(en)).toEqual(prefixed(de));
		for (const compass of [
			"north",
			"north-east",
			"east",
			"south-east",
			"south",
			"south-west",
			"west",
			"north-west",
		]) {
			expect(en[`ui.spatial-navigation.compass.${compass}`]).toBeTruthy();
		}
		for (const screen of ["up", "right", "down", "left"]) {
			expect(en[`ui.spatial-navigation.screen.${screen}`]).toBeTruthy();
		}
	});

	it.each(["en", "de"])("never leaks raw keys in %s", (language) => {
		setDocumentLanguage(language);
		const texts = [
			moveAnnouncement({
				name: "A",
				origin: "B",
				compass: "south-west",
				distance: 1234,
				screen: "left",
				rotation: 1,
				visibleCount: 2,
				stack: {ids: ["a", "b"], index: 0, size: 2},
			}),
			nearestAnnouncement({
				name: "A",
				origin: "B",
				compass: null,
				rotation: 0,
				visibleCount: 1,
			}),
			emptyAnnouncement({origin: "B", compass: "north", rotation: 0}),
			cycledAnnouncement("A", {ids: ["a", "b"], index: 1, size: 2}),
			singleAnnouncement("A"),
			noneVisibleAnnouncement(),
			hiddenAnnouncement("A"),
			notReadyAnnouncement(),
			directionLabel("up", 0.5),
			originText(
				{kind: "view-center", point: [0, 0], coordinate: [0, 0]},
				String,
			),
		];
		for (const text of texts) {
			expect(text).not.toMatch(/ui\.spatial-navigation|\{\w+\}/);
		}
	});
});

describe("formatting", () => {
	it("rounds distances for speech", () => {
		expect(formatDistance(3)).toBe("10 m");
		expect(formatDistance(694.2)).toBe("690 m");
		expect(formatDistance(996, "en")).toBe("1 km");
		expect(formatDistance(1234, "en")).toBe("1.2 km");
		expect(formatDistance(1234, "de")).toBe("1,2 km");
		expect(formatDistance(Number.NaN)).toBe("");
	});

	it("counts visible stops", () => {
		setDocumentLanguage("en");
		expect(countText(1)).toBe("1 visible stop");
		expect(countText(6)).toBe("6 visible stops");
	});
});

describe("direction labels", () => {
	it("use compass names on north-up maps", () => {
		setDocumentLanguage("en");
		expect(directionLabel("right", 0)).toBe("Move east");
		expect(directionLabel("up", 2 * Math.PI)).toBe("Move north");
		setDocumentLanguage("de");
		expect(directionLabel("left", 0)).toBe("Nach Westen");
	});

	it("name the screen direction and where it points on rotated maps", () => {
		setDocumentLanguage("en");
		expect(compassOfScreenDirection("up", QUARTER)).toBe("west");
		expect(directionLabel("up", QUARTER)).toBe("Move up (towards west)");
		expect(directionLabel("right", QUARTER)).toBe(
			"Move right (towards north)",
		);
		setDocumentLanguage("de");
		expect(directionLabel("down", QUARTER)).toBe(
			"Nach unten (Richtung Osten)",
		);
	});

	it("keep compass names in the map frame", () => {
		setDocumentLanguage("en");
		expect(directionLabel("right", QUARTER, "map")).toBe("Move east");
	});
});

describe("announcements", () => {
	it("name the stop, the relation and the count", () => {
		setDocumentLanguage("en");
		expect(
			moveAnnouncement({
				name: "East Gate",
				origin: "Central Station",
				compass: "east",
				distance: 694,
				screen: "right",
				rotation: 0,
				visibleCount: 6,
			}),
		).toBe("East Gate: 690 m east of Central Station. 6 visible stops.");
	});

	it("add the screen side on rotated maps and a hint for stacks", () => {
		setDocumentLanguage("en");
		expect(
			moveAnnouncement({
				name: "Market Square A",
				origin: "Central Station",
				compass: "north",
				distance: 120,
				screen: "right",
				rotation: QUARTER,
				visibleCount: 6,
				stack: {ids: ["a", "b"], index: 0, size: 2},
			}),
		).toBe(
			"Market Square A: 120 m north (right on screen) of Central Station. 6 visible stops. 1 of 2 at this location, Page Down for the next.",
		);
	});

	it("explain empty directions and hidden stops", () => {
		setDocumentLanguage("en");
		expect(
			emptyAnnouncement({
				origin: "Far East",
				compass: "east",
				screen: "right",
				rotation: 0,
			}),
		).toBe("No visible stop east of Far East. Try another direction.");
		expect(
			originText(
				{
					kind: "last-position",
					id: "east-gate",
					point: [0, 0],
					coordinate: [0, 0],
				},
				() => "East Gate",
			),
		).toBe("the last position of East Gate");
		expect(hiddenAnnouncement("East Gate")).toBe(
			"East Gate is no longer visible. Arrow keys continue from its last position; Home jumps to the nearest visible stop.",
		);
	});

	it("speak German", () => {
		setDocumentLanguage("de");
		expect(
			moveAnnouncement({
				name: "Osttor",
				origin: "Hauptbahnhof",
				compass: "east",
				distance: 1500,
				rotation: 0,
				visibleCount: 1,
			}),
		).toBe(
			"Osttor: 1,5 km Richtung Osten von Hauptbahnhof aus. 1 sichtbare Station.",
		);
		expect(
			emptyAnnouncement({
				origin: "der Kartenmitte",
				compass: "west",
				rotation: 0,
			}),
		).toBe(
			"Keine sichtbare Station Richtung Westen von der Kartenmitte aus. Andere Richtung versuchen.",
		);
	});
});
