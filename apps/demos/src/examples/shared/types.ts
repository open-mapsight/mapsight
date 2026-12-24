import type {ComponentType} from "react";

export const TRACKS = [
	{
		id: "t09",
		label: "Custom interfaces, themes and accessibility",
		shortLabel: "Custom interfaces",
		accentColor: "#4338ca",
	},
	{
		id: "t01",
		label: "Places, lists and search",
		shortLabel: "Places & lists",
		accentColor: "#1d4ed8",
	},
	{
		id: "t07",
		label: "Mobile maps, tours and links",
		shortLabel: "Mobile & tours",
		accentColor: "#be123c",
	},
	{
		id: "t08",
		label: "Input, drawing and editing",
		shortLabel: "Drawing & editing",
		accentColor: "#b45309",
	},
	{
		id: "t02",
		label: "Layers, OGC and basemaps",
		shortLabel: "Layers & OGC",
		accentColor: "#0f766e",
	},
	{
		id: "t03",
		label: "Map icons and traffic signs",
		shortLabel: "Icons & traffic",
		accentColor: "#c2410c",
	},
	{
		id: "t04",
		label: "Vector styles and extrusions",
		shortLabel: "Vector styles",
		accentColor: "#7c3aed",
	},
	{
		id: "t05",
		label: "Clustering, WebGL and live feeds",
		shortLabel: "Clustering & feeds",
		accentColor: "#15803d",
	},
	{
		id: "t06",
		label: "Sensors and count aggregation",
		shortLabel: "Sensor data",
		accentColor: "#0369a1",
	},
	{
		id: "t10",
		label: "Embedding and publishing maps",
		shortLabel: "Publishing",
		accentColor: "#0f172a",
	},
] as const;

export type TrackInfo = (typeof TRACKS)[number];
export type TrackId = TrackInfo["id"];

export const TRACK_BY_ID = Object.fromEntries(
	TRACKS.map((topic) => [topic.id, topic]),
) as Record<TrackId, TrackInfo>;

export interface ScaffoldFile {
	path: string;
	content: string;
}

export interface ExampleInfo {
	/** URL slug, e.g. "01-cooling-accessible-services" */
	slug: string;
	title: string;
	summary: string;
	/** Primary Mapsight feature shown on the gallery card */
	featureFocus: string;
	packages: string[];
	apis: string[];
	tags: string[];
	/** Notes for running the project locally */
	scaffoldNotes: string[];
	/** Sass modules needed by the standalone project. Defaults to the shared map style. */
	vectorStyles?: string[];
}

export interface ExampleMeta extends ExampleInfo {
	id: number;
	track: TrackId;
	/** Relative key matching Vite ?raw glob, e.g. "../demos/t01/01-cooling-services.tsx" */
	sourcePath: string;
	/** Lazy loader returning the runnable React demo component */
	loader: () => Promise<{default: ComponentType}>;
}
