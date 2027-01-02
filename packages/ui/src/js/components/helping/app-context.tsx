import {useEffect} from "react";
import {Provider as ReduxProvider} from "react-redux";

import {MapsightRuntimeProvider} from "@mapsight/ui-headless/runtime/react";
import type {MapsightRuntimeScope} from "@mapsight/ui-headless/runtime/ssr-context";
import type {Store} from "@reduxjs/toolkit";

import {EMPTY_FUTURE_FLAGS, FutureFlagsContext} from "../../future/context";
import {type HeadingOptions, HeadingsProvider} from "../../headings";
import type {MapsightUiComponents} from "../../helpers/components";
import {ComponentsContext} from "../../helpers/components";
import {MatomoEnabledContext} from "../../helpers/matomo-context";
import type {AppChannelListenerDefinition, FutureFlags} from "../../types";
import ErrorBoundary from "../error-boundary";
import {AppChannelProvider} from "./app-channel";

function AppContext({
	store,
	serverState,
	onCommit,
	components = {},
	appChannelListeners = [],
	future = EMPTY_FUTURE_FLAGS,
	headings,
	runtimeScope,
	isMatomoEnabled = true,
	children,
}: {
	store: Store;
	serverState?: ReturnType<Store["getState"]>;
	onCommit?: () => void;
	components?: MapsightUiComponents;
	appChannelListeners?: AppChannelListenerDefinition[];
	future?: FutureFlags;
	headings?: HeadingOptions;
	runtimeScope?: MapsightRuntimeScope;
	isMatomoEnabled?: boolean;
	children?: React.ReactNode;
}) {
	useEffect(() => {
		onCommit?.();
	}, [onCommit]);

	const tree = (
		<ReduxProvider store={store} serverState={serverState}>
			<AppChannelProvider listeners={appChannelListeners}>
				<FutureFlagsContext.Provider value={future}>
					<ComponentsContext.Provider value={components}>
						<HeadingsProvider
							enabled={future.v8_automaticHeadings === true}
							options={headings}
						>
							<MatomoEnabledContext.Provider
								value={isMatomoEnabled}
							>
								<ErrorBoundary variant="page">
									{children}
								</ErrorBoundary>
							</MatomoEnabledContext.Provider>
						</HeadingsProvider>
					</ComponentsContext.Provider>
				</FutureFlagsContext.Provider>
			</AppChannelProvider>
		</ReduxProvider>
	);

	return runtimeScope ? (
		<MapsightRuntimeProvider scope={runtimeScope}>
			{tree}
		</MapsightRuntimeProvider>
	) : (
		tree
	);
}

export default AppContext;
