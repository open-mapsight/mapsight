import {useTranslate} from "@mapsight/ui-headless/runtime/react";

import type {Props} from "../query-input-with-label";
import QueryInputWithLabel from "../query-input-with-label";

function FeatureQueryInput(
	props: Omit<Props, "label"> & {label?: Props["label"]},
) {
	const translate = useTranslate();
	return (
		<QueryInputWithLabel
			label={translate("ui.feature-list.query-input.placeholder")}
			// placeholder={translate("ui.feature-list.query-input.placeholder")}
			{...props}
		/>
	);
}

export default FeatureQueryInput;
