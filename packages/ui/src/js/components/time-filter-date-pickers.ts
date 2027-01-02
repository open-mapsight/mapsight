import flatpickr from "flatpickr";
// TODO: Support other languages
import {German as flatpickrGermanLocale} from "flatpickr/dist/l10n/de";
import type {Instance} from "flatpickr/dist/types/instance";

export type DatePickers = {from: Instance; to: Instance};

const DATEPICKER_OPTIONS = {
	// TODO: Support other languages
	locale: flatpickrGermanLocale,
	dateFormat: "d.m.Y", // TODO: i18n
};

/** Adds a calendar to both text fields of the time filter. */
export function attachDatePickers(
	fromInput: HTMLInputElement,
	toInput: HTMLInputElement,
): DatePickers {
	// The change handlers run after both datepickers have been initialized.
	const from = flatpickr(fromInput, {
		...DATEPICKER_OPTIONS,
		onChange: function onChange(selectedDates) {
			to.set("minDate", selectedDates[0] ?? undefined);
			to.redraw();
		},
	});

	const to = flatpickr(toInput, {
		...DATEPICKER_OPTIONS,
		onChange: function onChange(selectedDates) {
			from.set("maxDate", selectedDates[0] ?? undefined);
			from.redraw();
		},
	});

	return {from, to};
}
