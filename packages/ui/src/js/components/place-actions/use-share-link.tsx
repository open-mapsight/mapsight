import type {ReactElement} from "react";
import {useCallback, useState} from "react";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";

import {announceStatus} from "../../helpers/announce-status";
import Button from "../button";
import NativeDialog from "../native-dialog";

export type ShareLink = {title: string; href: string};

/**
 * Shares a link with the share menu of the device. Where there is none, the
 * returned dialog opens, with `href` and a button to copy it. The dialog follows
 * a change of `href`.
 */
export default function useShareLink(
	href: string,
	dialogClassName = "ms3-place-actions__share-dialog",
): {
	share: (link: ShareLink) => Promise<void>;
	dialog: ReactElement;
} {
	const translate = useTranslate();
	const [isOpen, setIsOpen] = useState(false);
	const [lastCopy, setLastCopy] = useState<{
		href: string;
		isDone: boolean;
	} | null>(null);
	const copy = lastCopy?.href === href ? lastCopy : null;

	const close = useCallback(() => {
		setIsOpen(false);
		setLastCopy(null);
	}, []);

	const copyLink = useCallback(async () => {
		try {
			await window.navigator.clipboard.writeText(href);
			setLastCopy({href, isDone: true});
			announceStatus(translate("ui.place-actions.share.copy-success"));
		} catch {
			setLastCopy({href, isDone: false});
			announceStatus(translate("ui.place-actions.copy-failed"));
		}
	}, [href, translate]);

	const share = useCallback(async (link: ShareLink) => {
		if (typeof window.navigator.share === "function") {
			try {
				await window.navigator.share({
					title: link.title,
					url: link.href,
				});
				return;
			} catch (error) {
				if (
					error instanceof DOMException &&
					error.name === "AbortError"
				) {
					return;
				}
			}
		}
		setIsOpen(true);
	}, []);

	return {
		share,
		dialog: (
			<NativeDialog
				isOpen={isOpen}
				onClose={close}
				className={dialogClassName}
				title={translate("ui.place-actions.share.dialog")}
				closeLabel={translate("ui.place-actions.share.close")}
			>
				<p className="ms3-place-actions__share-url">
					<a href={href}>{href}</a>
				</p>
				<Button
					className="ms3-place-actions__copy"
					onClick={() => {
						void copyLink();
					}}
				>
					{copy?.isDone
						? translate("ui.place-actions.share.copied")
						: translate("ui.place-actions.share.copy")}
				</Button>
				{copy?.isDone === false ? (
					<p className="ms3-place-actions__copy-failed">
						{translate("ui.place-actions.copy-failed")}
					</p>
				) : null}
			</NativeDialog>
		),
	};
}
