import {
	type CompassPoint,
	type NavigationOrigin,
	type ScreenDirection,
	type StackInfo,
	bearingOfScreenVector,
	compassPoint,
	isNorthUp,
	screenVector,
} from "@mapsight/core/lib/spatial-navigation/engine";

import {getDocumentLanguage, translate} from "../../helpers/i18n";

/**
 * Stable sentence templates for the polite live region. Each sentence names
 * the stop first, then the relation to where the move started, then the
 * count, so a user can stop listening once they have what they need.
 */

function fill(template: string, values: Record<string, string | number>) {
	return template.replace(/\{(\w+)\}/g, (match, key: string) =>
		key in values ? String(values[key]) : match,
	);
}

function t(key: string, values: Record<string, string | number> = {}) {
	return fill(translate(key), values);
}

/** Distance rounded for speech: 10 m steps below 1 km, then 0.1 km steps. */
export function formatDistance(
	meters: number,
	language: string = getDocumentLanguage(),
): string {
	if (!Number.isFinite(meters)) {
		return "";
	}
	if (meters < 995) {
		return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
	}
	const kilometers = new Intl.NumberFormat(language, {
		maximumFractionDigits: 1,
	}).format(Math.round(meters / 100) / 10);
	return `${kilometers} km`;
}

export function compassName(compass: CompassPoint): string {
	return translate(`ui.spatial-navigation.compass.${compass}`);
}

export function screenName(direction: ScreenDirection): string {
	return translate(`ui.spatial-navigation.screen.${direction}`);
}

/** Compass point that a screen direction currently points to. */
export function compassOfScreenDirection(
	direction: ScreenDirection,
	rotation: number,
): CompassPoint {
	return compassPoint(
		bearingOfScreenVector(screenVector(direction), rotation),
	);
}

export function countText(count: number): string {
	return count === 1
		? t("ui.spatial-navigation.count.one")
		: t("ui.spatial-navigation.count.other", {count});
}

export function stackText(stack: StackInfo): string {
	return t("ui.spatial-navigation.stack", {
		index: stack.index + 1,
		size: stack.size,
	});
}

export function originText(
	origin: NavigationOrigin,
	nameOf: (id: string) => string,
): string {
	switch (origin.kind) {
		case "stop":
			return nameOf(origin.id);
		case "last-position":
			return origin.id
				? t("ui.spatial-navigation.origin.last-position", {
						name: nameOf(origin.id),
					})
				: t("ui.spatial-navigation.origin.view-center");
		default:
			return t("ui.spatial-navigation.origin.view-center");
	}
}

/**
 * Label of a direction button. North-up maps name the compass direction;
 * rotated maps name the screen direction and where it points.
 */
export function directionLabel(
	direction: ScreenDirection,
	rotation: number,
	frame: "screen" | "map" = "screen",
): string {
	if (frame === "map") {
		return t("ui.spatial-navigation.move", {
			direction: compassName(compassOfScreenDirection(direction, 0)),
		});
	}
	if (isNorthUp(rotation)) {
		return t("ui.spatial-navigation.move", {
			direction: compassName(compassOfScreenDirection(direction, 0)),
		});
	}
	return t("ui.spatial-navigation.move.rotated", {
		screen: screenName(direction),
		compass: compassName(compassOfScreenDirection(direction, rotation)),
	});
}

/** Direction phrase for sentences: the compass point, plus the screen side when rotated. */
function directionPhrase(
	compass: CompassPoint,
	screen: ScreenDirection | undefined,
	rotation: number,
) {
	const name = compassName(compass);
	return screen && !isNorthUp(rotation)
		? t("ui.spatial-navigation.direction.on-screen", {
				compass: name,
				screen: screenName(screen),
			})
		: name;
}

export type MoveAnnouncementInput = {
	name: string;
	origin: string;
	compass: CompassPoint;
	/** Meters between origin and target; omitted when unknown. */
	distance?: number;
	/** Screen direction the user asked for (screen frame only). */
	screen?: ScreenDirection;
	rotation: number;
	visibleCount: number;
	stack?: StackInfo;
};

export function moveAnnouncement({
	name,
	origin,
	compass,
	distance,
	screen,
	rotation,
	visibleCount,
	stack,
}: MoveAnnouncementInput): string {
	const sentence = t("ui.spatial-navigation.announce.moved", {
		name,
		distance: distance === undefined ? "" : `${formatDistance(distance)} `,
		direction: directionPhrase(compass, screen, rotation),
		origin,
	}).replace(/\s{2,}/g, " ");
	return joinSentences(
		sentence,
		countText(visibleCount),
		stack && stack.size > 1 ? stackHint(stack) : "",
	);
}

function stackHint(stack: StackInfo) {
	return t("ui.spatial-navigation.announce.stack-hint", {
		stack: stackText(stack),
	});
}

export function nearestAnnouncement(
	input: Omit<MoveAnnouncementInput, "compass" | "screen"> & {
		compass: CompassPoint | null;
	},
): string {
	const sentence = input.compass
		? t("ui.spatial-navigation.announce.nearest", {
				name: input.name,
				distance:
					input.distance === undefined
						? ""
						: `${formatDistance(input.distance)} `,
				direction: compassName(input.compass),
				origin: input.origin,
			}).replace(/\s{2,}/g, " ")
		: t("ui.spatial-navigation.announce.nearest-here", {
				name: input.name,
				origin: input.origin,
			});
	return joinSentences(
		sentence,
		countText(input.visibleCount),
		input.stack && input.stack.size > 1 ? stackHint(input.stack) : "",
	);
}

export function emptyAnnouncement({
	origin,
	compass,
	screen,
	rotation,
}: {
	origin: string;
	compass: CompassPoint;
	screen?: ScreenDirection;
	rotation: number;
}): string {
	return t("ui.spatial-navigation.announce.empty", {
		direction: directionPhrase(compass, screen, rotation),
		origin,
	});
}

export function cycledAnnouncement(name: string, stack: StackInfo): string {
	return joinSentences(
		t("ui.spatial-navigation.announce.cycled", {name}),
		stackText(stack),
	);
}

export function singleAnnouncement(name: string): string {
	return t("ui.spatial-navigation.announce.single", {name});
}

export function noneVisibleAnnouncement(): string {
	return t("ui.spatial-navigation.announce.none-visible");
}

export function hiddenAnnouncement(name: string): string {
	return t("ui.spatial-navigation.announce.hidden", {name});
}

export function notReadyAnnouncement(): string {
	return t("ui.spatial-navigation.announce.not-ready");
}

function joinSentences(...parts: string[]) {
	return parts
		.map((part) => part.trim())
		.filter(Boolean)
		.map((part) => (/[.!?]$/.test(part) ? part : `${part}.`))
		.join(" ");
}
