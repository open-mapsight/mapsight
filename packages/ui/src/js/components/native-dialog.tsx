import {
	type CSSProperties,
	type ElementType,
	type ReactElement,
	type ReactNode,
	useCallback,
	useId,
} from "react";
import {createPortal} from "react-dom";

import {
	Heading,
	HeadingContent,
	HeadingLevel,
	useHeadingElement,
} from "../headings";
import useHydrated from "../hooks/useHydrated";
import useNativeDialog from "../hooks/useNativeDialog";
import usePageScrollRestore from "../hooks/usePageScrollRestore";
import useVisualViewportFit from "../hooks/useVisualViewportFit";
import CloseOverlayButton from "./close-overlay-button";

type NativeDialogBaseProps = {
	isOpen: boolean;
	onClose: () => void;
	closeLabel?: string;
	/** When true (default), backdrop click dismisses. Escape always dismisses via `onClose`. */
	dismissOnBackdrop?: boolean;
	/**
	 * Portal target. `true` / omitted with `portal` default false renders in place.
	 * Pass `true` to use `document.body`, or an element.
	 */
	portal?: boolean | HTMLElement;
	className?: string;
	style?: CSSProperties;
	/** Extra class on the inner sheet wrapper (scrollable panel inside the dialog). */
	sheetClassName?: string;
	/**
	 * Cover the whole screen, edge to edge, instead of the browser's centred
	 * box. The panel keeps to the visible area (see `useVisualViewportFit`),
	 * so the on-screen keyboard and the browser's toolbars never cover it, and
	 * the page behind it does not scroll. Dismissing the dialog (close button,
	 * Escape, backdrop) returns the page to where it was scrolled when the
	 * dialog opened. When the host closes it through `isOpen`, for example
	 * after a selection, the page stays where it is.
	 */
	fullScreen?: boolean;
	children?: ReactNode;
	/** Optional header actions (rendered before the close button). */
	headerActions?: ReactNode;
	/** Hide the default close button (host provides its own). */
	hideCloseButton?: boolean;
	headlineAs?: ElementType;
};

type NativeDialogNameProps =
	| {
			/** Visible dialog title (also used for `aria-labelledby` when `labelledBy` is omitted). */
			title: ReactNode;
			/** Explicit `aria-labelledby` id. Defaults to a generated id on the title heading. */
			labelledBy?: string;
			/** Accessible name when there is no visible title (`aria-label`). */
			"aria-label"?: string;
	  }
	| {
			title?: ReactNode;
			labelledBy: string;
			"aria-label"?: string;
	  }
	| {
			title?: ReactNode;
			labelledBy?: string;
			"aria-label": string;
	  };

function classNames(...names: (string | false | undefined)[]): string {
	return names.filter(Boolean).join(" ");
}

/** At least one of `title`, `labelledBy`, or `aria-label` is required. */
export type NativeDialogProps = NativeDialogBaseProps & NativeDialogNameProps;

/**
 * Controlled native modal dialog (`<dialog showModal>`).
 *
 * Shell only — hosts supply an accessible name (`title`, `labelledBy`, or
 * `aria-label`), body, and styling. Prefer this for modal drawers/sheets
 * over react-modal when a bottom-sheet layout is needed. `fullScreen` brings
 * its own layout (`blocks/native-dialog`), for example for search on phones.
 *
 * APG Dialog (Modal): https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/
 */
export default function NativeDialog({
	isOpen,
	onClose,
	title,
	labelledBy,
	"aria-label": ariaLabel,
	closeLabel,
	dismissOnBackdrop = true,
	portal = false,
	className,
	style,
	sheetClassName,
	fullScreen = false,
	children,
	headerActions,
	hideCloseButton = false,
	headlineAs,
}: NativeDialogProps): ReactElement | null {
	const Headline = useHeadingElement("dialogTitle", "h2", headlineAs, {
		level: 2,
	});
	const hydrated = useHydrated();
	const generatedTitleId = useId();
	const titleId =
		labelledBy ?? (title != null ? generatedTitleId : undefined);
	const open = isOpen && (portal === false || hydrated);
	const restorePageScroll = usePageScrollRestore(fullScreen && open);
	const dismiss = useCallback(() => {
		restorePageScroll();
		onClose();
	}, [restorePageScroll, onClose]);
	const {dialogRef, dialogProps} = useNativeDialog({
		isOpen: open,
		onClose: dismiss,
		dismissOnBackdrop,
	});
	useVisualViewportFit(dialogRef, fullScreen && open);

	// Keep the node mounted while closed so the ref syncs open/close reliably.
	const dialog = (
		<dialog
			ref={dialogRef}
			className={classNames(
				"ms3-native-dialog",
				fullScreen && "ms3-native-dialog--full-screen",
				className,
			)}
			style={style}
			aria-labelledby={titleId}
			aria-label={titleId ? undefined : ariaLabel}
			{...dialogProps}
		>
			<HeadingLevel level={2}>
				<div
					className={classNames(
						"ms3-native-dialog__panel",
						sheetClassName,
					)}
				>
					{title != null ||
					!hideCloseButton ||
					headerActions != null ? (
						<header className="ms3-native-dialog__header">
							{title != null ? (
								<Heading
									as={Headline}
									className="ms3-native-dialog__title"
									id={titleId}
								>
									{title}
								</Heading>
							) : null}
							{headerActions}
							{hideCloseButton ? null : (
								<CloseOverlayButton
									label={closeLabel}
									onClose={dismiss}
								/>
							)}
						</header>
					) : null}
					<div className="ms3-native-dialog__body">
						<HeadingContent
							headingAs={title != null ? Headline : undefined}
						>
							{children}
						</HeadingContent>
					</div>
				</div>
			</HeadingLevel>
		</dialog>
	);

	if (portal === false) {
		return dialog;
	}

	// React cannot server-render portals. Omit them on both initial renders.
	if (!hydrated) return null;

	const target = portal === true ? document.body : portal;
	return createPortal(dialog, target);
}
