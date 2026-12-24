import type RenderFeature from "ol/render/Feature";
import OlVectorTileSource, {type Options} from "ol/source/VectorTile";

import {
	getRetryDelay,
	isDeviceOffline,
} from "@/lib/feature-sources/retry-delay";

/**
 * @classdesc
 * Vector tile source that can fetch its tiles again in an interval (`timer`
 * milliseconds, with `doRefresh`).
 *
 * The interval starts when the map asks for tiles. A map that does not draw the
 * source, because the page or the layer is hidden or the map is gone, asks for
 * nothing. So at most one refresh is left, which waits until it is drawn again.
 */
export default class VectorTileSource extends OlVectorTileSource {
	private _timer = 0;
	private _doRefresh = false;
	/** When the map asked for the first tile since the last refresh. */
	private _requestedAt: number | null = null;
	private _hasLoadedTile = false;
	/** When to refresh after no tile could be loaded since the last refresh. */
	private _retryAt: number | null = null;
	/** Refreshes in a row after which no tile could be loaded. */
	private _failures = 0;
	private _refreshTimeout?: ReturnType<typeof setTimeout>;

	constructor(options: Options<RenderFeature>) {
		super(options);
		this.on("tileloadend", () => this._handleTileLoaded());
		this.on("tileloaderror", () => this._handleTileFailed());
	}

	override getTile(
		...args: Parameters<typeof OlVectorTileSource.prototype.getTile>
	) {
		if (this._requestedAt === null) {
			this._requestedAt = Date.now();
			this._updateRefreshing();
		}

		return super.getTile.apply(this, args);
	}

	setTimer(timer: number) {
		this._timer = timer;
		this._updateRefreshing();
	}

	setDoRefresh(doRefresh: boolean) {
		this._doRefresh = doRefresh;
		this._updateRefreshing();
	}

	override refresh() {
		this._requestedAt = null;
		this._retryAt = null;
		this._hasLoadedTile = false;
		this._updateRefreshing();
		this.clear();
		this.changed();
	}

	/** Starts the timer of the next refresh again, or stops it. */
	_updateRefreshing() {
		clearTimeout(this._refreshTimeout);
		if (
			typeof window !== "undefined" &&
			this._doRefresh &&
			this._timer > 0 &&
			this._requestedAt !== null
		) {
			const dueAt = this._retryAt ?? this._requestedAt + this._timer;
			this._refreshTimeout = setTimeout(
				() => this._handleDue(),
				Math.max(0, dueAt - Date.now()),
			);
		}
	}

	private _handleDue() {
		if (isDeviceOffline()) {
			// A refresh would only remove the tiles that are still shown.
			this._retryAt = Date.now() + this._timer;
			this._updateRefreshing();
			return;
		}
		this.refresh();
	}

	private _handleTileLoaded() {
		this._hasLoadedTile = true;
		this._failures = 0;
		if (this._retryAt !== null) {
			this._retryAt = null;
			this._updateRefreshing();
		}
	}

	/** Single missing tiles are normal. It counts if there are only failures. */
	private _handleTileFailed() {
		if (
			this._hasLoadedTile ||
			this._retryAt !== null ||
			isDeviceOffline()
		) {
			return;
		}
		this._failures++;
		this._retryAt = Date.now() + getRetryDelay(this._timer, this._failures);
		this._updateRefreshing();
	}
}
