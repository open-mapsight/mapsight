import type Tile from "ol/Tile";
import type RenderFeature from "ol/render/Feature";
import OlVectorTileSource, {type Options} from "ol/source/VectorTile";

import {
	getRetryDelay,
	isDeviceOffline,
} from "@/lib/feature-sources/retry-delay";

export type VectorTileSourceOptions = Options<RenderFeature> & {
	/** Interval in milliseconds. */
	timer?: number;
	doRefresh?: boolean;
};

/**
 * @classdesc
 * Vector tile source that can fetch its tiles again in an interval (`timer`
 * milliseconds, with `doRefresh`).
 *
 * The interval starts when the map asks for tiles. A map that does not draw the
 * source, because the page or the layer is hidden or the map is gone, asks for
 * nothing. So at most one refresh is left, which waits until it is drawn again.
 * A source without a layer has no timer.
 */
export default class VectorTileSource extends OlVectorTileSource {
	private _timer: number;
	private _doRefresh: boolean;
	/** When the map asked for the first tile since the last refresh. */
	private _requestedAt: number | null = null;
	/** Tiles requested since the last refresh. Older ones can still arrive. */
	private _tiles = new WeakSet<Tile>();
	private _hasLoadedTile = false;
	/** The wait after no tile could be loaded since the last refresh. */
	private _retry: {since: number; waitMs: number} | null = null;
	/** Refreshes in a row after which no tile could be loaded. */
	private _failures = 0;
	private _refreshTimeout?: ReturnType<typeof setTimeout>;

	constructor({
		timer = 0,
		doRefresh = false,
		...options
	}: VectorTileSourceOptions) {
		super(options);
		this._timer = timer;
		this._doRefresh = doRefresh;
		// OpenLayers takes revision 0 for a source that was never drawn, and would
		// keep the tiles at the first refresh. Only `url` and `urls` raise it.
		this.changed();
		this.on("tileloadstart", ({tile}) => this._tiles.add(tile));
		this.on("tileloadend", ({tile}) => this._handleTileLoaded(tile));
		this.on("tileloaderror", ({tile}) => this._handleTileFailed(tile));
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
		this._startRound();
		this.clear();
		this.changed();
	}

	override setUrls(
		...args: Parameters<typeof OlVectorTileSource.prototype.setUrls>
	) {
		this._startRoundAtNewAddress();
		super.setUrls(...args);
	}

	override setTileUrlFunction(
		...args: Parameters<
			typeof OlVectorTileSource.prototype.setTileUrlFunction
		>
	) {
		this._startRoundAtNewAddress();
		super.setTileUrlFunction(...args);
	}

	// Each layer that uses the source listens to its changes, also if several
	// layers share it. Without a layer, nobody sees the tiles.
	override addEventListener(
		...args: Parameters<
			typeof OlVectorTileSource.prototype.addEventListener
		>
	) {
		super.addEventListener(...args);
		this._updateRefreshing();
	}

	override removeEventListener(
		...args: Parameters<
			typeof OlVectorTileSource.prototype.removeEventListener
		>
	) {
		super.removeEventListener(...args);
		this._updateRefreshing();
	}

	override disposeInternal() {
		super.disposeInternal();
		this._updateRefreshing();
	}

	/** The interval starts when the map asks for the first tile of the round. */
	private _startRound() {
		this._requestedAt = null;
		this._retry = null;
		this._hasLoadedTile = false;
		this._tiles = new WeakSet();
		this._updateRefreshing();
	}

	/** What the old address answered says nothing about the new one. */
	private _startRoundAtNewAddress() {
		this._failures = 0;
		this._startRound();
	}

	/** Starts the timer of the next refresh again, or stops it. */
	_updateRefreshing() {
		clearTimeout(this._refreshTimeout);
		if (
			typeof window !== "undefined" &&
			this._doRefresh &&
			this._timer > 0 &&
			this._requestedAt !== null &&
			this.hasListener("change")
		) {
			const {since, waitMs} = this._retry ?? {
				since: this._requestedAt,
				waitMs: this._timer,
			};
			// A clock that was set back must not make the wait longer than planned.
			const passedMs = Math.max(0, Date.now() - since);
			this._refreshTimeout = setTimeout(
				() => this._handleDue(),
				Math.max(0, waitMs - passedMs),
			);
		}
	}

	private _handleDue() {
		if (isDeviceOffline()) {
			// A refresh would only remove the tiles that are still shown.
			this._retry = {since: Date.now(), waitMs: this._timer};
			this._updateRefreshing();
			return;
		}
		this.refresh();
	}

	private _handleTileLoaded(tile: Tile) {
		if (!this._tiles.has(tile)) {
			return;
		}
		this._hasLoadedTile = true;
		this._failures = 0;
		if (this._retry) {
			this._retry = null;
			this._updateRefreshing();
		}
	}

	/** Single missing tiles are normal. It counts if there are only failures. */
	private _handleTileFailed(tile: Tile) {
		if (
			!this._tiles.has(tile) ||
			this._hasLoadedTile ||
			this._retry ||
			isDeviceOffline()
		) {
			return;
		}
		this._failures++;
		this._retry = {
			since: Date.now(),
			waitMs: getRetryDelay(this._timer, this._failures),
		};
		this._updateRefreshing();
	}
}
