import {
	type ReactElement,
	type ReactNode,
	type RefObject,
	useEffect,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";

import {useCountAggregatorI18n} from "../../context/count-aggregator-provider.js";
import {buildTableRows, getSeriesMetrics} from "../../lib/series-table.js";
import {cn} from "../../lib/utils.js";
import type {TimeSeriesTextProps} from "../../types";
import {WizardButton} from "../wizard/wizard-button.js";
import {useSeriesText} from "./use-series-text.js";

/**
 * Rows in the document at a time. A year of hourly values has 8,760 rows per station, and several
 * stations multiply that. A year of daily values still fits on one page.
 */
const ROWS_PER_PAGE = 500;

const cellClassName =
	"msca:border-b msca:border-(--msca-color-border) msca:px-2 msca:py-1 msca:font-normal";
const valueCellClassName = cn(
	cellClassName,
	"msca:text-right msca:whitespace-nowrap msca:tabular-nums",
);
const headerClassName =
	"msca:sticky msca:top-0 msca:bg-(--msca-color-surface-muted,#f9fafb) msca:px-2 msca:py-2 msca:font-bold";

/** Buttons that hand the focus to the table when they disappear with it. */
function Paging({
	tableRef,
	children,
}: {
	tableRef: RefObject<HTMLElement | null>;
	children: ReactNode;
}): ReactElement {
	const pagingRef = useRef<HTMLDivElement>(null);

	useLayoutEffect(() => {
		const paging = pagingRef.current;
		const table = tableRef.current;
		return () => {
			// Also inside a shadow root, which `document.activeElement` does not look into.
			if (paging?.matches(":focus-within")) {
				table?.focus();
			}
		};
	}, [tableRef]);

	return (
		<div
			ref={pagingRef}
			className="msca:mt-2 msca:flex msca:flex-wrap msca:items-center msca:gap-2"
		>
			{children}
		</div>
	);
}

function TableContent(props: TimeSeriesTextProps): ReactElement {
	const {
		appId,
		chartSeries = [],
		resolution,
		startDate,
		endDate,
		rawValues,
	} = props;
	const captionId = useId();
	const scrollRef = useRef<HTMLDivElement>(null);
	// New values for the same selection, such as after a refresh, keep the page.
	const selection = JSON.stringify([
		appId,
		chartSeries.map(({stationId, metric}) => [stationId, metric]),
		resolution,
		rawValues,
		startDate?.getTime(),
		endDate?.getTime(),
	]);
	const [position, setPosition] = useState({selection, page: 0});
	if (position.selection !== selection) {
		setPosition({selection, page: 0});
	}
	const {
		t,
		labels,
		metricName,
		subject,
		formatTime,
		formatValue,
		formatCount,
	} = useSeriesText(props);
	const metrics = useMemo(() => getSeriesMetrics(chartSeries), [chartSeries]);
	const rows = useMemo(
		() => buildTableRows(chartSeries, metrics),
		[chartSeries, metrics],
	);
	const lastPage = Math.max(0, Math.ceil(rows.length / ROWS_PER_PAGE) - 1);
	const page = Math.min(position.page, lastPage);
	const start = page * ROWS_PER_PAGE;
	const visibleRows = rows.slice(start, start + ROWS_PER_PAGE);

	const goToPage = (nextPage: number) => {
		if (nextPage >= 0 && nextPage <= lastPage) {
			setPosition({selection, page: nextPage});
		}
	};

	useEffect(() => {
		scrollRef.current?.scrollTo?.({top: 0});
	}, [page, selection]);

	return (
		<>
			{/* eslint-disable jsx-a11y/no-noninteractive-tabindex -- Let keyboard users scroll. */}
			<div
				ref={scrollRef}
				className="msca:max-h-96 msca:overflow-auto msca:rounded msca:border msca:border-(--msca-color-border) msca:focus-visible:outline-2 msca:focus-visible:outline-offset-2 msca:focus-visible:outline-current"
				role="region"
				aria-labelledby={captionId}
				tabIndex={0}
			>
				<table className="msca:w-full msca:border-separate msca:border-spacing-0 msca:text-left msca:text-sm">
					<caption
						id={captionId}
						className="msca:px-2 msca:py-2 msca:text-left"
					>
						{t("table.caption", {subject})}
					</caption>
					<thead>
						<tr>
							<th scope="col" className={headerClassName}>
								{t("table.time")}
							</th>
							<th scope="col" className={headerClassName}>
								{t("table.station")}
							</th>
							{metrics.map((metric) => (
								<th
									key={metric}
									scope="col"
									className={cn(
										headerClassName,
										"msca:text-right",
									)}
								>
									{metricName(metric)}
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{visibleRows.map(({stationId, date, values}, index) => (
							<tr key={start + index}>
								<th scope="row" className={cellClassName}>
									{formatTime(date)}
								</th>
								<th scope="row" className={cellClassName}>
									{labels.station(stationId)}
								</th>
								{values.map((value, column) => (
									<td
										key={metrics[column]}
										className={valueCellClassName}
									>
										{value === null
											? t("chart.noValue")
											: formatValue(value)}
									</td>
								))}
							</tr>
						))}
					</tbody>
				</table>
			</div>
			{/* eslint-enable jsx-a11y/no-noninteractive-tabindex */}
			{lastPage > 0 ? (
				<Paging tableRef={scrollRef}>
					{/* `aria-disabled` keeps the focus on the button at the first and last page. */}
					<WizardButton
						className="msca:aria-disabled:cursor-default msca:aria-disabled:text-(--msca-color-muted-foreground)"
						aria-disabled={page === 0}
						onClick={() => goToPage(page - 1)}
					>
						{t("table.previous")}
					</WizardButton>
					<WizardButton
						className="msca:aria-disabled:cursor-default msca:aria-disabled:text-(--msca-color-muted-foreground)"
						aria-disabled={page === lastPage}
						onClick={() => goToPage(page + 1)}
					>
						{t("table.next")}
					</WizardButton>
					<span
						className="msca:text-sm"
						aria-live="polite"
						aria-atomic="true"
					>
						{t("table.rows", {
							start: formatCount(start + 1),
							end: formatCount(start + visibleRows.length),
							count: formatCount(rows.length),
						})}
					</span>
				</Paging>
			) : null}
		</>
	);
}

/**
 * "Show as table" button with the measurements of a chart in the order of the CSV export. Rows are
 * rendered only while the table is open. Takes the props of `TimeSeriesChart` and renders nothing
 * without measurements.
 */
export function TimeSeriesTable(
	props: TimeSeriesTextProps,
): ReactElement | null {
	const {chartSeries, className} = props;
	const contentId = useId();
	const [isOpen, setIsOpen] = useState(false);
	const {t} = useCountAggregatorI18n();

	if (
		!chartSeries?.some(({values}) =>
			values.some(({date}) => Number.isFinite(date.getTime())),
		)
	) {
		return null;
	}

	return (
		<div className={cn("msca:min-w-0", className)}>
			<WizardButton
				aria-expanded={isOpen}
				aria-controls={isOpen ? contentId : undefined}
				onClick={() => setIsOpen(!isOpen)}
			>
				<span
					aria-hidden="true"
					className={cn(
						"msca:mr-2 msca:inline-block",
						isOpen && "msca:rotate-90",
					)}
				>
					▸
				</span>
				{t("table.show")}
			</WizardButton>
			{isOpen ? (
				<div id={contentId} className="msca:mt-2">
					<TableContent {...props} />
				</div>
			) : null}
		</div>
	);
}
