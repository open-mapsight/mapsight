import "./gallery.css";

import {Link, Outlet} from "react-router-dom";

export default function ExamplesLayout() {
	return (
		<div className="ex-shell">
			<header className="ex-masthead">
				<nav aria-label="Main">
					<Link className="ex-brand" to="/examples">
						<svg
							aria-hidden="true"
							width="28"
							height="28"
							viewBox="4 4 56 56"
							fill="currentColor"
						>
							<path
								fillRule="evenodd"
								d="M4 4H24V34H4ZM30 4H60V34H30ZM40 12V24H50V12ZM4 40H35L15 60H4ZM44 40H60V60H24Z"
							/>
						</svg>
						Mapsight
					</Link>
					<a href="https://github.com/open-mapsight/mapsight/tree/main/packages/ui#readme">
						UI docs ↗
					</a>
					<a href="https://github.com/open-mapsight/mapsight">
						GitHub ↗
					</a>
				</nav>
			</header>
			<main>
				<Outlet />
			</main>
			<footer className="ex-foot">
				<span>Mapsight</span>
				<a href="https://open-mapsight.org/legal/">Legal notice</a>
				<a href="https://open-mapsight.org/privacy/">Privacy policy</a>
			</footer>
		</div>
	);
}
