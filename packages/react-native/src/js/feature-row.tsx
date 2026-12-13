import {
	Pressable,
	type StyleProp,
	StyleSheet,
	Text,
	type TextStyle,
	type ViewStyle,
} from "react-native";

import {
	type MapsightUiFeature,
	getFeatureProperty,
} from "@mapsight/ui-headless";

export interface FeatureRow {
	item: MapsightUiFeature;
	index: number;
	selected: boolean;
	disabled: boolean;
	onPress: () => void;
}

export interface FeatureRowStyles {
	container?: StyleProp<ViewStyle>;
	label?: StyleProp<TextStyle>;
}

const defaults = StyleSheet.create({
	container: {padding: 12},
	label: {fontWeight: "normal"},
	selectedLabel: {fontWeight: "bold"},
});

function defaultRowStyles({selected}: FeatureRow): FeatureRowStyles {
	return {
		container: defaults.container,
		label: selected ? defaults.selectedLabel : defaults.label,
	};
}

export function renderRow(
	row: FeatureRow,
	styles:
		| FeatureRowStyles
		| ((row: FeatureRow) => FeatureRowStyles) = defaultRowStyles,
) {
	const {item, selected, disabled, onPress} = row;
	const {container, label: labelStyle} =
		typeof styles === "function" ? styles(row) : styles;
	const label =
		getFeatureProperty(item, "listName") ??
		getFeatureProperty(item, "name") ??
		item.id;
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityState={{selected, disabled}}
			disabled={disabled}
			onPress={onPress}
			style={container}
		>
			<Text style={labelStyle}>
				{typeof label === "string" || typeof label === "number"
					? label
					: item.id}
			</Text>
		</Pressable>
	);
}
