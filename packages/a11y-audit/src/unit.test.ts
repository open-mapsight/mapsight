import {describe, expect, it, vi} from "vitest";

import {diffBaseline} from "./baseline.ts";
import {collectExecutedAxeRules, filterEnabledAxeRules} from "./checks/axe.ts";
import type {CheckContext} from "./checks/context.ts";
import {matchLexicon} from "./checks/language.ts";
import {buildTextSpacingCss, textSpacingCheck} from "./checks/layout.ts";
import {resolveConfig} from "./config.ts";
import {computeCoverage} from "./coverage.ts";
import {aggregate, groupIssues} from "./findings.ts";
import {MANUAL_TESTS} from "./manual-tests.ts";
import {MAPSIGHT_ENGLISH_LEXICON} from "./presets/mapsight.ts";
import {evaluateFocusWithin} from "./runner.ts";
import type {RawFinding, TargetReport} from "./types.ts";
import {
	WCAG_22_AA,
	levelFromAxeTags,
	scFromAxeTag,
	wcagFromAxeTags,
} from "./wcag.ts";

function raw(overrides: Partial<RawFinding> = {}): RawFinding {
	return {
		rule: "axe/listitem",
		source: "axe",
		title: "<li> elements must be contained in a <ul> or <ol>",
		description: "Fix all of the following",
		wcag: ["1.3.1"],
		level: "A",
		impact: "serious",
		status: "fail",
		element: {
			selector: "div.ms3-list > li.ms3-list__item",
			html: '<li class="ms3-list__item">',
			owner: "@mapsight/ui",
		},
		...overrides,
	};
}

const targets: TargetReport[] = [
	{
		id: "plan",
		title: "Plan",
		url: "https://example.org/plan/",
		features: ["map", "list", "search"],
		states: [
			{
				viewport: "desktop",
				scenario: "initial",
				title: "",
				steps: [],
				announcements: [],
				checks: [],
				errors: [],
			},
			{
				viewport: "mobile",
				scenario: "initial",
				title: "",
				steps: [],
				announcements: [],
				checks: [],
				errors: [],
			},
		],
	},
];

describe("wcag", () => {
	it("parses axe tags", () => {
		expect(scFromAxeTag("wcag1410")).toBe("1.4.10");
		expect(scFromAxeTag("wcag2411")).toBe("2.4.11");
		expect(scFromAxeTag("wcag21aa")).toBeUndefined();
		expect(wcagFromAxeTags(["cat.color", "wcag2aa", "wcag143"])).toEqual([
			"1.4.3",
		]);
		expect(levelFromAxeTags(["wcag2aa", "wcag143"])).toBe("AA");
		expect(levelFromAxeTags(["wcag22aa", "wcag258"])).toBe("AA");
		expect(levelFromAxeTags(["best-practice"])).toBe("best-practice");
	});

	it("lists the 55 WCAG 2.2 A/AA criteria, each with a manual test", () => {
		expect(WCAG_22_AA).toHaveLength(55);
		const manual = new Set(MANUAL_TESTS.flatMap((test) => test.wcag));
		const unknown = [...manual].filter(
			(sc) => !WCAG_22_AA.some((criterion) => criterion.sc === sc),
		);
		expect(unknown).toEqual([]);
		const coverage = computeCoverage([], [], targets, undefined);
		expect(
			coverage
				.filter((row) => row.manual.length === 0)
				.map((row) => row.sc),
		).toEqual([]);
	});
});

describe("aggregate", () => {
	it("merges viewports and states into one finding per element pattern", () => {
		const findings = aggregate([
			{
				raw: raw(),
				target: "plan",
				scenario: "initial",
				viewport: "desktop",
			},
			{
				raw: raw(),
				target: "plan",
				scenario: "initial",
				viewport: "desktop",
			},
			{
				raw: raw(),
				target: "plan",
				scenario: "search",
				viewport: "mobile",
			},
			{
				raw: raw({impact: "critical"}),
				target: "plan",
				scenario: "initial",
				viewport: "mobile",
			},
		]);
		expect(findings).toHaveLength(1);
		expect(findings[0]).toMatchObject({
			viewports: ["desktop", "mobile"],
			scenarios: ["initial", "search"],
			count: 2,
			impact: "critical",
		});
	});

	it("keeps fingerprints stable and separate per target", () => {
		const first = aggregate([
			{
				raw: raw(),
				target: "plan",
				scenario: "initial",
				viewport: "desktop",
			},
		]);
		const again = aggregate([
			{raw: raw(), target: "plan", scenario: "other", viewport: "mobile"},
		]);
		const otherTarget = aggregate([
			{
				raw: raw(),
				target: "map",
				scenario: "initial",
				viewport: "desktop",
			},
		]);
		expect(first[0]!.fingerprint).toBe(again[0]!.fingerprint);
		expect(first[0]!.fingerprint).not.toBe(otherTarget[0]!.fingerprint);
		const issues = groupIssues([...first, ...otherTarget]);
		expect(issues).toHaveLength(1);
		expect(issues[0]!.findings).toHaveLength(2);
	});

	it("sorts failures before reviews and by impact", () => {
		const findings = aggregate([
			{
				raw: raw({
					rule: "a",
					status: "needs-review",
					impact: "critical",
				}),
				target: "t",
				scenario: "initial",
				viewport: "d",
			},
			{
				raw: raw({rule: "b", impact: "minor"}),
				target: "t",
				scenario: "initial",
				viewport: "d",
			},
			{
				raw: raw({rule: "c", impact: "serious"}),
				target: "t",
				scenario: "initial",
				viewport: "d",
			},
		]);
		expect(findings.map((finding) => finding.rule)).toEqual([
			"c",
			"b",
			"a",
		]);
	});
});

describe("diffBaseline", () => {
	it("reports new, fixed and unchanged findings for states that ran", () => {
		const kept = aggregate([
			{
				raw: raw(),
				target: "plan",
				scenario: "initial",
				viewport: "desktop",
			},
		]);
		const fixed = aggregate([
			{
				raw: raw({rule: "axe/region"}),
				target: "plan",
				scenario: "initial",
				viewport: "desktop",
			},
		]);
		const notRun = aggregate([
			{
				raw: raw({rule: "axe/region"}),
				target: "other",
				scenario: "initial",
				viewport: "desktop",
			},
		]);
		const added = aggregate([
			{
				raw: raw({rule: "axe/image-alt"}),
				target: "plan",
				scenario: "initial",
				viewport: "mobile",
			},
		]);
		const diff = diffBaseline(
			{findings: [...kept, ...added], targets},
			{
				findings: [...kept, ...fixed, ...notRun],
				startedAt: "2026-10-01T00:00:00Z",
			},
			"baseline.json",
		);
		expect(diff.added).toEqual([added[0]!.fingerprint]);
		expect(diff.fixed.map((entry) => entry.fingerprint)).toEqual([
			fixed[0]!.fingerprint,
		]);
		expect(diff.persisting).toEqual([kept[0]!.fingerprint]);
	});
});

describe("computeCoverage", () => {
	const axeRules = [{id: "listitem", tags: ["wcag2a", "wcag131"]}];

	it("fails a criterion with an automated failure", () => {
		const findings = aggregate([
			{
				raw: raw(),
				target: "plan",
				scenario: "initial",
				viewport: "desktop",
			},
		]);
		const row = computeCoverage(
			findings,
			axeRules,
			targets,
			undefined,
		).find((entry) => entry.sc === "1.3.1");
		expect(row).toMatchObject({automatedResult: "fail", result: "fail"});
		expect(row?.automated).toContain("axe/listitem");
	});

	it("passes only when the manual tests pass", () => {
		const coverage = computeCoverage([], axeRules, targets, {
			results: [
				{test: "MAN-ORI-01", target: "*", result: "pass"},
				{test: "MAN-MOV-01", target: "plan", result: "n/a"},
			],
		});
		expect(coverage.find((row) => row.sc === "1.3.4")?.result).toBe("pass");
		expect(coverage.find((row) => row.sc === "2.5.4")?.result).toBe("n/a");
		expect(coverage.find((row) => row.sc === "1.3.1")).toMatchObject({
			automatedResult: "no-failures",
			result: "incomplete",
		});
	});

	it("limits a manual failure to the criteria it names", () => {
		const coverage = computeCoverage([], [], targets, {
			results: [
				{
					test: "MAN-FRM-01",
					target: "plan",
					result: "fail",
					wcag: ["3.3.1"],
				},
			],
		});
		expect(coverage.find((row) => row.sc === "3.3.1")?.result).toBe("fail");
		expect(coverage.find((row) => row.sc === "3.3.2")?.manualResult).toBe(
			"pass",
		);
	});
});

describe("matchLexicon", () => {
	it("matches English phrases and whole-string single words", () => {
		expect(matchLexicon("Zoom in", MAPSIGHT_ENGLISH_LEXICON)).toBe(
			"Zoom in",
		);
		expect(
			matchLexicon("Toggle full-screen", MAPSIGHT_ENGLISH_LEXICON),
		).toBe("Toggle full-screen");
		expect(matchLexicon("Loading list…", MAPSIGHT_ENGLISH_LEXICON)).toBe(
			"Loading list",
		);
		expect(matchLexicon("Search", MAPSIGHT_ENGLISH_LEXICON)).toBe("Search");
	});

	it("leaves German UI and data alone", () => {
		expect(
			matchLexicon("Vergrößern", MAPSIGHT_ENGLISH_LEXICON),
		).toBeUndefined();
		expect(
			matchLexicon("Open Air Kino", MAPSIGHT_ENGLISH_LEXICON),
		).toBeUndefined();
		expect(
			matchLexicon("Map Studio Braunschweig", MAPSIGHT_ENGLISH_LEXICON),
		).toBeUndefined();
		expect(
			matchLexicon("Filter", MAPSIGHT_ENGLISH_LEXICON),
		).toBeUndefined();
	});
});

describe("resolveConfig", () => {
	it("applies the Mapsight preset after host owners", () => {
		const config = resolveConfig({
			name: "x",
			owners: [{id: "host", selector: ".host"}],
			targets: [{id: "a", title: "A", url: "/"}],
		});
		expect(config.owners.map((owner) => owner.id)).toEqual([
			"host",
			"openlayers",
			"@mapsight/ui",
		]);
		expect(config.viewports.map((viewport) => viewport.id)).toEqual([
			"desktop",
			"mobile",
			"reflow",
		]);
	});

	it("rejects unknown viewports and reserved scenario ids", () => {
		expect(() =>
			resolveConfig({
				name: "x",
				targets: [
					{id: "a", title: "A", url: "/", viewports: ["tablet"]},
				],
			}),
		).toThrow(/unknown viewport/);
		expect(() =>
			resolveConfig({
				name: "x",
				targets: [
					{
						id: "a",
						title: "A",
						url: "/",
						scenarios: [
							{id: "initial", title: "", run: async () => {}},
						],
					},
				],
			}),
		).toThrow(/reserved/);
	});
});

describe("navigation timeout", () => {
	it("defaults to 60 s and accepts config and target overrides", () => {
		const targets = [
			{id: "slow", title: "Slow", url: "/", navigationTimeoutMs: 180_000},
		];
		expect(
			resolveConfig({name: "audit", targets}).navigationTimeoutMs,
		).toBe(60_000);
		const resolved = resolveConfig({
			name: "audit",
			targets,
			navigationTimeoutMs: 120_000,
		});
		expect(resolved.navigationTimeoutMs).toBe(120_000);
		expect(resolved.targets[0]?.navigationTimeoutMs).toBe(180_000);
		for (const navigationTimeoutMs of [0, -1, NaN, Infinity]) {
			expect(() =>
				resolveConfig({name: "audit", targets, navigationTimeoutMs}),
			).toThrow("navigationTimeoutMs");
			expect(() =>
				resolveConfig({
					name: "audit",
					targets: [{...targets[0]!, navigationTimeoutMs}],
				}),
			).toThrow("navigationTimeoutMs");
		}
	});
});

describe("evaluateFocusWithin", () => {
	const root = {selector: "div#app", html: '<div id="app">', owner: "host"};
	const container = {
		selector: "div.panel",
		html: '<div class="panel">',
		owner: "@mapsight/ui",
	};
	const activeOutside = {
		selector: "button.outside",
		html: '<button class="outside">',
		owner: "host",
	};

	it("reports a failure when the selector matches no elements and keys by missing selector", () => {
		const reported: RawFinding[] = [];
		evaluateFocusWithin(
			{report: (finding) => reported.push(finding)},
			"Open details",
			".missing-panel",
			{
				matchedCount: 0,
				inside: false,
				active: activeOutside,
				container: null,
				root,
			},
		);
		evaluateFocusWithin(
			{report: (finding) => reported.push(finding)},
			"Open filter",
			".missing-filter",
			{
				matchedCount: 0,
				inside: false,
				active: activeOutside,
				container: null,
				root,
			},
		);
		expect(reported).toHaveLength(2);
		expect(reported[0]).toMatchObject({
			rule: "focus/expected-target",
			status: "fail",
			element: {
				selector: ".missing-panel",
				html: root.html,
				owner: root.owner,
			},
		});
		expect(reported[0]?.description).toContain(
			'expectFocusWithin selector ".missing-panel" matched no elements',
		);
		expect(reported[0]?.description).toContain("button.outside");
		const aggregated = aggregate(
			reported.map((entry, index) => ({
				raw: entry,
				target: "plan",
				scenario: `s${index}`,
				viewport: "desktop",
			})),
		);
		expect(aggregated).toHaveLength(2);
		expect(aggregated.map((finding) => finding.selector)).toEqual([
			".missing-filter",
			".missing-panel",
		]);
	});

	it("reports a failure when focus is outside the matched element", () => {
		const reported: RawFinding[] = [];
		evaluateFocusWithin(
			{report: (finding) => reported.push(finding)},
			"Open details",
			".panel",
			{
				matchedCount: 1,
				inside: false,
				active: activeOutside,
				container,
				root,
			},
		);
		expect(reported).toHaveLength(1);
		expect(reported[0]).toMatchObject({
			rule: "focus/expected-target",
			status: "fail",
			element: container,
		});
		expect(reported[0]?.description).toContain(
			"focus is on button.outside instead of inside .panel",
		);
	});

	it("passes without findings when focus is inside a matched element", () => {
		const reported: RawFinding[] = [];
		evaluateFocusWithin(
			{report: (finding) => reported.push(finding)},
			"Open details",
			".panel",
			{
				matchedCount: 2,
				inside: true,
				active: {
					selector: "button.inside",
					html: '<button class="inside">',
					owner: "@mapsight/ui",
				},
				container,
				root,
			},
		);
		expect(reported).toEqual([]);
	});
});

describe("filterEnabledAxeRules", () => {
	const sampleRules = [
		{id: "color-contrast", tags: ["wcag2aa", "wcag143"]},
		{id: "button-name", tags: ["wcag2a", "wcag412"]},
		{id: "audio-caption", tags: ["wcag2a", "wcag121", "deprecated"]},
		{
			id: "css-orientation-lock",
			tags: ["wcag21aa", "wcag134", "experimental"],
		},
	];

	it("excludes configured disabled rules and unrequested experimental/deprecated rules", () => {
		const enabled = filterEnabledAxeRules(
			sampleRules,
			["wcag2a", "wcag2aa", "wcag21aa"],
			["color-contrast"],
		);
		expect(enabled.map((entry) => entry.id)).toEqual(["button-name"]);

		const coverage = computeCoverage([], enabled, targets, undefined);
		expect(coverage.find((row) => row.sc === "1.4.3")).toMatchObject({
			automated: [],
			automatedResult: "not-covered",
		});
		expect(coverage.find((row) => row.sc === "1.2.1")).toMatchObject({
			automated: [],
			automatedResult: "not-covered",
		});
		expect(coverage.find((row) => row.sc === "1.3.4")).toMatchObject({
			automated: [],
			automatedResult: "not-covered",
		});
	});

	it("keeps experimental or deprecated rules when those tags are explicitly requested", () => {
		const enabled = filterEnabledAxeRules(
			sampleRules,
			["wcag2a", "wcag21aa", "experimental", "deprecated"],
			[],
		);
		expect(enabled.map((entry) => entry.id)).toEqual([
			"color-contrast",
			"button-name",
			"audio-caption",
			"css-orientation-lock",
		]);
	});

	it("collects only rules actually present in axe.run result buckets", () => {
		const executed = collectExecutedAxeRules(
			{
				violations: [{id: "button-name", tags: ["wcag2a"]}],
				passes: [{id: "color-contrast", tags: ["wcag2aa", "wcag143"]}],
				incomplete: [{id: "button-name", tags: ["wcag2a"]}],
				inapplicable: [{id: "image-alt", tags: ["wcag2a", "wcag111"]}],
			},
			[
				{id: "button-name", tags: ["wcag2a", "wcag412"]},
				{id: "bypass", tags: ["wcag2a", "wcag241"]},
				{id: "color-contrast", tags: ["wcag2aa", "wcag143"]},
			],
		);
		expect(executed).toEqual([
			{id: "button-name", tags: ["wcag2a", "wcag412"]},
			{id: "color-contrast", tags: ["wcag2aa", "wcag143"]},
			{id: "image-alt", tags: ["wcag2a", "wcag111"]},
		]);
		expect(executed.some((entry) => entry.id === "bypass")).toBe(false);
	});
});

describe("layout text spacing helpers", () => {
	it("scopes single and comma-separated root selectors with :is()", () => {
		const single = buildTextSpacingCss("#app");
		expect(single).toContain(":is(#app), :is(#app) *, :is(#app) *::before");
		expect(single).toContain(
			":is(#app) p { margin-bottom: 2em !important; }",
		);

		const multi = buildTextSpacingCss(".root-a, .root-b");
		expect(multi).toContain(
			":is(.root-a, .root-b), :is(.root-a, .root-b) *, :is(.root-a, .root-b) *::before, :is(.root-a, .root-b) *::after",
		);
		expect(multi).toContain(
			":is(.root-a, .root-b) p { margin-bottom: 2em !important; }",
		);
		expect(multi).not.toContain(".root-a, .root-b *");
	});

	it("removes the injected style element even if measurement throws", async () => {
		const calls: Array<[string, Record<string, string>]> = [];
		const evaluate = vi
			.fn()
			.mockImplementationOnce(() => Promise.resolve({})) // before measureClipping
			.mockImplementationOnce(
				(_fn: unknown, arg: Record<string, string>) => {
					calls.push(["inject", arg]);
					return Promise.resolve();
				},
			) // inject style
			.mockImplementationOnce(() => Promise.resolve()) // settle rAF
			.mockImplementationOnce(() =>
				Promise.reject(new Error("measure failed")),
			) // after measureClipping throws
			.mockImplementationOnce(
				(_fn: unknown, arg: Record<string, string>) => {
					calls.push(["cleanup", arg]);
					return Promise.resolve();
				},
			); // finally cleanup
		const waitForTimeout = vi.fn().mockResolvedValue(undefined);
		const context = {
			page: {evaluate, waitForTimeout},
			target: {id: "t", title: "T", url: "/", root: ".a, .b"},
			report: vi.fn(),
		} as unknown as CheckContext;

		await expect(textSpacingCheck(context)).rejects.toThrow(
			"measure failed",
		);
		expect(calls).toHaveLength(2);
		const [injectLabel, injectArg] = calls[0]!;
		const [cleanupLabel, cleanupArg] = calls[1]!;
		expect(injectLabel).toBe("inject");
		expect(cleanupLabel).toBe("cleanup");
		expect(injectArg.attr).toBe("data-mapsight-a11y-audit-text-spacing");
		expect(injectArg.css).toBe(buildTextSpacingCss(".a, .b"));
		expect(injectArg.token).toBeTruthy();
		expect(cleanupArg).toEqual({
			attr: injectArg.attr,
			token: injectArg.token,
		});
	});

	it("preserves the original error if cleanup evaluate also rejects", async () => {
		const evaluate = vi
			.fn()
			.mockResolvedValueOnce({}) // before
			.mockResolvedValueOnce(undefined) // inject
			.mockResolvedValueOnce(undefined) // settle rAF
			.mockRejectedValueOnce(new Error("page crashed")) // after
			.mockRejectedValueOnce(new Error("target closed")); // cleanup fails
		const waitForTimeout = vi.fn().mockResolvedValue(undefined);
		const context = {
			page: {evaluate, waitForTimeout},
			target: {id: "t", title: "T", url: "/", root: "#app"},
			report: vi.fn(),
		} as unknown as CheckContext;

		await expect(textSpacingCheck(context)).rejects.toThrow("page crashed");
		expect(evaluate).toHaveBeenCalledTimes(5);
	});
});
