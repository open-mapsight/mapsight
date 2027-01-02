import {
	type ElementType,
	type HTMLAttributes,
	type Ref,
	useCallback,
	useId,
	useRef,
} from "react";
import {mergeRefs, useFocusManager} from "react-aria";
import {useDispatch, useSelector} from "react-redux";

import {removeFrom} from "@mapsight/core/lib/base/actions";

import {FEATURE_SELECTIONS} from "../../config/constants/controllers";
import {FEATURE_SELECTION_SELECT} from "../../config/feature/selections";
import {
	HeadingContent,
	useAutomaticHeadings,
	useHeadingElement,
} from "../../headings";
import {shouldDismissOnEscape} from "../../hooks/useOverlayDismiss";
import {featureSelectionInfoUiOptionsSelector} from "../../store/selectors";
import type {MapsightUiFeature} from "../../types";
import ErrorBoundary from "../error-boundary";
import FeatureDetailsContent from "../feature-details-content";
import CloseButton from "./close-button";
import DetailsFocusScope from "./focus-scope";
import Header from "./header";
import WithStickyHeader from "./with-sticky-header";
import WithoutStickyHeader from "./without-sticky-header";
import Wrapper from "./wrapper";

export default function FeatureSelectionInfo({
	feature,
	enableKeyboardControl,
	trapFocus: trapFocusProp,
	isOpen = true,
	headlineAs,
	landmark = true,
	restoreFocus = true,
}: {
	feature: MapsightUiFeature | null;
	enableKeyboardControl: boolean;
	/** Opt in to trapping Tab focus in this non-modal region. Defaults to false. */
	trapFocus?: boolean;
	/** False renders only the inert collapse-animation snapshot, outside the live focus scope. */
	isOpen?: boolean;
	headlineAs?: ElementType;
	/** Disable inside an already named region (e.g. BottomSheet); keeps the details heading. */
	landmark?: boolean;
	/** Disable when an outer FocusScope (e.g. FeatureSelectionSheet) owns focus return. */
	restoreFocus?: boolean;
}) {
	const Headline = useHeadingElement("featureDetailsTitle", "h3", headlineAs);
	const automatic = useAutomaticHeadings();
	const dispatch = useDispatch();
	const options = useSelector(featureSelectionInfoUiOptionsSelector);
	const hasStickyHeader = options.stickyHeader;
	const trapFocus = trapFocusProp ?? options.trapFocus ?? false;
	const focusOnlyIfLost = options.autoFocus === false;
	const headingId = useId();
	const parentFocusManager = useFocusManager();
	const fallbackFocus = useCallback(() => {
		parentFocusManager?.focusFirst();
	}, [parentFocusManager]);
	const wrapperRef = useRef<HTMLDivElement>(null);

	const removeSelection = useCallback(() => {
		dispatch(
			removeFrom(
				[FEATURE_SELECTIONS, FEATURE_SELECTION_SELECT, "features"],
				feature?.id,
			),
		);
	}, [dispatch, feature?.id]);

	const renderWrapper = useCallback(
		(
			attrs: HTMLAttributes<HTMLDivElement> & {ref?: Ref<HTMLDivElement>},
		) => (
			<Wrapper
				enableKeyboardControl={isOpen && enableKeyboardControl}
				focusOnlyIfLost={focusOnlyIfLost}
				onKeyDown={(event) => {
					if (
						isOpen &&
						enableKeyboardControl &&
						shouldDismissOnEscape(
							event.nativeEvent,
							wrapperRef.current,
						)
					) {
						event.preventDefault();
						removeSelection();
					}
				}}
				fallbackFocus={
					isOpen && restoreFocus ? fallbackFocus : undefined
				}
				inert={!isOpen}
				aria-hidden={!isOpen || undefined}
				role={landmark ? "region" : undefined}
				aria-labelledby={landmark ? headingId : undefined}
				{...attrs}
				ref={mergeRefs(attrs.ref, wrapperRef)}
			/>
		),
		[
			enableKeyboardControl,
			focusOnlyIfLost,
			headingId,
			landmark,
			removeSelection,
			restoreFocus,
			isOpen,
			fallbackFocus,
		],
	);

	if (!feature) {
		return null;
	}

	const T = hasStickyHeader ? WithStickyHeader : WithoutStickyHeader;
	const content = (
		<T
			feature={feature}
			close={<CloseButton onClose={removeSelection} />}
			header={
				<Header
					feature={feature}
					id={headingId}
					{...(automatic || headlineAs !== undefined
						? {headlineAs: Headline}
						: {})}
				/>
			}
			content={
				<HeadingContent headingAs={Headline}>
					<div className="ms3-feature-selection-info__content">
						<FeatureDetailsContent feature={feature} />
					</div>
				</HeadingContent>
			}
			renderWrapper={renderWrapper}
		/>
	);
	return (
		<ErrorBoundary resetKeys={[feature.id]} variant="region">
			{isOpen ? (
				<DetailsFocusScope
					key={feature.id}
					scopeRef={wrapperRef}
					// Without autoFocus, the visitor did not come from the
					// opener, so Tab should not go on there either.
					restoreFocus={restoreFocus && !focusOnlyIfLost}
					// A trap would also catch the focus outside the details.
					contain={
						enableKeyboardControl && trapFocus && !focusOnlyIfLost
					}
				>
					{content}
				</DetailsFocusScope>
			) : (
				content
			)}
		</ErrorBoundary>
	);
}
