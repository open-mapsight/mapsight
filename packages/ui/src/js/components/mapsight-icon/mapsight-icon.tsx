import {memo, useState} from "react";

import {parseMapsightIcon, uiIconSrc} from "@mapsight/traffic-style/icon";
import {hasIcon, isComposableIcon} from "@mapsight/traffic-style/icon-meta";
import {getPictogram, hasPictogram} from "@mapsight/traffic-style/pictograms";
import {useSiteConfig} from "@mapsight/ui-headless/runtime/react";

import {isDevelopment} from "@mapsight/core/lib/helpers/isDevelopment";

export type MapsightIconProps = {
	id: string | undefined;
	className?: string;
	/** With one dimension omitted, composed icons preserve their aspect ratio. */
	width?: number;
	height?: number;
	/**
	 * Draw a plain pictogram id, for example `museum`, in the text colour
	 * instead of on a badge. Ids with colours and other icons stay the same.
	 */
	inheritColor?: boolean;
};

const reportedIcons = new Set<string>();

function warnAboutMissingIcon(id: string, src: string) {
	if (isDevelopment() && !reportedIcons.has(src)) {
		reportedIcons.add(src);
		console.warn(
			`[mapsight] The icon "${id}" could not be loaded from ${src}. Check the mapsightIconId of the feature and the imagesUrl of the site config.`,
		);
	}
}

function SpriteMapsightIcon({
	id,
	className,
	width,
	height,
}: {
	id: string;
	className?: string;
	width?: number;
	height?: number;
}) {
	const siteConfig = useSiteConfig();
	const [failedSrc, setFailedSrc] = useState<string>();
	const iconFileName = `${id}-plain.png`;
	const iconSrc1x = `${siteConfig.imagesUrl}mapsight-icons/${iconFileName}`;
	const iconSrcSet =
		`${siteConfig.imagesUrl}mapsight-icons/${iconFileName} 1x, ` +
		`${siteConfig.imagesUrl}mapsight-icons-2x/${iconFileName} 2x`;

	// Like on the map: composes the icon, or the default marker for unknown ids.
	const fallbackIcon =
		failedSrc === iconSrc1x ? uiIconSrc(id, "plain") : undefined;
	if (fallbackIcon) {
		return (
			<ComposedIcon
				icon={fallbackIcon}
				className={className}
				width={width}
				height={height}
			/>
		);
	}

	const handleError = () => {
		warnAboutMissingIcon(id, iconSrc1x);
		setFailedSrc(iconSrc1x);
	};

	return (
		<img
			// An image rendered on the server can fail before React listens.
			ref={(image) => {
				if (image?.complete && image.naturalWidth === 0) {
					handleError();
				}
			}}
			onError={handleError}
			className={className}
			src={iconSrc1x}
			srcSet={iconSrcSet}
			width={width ?? 40}
			height={height ?? 40}
			alt=""
		/>
	);
}

function ComposedIcon({
	icon,
	className,
	width,
	height,
}: {
	icon: NonNullable<ReturnType<typeof uiIconSrc>>;
	className?: string;
	width?: number;
	height?: number;
}) {
	const displayHeight =
		height ??
		(width === undefined ? 40 : (width * icon.height) / icon.width);
	const displayWidth = width ?? (displayHeight * icon.width) / icon.height;
	return (
		<img
			className={className}
			src={icon.src}
			width={displayWidth}
			height={displayHeight}
			style={{objectFit: "contain"}}
			alt=""
		/>
	);
}

function ComposableMapsightIcon({
	id,
	className,
	width,
	height,
}: {
	id: string;
	className?: string;
	width?: number;
	height?: number;
}) {
	const icon = uiIconSrc(id, "plain");
	if (!icon) {
		return (
			<SpriteMapsightIcon
				id={id}
				className={className}
				width={width}
				height={height}
			/>
		);
	}

	return (
		<ComposedIcon
			icon={icon}
			className={className}
			width={width}
			height={height}
		/>
	);
}

function MapsightIcon({
	id,
	className,
	width,
	height,
	inheritColor = false,
}: MapsightIconProps) {
	if (!id) {
		return null;
	}

	const pictogram =
		inheritColor && hasPictogram(id) ? getPictogram(id) : undefined;
	if (pictogram?.markup) {
		return (
			<svg
				className={className}
				viewBox={pictogram.viewBox}
				width={width ?? height ?? 40}
				height={height ?? width ?? 40}
				aria-hidden="true"
				focusable="false"
				// Registered by code, never taken from feature data.
				dangerouslySetInnerHTML={{__html: pictogram.markup}}
			/>
		);
	}

	if (
		id.includes("/") ||
		isComposableIcon(id) ||
		(!hasIcon(id) && hasPictogram(id)) ||
		parseMapsightIcon(id)?.label != null
	) {
		return (
			<ComposableMapsightIcon
				id={id}
				className={className}
				width={width}
				height={height}
			/>
		);
	}

	return (
		<SpriteMapsightIcon
			id={id}
			className={className}
			width={width}
			height={height}
		/>
	);
}

export default memo(MapsightIcon);
