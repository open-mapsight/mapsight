"use client";

import type {PropsWithChildren} from "react";
import {useEffect, useMemo} from "react";

import {
	resumeRefresh,
	suspendRefresh,
} from "@mapsight/core/lib/feature-sources/actions";
import type {State} from "@mapsight/core/types";

import type {MapsightStyleFunction} from "@mapsight/lib-ol/style/styleFunction";

import {create} from "../index";
import type {CreateOptions, MapsightUiRendererProps} from "../types";
import AppContext from "./helping/app-context";

function MapsightUi({
	children,
	styleFunction,
	baseMapsightConfig,
	createOptions,
}: PropsWithChildren<{
	styleFunction: MapsightStyleFunction;
	baseMapsightConfig: Partial<State>;
	createOptions: CreateOptions;
}>) {
	// Every render must start a new render cycle (`context.render`), so that
	// `beforeRender` and `afterRender` plugins also run when only children change.
	"use no memo";

	const context = useMemo(() => {
		const context = create(null, styleFunction, baseMapsightConfig, {
			...createOptions,
			// A declarative tree can be hydrated by its host without browserEmbed.
			// Keep browser-only plugins behind its first commit even without an
			// explicit snapshot; the shared config supplies the initial state.
			reHydratedState: createOptions.reHydratedState ?? {app: {}},
			renderer: (_container, props) => ({
				...props,
				onCommit: props.deferCommit?.(),
			}),
		});
		// React can discard this render, and with it the store. Sources
		// refresh only once the instance has mounted.
		context.store?.dispatch(suspendRefresh());
		return context;
	}, [baseMapsightConfig, createOptions, styleFunction]);

	// Suspended rather than destroyed on unmount, because React Strict Mode runs
	// the cleanup once and then keeps using the same store.
	useEffect(() => {
		const {store} = context;
		store?.dispatch(resumeRefresh());
		return () => {
			store?.dispatch(suspendRefresh());
		};
	}, [context]);

	const props = context.render?.({}) as MapsightUiRendererProps & {
		onCommit: () => void;
	};
	return <AppContext {...props}>{children}</AppContext>;
}

export default MapsightUi;
