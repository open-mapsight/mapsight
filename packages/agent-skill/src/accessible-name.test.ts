import {describe, expect, it} from "vitest";

import {accessibleName, isHidden} from "./accessible-name.ts";
import {attr, parsePage} from "./html.ts";

function named(html: string): string {
	const page = parsePage(html);
	const element = page.elements.find(
		(candidate) => attr(candidate, "data-test") !== undefined,
	)!;
	return accessibleName(element, page);
}

describe("accessible name", () => {
	it.each([
		["text", "<button data-test> Find\n me </button>", "Find me"],
		[
			"text of nested elements",
			"<button data-test><b>Find</b><i>me</i></button>",
			"Find me",
		],
		[
			"an image text",
			'<a href="/" data-test><img alt="Home"> page</a>',
			"Home page",
		],
		[
			"aria-label before text",
			'<button aria-label="Zoom in" data-test>+</button>',
			"Zoom in",
		],
		[
			"aria-labelledby before aria-label",
			'<b id="a">Parking</b><i id="b" aria-label="garages"></i><div aria-labelledby="a missing b" aria-label="Map" data-test></div>',
			"Parking garages",
		],
		[
			"aria-labelledby without a target",
			'<button aria-labelledby="missing" data-test>Find</button>',
			"Find",
		],
		[
			"a label around the field",
			"<label>Street <input data-test></label>",
			"Street",
		],
		[
			"a label for the field",
			'<label for="s">Street</label><select id="s" data-test></select>',
			"Street",
		],
		[
			"a label for another field",
			'<label for="other">Street <input data-test></label>',
			"",
		],
		[
			"a field inside its label",
			"<label>Street <select data-test><option>Main</option></select></label>",
			"Street",
		],
		[
			"an image that is meant to have no name",
			'<img alt="" title="Parking" role="button" data-test>',
			"",
		],
		[
			"an image map",
			'<area href="/" alt="Town hall" data-test>',
			"Town hall",
		],
		["a placeholder", '<input placeholder="Street" data-test>', "Street"],
		["a title", '<button title="Find" data-test></button>', "Find"],
		[
			"the value of a button",
			'<input type="button" value="Go" data-test>',
			"Go",
		],
		[
			"a button that browsers name",
			'<input type="submit" data-test>',
			"submit",
		],
		["an image button", '<input type="image" alt="Go" data-test>', "Go"],
		[
			"hidden content",
			'<button data-test><i aria-hidden="true">x</i><svg hidden><title>y</title></svg><b style="display:none">z</b></button>',
			"",
		],
		[
			"the title of an icon",
			"<button data-test><svg><title>Find</title></svg></button>",
			"Find",
		],
		[
			"no name from the content of a region",
			'<div role="region" data-test>Text</div>',
			"",
		],
	])("%s", (_, html, name) => {
		expect(named(html)).toBe(name);
	});
});

describe("hidden elements", () => {
	it.each([
		["<p hidden><b data-test>", true],
		['<p aria-hidden="true"><b data-test>', true],
		["<p inert><b data-test>", true],
		['<p style="color:red;display : none"><b data-test>', true],
		['<p style="visibility:hidden"><b data-test>', true],
		['<p aria-hidden="false" style="display:block"><b data-test>', false],
	])("%s: %s", (html, hidden) => {
		const element = parsePage(html).elements.find(
			(candidate) => attr(candidate, "data-test") !== undefined,
		)!;
		expect(isHidden(element)).toBe(hidden);
	});
});
