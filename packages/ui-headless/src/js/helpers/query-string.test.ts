import {strictEqual} from "assert";

import {it} from "vitest";

import {
	getQueryStringParameter,
	removeQueryStringParameter,
	updateQueryStringParameter,
} from "./query-string";

it("getQueryStringParameter", () => {
	strictEqual(
		getQueryStringParameter("/foo?pre=a&key=42&post=b", "key"),
		"42",
	);
	strictEqual(
		getQueryStringParameter("/foo?pre=a&key=42&post=b", "bar"),
		null,
	);

	// test special regex chars in keys
	strictEqual(
		getQueryStringParameter("/foo?pre=a&key.asd=42&post=b", "key.asd"),
		"42",
	);
	strictEqual(
		getQueryStringParameter("/foo?pre=a&key-asd=42&post=b", "key.asd"),
		null,
	);

	strictEqual(
		getQueryStringParameter("/foo?key=a%2Fb%26c%3Dd", "key"),
		"a/b&c=d",
	);
	strictEqual(
		getQueryStringParameter("/foo?key=Stra%C3%9Fe%20B", "key"),
		"Straße B",
	);
	strictEqual(
		getQueryStringParameter("/foo?key=%E0%A4%A", "key"),
		"%E0%A4%A",
	);
	strictEqual(getQueryStringParameter("/foo?key=100%&b=1", "key"), "100%");
});

it("removeQueryStringParameter", () => {
	strictEqual(removeQueryStringParameter("/foo?key=42", "key"), "/foo");
	strictEqual(
		removeQueryStringParameter("/foo?pre=a&key=42&post=b", "key"),
		"/foo?pre=a&post=b",
	);
	strictEqual(
		removeQueryStringParameter("/foo?pre=a&key=42&post=b", "bar"),
		"/foo?pre=a&key=42&post=b",
	);

	// test special regex chars in keys
	strictEqual(
		removeQueryStringParameter("/foo?pre=a&key.asd=42&post=b", "key.asd"),
		"/foo?pre=a&post=b",
	);
	strictEqual(
		removeQueryStringParameter("/foo?pre=a&key-asd=42&post=b", "key.asd"),
		"/foo?pre=a&key-asd=42&post=b",
	);
});

it("updateQueryStringParameter", () => {
	strictEqual(
		updateQueryStringParameter("/foo?key=42", "key", "1337"),
		"/foo?key=1337",
	);
	strictEqual(
		updateQueryStringParameter("/foo?pre=a&key=42&post=b", "key", "1337"),
		"/foo?pre=a&key=1337&post=b",
	);
	strictEqual(
		updateQueryStringParameter("/foo?pre=a&key=42&post=b", "bar", "1337"),
		"/foo?pre=a&key=42&post=b&bar=1337",
	);
	strictEqual(
		updateQueryStringParameter("/foo", "bar", "1337"),
		"/foo?bar=1337",
	);

	// test special regex chars in keys
	strictEqual(
		updateQueryStringParameter(
			"/foo?pre=a&key.asd=42&post=b",
			"key.asd",
			"1337$",
		),
		"/foo?pre=a&key.asd=1337%24&post=b",
	);
	strictEqual(
		updateQueryStringParameter(
			"/foo?pre=a&key-asd=42&post=b",
			"key.asd",
			"1337$",
		),
		"/foo?pre=a&key-asd=42&post=b&key.asd=1337%24",
	);
	strictEqual(
		updateQueryStringParameter(
			"/foo?pre=a&key$1=42&post=b",
			"key$1",
			"val",
		),
		"/foo?pre=a&key$1=val&post=b",
	);

	// preserves existing hash fragments when inserting or updating
	strictEqual(
		updateQueryStringParameter("/foo#section", "bar", "1337"),
		"/foo?bar=1337#section",
	);
	strictEqual(
		updateQueryStringParameter("/foo?key=42#section", "key", "1337"),
		"/foo?key=1337#section",
	);
	strictEqual(
		updateQueryStringParameter("/foo?pre=a#section", "bar", "1337"),
		"/foo?pre=a&bar=1337#section",
	);
	strictEqual(getQueryStringParameter("/foo?key=42#section", "key"), "42");
	strictEqual(
		removeQueryStringParameter("/foo?key=42#section", "key"),
		"/foo#section",
	);
});

it("round-trips reserved query characters through update and get", () => {
	const trickyValues = [
		"H&M",
		"section#1",
		"A+B",
		"a=b",
		"100% pure",
		"Straße B",
		"a&b#c+d=e%f g",
	];

	for (const raw of trickyValues) {
		const inserted = updateQueryStringParameter(
			"/search?other=1#top",
			"q",
			raw,
		);
		strictEqual(inserted.endsWith("#top"), true);
		strictEqual(getQueryStringParameter(inserted, "other"), "1");
		strictEqual(getQueryStringParameter(inserted, "q"), raw);

		const updated = updateQueryStringParameter(inserted, "q", `${raw}&2`);
		strictEqual(updated.endsWith("#top"), true);
		strictEqual(getQueryStringParameter(updated, "other"), "1");
		strictEqual(getQueryStringParameter(updated, "q"), `${raw}&2`);
	}
});
