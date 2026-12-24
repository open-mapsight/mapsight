import "./gallery.css";

import {Link, Navigate, useParams, useSearchParams} from "react-router-dom";

import {getExampleBySlug} from "../manifests/index.ts";
import {OgCardFrame} from "./og-card-frame.tsx";

export default function ExampleOgFramePage() {
	const {slug} = useParams();
	const [params] = useSearchParams();
	const meta = getExampleBySlug(slug);
	if (!meta) return <Navigate to="/examples" replace />;
	if (params.get("capture") === "1")
		return <OgCardFrame meta={meta} capture />;

	return (
		<main className="ex-page">
			<Link className="ex-link" to={`/examples/${meta.slug}`}>
				← Back to example
			</Link>
			<header className="ex-heading">
				<h1>{meta.featureFocus}</h1>
			</header>
			<OgCardFrame meta={meta} />
		</main>
	);
}
