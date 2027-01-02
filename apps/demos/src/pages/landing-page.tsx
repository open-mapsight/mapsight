import {Link} from "react-router-dom";

const sections = [
	{
		to: "/examples",
		title: "Mapsight examples",
		description:
			"Browse map controls, feature lists and custom React interfaces. Try each example and download its code.",
	},
	{
		to: "/ui/combined-list",
		title: "Demos",
		description:
			"Mapsight UI examples — combined list, simple map, full layout, custom overlays, and router integration.",
	},
	{
		to: "/count-aggregator",
		title: "Count aggregator",
		description:
			"Embeddable stepped wizard and a headless custom-UI demo against a mock count-aggregator API — no live tenant required.",
	},
	{
		to: "/icons",
		title: "Icons",
		description:
			"Runtime icon editor and catalog — compose pictograms on a map or browse prebuilt sprites and Font Awesome pictograms.",
	},
] as const;

export function LandingPage() {
	return (
		<div className="demos-page landing">
			<div className="demos-page__hero">
				<h1>Developer demos</h1>
				<p>
					Interactive demos for the modular Mapsight packages — UI
					components, count-aggregator, traffic-style icons, and
					runtime composition — built from the latest main branch.
				</p>
			</div>

			<div className="landing__grid">
				{sections.map((section) => (
					<Link
						key={section.to}
						to={section.to}
						className="landing__card"
					>
						<h2>{section.title}</h2>
						<p>{section.description}</p>
						<span className="landing__card-link">Open →</span>
					</Link>
				))}
			</div>
		</div>
	);
}
