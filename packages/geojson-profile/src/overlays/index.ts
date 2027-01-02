// Capability registry: the single source of truth for overlays and rules.
import {registerRuleTitle} from "../dsl.ts";
import {
	OVERLAY_ORDER,
	type OverlayDef,
	type OverlayId,
	type ProfileOptions,
	type RuleDef,
} from "../types.ts";
import {coreOverlay} from "./core.ts";
import {geojsonOverlay} from "./geojson.ts";
import {appStyleOverlay, trafficStyleOverlay} from "./style.ts";
import {featureListOverlay, tagSwitcherOverlay, uiCommonOverlay} from "./ui.ts";

export const OVERLAYS: Record<OverlayId, OverlayDef> = {
	geojson: geojsonOverlay,
	core: coreOverlay,
	"ui-common": uiCommonOverlay,
	"feature-list": featureListOverlay,
	"tag-switcher": tagSwitcherOverlay,
	"traffic-style": trafficStyleOverlay,
	"app-style": appStyleOverlay(),
};

export {OVERLAY_ORDER};

export function isOverlayId(v: string): v is OverlayId {
	return (OVERLAY_ORDER as readonly string[]).includes(v);
}

/** Every rule the registry can produce (all options switched on). */
const FULL_OPTIONS: ProfileOptions = {
	listIcons: true,
	app: {name: "_", title: "_", properties: {}},
};

export function allRules(options: ProfileOptions = FULL_OPTIONS): RuleDef[] {
	return OVERLAY_ORDER.flatMap((id) => OVERLAYS[id].rules(options));
}

const RULES = new Map(allRules().map((r) => [r.id, r]));
for (const r of RULES.values()) registerRuleTitle(r.id, r.title);

export function ruleById(id: string): RuleDef | undefined {
	return RULES.get(id);
}

export function triggersFor(
	id: OverlayId,
	options: ProfileOptions,
): string[] | "always" {
	const t = OVERLAYS[id].triggers;
	return t === "always" ? "always" : t(options);
}
