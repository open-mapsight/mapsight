import type {ExampleInfo} from "../shared/types.ts";

const packages = ["@mapsight/ui", "@mapsight/core", "@mapsight/traffic-style"];

export const t08Examples: readonly ExampleInfo[] = [
	{
		slug: "71-civic-311-defect-reporter",
		title: "Report a street issue",
		summary:
			"Pick an issue and mark its location by mouse or keyboard. Save the report as a GeoJSON feature.",
		featureFocus: "Place a point by keyboard or pointer",
		packages,
		apis: [
			"PointInputControls",
			"formatCoordinateSpellings",
			"replacePrevious",
		],
		tags: ["accessibility", "point", "geojson", "download", "EditorMixin"],
		scaffoldNotes: [
			"PointInputControls and the drawing interaction both write to sketch_featureSource.",
			"Focus the map, pan with the arrow keys and press Enter. The report downloads locally.",
		],
	},
	{
		slug: "72-multi-crs-utm-survey-field",
		title: "Survey a point in two coordinate systems",
		summary:
			"Move a survey point to compare UTM zone 32N coordinates in metres with latitude and longitude in degrees, minutes and seconds.",
		featureFocus: "Compare UTM and geographic coordinates",
		packages,
		apis: [
			"ProjectionsController",
			"PointInputControls",
			"formatCoordinateSpellings",
		],
		tags: ["utm", "epsg:25832", "projection", "survey", "EditorMixin"],
		scaffoldNotes: [
			"Register EPSG:25832 before creating the map. The initial data and the editor share that projection.",
			"Keep the named CRS with projected data and convert to WGS84 for the geographic readout.",
		],
	},
	{
		slug: "73-crowdsourced-tree-rack-pinboard",
		title: "Propose trees and bike racks",
		summary:
			"Place a draft pin and choose what belongs there. Each proposal joins the existing sites in a shared map and list.",
		featureFocus: "Add draft pins to a feature list",
		packages,
		apis: [
			"PointInputControls",
			"addFeature",
			"removeAllFeatures",
			"createFilteredFeatureSourceSelector",
		],
		tags: ["civic", "draft", "pinboard", "list", "EditorMixin"],
		scaffoldNotes: [
			"Keep the draft source separate from the published pins. Each proposal needs a fresh ID because the keyboard reuses the draft ID.",
			"Proposals live only in this example's store.",
		],
	},
	{
		slug: "74-measured-cycling-detour-sketcher",
		vectorStyles: ["common", "bikeway"],
		title: "Sketch a cycling detour",
		summary:
			"Click a path around a road closure and double-click to finish. Follow the arrows and read the measured length of your new route.",
		featureFocus: "Draw a line and measure its length",
		packages,
		apis: ["formatLength", "replacePrevious", "removeAllFeatures"],
		tags: ["line", "measurement", "cycling", "route", "EditorMixin"],
		scaffoldNotes: [
			"The closure stays in a separate read-only layer. Finishing the next line replaces only the detour.",
			"Use EPSG:4326 when measuring coordinates from the editor source.",
		],
	},
	{
		slug: "75-pocket-park-codesign-studio",
		vectorStyles: ["common", "themed"],
		title: "Design a pocket park",
		summary:
			"Draw a new boundary to see how its area changes the estimated tree count. Reset to compare it with the original park.",
		featureFocus: "Redraw a polygon and measure its area",
		packages,
		apis: ["replacePrevious", "setData", "getArea"],
		tags: ["polygon", "area", "parks", "planning", "EditorMixin"],
		scaffoldNotes: [
			"Seed the editor with the original polygon. Closing a new shape replaces it in one source.",
			"The estimate uses an illustrative allowance of 250 square metres per tree.",
		],
	},
	{
		slug: "76-bird-count-history",
		title: "Undo a bird sighting",
		summary:
			"Add observations on the map, undo a misplaced point and redo the change. The tally follows the edit history.",
		featureFocus: "Undo and redo map edits",
		packages,
		apis: ["enableHistory", "undo", "redo", "canUndo", "canRedo"],
		tags: ["history", "undo", "redo", "survey", "EditorMixin"],
		scaffoldNotes: [
			"Enable history on the editor and read canUndo and canRedo before dispatching actions.",
			"The first sighting is part of the initial dataset. Add another point to start the history.",
		],
	},
	{
		slug: "77-local-track-drop",
		vectorStyles: ["common", "themed"],
		title: "Drop a GPX or KML track",
		summary:
			"Drop a file on the map or use the file picker. Mapsight fits the view to the imported geometry. Reset to revisit the sample loop.",
		featureFocus: "Import and fit GPX or KML tracks",
		packages,
		apis: ["plain", "setData", "fitAllFeaturesInView"],
		tags: ["gpx", "kml", "file drop", "import"],
		scaffoldNotes: [
			"OpenLayers reads GPX or KML in the browser. The demo keeps the geometry and supplies fresh feature IDs.",
			"Use an unrestricted map extent so tracks outside the sample city can come into view.",
		],
	},
	{
		slug: "78-orchard-box-selection",
		title: "Select an orchard harvest",
		summary:
			"Drag a box around a group of trees. Each selection highlights the trees and updates the harvest count.",
		featureFocus: "Select multiple features with a drag box",
		packages,
		apis: [
			"DragBoxInteraction",
			"selectExclusively",
			"createFeatureSelectionSelector",
		],
		tags: ["marquee", "drag box", "selection", "orchard"],
		scaffoldNotes: [
			"Register a named drag box with a boxend event and listen on the map controller.",
			"The highlight selection has no maximum, so it can hold all tree IDs inside the box.",
		],
	},
	{
		slug: "79-bike-rack-inspections",
		title: "Check off bike rack inspections",
		summary:
			"Open a rack from the map or list and mark it as checked. The action changes the marker colour and the status in the list.",
		featureFocus: "Edit properties from place details",
		packages,
		apis: [
			"FeaturePlaceActions",
			"updateFeature",
			"interactiveFeatures",
			"showVaryingListInfoOnly",
		],
		tags: ["inspection", "status", "editing", "slots"],
		scaffoldNotes: [
			"The FeaturePlaceActions slot receives the selected feature. Keep its ID and geometry when replacing its properties.",
			"The update stays in the local store and resets on reload.",
		],
	},
	{
		slug: "80-reverse-cycle-route",
		vectorStyles: ["common", "bikeway"],
		title: "Reverse a one-way cycle route",
		summary:
			"Switch between the outbound and return journeys. Reversing the coordinates flips the direction arrows while both endpoint markers stay in place.",
		featureFocus: "Reverse a line’s direction",
		packages,
		apis: ["updateFeatureGeometry", "createFilteredFeatureSourceSelector"],
		tags: ["direction", "geometry", "arrows", "line"],
		scaffoldNotes: [
			"Replace the LineString geometry on the existing feature. Create a reversed copy to preserve the original source.",
			"The bikeway style places an arrow at each intermediate segment end.",
		],
	},
	{
		slug: "115-freehand-field-notes",
		title: "Circle the trees for a second look",
		summary:
			"Drag to sketch around a tree and release to finish the stroke. Switch off the pen to pan, or clear the notes to start again.",
		featureFocus: "Draw freehand notes on the map",
		packages,
		apis: [
			"DrawInteraction",
			"freehand",
			"useMapInteraction",
			"removeAllFeatures",
		],
		tags: ["freehand", "drawing", "annotations", "pan"],
		scaffoldNotes: [
			"Register DrawInteraction with the OpenLayers proxy. Set the shared notes source to EPSG:4326 so the pen writes longitude and latitude.",
			"Disable the pen to let a drag pan the map. Clearing the notes leaves the tree markers untouched.",
		],
	},
	{
		slug: "116-clean-up-survey",
		title: "Clean up a water survey",
		summary:
			"Remove the three amber test readings in one step. Save the remaining samples as GeoJSON or restore the test points.",
		featureFocus: "Remove and restore features in batches",
		packages,
		apis: [
			"removeFeatures",
			"addFeatures",
			"createFilteredFeatureSourceSelector",
		],
		tags: ["batch", "editing", "remove", "geojson"],
		scaffoldNotes: [
			"Pass the test IDs to removeFeatures and keep the original features for addFeatures.",
			"The count and the GeoJSON download read the same source as the map.",
		],
	},
];
