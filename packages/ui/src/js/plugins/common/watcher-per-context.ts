import createActionWatcher from "../../helpers/create-action-watcher";
import type {MapsightUiContext} from "../../types";

/**
 * Returns the action watcher of an instance. Hosts may create several instances
 * with the same plugin objects, whose renders must not wait for each other.
 */
export function createWatcherPerContext() {
	const watchers = new WeakMap<
		MapsightUiContext,
		ReturnType<typeof createActionWatcher>
	>();
	return (context: MapsightUiContext) => {
		let watcher = watchers.get(context);
		if (!watcher) {
			watcher = createActionWatcher();
			watchers.set(context, watcher);
		}
		return watcher;
	};
}
