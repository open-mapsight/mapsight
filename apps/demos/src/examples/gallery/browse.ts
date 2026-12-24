import {ALL_EXAMPLES} from "../manifests/index.ts";
import {type ExampleMeta, TRACKS, TRACK_BY_ID} from "../shared/types.ts";

export const packages = [
	...new Set(ALL_EXAMPLES.flatMap((meta) => meta.packages)),
]
	.filter((pkg) => pkg.startsWith("@mapsight/"))
	.sort();

// A control may live in a shared map component or be supplied by App. Group
// examples by what readers can try, including controls with custom renderers.
export const components = [
	{
		id: "controls",
		label: "Map controls",
		ids: [81, 83, 85, 90, 114, 119, 17, 104, 42, 49, 99],
	},
	{
		id: "lists",
		label: "Feature lists",
		ids: [84, 87, 88, 117, 2, 3, 4, 6, 7, 8, 9, 10, 101, 102, 11, 70, 73],
	},
	{id: "actions", label: "Place actions", ids: [82, 1, 63, 65, 79]},
	{
		id: "layers",
		label: "Layer switchers",
		ids: [101, 11, 12, 14, 16, 19, 103, 67, 97],
	},
	{id: "panels", label: "Dialogs & sheets", ids: [118, 61, 63, 51]},
	{id: "input", label: "Point input", ids: [71, 72, 73]},
];

const searchIndex = new Map(
	ALL_EXAMPLES.map((meta) => {
		const {label, shortLabel} = TRACK_BY_ID[meta.track];
		const text = [
			meta.slug,
			meta.title,
			meta.summary,
			meta.featureFocus,
			label,
			shortLabel,
			...components
				.filter(({ids}) => ids.includes(meta.id))
				.map(({label}) => label),
			...meta.apis,
			...meta.packages,
			...meta.tags,
		]
			.join(" ")
			.toLowerCase();
		return [meta, text] as const;
	}),
);

function matches(meta: ExampleMeta, terms: string[]) {
	return terms.every((term) =>
		/^#?\d+$/.test(term)
			? meta.id === Number(term.replace("#", ""))
			: searchIndex.get(meta)?.includes(term),
	);
}

export function browse(params: URLSearchParams) {
	const query = params.get("q") ?? "";
	const topic = TRACKS.find(({id}) => id === params.get("track"))?.id ?? "";
	const component = components.find(({id}) => id === params.get("component"));
	const pkg = params.get("pkg") ?? "";
	const terms = query.toLowerCase().trim().split(/\s+/);
	const results = ALL_EXAMPLES.filter(
		(meta) =>
			(!pkg || meta.packages.includes(pkg)) &&
			(!component || component.ids.includes(meta.id)) &&
			matches(meta, terms),
	);
	const visible = topic
		? results.filter((meta) => meta.track === topic)
		: results;
	return {query, topic, component, pkg, results, visible};
}
