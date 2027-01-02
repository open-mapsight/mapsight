import {useId} from "react";

type SegmentedControlProps<T extends string> = {
	label: string;
	/** Value, visible text and optional tooltip of each choice. */
	options: ReadonlyArray<readonly [value: T, label: string, hint?: string]>;
	value: T;
	onChange: (value: T) => void;
	/** Test ids are `${testIdPrefix}-${value}`. */
	testIdPrefix: string;
};

/** One choice out of a few: native radio buttons that look like one control. */
export default function SegmentedControl<T extends string>({
	label,
	options,
	value,
	onChange,
	testIdPrefix,
}: SegmentedControlProps<T>) {
	const name = useId();
	return (
		<fieldset className="segmented" aria-label={label}>
			{options.map(([option, text, hint]) => (
				<label key={option} title={hint}>
					<input
						type="radio"
						name={name}
						value={option}
						checked={value === option}
						data-testid={`${testIdPrefix}-${option}`}
						onChange={() => onChange(option)}
					/>
					{text}
				</label>
			))}
		</fieldset>
	);
}
