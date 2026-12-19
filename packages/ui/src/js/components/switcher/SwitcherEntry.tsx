import type {ElementType, ReactNode} from "react";
import {Fragment, memo} from "react";

import {
	STATUS_ACTIVE,
	STATUS_INACTIVE,
	type SwitcherEntryStatus,
} from "@mapsight/ui-headless/config/constants/switcher";
import {useTranslate} from "@mapsight/ui-headless/runtime/react";

import {
	type FeatureSourceStatus,
	STATUS_ERROR,
	STATUS_LOADING,
	STATUS_OK,
} from "@mapsight/core/lib/feature-sources/selectors";

import SwitcherButton from "./SwitcherButton";
import SwitcherStatusIcon from "./SwitcherStatusIcon";

export {STATUS_ACTIVE, STATUS_INACTIVE};

const mapStatusClassName = (status: SwitcherEntryStatus) =>
	({
		[STATUS_ERROR]: "error",
		[STATUS_LOADING]: "loading",
		[STATUS_ACTIVE]: "active",
		[STATUS_INACTIVE]: "inactive",
	})[status];

const determineDisplayStatus = (
	status?: FeatureSourceStatus | null,
	active: boolean = false,
): SwitcherEntryStatus => {
	if (!status || status === STATUS_OK) {
		return active ? STATUS_ACTIVE : STATUS_INACTIVE;
	}

	return status;
};

export type SwitcherEntryProps = {
	as?: ElementType;
	className?: string;
	baseClassName?: string;
	title: string;
	count?: number | null;
	toggleActive?: () => void;
	toggleActiveCheckbox?: () => void;
	toggleActiveText?: () => void;
	active?: boolean;
	activeCheckbox?: boolean;
	activeText?: boolean;
	status?: FeatureSourceStatus | null;
	locked?: boolean;
	/**
	 * Exclusive choice (e.g. split-switcher base layers): exactly one stays
	 * active. Re-selecting the current entry is a no-op.
	 */
	exclusive?: boolean;
	/** Optional preview thumbnail (e.g. base-layer map tile). */
	previewUrl?: string | null;
	/** Host content after the title (e.g. presentational badges). */
	end?: ReactNode;
};

function SwitcherEntry({
	as: T = "li",
	className = "",
	baseClassName = "ms3-layer-switcher__entry", // TODO: Use generic class name
	title,
	count = null,
	toggleActive,
	toggleActiveCheckbox: _toggleActiveCheckbox,
	toggleActiveText: _toggleActiveText,
	active,
	activeCheckbox: _activeCheckbox,
	activeText: _activeText,
	status,
	locked = false,
	exclusive = false,
	previewUrl = null,
	end,
	...attributes
}: SwitcherEntryProps) {
	const translate = useTranslate();
	const mapStatusLabel = (status: string) =>
		translate("ui.switcher.entry.label" + status);

	// `toggleActive` manages the "split" mode. If `toggleActive` isn't set we switch to the
	// "split" mode, it's enabling split active statuses and toggle handlers for the checkbox and
	// text.
	const isSplit = !toggleActive;
	const activeCheckbox = isSplit ? (_activeCheckbox ?? false) : active;
	const activeText = isSplit ? (_activeText ?? false) : active;
	const toggleActiveCheckbox = isSplit ? _toggleActiveCheckbox : undefined;
	const toggleActiveText = isSplit ? _toggleActiveText : undefined;

	const checkboxDisplayStatus = determineDisplayStatus(
		status,
		activeCheckbox ?? false,
	);
	const checkboxStatusClass = mapStatusClassName(checkboxDisplayStatus);
	const checkboxStatusLabel = mapStatusLabel(checkboxDisplayStatus);
	const cannotDeselect = exclusive && (active ?? false);

	const checkbox = (
		<SwitcherStatusIcon
			status={checkboxStatusClass}
			label={
				toggleActiveCheckbox
					? `${title}, ${checkboxStatusLabel}`
					: checkboxStatusLabel
			}
			onClick={toggleActiveCheckbox}
			active={activeCheckbox}
		/>
	);

	const preview = previewUrl ? (
		<span className={`${baseClassName}__preview`} aria-hidden="true">
			<img
				className={`${baseClassName}__preview-image`}
				src={previewUrl}
				alt=""
				loading="lazy"
				decoding="async"
			/>
		</span>
	) : null;

	const endContent =
		end === null || end === undefined ? null : (
			<span className={`${baseClassName}__end`}>{end}</span>
		);

	const text = (
		<Fragment>
			<span className={`${baseClassName}__label`}>{title}</span>
			{!!count && (
				<span
					className={`${baseClassName}__count`}
					data-ms3-count={count}
				>
					{count}
				</span>
			)}
			{endContent}
		</Fragment>
	);

	return (
		<T
			// TODO: remove checkboxStatusClass
			className={`${className} [ ${baseClassName} ${baseClassName}--${checkboxStatusClass} ${baseClassName}--${
				isSplit ? "split" : "joint"
			} ${locked ? `${baseClassName}--locked` : ""} ${
				cannotDeselect ? `${baseClassName}--cannot-deselect` : ""
			} ${previewUrl ? `${baseClassName}--with-preview` : ""} ]`}
			role={exclusive ? "none" : undefined}
			{...attributes}
		>
			{(() => {
				if (toggleActive) {
					return (
						<SwitcherButton
							status={checkboxStatusClass}
							toggleActive={
								cannotDeselect ? undefined : toggleActive
							}
							active={active}
							role={exclusive ? "radio" : "checkbox"}
							aria-label={
								(exclusive ? title : undefined) ??
								`${title}, ${checkboxStatusLabel}`
							}
						>
							{preview}
							{checkbox}
							{text}
						</SwitcherButton>
					);
				} else {
					const textDisplayStatus = determineDisplayStatus(
						status,
						activeText ?? false,
					);
					const textStatusClass =
						mapStatusClassName(textDisplayStatus);
					const textStatusLabel = mapStatusLabel(textDisplayStatus);

					return (
						<Fragment>
							{checkbox}
							<button
								type="button"
								role="checkbox"
								onClick={toggleActiveText}
								className={`${baseClassName}__text-button ${baseClassName}__text-button--${textStatusClass}`}
								aria-checked={activeText ? "true" : "false"}
								aria-label={`${title}, ${textStatusLabel}`}
							>
								{text}
							</button>
						</Fragment>
					);
				}
			})()}
		</T>
	);
}

export default memo(SwitcherEntry);
