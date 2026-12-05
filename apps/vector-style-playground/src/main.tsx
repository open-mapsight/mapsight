import "ol/ol.css";

import {StrictMode} from "react";
import {createRoot} from "react-dom/client";

import App from "./App.tsx";

import "./lib/runtimeDeps.ts";
import "./styles.css";

const root = document.getElementById("root");
if (!root) {
	throw new Error("Missing #root");
}

createRoot(root).render(
	<StrictMode>
		<App />
	</StrictMode>,
);
