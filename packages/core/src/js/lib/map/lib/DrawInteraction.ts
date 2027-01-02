import type OlFeature from "ol/Feature";
import type OlMap from "ol/Map";
import * as events from "ol/events";
import type {EventsKey} from "ol/events";
import type Geometry from "ol/geom/Geometry";
import LineString from "ol/geom/LineString";
import type Point from "ol/geom/Point";
import Polygon from "ol/geom/Polygon";
import type {DrawEvent, Options} from "ol/interaction/Draw";
import OlDrawInteraction from "ol/interaction/Draw";
import * as sphere from "ol/sphere";
import type {StyleFunction} from "ol/style/Style";

import ensureFeatureId from "@mapsight/lib-ol/feature/ensureId";

import {formatArea} from "../../helpers/formatArea";
import {formatLength} from "../../helpers/formatLength";
import type {VectorFeatureSource} from "./VectorFeatureSource";

const defaultOptions = {
	type: "Point",
};

type OlDrawSketchInternals = {
	sketchPoint_: OlFeature<Point> | null;
	sketchLine_: OlFeature<LineString> | null;
};

export default class DrawInteraction extends OlDrawInteraction {
	private _source: VectorFeatureSource | null = null;
	private _replacePrevious = false;
	private _clearOnStart = false;
	private _measure = false;
	private _sketchFeature: OlFeature | null = null;
	private _measureChangeListener: EventsKey | null = null;
	private _boundMeasurementStart = () => this.handleMeasurementStart();
	private _boundMeasurementEnd = () => this.handleMeasurementEnd();

	constructor(options: Options) {
		super({...defaultOptions, ...options});

		this.on("drawstart", this.handleSketchStart.bind(this));
		this.on("drawend", this.handleSketchEnd.bind(this));
	}

	abort() {
		// only need to abort if active
		if (this.getActive()) {
			// abort by quickly de- and then reactivating ol interaction
			this.setActive(false);
			this.setActive(true);
		}
	}

	handleSketchStart(startEvent: DrawEvent) {
		// set sketch
		this._sketchFeature = startEvent.feature;

		if (this._clearOnStart) {
			this._source?.clear();
		}
	}

	handleSketchEnd({feature}: {feature: OlFeature}) {
		// unset sketch
		this._sketchFeature = null;

		// save feature?
		if (this._source) {
			feature.set("measurementType", undefined);
			ensureFeatureId(feature);

			if (this._replacePrevious) {
				this._source.clear();
			}
			this._source.addFeature(feature);
		}
	}

	initMeasurement() {
		this.stopMeasurementChangeListener();

		// setMap() may attach this interaction more than once, so make sure the
		// listeners are registered exactly once.
		this.removeEventListener("drawstart", this._boundMeasurementStart);
		this.removeEventListener("drawend", this._boundMeasurementEnd);
		this.addEventListener("drawstart", this._boundMeasurementStart);
		this.addEventListener("drawend", this._boundMeasurementEnd);
	}

	updateMeasurementFeatures(label = "") {
		const {sketchPoint_, sketchLine_} =
			this as unknown as OlDrawSketchInternals;

		if (this._sketchFeature) {
			this._sketchFeature.set("measurementType", "drawFeature");
			this._sketchFeature.set("measurementLabel", label);
		}

		if (sketchPoint_) {
			sketchPoint_.set("measurementType", "drawPoint");
			sketchPoint_.set("measurementLabel", label);
		}

		if (sketchLine_) {
			sketchLine_.set("measurementType", "drawLine");
			sketchLine_.set("measurementLabel", label);
		}
	}

	handleMeasurementStart() {
		this.stopMeasurementChangeListener();

		const sketchGeometry = this._sketchFeature?.getGeometry();
		if (sketchGeometry) {
			this._measureChangeListener = sketchGeometry.on(
				"change",
				this.handleMeasurementChange.bind(this),
			);
		}
		this.updateMeasurementFeatures();
	}

	handleMeasurementChange({target: geometry}: {target: Geometry}) {
		let output;
		if (geometry instanceof Polygon) {
			output = formatArea(sphere.getArea(geometry));
		} else if (geometry instanceof LineString) {
			output = formatLength(sphere.getLength(geometry));
		}

		this.updateMeasurementFeatures(output);
	}

	handleMeasurementEnd() {
		this.stopMeasurementChangeListener();
	}

	private stopMeasurementChangeListener() {
		if (this._measureChangeListener) {
			events.unlistenByKey(this._measureChangeListener);
			this._measureChangeListener = null;
		}
	}

	/** @override */
	override setMap(map: OlMap) {
		super.setMap(map);

		this.initMeasurement();
	}

	getSource() {
		return this._source;
	}

	setSource(source: VectorFeatureSource | null) {
		this._source = source;
	}

	setMeasure(measure: boolean) {
		this._measure = measure;
	}

	getMeasure() {
		return this._measure;
	}

	setReplacePrevious(replacePrevious: boolean) {
		this._replacePrevious = replacePrevious;
	}

	getReplacePrevious() {
		return this._replacePrevious;
	}

	setClearOnStart(clearOnStart: boolean) {
		this._clearOnStart = clearOnStart;
	}

	getClearOnStart() {
		return this._clearOnStart;
	}

	getStyle() {
		return this.getOverlay().getStyle();
	}

	setStyle(styleFunction: StyleFunction) {
		this.getOverlay().setStyle(styleFunction);
	}
}
