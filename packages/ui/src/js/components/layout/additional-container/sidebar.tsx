import type {ReactNode} from "react";
import {useContext} from "react";
import {useSelector} from "react-redux";

import {ComponentsContext} from "../../../helpers/components";
import type {RootStateSlice} from "../../../store/selectors";
import ErrorBoundary from "../../error-boundary";
import Marginal from "./marginal";

/**
 * A column beside the list: the built-in filters, or the host's component with
 * these filters as `children`. Without either, there is no column.
 */
function Sidebar({
	position,
	hasFiltersSelector,
	children,
}: {
	position: "left" | "right";
	hasFiltersSelector: (state: RootStateSlice) => boolean;
	children: ReactNode;
}) {
	const {SidebarLeft, SidebarRight} = useContext(ComponentsContext);
	const HostSidebar = position === "left" ? SidebarLeft : SidebarRight;
	const hasFilters = useSelector(hasFiltersSelector);

	if (!HostSidebar && !hasFilters) {
		return null;
	}

	const filters = hasFilters ? children : null;
	return (
		<Marginal position={position}>
			<ErrorBoundary variant="region">
				{HostSidebar ? <HostSidebar>{filters}</HostSidebar> : filters}
			</ErrorBoundary>
		</Marginal>
	);
}

export default Sidebar;

declare module "../../../helpers/components" {
	interface ComponentProps {
		/**
		 * Column to the left of the list, above it on phones. `children` are the
		 * layer and tag filters that the app shows there.
		 */
		SidebarLeft: {children?: ReactNode};
		/**
		 * Column to the right of the list, below it on phones. `children` is the
		 * time filter, if the app shows one.
		 */
		SidebarRight: {children?: ReactNode};
	}
}
