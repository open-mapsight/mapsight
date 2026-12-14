import type {RcFile} from "syncpack";

/** Copy-out templates: explicit semver pins only (no catalog:/workspace:). */
const STARTER_PACKAGES = [
	"mapsight-host-starter",
	"mapsight-next-starter",
	"mapsight-vite-spa-starter",
] as const;

export default {
	sortPackages: true,
	sortFirst: ["name", "description", "version", "private", "type"],
	indent: "\t",
	versionGroups: [
		{
			label: "Allow the React patch shipped with React Native hosts",
			packages: ["@mapsight/ui-headless", "@mapsight/react-native"],
			dependencies: ["react"],
			dependencyTypes: ["peer"],
			isIgnored: true,
		},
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
	],
	semverGroups: [
		{
			label: "Copy-out starters use explicit npm semver pins",
			packages: [...STARTER_PACKAGES],
			isIgnored: true,
		},
	],
} satisfies RcFile;
