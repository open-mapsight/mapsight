import {useEffect, useRef} from "react";

import {
	useDocumentLanguage,
	useTranslate,
} from "@mapsight/ui-headless/runtime/react";

import {announceStatus} from "../../helpers/announce-status";
import {makeReplaceableComponent} from "../../helpers/components";
import useDataAge from "../../hooks/useDataAge";

/** Time of day, with the date only if the visitor could mistake it for today. */
function formatTime(time: number, isToday: boolean, language: string) {
	const options: Intl.DateTimeFormatOptions = {
		...(isToday ? {} : {dateStyle: "medium"}),
		timeStyle: "short",
	};
	try {
		// Pages also use `de_DE`, which is no valid language tag.
		return new Intl.DateTimeFormat(
			language.replaceAll("_", "-"),
			options,
		).format(time);
	} catch {
		return new Intl.DateTimeFormat(undefined, options).format(time);
	}
}

/**
 * When the data on the map was loaded, and a note when it may be out of date.
 * Shown while a visible layer uses a feature source with `staleAfter`.
 */
function MapOverlayDataAge() {
	const translate = useTranslate();
	const language = useDocumentLanguage();
	const age = useDataAge();
	const {loadedAt, isStale = false} = age ?? {};

	const time = age ? formatTime(age.loadedAt, age.isToday, language) : "";
	const loadedText = translate("ui.map-overlay.data-age.loaded");
	const staleText = translate("ui.map-overlay.data-age.stale");

	// The line itself is no live region: with every refresh, screen readers
	// would read a new time.
	const announcement = [
		...(isStale ? [staleText] : []),
		loadedText.replace("{time}", time),
	].join(". ");
	const wasStale = useRef(false);
	useEffect(() => {
		// Without a source on the map there is nothing to say about its data.
		if (loadedAt !== undefined && isStale !== wasStale.current) {
			announceStatus(announcement);
		}
		wasStale.current = isStale;
		// eslint-disable-next-line react-hooks/exhaustive-deps -- a new time alone is no news
	}, [isStale]);

	if (loadedAt === undefined) {
		return null;
	}

	const [beforeTime, afterTime] = loadedText.split("{time}");
	return (
		<p className={`ms3-data-age${isStale ? " ms3-data-age--stale" : ""}`}>
			{isStale && (
				<strong className="ms3-data-age__warning">{staleText}</strong>
			)}{" "}
			<span className="ms3-data-age__loaded">
				{beforeTime}
				<time dateTime={new Date(loadedAt).toISOString()}>{time}</time>
				{afterTime}
			</span>
		</p>
	);
}

export default makeReplaceableComponent("MapOverlayDataAge", MapOverlayDataAge);
export {MapOverlayDataAge as NonReplaceableMapOverlayDataAge};

declare module "../../helpers/components" {
	interface ComponentProps {
		MapOverlayDataAge: Record<string, never>;
	}
}
