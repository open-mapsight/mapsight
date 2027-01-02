import {DemosSubnav} from "./demos-subnav.tsx";

export const demoItems = [
	{to: "/ui/combined-list", label: "Combined list"},
	{to: "/ui/simple-map", label: "Simple map"},
	{to: "/ui/vector-webgl", label: "Vector WebGL"},
	{to: "/ui/full", label: "Full"},
	{to: "/ui/custom", label: "Custom"},
	{to: "/ui/live-data", label: "Live data"},
	{to: "/ui/point-input", label: "Point input"},
	{to: "/ui/surfaces", label: "Surfaces"},
	{to: "/ui/spatial-navigation", label: "Explore by direction"},
	{to: "/ui/router", label: "Router", end: false},
] as const;

export function DemoNav() {
	return <DemosSubnav label="Demos" items={demoItems} />;
}
