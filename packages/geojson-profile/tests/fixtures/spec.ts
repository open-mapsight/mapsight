// Seeded-invalid fixtures: one valid seed collection (clean under every
// overlay at strict level, list icons on, example app profile loaded) and one
// targeted mutation per rule. `scripts/gen-fixtures.ts` writes them to
// tests/fixtures/{valid,invalid}/ plus manifest.json, so non-TypeScript
// validators can run the same conformance suite.
import type {OverlayId} from "../../src/types.ts";

export interface MutableFeature {
	type: unknown;
	id?: unknown;
	geometry?: unknown;
	properties?: unknown;
	bbox?: unknown;
	[key: string]: unknown;
}

export interface MutableDoc {
	type: unknown;
	bbox?: unknown;
	features: MutableFeature[];
	[key: string]: unknown;
}

const APP_FLAGS = {
	accessible: true,
	openNow: true,
	category: "010_culture",
	status: "active",
	capacity: 120,
};

function props(
	id: string,
	name: string,
	extra: Record<string, unknown> = {},
): Record<string, unknown> {
	return {
		id,
		name,
		title: `${name} (Example)`,
		description: `${name}: plain text description.`,
		tooltip: name,
		permanentLink: `/map/${id}`,
		group: "Services",
		listName: name,
		listInformation: "Main Square 1",
		detailsUrl: `https://details.example/${id}`,
		isIncompleteSuggest: false,
		tagGroups: {
			Category: {andJunction: false, tags: ["Services"]},
			Features: {andJunction: true, tags: []},
		},
		mapsightIconId: "ort/#004c97",
		...APP_FLAGS,
		...extra,
	};
}

/** A valid seed: every geometry type except GeometryCollection, RFC 7946 winding. */
export function seed(): MutableDoc {
	const f = (
		id: string,
		name: string,
		geometry: Record<string, unknown>,
	): MutableFeature => ({
		type: "Feature",
		id,
		geometry,
		properties: props(id, name),
	});
	return {
		type: "FeatureCollection",
		bbox: [9.9, 49.9, 10.2, 50.2],
		features: [
			f("poi-1", "Central Station", {
				type: "Point",
				coordinates: [10.0233, 50.0629],
			}),
			f("line-1", "River Trail", {
				type: "LineString",
				coordinates: [
					[10.01, 50.06],
					[10.02, 50.065],
					[10.03, 50.07],
				],
			}),
			f("area-1", "City Park", {
				type: "Polygon",
				coordinates: [
					[
						[10.0, 50.05],
						[10.02, 50.05],
						[10.02, 50.06],
						[10.0, 50.06],
						[10.0, 50.05],
					],
					[
						[10.005, 50.052],
						[10.005, 50.055],
						[10.01, 50.055],
						[10.01, 50.052],
						[10.005, 50.052],
					],
				],
			}),
			f("multi-1", "Transit Stops", {
				type: "MultiPoint",
				coordinates: [
					[10.02, 50.06],
					[10.03, 50.07, 75],
				],
			}),
			f("lines-1", "Route 1", {
				type: "MultiLineString",
				coordinates: [
					[
						[10.0, 50.0],
						[10.1, 50.1],
					],
					[
						[10.05, 50.05],
						[10.06, 50.06],
					],
				],
			}),
			f("areas-1", "Green Spaces", {
				type: "MultiPolygon",
				coordinates: [
					[
						[
							[9.95, 50.1],
							[9.96, 50.1],
							[9.96, 50.11],
							[9.95, 50.11],
							[9.95, 50.1],
						],
					],
				],
			}),
		],
	};
}

export interface FixtureSpec {
	/** rule id, or rule id + "#variant" */
	id: string;
	rule: string;
	what: string;
	mutate: (doc: MutableDoc) => void;
	/** Extra rules allowed in the *composed* (all overlays) run, when the mutation inherently touches them. */
	composedAlso?: string[];
	/** Extra rules allowed at strict level of the isolated overlay. */
	strictAlso?: string[];
	listIcons?: boolean;
	app?: boolean;
	/** Feature index the finding must point at; null = collection level. Default 0. */
	at?: number | null;
}

const fAt = (d: MutableDoc, i: number): MutableFeature => d.features[i]!;
const p0 = (d: MutableDoc): Record<string, unknown> =>
	fAt(d, 0).properties as Record<string, unknown>;
const g = (d: MutableDoc, i: number): Record<string, unknown> =>
	fAt(d, i).geometry as Record<string, unknown>;

export const FIXTURES: FixtureSpec[] = [
	// ------------------------------------------------------------- geojson
	{
		id: "geojson.collection.type",
		rule: "geojson.collection.type",
		what: "root type in the wrong case",
		mutate: (d) => {
			d.type = "featurecollection";
		},
		at: null,
	},
	{
		id: "geojson.collection.type#array-root",
		rule: "geojson.collection.type",
		what: "a bare JSON array instead of a FeatureCollection",
		mutate: () => {},
		at: null,
	},
	{
		id: "geojson.collection.features",
		rule: "geojson.collection.features",
		what: "features is an object",
		mutate: (d) => {
			(d as unknown as Record<string, unknown>).features = {
				first: d.features[0],
			};
		},
		at: null,
	},
	{
		id: "geojson.bbox",
		rule: "geojson.bbox",
		what: "bbox with 5 numbers",
		mutate: (d) => {
			d.bbox = [9.9, 49.9, 0, 10.2, 50.2];
		},
		at: null,
	},
	{
		id: "geojson.bbox#short",
		rule: "geojson.bbox",
		what: "feature bbox with 3 numbers",
		mutate: (d) => {
			fAt(d, 0).bbox = [9.9, 49.9, 10.2];
		},
	},
	{
		id: "geojson.feature.type",
		rule: "geojson.feature.type",
		what: "feature type in the wrong case",
		mutate: (d) => {
			fAt(d, 0).type = "feature";
		},
	},
	{
		id: "geojson.feature.geometry",
		rule: "geojson.feature.geometry",
		what: "geometry member missing",
		mutate: (d) => {
			delete fAt(d, 0).geometry;
		},
	},
	{
		id: "geojson.feature.geometry#wkt",
		rule: "geojson.feature.geometry",
		what: "geometry as a WKT string",
		mutate: (d) => {
			fAt(d, 0).geometry = "POINT(10.02 50.06)";
		},
	},
	{
		id: "geojson.feature.properties",
		rule: "geojson.feature.properties",
		what: "properties member missing",
		mutate: (d) => {
			delete fAt(d, 0).properties;
		},
	},
	{
		id: "geojson.feature.properties#array",
		rule: "geojson.feature.properties",
		what: "properties is an array",
		mutate: (d) => {
			fAt(d, 0).properties = [["id", "poi-1"]];
		},
	},
	{
		id: "geojson.feature.id",
		rule: "geojson.feature.id",
		what: "boolean ids",
		mutate: (d) => {
			fAt(d, 0).id = true;
			p0(d).id = true;
		},
	},
	{
		id: "geojson.geometry.type",
		rule: "geojson.geometry.type",
		what: "unknown geometry type",
		mutate: (d) => {
			g(d, 0).type = "Circle";
		},
	},
	{
		id: "geojson.geometry.type#member",
		rule: "geojson.geometry.type",
		what: "unknown type inside a GeometryCollection",
		mutate: (d) => {
			fAt(d, 0).geometry = {
				type: "GeometryCollection",
				geometries: [{type: "Bogus"}],
			};
		},
		composedAlso: ["core.geometry.no-collection"],
	},
	{
		id: "geojson.geometry.coordinates",
		rule: "geojson.geometry.coordinates",
		what: "Point without coordinates",
		mutate: (d) => {
			delete g(d, 0).coordinates;
		},
	},
	{
		id: "geojson.geometry.coordinates#string",
		rule: "geojson.geometry.coordinates",
		what: "LineString coordinates as a string",
		mutate: (d) => {
			g(d, 1).coordinates = "10.01 50.06, 10.02 50.065";
		},
		at: 1,
	},
	{
		id: "geojson.geometrycollection.geometries",
		rule: "geojson.geometrycollection.geometries",
		what: "GeometryCollection.geometries is a string",
		mutate: (d) => {
			fAt(d, 0).geometry = {
				type: "GeometryCollection",
				geometries: "none",
			};
		},
		composedAlso: ["core.geometry.no-collection"],
	},
	{
		id: "geojson.position",
		rule: "geojson.position",
		what: "position with one number",
		mutate: (d) => {
			g(d, 0).coordinates = [10.02];
		},
	},
	{
		id: "geojson.position#string",
		rule: "geojson.position",
		what: "longitude as a string",
		mutate: (d) => {
			g(d, 0).coordinates = ["10.02", 50.06];
		},
	},
	{
		id: "geojson.position.range",
		rule: "geojson.position.range",
		what: "projected UTM coordinates",
		mutate: (d) => {
			g(d, 0).coordinates = [573210, 5546120];
		},
	},
	{
		id: "geojson.position.range#swapped",
		rule: "geojson.position.range",
		what: "lat/lon swapped (latitude 139.69)",
		mutate: (d) => {
			g(d, 0).coordinates = [35.69, 139.69];
		},
	},
	{
		id: "geojson.position.dimensions",
		rule: "geojson.position.dimensions",
		what: "position with four numbers",
		mutate: (d) => {
			g(d, 0).coordinates = [10.02, 50.06, 75, 1];
		},
	},
	{
		id: "geojson.linestring.min-positions",
		rule: "geojson.linestring.min-positions",
		what: "LineString with one position",
		mutate: (d) => {
			g(d, 1).coordinates = [[10.01, 50.06]];
		},
		at: 1,
	},
	{
		id: "geojson.ring.min-positions",
		rule: "geojson.ring.min-positions",
		what: "closed ring with three positions",
		mutate: (d) => {
			g(d, 2).coordinates = [
				[
					[10.0, 50.05],
					[10.02, 50.05],
					[10.0, 50.05],
				],
			];
		},
		at: 2,
	},
	{
		id: "geojson.ring.closed",
		rule: "geojson.ring.closed",
		what: "exterior ring not closed",
		mutate: (d) => {
			g(d, 2).coordinates = [
				[
					[10.0, 50.05],
					[10.02, 50.05],
					[10.02, 50.06],
					[10.0, 50.06],
				],
			];
		},
		at: 2,
	},
	{
		id: "geojson.ring.winding",
		rule: "geojson.ring.winding",
		what: "clockwise exterior ring",
		mutate: (d) => {
			g(d, 2).coordinates = [
				[
					[10.0, 50.05],
					[10.0, 50.06],
					[10.02, 50.06],
					[10.02, 50.05],
					[10.0, 50.05],
				],
			];
		},
		at: 2,
	},
	{
		id: "geojson.ring.winding#hole",
		rule: "geojson.ring.winding",
		what: "counter-clockwise hole",
		mutate: (d) => {
			const coords = g(d, 2).coordinates as number[][][];
			coords[1]?.reverse();
		},
		at: 2,
	},
	// ---------------------------------------------------------------- core
	{
		id: "core.feature-id.present",
		rule: "core.feature-id.present",
		what: "feature.id missing",
		mutate: (d) => {
			delete fAt(d, 0).id;
		},
	},
	{
		id: "core.properties-id.present",
		rule: "core.properties-id.present",
		what: "properties.id missing",
		mutate: (d) => {
			delete p0(d).id;
		},
	},
	{
		id: "core.properties-id.present#null-properties",
		rule: "core.properties-id.present",
		what: "properties: null",
		mutate: (d) => {
			fAt(d, 0).properties = null;
		},
	},
	{
		id: "core.id.string",
		rule: "core.id.string",
		what: "numeric ids",
		mutate: (d) => {
			fAt(d, 0).id = 7;
			p0(d).id = 7;
		},
	},
	{
		id: "core.id.non-empty",
		rule: "core.id.non-empty",
		what: "blank ids",
		mutate: (d) => {
			fAt(d, 0).id = " ";
			p0(d).id = " ";
		},
	},
	{
		id: "core.id.match",
		rule: "core.id.match",
		what: "properties.id differs",
		mutate: (d) => {
			p0(d).id = "poi-1-alt";
		},
	},
	{
		id: "core.id.match#hash-suffix",
		rule: "core.id.match",
		what: "hash-suffixed feature.id vs record id",
		mutate: (d) => {
			fAt(d, 0).id = "10042a1b2c3d4e5f60718293a4b5c6d7e8f90";
			p0(d).id = "10042";
		},
	},
	{
		id: "core.feature-id.unique",
		rule: "core.feature-id.unique",
		what: "two features share an id",
		mutate: (d) => {
			fAt(d, 1).id = "poi-1";
			(fAt(d, 1).properties as Record<string, unknown>).id = "poi-1";
		},
		at: 1,
	},
	{
		id: "core.geometry.present",
		rule: "core.geometry.present",
		what: "geometry: null",
		mutate: (d) => {
			fAt(d, 0).geometry = null;
		},
	},
	{
		id: "core.geometry.no-collection",
		rule: "core.geometry.no-collection",
		what: "GeometryCollection with one point",
		mutate: (d) => {
			fAt(d, 0).geometry = {
				type: "GeometryCollection",
				geometries: [{type: "Point", coordinates: [10.02, 50.06]}],
			};
		},
	},
	{
		id: "core.crs.absent",
		rule: "core.crs.absent",
		what: "legacy crs member",
		mutate: (d) => {
			d.crs = {type: "name", properties: {name: "EPSG:4326"}};
		},
		at: null,
	},
	{
		id: "core.collection.foreign-members",
		rule: "core.collection.foreign-members",
		what: "name on the collection",
		mutate: (d) => {
			d.name = "Transit Stops Export";
		},
		at: null,
	},
	{
		id: "core.feature.foreign-members",
		rule: "core.feature.foreign-members",
		what: "title as a top-level feature member",
		mutate: (d) => {
			fAt(d, 0).title = "Central Station";
		},
	},
	// ----------------------------------------------------------- ui-common
	{
		id: "ui.name.type",
		rule: "ui.name.type",
		what: "numeric name",
		mutate: (d) => {
			p0(d).name = 42;
		},
	},
	{
		id: "ui.name.present",
		rule: "ui.name.present",
		what: "name missing",
		mutate: (d) => {
			delete p0(d).name;
		},
	},
	{
		id: "ui.name.present#blank",
		rule: "ui.name.present",
		what: "blank name",
		mutate: (d) => {
			p0(d).name = "  ";
		},
	},
	{
		id: "ui.title.type",
		rule: "ui.title.type",
		what: "title as an array",
		mutate: (d) => {
			p0(d).title = ["Central Station"];
		},
	},
	{
		id: "ui.description.type",
		rule: "ui.description.type",
		what: "localised description object",
		mutate: (d) => {
			p0(d).description = {en: "Central Station"};
		},
	},
	{
		id: "ui.tooltip.type",
		rule: "ui.tooltip.type",
		what: "numeric tooltip",
		mutate: (d) => {
			p0(d).tooltip = 1;
		},
	},
	{
		id: "ui.permanentLink.url",
		rule: "ui.permanentLink.url",
		what: "javascript: link",
		mutate: (d) => {
			p0(d).permanentLink = "javascript:alert(1)";
		},
	},
	{
		id: "ui.permanentLink.url#protocol-relative",
		rule: "ui.permanentLink.url",
		what: "protocol-relative link",
		mutate: (d) => {
			p0(d).permanentLink = "//evil.example/x";
		},
	},
	{
		id: "ui.permanentLink.url#trailing-newline",
		rule: "ui.permanentLink.url",
		what: "trailing newline (ECMA-262 `$` semantics)",
		mutate: (d) => {
			p0(d).permanentLink = "/map/poi-1\n";
		},
	},
	{
		id: "ui.html.trusted",
		rule: "ui.html.trusted",
		what: "markup in description",
		mutate: (d) => {
			p0(d).description = "<b>Central Station</b>";
		},
	},
	{
		id: "ui.html.trusted#tooltip",
		rule: "ui.html.trusted",
		what: "comment markup in tooltip",
		mutate: (d) => {
			p0(d).tooltip = "Central Station <!-- x -->";
		},
	},
	// --------------------------------------------------------- feature-list
	{
		id: "feature-list.group.type",
		rule: "feature-list.group.type",
		what: "numeric group",
		mutate: (d) => {
			p0(d).group = 3;
		},
	},
	{
		id: "feature-list.listName.type",
		rule: "feature-list.listName.type",
		what: "boolean listName",
		mutate: (d) => {
			p0(d).listName = false;
		},
	},
	{
		id: "feature-list.listInformation.type",
		rule: "feature-list.listInformation.type",
		what: "numeric listInformation",
		mutate: (d) => {
			p0(d).listInformation = 12;
		},
	},
	{
		id: "feature-list.html.trusted",
		rule: "feature-list.html.trusted",
		what: "markup in listInformation",
		mutate: (d) => {
			p0(d).listInformation = "<p>Main Square 1</p>";
		},
	},
	{
		id: "feature-list.detailsUrl.url",
		rule: "feature-list.detailsUrl.url",
		what: "ftp details URL",
		mutate: (d) => {
			p0(d).detailsUrl = "ftp://details.example/1";
		},
	},
	{
		id: "feature-list.detailsUrl.https",
		rule: "feature-list.detailsUrl.https",
		what: "plain http details URL",
		mutate: (d) => {
			p0(d).detailsUrl = "http://details.example/item/1";
		},
	},
	{
		id: "feature-list.isIncompleteSuggest.type",
		rule: "feature-list.isIncompleteSuggest.type",
		what: "string flag",
		mutate: (d) => {
			p0(d).isIncompleteSuggest = "yes";
		},
	},
	{
		id: "feature-list.isIncompleteSuggest.name",
		rule: "feature-list.isIncompleteSuggest.name",
		what: "incomplete suggestion without name",
		mutate: (d) => {
			p0(d).isIncompleteSuggest = true;
			delete p0(d).name;
		},
		composedAlso: ["ui.name.present"],
	},
	{
		id: "feature-list.overrideListHtml.type",
		rule: "feature-list.overrideListHtml.type",
		what: "numeric overrideListHtml",
		mutate: (d) => {
			p0(d).overrideListHtml = 5;
		},
		strictAlso: ["feature-list.overrideListHtml.deprecated"],
		composedAlso: ["feature-list.overrideListHtml.deprecated"],
	},
	{
		id: "feature-list.overrideListHtml.deprecated",
		rule: "feature-list.overrideListHtml.deprecated",
		what: "legacy row HTML",
		mutate: (d) => {
			p0(d).overrideListHtml = "<li>Central Station</li>";
		},
	},
	{
		id: "feature-list.label",
		rule: "feature-list.label",
		what: "neither listName nor name",
		mutate: (d) => {
			delete p0(d).listName;
			delete p0(d).name;
		},
		composedAlso: ["ui.name.present"],
	},
	{
		id: "feature-list.icon.present",
		rule: "feature-list.icon.present",
		what: "list icons on, icon missing",
		mutate: (d) => {
			delete p0(d).mapsightIconId;
		},
		listIcons: true,
		composedAlso: ["traffic-style.coverage"],
	},
	// --------------------------------------------------------- tag-switcher
	{
		id: "tag-switcher.tagGroups.type",
		rule: "tag-switcher.tagGroups.type",
		what: "tagGroups as an array",
		mutate: (d) => {
			p0(d).tagGroups = ["Services"];
		},
	},
	{
		id: "tag-switcher.group.shape",
		rule: "tag-switcher.group.shape",
		what: "null group",
		mutate: (d) => {
			p0(d).tagGroups = {Category: null};
		},
	},
	{
		id: "tag-switcher.group.shape#no-tags",
		rule: "tag-switcher.group.shape",
		what: "group without tags",
		mutate: (d) => {
			p0(d).tagGroups = {Category: {andJunction: false}};
		},
	},
	{
		id: "tag-switcher.tags.string",
		rule: "tag-switcher.tags.string",
		what: "numeric tag",
		mutate: (d) => {
			const tg = p0(d).tagGroups as Record<
				string,
				Record<string, unknown>
			>;
			tg.Category!.tags = ["Services", 5];
		},
	},
	{
		id: "tag-switcher.andJunction.type",
		rule: "tag-switcher.andJunction.type",
		what: 'andJunction as the string "true"',
		mutate: (d) => {
			const tg = p0(d).tagGroups as Record<
				string,
				Record<string, unknown>
			>;
			tg.Category!.andJunction = "true";
		},
	},
	{
		id: "tag-switcher.coverage",
		rule: "tag-switcher.coverage",
		what: "one feature without tagGroups",
		mutate: (d) => {
			delete p0(d).tagGroups;
		},
	},
	{
		id: "tag-switcher.coverage#null",
		rule: "tag-switcher.coverage",
		what: "tagGroups: null",
		mutate: (d) => {
			p0(d).tagGroups = null;
		},
	},
	// -------------------------------------------------------- traffic-style
	{
		id: "traffic-style.icon.type",
		rule: "traffic-style.icon.type",
		what: "numeric icon id",
		mutate: (d) => {
			p0(d).mapsightIconId = 17;
		},
	},
	{
		id: "traffic-style.icon.grammar",
		rule: "traffic-style.icon.grammar",
		what: "named colour instead of #rgb",
		mutate: (d) => {
			p0(d).mapsightIconId = "ort/red";
		},
	},
	{
		id: "traffic-style.icon.grammar#segments",
		rule: "traffic-style.icon.grammar",
		what: "five segments",
		mutate: (d) => {
			p0(d).mapsightIconId = "ort/#fff/#000/#123/#456";
		},
	},
	{
		id: "traffic-style.icon.known",
		rule: "traffic-style.icon.known",
		what: 'alias "poi" (not resolved at runtime)',
		mutate: (d) => {
			p0(d).mapsightIconId = "poi";
		},
	},
	{
		id: "traffic-style.coverage",
		rule: "traffic-style.coverage",
		what: "one feature without an icon",
		mutate: (d) => {
			delete p0(d).mapsightIconId;
		},
	},
	{
		id: "traffic-style.state.reserved",
		rule: "traffic-style.state.reserved",
		what: "state set by the producer",
		mutate: (d) => {
			p0(d).state = "select";
		},
	},
	// ------------------------------------------------------------ app-style
	{
		id: "app-style.property.type",
		rule: "app-style.property.type",
		what: "boolean flag as a string",
		mutate: (d) => {
			p0(d).accessible = "yes";
		},
		app: true,
	},
	{
		id: "app-style.property.type#pattern",
		rule: "app-style.property.type",
		what: "category without sort prefix",
		mutate: (d) => {
			p0(d).category = "Culture";
		},
		app: true,
	},
	{
		id: "app-style.property.type#enum",
		rule: "app-style.property.type",
		what: "status outside declared enum",
		mutate: (d) => {
			p0(d).status = "unknown";
		},
		app: true,
	},
	{
		id: "app-style.property.required",
		rule: "app-style.property.required",
		what: "required flag missing",
		mutate: (d) => {
			delete p0(d).openNow;
		},
		app: true,
	},
];

/** Fixtures whose document is not derived from the seed. */
export const REPLACE: Record<string, () => unknown> = {
	"geojson.collection.type#array-root": () => seed().features,
};

export function buildFixture(spec: FixtureSpec): unknown {
	const replacer = REPLACE[spec.id];
	if (replacer) return replacer();
	const doc = seed();
	spec.mutate(doc);
	return doc;
}

export function overlayOf(rule: string): OverlayId {
	const head = rule.split(".")[0];
	return (head === "ui" ? "ui-common" : head) as OverlayId;
}
