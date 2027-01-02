import {type ReactNode, Suspense, lazy} from "react";
import {BrowserRouter, Navigate, Route, Routes} from "react-router-dom";

import {CountAggregatorDemoPage} from "./count-aggregator/count-aggregator-demo-page.tsx";
import {CountAggregatorHeadlessPage} from "./count-aggregator/count-aggregator-headless-page.tsx";
import {CatalogPage} from "./icons/catalog-page.tsx";
import {EditorPage} from "./icons/editor-page.tsx";
import {DemosLayout} from "./layout/demos-layout.tsx";
import {LandingPage} from "./pages/landing-page.tsx";
import {CombinedListPage} from "./pages/ui-demos/combined-list-page.tsx";
import {CustomPage} from "./pages/ui-demos/custom-page.tsx";
import {FullPage} from "./pages/ui-demos/full-page.tsx";
import {LiveDataPage} from "./pages/ui-demos/live-data-page.tsx";
import {PointInputPage} from "./pages/ui-demos/point-input-page.tsx";
import {RouterPage} from "./pages/ui-demos/router-page.tsx";
import {SimpleMapPage} from "./pages/ui-demos/simple-map-page.tsx";
import {SpatialNavigationPage} from "./pages/ui-demos/spatial-navigation-page.tsx";
import {SurfacesPage} from "./pages/ui-demos/surfaces-page.tsx";
import {VectorWebglComparisonPage} from "./pages/ui-demos/vector-webgl-comparison-page.tsx";

const ExamplesLayout = lazy(
	() => import("./examples/gallery/examples-layout.tsx"),
);
const ExampleDetailPage = lazy(
	() => import("./examples/gallery/example-detail-page.tsx"),
);
const ExampleOgFramePage = lazy(
	() => import("./examples/gallery/example-og-frame-page.tsx"),
);
const ExamplesGalleryPage = lazy(
	() => import("./examples/gallery/examples-gallery-page.tsx"),
);

function examplePage(page: ReactNode) {
	return (
		<Suspense fallback={<p role="status">Loading example…</p>}>
			{page}
		</Suspense>
	);
}

export function App() {
	return (
		<BrowserRouter>
			<Routes>
				<Route
					path="/examples/:slug/og"
					element={examplePage(<ExampleOgFramePage />)}
				/>
				<Route element={examplePage(<ExamplesLayout />)}>
					<Route
						path="examples"
						element={examplePage(<ExamplesGalleryPage />)}
					/>
					<Route
						path="examples/:slug"
						element={examplePage(<ExampleDetailPage />)}
					/>
				</Route>
				<Route element={<DemosLayout />}>
					<Route index element={<LandingPage />} />
					<Route
						path="ui"
						element={<Navigate to="/ui/combined-list" replace />}
					/>
					<Route
						path="ui/combined-list"
						element={<CombinedListPage />}
					/>
					<Route path="ui/simple-map" element={<SimpleMapPage />} />
					<Route
						path="ui/vector-webgl"
						element={<VectorWebglComparisonPage />}
					/>
					<Route path="ui/full" element={<FullPage />} />
					<Route path="ui/custom" element={<CustomPage />} />
					<Route path="ui/live-data" element={<LiveDataPage />} />
					<Route path="ui/point-input" element={<PointInputPage />} />
					<Route path="ui/surfaces" element={<SurfacesPage />} />
					<Route
						path="ui/spatial-navigation"
						element={<SpatialNavigationPage />}
					/>
					<Route path="ui/router/*" element={<RouterPage />} />
					<Route path="icons" element={<EditorPage />} />
					<Route path="icons/catalog" element={<CatalogPage />} />
					<Route
						path="count-aggregator"
						element={<CountAggregatorDemoPage />}
					/>
					<Route
						path="count-aggregator/headless"
						element={<CountAggregatorHeadlessPage />}
					/>
				</Route>
				<Route path="*" element={<Navigate to="/" replace />} />
			</Routes>
		</BrowserRouter>
	);
}
