// Public Ajv-free entry point for @mapsight/geojson-profile.
// For the Ajv JSON Schema backend and vocabulary registration, import from
// "@mapsight/geojson-profile/validate".
export {
	classify,
	compareClassifications,
	overlayTitle,
	type Agreement,
	type Classification,
	type ClassifyOptions,
	type OverlayResult,
} from "./classify.ts";
export {
	canonicalOverlays,
	composeProfile,
	createMapsightGeoJsonSchema,
	detectJsonSchema,
	detects,
	profileKey,
	type MapsightGeoJsonSchemaOptions,
	type Profile,
	type ProfileRequest,
} from "./compose.ts";
export {
	cachedProfile,
	finding,
	findingKeys,
	sortFindings,
	zodBackend,
	zodFindings,
	type Backend,
	type BackendName,
} from "./findings.ts";
export {
	idCensus,
	normalizeIds,
	sumCensus,
	type IdCase,
	type IdCensus,
	type NormalizeStrategy,
} from "./id-audit.ts";
export {
	allRules,
	isOverlayId,
	OVERLAY_ORDER,
	OVERLAYS,
	ruleById,
	triggersFor,
} from "./overlays/index.ts";
export {KNOWN_ICON_IDS} from "./overlays/style.ts";
export {
	renderCorpusMarkdown,
	reportJson,
	reportMarkdown,
	type FileReport,
	type PythonGate,
} from "./report.ts";
export {
	buildSchemaFiles,
	EXAMPLE_APP,
	EXAMPLE_APP_PATH,
	loadAppProfile,
	NAMED_PROFILES,
	syncSchemaFiles,
	type SchemaFile,
} from "./schemas.ts";
export {
	rawJsonSchema,
	SCHEMA_BASE_ID,
	schemaFileName,
	stringifySchema,
	toJsonSchema,
	type JsonObject,
} from "./to-json-schema.ts";
export type {
	AppProfile,
	AppPropertyDecl,
	BuildContext,
	Contribution,
	Finding,
	KeySpec,
	Level,
	NodeContribution,
	OverlayDef,
	OverlayId,
	ProfileOptions,
	RuleDef,
	Severity,
	Status,
} from "./types.ts";
export {CLI_NAME, PACKAGE_NAME} from "./version.ts";
