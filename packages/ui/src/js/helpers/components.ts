import type {ComponentType, ReactNode} from "react";
import {createContext, createElement, useCallback, useContext} from "react";

// Most slots are declared next to the component that renders them. Without these
// imports, TypeScript hosts see only the slots whose module they happen to import.
import type {} from "../components/async-status/AsyncStatusIndicator";
import type {} from "../components/async-status/AsyncStatusRegion";
import type {} from "../components/feature-details-content/feature-details-content-inner";
import type {} from "../components/feature-selection-info/header";
import type {} from "../components/layout/additional-container/sidebar";
import type {} from "../components/layout/host-slots";
import type {} from "../components/layout/title-bar";
import type {} from "../components/layout/wrapper";
import type {} from "../components/main-panel/container";
import type {} from "../components/map-overlay/data-age";
import type {} from "../components/map-overlay/logo";
import type {} from "../components/map-overlay/map-point-context-menu";
import type {} from "../components/map-synced-interlay/tooltip-content";
import type {} from "../components/map-wrapper";
import type {} from "../components/place-actions/feature-place-actions";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ComponentProps {
	// extendable
}

/** Props of a slot on the map. */
export type PropsWithFallback<P = unknown> = P & {
	/**
	 * The built-in content of this place. Render it to add something, leave it
	 * out to replace it.
	 */
	fallback?: ReactNode | undefined;
};

/** Slots on the map. */
export type ComponentPropsWithFallback = {
	MapOverlayModal: PropsWithFallback;
	MapOverlayStart: PropsWithFallback;
	MapOverlayEnd: PropsWithFallback;
	MapOverlayTopLeft: PropsWithFallback;
	MapOverlayTopRight: PropsWithFallback;
	MapOverlayBottomLeft: PropsWithFallback;
	MapOverlayBottomRight: PropsWithFallback;
};

export type MapsightUiComponents = {
	[N in keyof ComponentProps]?: ComponentType<ComponentProps[N]>;
} & {
	[N in keyof ComponentPropsWithFallback]?: ComponentType<
		ComponentPropsWithFallback[N]
	>;
};

export const ComponentsContext = createContext<MapsightUiComponents>({});
ComponentsContext.displayName = "ComponentsContext";

/** @deprecated */
export function useContextComponentWithFallback<
	N extends keyof ComponentPropsWithFallback,
>(
	componentName: N,
): (fallback?: ReactNode, props?: ComponentPropsWithFallback[N]) => ReactNode {
	const Comp = useContext(ComponentsContext)[componentName];
	return useCallback(
		(fallback, props) => {
			if (Comp) {
				return createElement(Comp, {...props, fallback});
			}
			return fallback;
		},
		[Comp],
	);
}

/**
 * A built-in part that `createOptions.components` can replace. Also export the
 * built-in part as `NonReplaceable…`: if a host's part renders the returned
 * component, it renders itself again, without end.
 */
export function makeReplaceableComponent<N extends keyof ComponentProps>(
	componentName: N,
	Component: ComponentType<ComponentProps[N]>,
): ComponentType<ComponentProps[N]> {
	const NewComp: ComponentType<ComponentProps[N]> = (props) => {
		const CtxComp = useContext(ComponentsContext)[componentName];
		if (CtxComp !== undefined) {
			return createElement(CtxComp as any, props as any);
		}
		return createElement(Component as any, props as any);
	};
	NewComp.displayName = `MsUiReplaceable${componentName}`;
	return NewComp;
}
