import type {ElementType, MouseEvent} from "react";
import {memo, useId} from "react";
import type {Props as ReactModalProps} from "react-modal";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";

import {Heading, useHeadingElement} from "../../headings";
import getFeatureProperty from "../../helpers/get-feature-property";
import type {MapsightUiFeature} from "../../types";
import ReactModal from "../lazy-react-modal";

const selectInputContent = (e: MouseEvent<HTMLInputElement>) =>
	e.currentTarget.setSelectionRange(0, e.currentTarget.value.length);

/* NOTE: we use a wrapping label around the input element which is fine a11y as well. */
function ShareFeatureLinkModal({
	isOpen,
	onRequestClose,
	feature,
	headlineAs,
}: {
	isOpen: boolean;
	onRequestClose?: ReactModalProps["onRequestClose"];
	feature: MapsightUiFeature;
	headlineAs?: ElementType;
}) {
	const translate = useTranslate();
	const Headline = useHeadingElement("dialogTitle", "h3", headlineAs, {
		level: 2,
	});
	const headingId = useId();
	const title = translate("ui.feature-details.share-link.head");
	return (
		<ReactModal
			isOpen={isOpen}
			contentLabel={title}
			aria={{labelledby: headingId}}
			onRequestClose={onRequestClose}
			className="ms3-modal"
			overlayClassName="ms3-app-overlay"
			shouldCloseOnOverlayClick={true}
			preventScroll={true}
		>
			<div className="ms3-modal__inner">
				<div className="ms3-share-link">
					<Heading
						as={Headline}
						id={headingId}
						className="ms3-share-link__head"
					>
						{title}
					</Heading>

					<label className="ms3-share-link__label">
						{translate("ui.feature-details.share-link.place")}
						<br />

						<input
							className="ms3-share-link__input"
							value={
								getFeatureProperty(feature, "permanentLink") as
									string | undefined
							}
							onClick={selectInputContent}
							readOnly={true}
						/>
					</label>
				</div>

				<button
					className="ms3-dialog-close-button"
					type="button"
					onClick={onRequestClose}
				>
					<span className="ms3-visuallyhidden">
						{translate("ui.feature-details.share-link.close")}
					</span>
				</button>
			</div>
		</ReactModal>
	);
}

export default memo(ShareFeatureLinkModal);
