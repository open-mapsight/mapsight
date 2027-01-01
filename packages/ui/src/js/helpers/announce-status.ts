import {createLazyModule} from "./lazy-module";

const liveAnnouncer = createLazyModule(
	"announcements for screen readers",
	() => import("@react-aria/live-announcer"),
);

export function announceStatus(message: string): void {
	void liveAnnouncer
		.load()
		.then((loaded) => loaded?.announce(message, "polite"));
}
