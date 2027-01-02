import type {CountAggregatorTranslate} from "../../lib/i18n.js";
import {formatMetricValueFromConfig} from "../lib/format-metric-values.js";
import type {MetricWidgetConfig} from "../types.js";

type Props = {
	value: number | null;
	config: MetricWidgetConfig;
	t: CountAggregatorTranslate;
};

export default function ValueMetricDisplay({value, config, t}: Props) {
	if (value === null) {
		return (
			<div className="ms3-smart-city-metric__empty">
				{t("metrics.emptyValue")}
			</div>
		);
	}

	return (
		<div className="ms3-smart-city-metric__value">
			{formatMetricValueFromConfig(value, config)}
		</div>
	);
}
