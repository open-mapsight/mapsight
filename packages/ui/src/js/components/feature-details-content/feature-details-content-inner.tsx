import type {PropsWithChildren, ReactNode} from "react";
import {memo, useCallback, useContext, useEffect, useRef} from "react";

import {asSafeHttpHref} from "@mapsight/ui-headless/helpers/safe-url";
import {useTranslate} from "@mapsight/ui-headless/runtime/react";

import {ComponentsContext} from "../../helpers/components";
import getFeatureProperty from "../../helpers/get-feature-property";
import type {MapsightUiFeature} from "../../types";
import AsyncStatusIndicator from "../async-status/AsyncStatusIndicator";

export type Props = PropsWithChildren<{
	feature: MapsightUiFeature;
	url?: string;
	hasError: boolean;
	html?: string | null;
	handleContentChange?: (element: HTMLElement | null) => void;
	/** Pass `null` to hide actions on this surface. Omit to use `FeaturePlaceActions`. */
	actions?: ReactNode;
}>;

function FeatureDetailsContentInner({
	feature,
	url,
	hasError,
	html,
	handleContentChange,
	actions,
}: Props) {
	const translate = useTranslate();
	const comps = useContext(ComponentsContext);

	// NOTE(PG): using useCallback in addition to useRef alone so we actually get called when node changes
	const containerRef = useRef<HTMLElement | null>(null);
	const containerRefSetter = useCallback(
		(element: HTMLElement | null) => {
			containerRef.current = element;
			if (element && handleContentChange) {
				handleContentChange(element);
			}
		},
		[handleContentChange],
	);

	const desc = getFeatureProperty(feature, "description");

	// A refreshing feature source replaces the selected feature object even
	// when the description HTML is unchanged. Plugins that mount into that
	// HTML (createRoot into dangerouslySetInnerHTML) must be notified so they
	// can remount after React resets the injected markup.
	useEffect(() => {
		handleContentChange?.(containerRef.current);
	}, [handleContentChange, html, hasError, desc, feature]);

	const safeUrl = asSafeHttpHref(url);
	let content: ReactNode = null;
	if (safeUrl) {
		if (html) {
			// success
			content = (
				<div
					className="ms3-feature-details-content ms3-feature-details-content--html"
					dangerouslySetInnerHTML={{__html: html}}
					ref={containerRefSetter}
				/>
			);
		} else if (hasError) {
			// error
			content = (
				<div
					className="ms3-feature-details-content ms3-feature-details-content--error"
					ref={containerRefSetter}
				>
					{translate("ui.feature-details.content-inner.error")}
					<br />

					<a href={safeUrl}>
						{translate("ui.feature-details.content-inner.gotoPage")}
					</a>
				</div>
			);
		} else {
			content = (
				<div
					className="ms3-feature-details-content ms3-feature-details-content--loading"
					ref={containerRefSetter}
				>
					<AsyncStatusIndicator
						message={translate(
							"ui.feature-details.content-inner.loading",
						)}
						phase="loading"
						variant="inline"
					/>
				</div>
			);
		}
	} else {
		if (desc) {
			content = (
				<div
					className="ms3-feature-details-content ms3-feature-details-content--description"
					dangerouslySetInnerHTML={{__html: desc}}
					ref={containerRefSetter}
				/>
			);
		}
	}

	if (comps.FeatureDetailsContent) {
		content = (
			<comps.FeatureDetailsContent
				feature={feature}
				url={url}
				hasError={hasError}
				html={html}
			>
				{content}
			</comps.FeatureDetailsContent>
		);
	}

	const Actions = comps.FeaturePlaceActions;
	const actionsNode =
		actions !== undefined ? (
			actions
		) : Actions ? (
			<Actions feature={feature} />
		) : null;

	if (!actionsNode && !content) {
		return null;
	}

	return (
		<>
			{actionsNode}
			{content}
		</>
	);
}

export default memo(FeatureDetailsContentInner);

declare module "../../helpers/components" {
	interface ComponentProps {
		FeatureDetailsContent: Props;
	}
}
