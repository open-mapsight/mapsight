type PiwikWindow = Window & {_paq?: Array<unknown>};

/* NOTE: Piwik only works with globals … */
if (typeof window !== "undefined") {
	const piwikWindow: PiwikWindow = window;
	piwikWindow._paq = piwikWindow._paq || [];
}

function pushPiwikCommand(command: Array<unknown>) {
	if (typeof window === "undefined") {
		return;
	}
	const piwikWindow: PiwikWindow = window;
	(piwikWindow._paq ||= []).push(command);
}

export function trackEvent(
	category: string,
	action: string,
	name: string | false = false,
	value: string | false = false,
) {
	pushPiwikCommand(["trackEvent", category, action, name, value]);
}

export function trackSiteSearch(
	keyword: string,
	category: string | false = false,
	searchCount: string | false = false,
) {
	pushPiwikCommand(["trackSiteSearch", keyword, category, searchCount]);
}
