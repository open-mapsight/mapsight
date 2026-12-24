import {Fragment} from "react";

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
	className = "ms3-map-overlay__button ms3-map-overlay__button--with-icon ms3-map-overlay__button--share-view",
	getUrl = () => window.location.href,
}: ShareViewButtonProps) {
	const translate = useTranslate();
	const {share, dialog} = useShareLink("ms3-share-view-dialog");

	return (
		<Fragment>
			<button
				type="button"
				className={className}
				onClick={() => {
					void share({title: document.title, href: getUrl()});
				}}
			>
				<span className="ms3-map-overlay__button__label">
					{translate("ui.share-view.title")}
				</span>
			</button>
			{dialog}
		</Fragment>
	);
}
