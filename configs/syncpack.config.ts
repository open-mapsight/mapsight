import type {RcFile} from "syncpack";

/** Copy-out templates: explicit semver pins only (no catalog:/workspace:). */
const STARTER_PACKAGES = [
	"mapsight-host-starter",
	"mapsight-next-starter",
	"mapsight-vite-spa-starter",
] as const;

/**
 * Peer ranges of the published packages: the lowest versions that the packages
 * build and pass their tests with. Hosts should not have to follow our updates.
 *
 * Dependabot raises these ranges together with the development versions. Run
 * `pnpm run syncpack:fix` to undo that. Raise a version here only if a package
 * needs something newer.
 *
 * `ol` and `proj4` are not listed: some packages also have them as dependencies,
 * and a host must not end up with two copies.
 */
const PEER_RANGES = {
	"@tanstack/react-query": "^5.52.1", // first version that accepts React 19
	"maplibre-gl": "^6.0.0",
	"ol-mapbox-style": "^13.0.0",
	react: "^19.0.0",
	"react-dom": "^19.0.0",
	"react-native": ">=0.80.0 <1.0.0",
	"react-redux": "^9.2.0", // first version that accepts React 19
	"react-select": "^5.9.0", // first version that accepts React 19
	vite: "^8.0.0",
};

export default {
	sortPackages: true,
	sortFirst: ["name", "description", "version", "private", "type"],
	indent: "\t",
	versionGroups: [
		{
			label: "Copy-out starters use explicit npm semver pins",
			packages: [...STARTER_PACKAGES],
			isIgnored: true,
		},
		{
			label: "Optional jsdom peer keeps older majors that still work; development uses the catalog version",
			packages: ["@mapsight/core", "@mapsight/ui"],
			dependencies: ["jsdom"],
			dependencyTypes: ["peer"],
			isIgnored: true,
		},
		{
			label: "React Native 0.80 needs React 19.1",
			packages: ["@mapsight/react-native"],
			dependencies: ["react"],
			dependencyTypes: ["peer"],
			pinVersion: "^19.1.0",
		},
		...Object.entries(PEER_RANGES).map(([name, range]) => ({
			label: `Lowest supported ${name}, see PEER_RANGES`,
			dependencies: [name],
			dependencyTypes: ["peer" as const],
			pinVersion: range,
		})),
		// Changesets narrows this peer to the new UI version. The version-packages
		// script reapplies this range before the release PR is created.
		{
			label: "Keep the count aggregator compatible with UI 7 and 8",
			packages: ["@mapsight/count-aggregator-ui"],
			dependencies: ["@mapsight/ui"],
			dependencyTypes: ["peer"],
			pinVersion: "^7.20.0 || ^8.0.0",
		},
		{
			label: "Keep count-aggregator-ui's @tanstack/react-query dependency aligned with its peer range",
			packages: ["@mapsight/count-aggregator-ui"],
			dependencies: ["@tanstack/react-query"],
			dependencyTypes: ["prod"],
			pinVersion: PEER_RANGES["@tanstack/react-query"],
		},
	],
	semverGroups: [
		{
			label: "Copy-out starters use explicit npm semver pins",
			packages: [...STARTER_PACKAGES],
			isIgnored: true,
		},
	],
} satisfies RcFile;
