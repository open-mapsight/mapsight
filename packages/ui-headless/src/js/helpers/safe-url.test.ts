import {describe, expect, it, vi} from "vitest";

import {DETAILS_CONTENT_STATE_KEY} from "../config/constants/app";
import {TAG_FILTER} from "../config/constants/controllers";
import {
	fetchText,
	setFeatureDetailsUrl,
	setTagGroupVisible,
	setTagVisible,
} from "../store/actions";
import mapsightUiReducers from "../store/reducers";
import {mapAndListVisible} from "../store/selectors";
import type {RootStateSlice} from "../store/selectors";
import {asSafeHttpHref, asSafeOutboundHref} from "./safe-url";

describe("safe-url helpers", () => {
	it("allows http, https, and relative paths while rejecting executable and protocol-relative URLs", () => {
		expect(asSafeHttpHref("https://example.org/details/1")).toBe(
			"https://example.org/details/1",
		);
		expect(asSafeHttpHref(" /details/1?a=1#b ")).toBe("/details/1?a=1#b");
		expect(asSafeHttpHref("details/1.html")).toBe("details/1.html");

		for (const bad of [
			"",
			"   ",
			"javascript:alert(1)",
			"  JaVaScRiPt:alert(1)",
			"java\nscript:alert(1)",
			"data:text/html,<script>alert(1)</script>",
			"vbscript:msgbox(1)",
			"file:///etc/passwd",
			"//evil.example/payload",
			"\\\\evil.example/payload",
			null,
			undefined,
		]) {
			expect(asSafeHttpHref(bad)).toBeNull();
		}
	});

	it("allows geo/mailto/tel on outbound links while rejecting executable schemes", () => {
		expect(asSafeOutboundHref("geo:52.26,10.52")).toBe("geo:52.26,10.52");
		expect(asSafeOutboundHref("mailto:info@example.org")).toBe(
			"mailto:info@example.org",
		);
		expect(asSafeOutboundHref("tel:+49123456")).toBe("tel:+49123456");
		expect(asSafeOutboundHref("javascript:alert(1)")).toBeNull();
		expect(asSafeOutboundHref("data:text/html,hi")).toBeNull();
		expect(asSafeOutboundHref("//evil.example/x")).toBeNull();
	});
});

describe("detailsUrl / fetchText scheme validation", () => {
	it("rejects data: and javascript: URLs without calling fetch", () => {
		const fetchSpy = vi.spyOn(globalThis, "fetch");
		const dispatched: unknown[] = [];
		const dispatch = (action: unknown): unknown => {
			if (typeof action === "function") {
				return (
					action as (
						d: typeof dispatch,
						g: typeof getState,
					) => unknown
				)(dispatch, getState);
			}
			dispatched.push(action);
			return action;
		};
		const getState = () =>
			({
				app: {
					[DETAILS_CONTENT_STATE_KEY]: {
						url: "https://example.org/prev",
					},
				},
			}) as unknown as RootStateSlice;

		setFeatureDetailsUrl("data:text/html,<img src=x onerror=alert(1)>")(
			dispatch,
			getState,
			undefined,
		);
		fetchText("details", "javascript:alert(1)")(
			dispatch,
			getState,
			undefined,
		);

		expect(fetchSpy).not.toHaveBeenCalled();
		expect(dispatched).toEqual([
			{type: "FETCH_TEXT_RESET", key: DETAILS_CONTENT_STATE_KEY},
			{type: "FETCH_TEXT_RESET", key: "details"},
		]);
		fetchSpy.mockRestore();
	});
});

describe("tag group reducer & mapAndListVisible selector", () => {
	it("initializes visibleTags[source][group] as an object so toggling multiple tags retains all selected tags", () => {
		const tagFilterReducer = mapsightUiReducers[TAG_FILTER];
		let state = tagFilterReducer(
			undefined,
			setTagGroupVisible("pois", "amenities", true),
		);
		state = tagFilterReducer(
			state,
			setTagVisible("pois", "amenities", "wifi", true),
		);
		state = tagFilterReducer(
			state,
			setTagVisible("pois", "amenities", "parking", true),
		);

		const groupTags = (
			(state as Record<string, unknown>).visibleTags as
				| Record<string, Record<string, Record<string, boolean>>>
				| undefined
		)?.pois?.amenities;
		expect(Array.isArray(groupTags)).toBe(false);
		expect(groupTags).toEqual({wifi: true, parking: true});
		expect(JSON.parse(JSON.stringify(groupTags))).toEqual({
			wifi: true,
			parking: true,
		});
	});

	it("returns true from mapAndListVisible only when both map and list are visible", () => {
		expect(
			mapAndListVisible({
				app: {map: {show: true}, list: {show: true}},
			} as RootStateSlice),
		).toBe(true);
		expect(
			mapAndListVisible({
				app: {map: {show: true}, list: {show: false}},
			} as RootStateSlice),
		).toBe(false);
		expect(
			mapAndListVisible({
				app: {map: {show: false}, list: {show: true}},
			} as RootStateSlice),
		).toBe(false);
		expect(mapAndListVisible({app: {}} as RootStateSlice)).toBe(false);
	});
});
