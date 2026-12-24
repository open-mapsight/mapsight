import {Fragment, useState} from "react";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";

import useShareLink from "../place-actions/use-share-link";

export type ShareViewButtonProps = {
	/** Replaces the look of a button on the map. */
	className?: string;
	/** The address to share. Defaults to the address of the page. */
	getUrl?: () => string;
};

/**
 * Shares the address of the page. It only holds the current view and filters if
 * the view permalink plugin writes them there.
 */
export default function ShareViewButton({
	className,
	getUrl = () => window.location.href,
}: ShareViewButtonProps) {
	const translate = useTranslate();
	const label = translate("ui.share-view.title");
	const [href, setHref] = useState("");
	const {share, dialog} = useShareLink(href, "ms3-share-view-dialog");

	return (
		<Fragment>
			<button
				type="button"
				className={
					className ??
					"ms3-map-overlay__button ms3-map-overlay__button--with-icon ms3-map-overlay__button--share-view"
				}
				onClick={() => {
					const url = getUrl();
					setHref(url);
					void share({title: document.title, href: url});
				}}
			>
				{className === undefined ? (
					// Can be hidden by a style option, which leaves the icon.
					<span className="ms3-map-overlay__button__label">
						{label}
					</span>
				) : (
					label
				)}
			</button>
			{dialog}
		</Fragment>
	);
}
