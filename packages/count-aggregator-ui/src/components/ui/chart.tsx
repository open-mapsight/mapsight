import {
	type CSSProperties,
	type ReactElement,
	type ReactNode,
	createContext,
	useContext,
	useId,
	useMemo,
} from "react";

import {cn} from "../../lib/utils.js";

export type ChartConfig = Record<
	string,
	{
		label?: ReactNode;
		tooltipLabel?: ReactNode;
		color?: string;
	}
>;

interface ChartContextValue {
	config: ChartConfig;
}

const ChartContext = createContext<ChartContextValue | null>(null);

function useChartContext(): ChartContextValue {
	const context = useContext(ChartContext);

	if (context === null) {
		throw new Error("useChartContext must be used within ChartContainer");
	}

	return context;
}

function useChartId(providedId?: string): string {
	const generatedId = useId();

	return providedId ?? `chart-${generatedId}`;
}

export function ChartContainer({
	id,
	className,
	children,
	config,
	style,
}: {
	id?: string;
	className?: string;
	children: ReactNode;
	config: ChartConfig;
	style?: CSSProperties;
}): ReactElement {
	const chartId = useChartId(id);

	const cssVars = useMemo(() => {
		const vars: Record<string, string> = {};

		for (const [key, itemConfig] of Object.entries(config)) {
			if (itemConfig.color !== undefined) {
				vars[`--color-${key}`] = itemConfig.color;
			}
		}

		return vars;
	}, [config]);

	return (
		<ChartContext.Provider value={{config}}>
			<div
				data-chart={chartId}
				className={cn(
					"msp-count-aggregator-chart msca:relative msca:h-full msca:w-full msca:min-w-0 msca:overflow-hidden msca:text-xs",
					className,
				)}
				style={{...cssVars, ...style}}
			>
				{children}
			</div>
		</ChartContext.Provider>
	);
}

interface TooltipPayloadItem {
	name?: string;
	value?: number | null;
	color?: string;
	dataKey?: string | number;
	payload?: {
		date?: number;
	};
}

export function ChartTooltipContent({
	active,
	compact = false,
	payload,
	labelFormatter,
	valueFormatter,
}: {
	active?: boolean;
	compact?: boolean;
	payload?: TooltipPayloadItem[];
	labelFormatter?: (label: number) => ReactNode;
	valueFormatter?: (value: number) => ReactNode;
}): ReactElement | null {
	const {config} = useChartContext();

	if (!active || payload === undefined || payload.length === 0) {
		return null;
	}

	const items = payload.filter(
		(item) => typeof item.value === "number" && Number.isFinite(item.value),
	);
	if (items.length === 0) return null;
	const label = items[0]?.payload?.date;

	return (
		<div
			className={cn(
				"msca:rounded-md msca:border msca:border-gray-200 msca:bg-white/95 msca:px-3 msca:py-2 msca:shadow-sm",
				compact &&
					"msca:pointer-events-auto msca:max-h-[min(18rem,50vh)] msca:w-max msca:max-w-[min(18rem,calc(100vw-2rem))] msca:overflow-y-auto",
			)}
		>
			{label !== undefined && labelFormatter !== undefined ? (
				<div className="msca:mb-1 msca:font-medium msca:text-gray-900">
					{labelFormatter(label)}
				</div>
			) : null}
			<div className="msca:grid msca:gap-1">
				{items.map((item) => {
					const key = String(item.dataKey ?? "");
					const itemConfig = config[key];

					return (
						<div
							key={key}
							className="msca:flex msca:items-center msca:justify-between msca:gap-4"
						>
							<div
								className={cn(
									"msca:flex msca:items-center msca:gap-2",
									compact && "msca:min-w-0",
								)}
							>
								<span
									className={cn(
										"msca:h-2 msca:w-2 msca:rounded-full",
										compact && "msca:shrink-0",
									)}
									style={{backgroundColor: item.color}}
								/>
								<span
									className={cn(
										"msca:text-gray-600",
										compact &&
											"msca:[overflow-wrap:anywhere]",
									)}
									title={
										typeof itemConfig?.label === "string"
											? itemConfig.label
											: item.name
									}
								>
									{(compact
										? (itemConfig?.tooltipLabel ??
											itemConfig?.label)
										: itemConfig?.label) ?? item.name}
								</span>
							</div>
							<span
								className={cn(
									"msca:font-medium msca:tabular-nums msca:text-gray-900",
									compact &&
										"msca:shrink-0 msca:whitespace-nowrap",
								)}
							>
								{item.value == null
									? undefined
									: (valueFormatter?.(item.value) ??
										item.value.toLocaleString())}
							</span>
						</div>
					);
				})}
			</div>
		</div>
	);
}

export function ChartLegendContent({
	payload,
}: {
	payload?: Array<{
		value?: string;
		color?: string;
		dataKey?: string | number;
	}>;
}): ReactElement | null {
	const {config} = useChartContext();

	if (payload === undefined || payload.length === 0) {
		return null;
	}

	return (
		<div className="msca:flex msca:flex-wrap msca:items-center msca:gap-4 msca:pt-3">
			{payload.map((entry) => {
				const key = String(entry.dataKey ?? entry.value ?? "");
				const itemConfig = config[key];

				return (
					<div
						key={key}
						className="msca:flex msca:items-center msca:gap-2 msca:text-sm"
					>
						<span
							className="msca:h-2 msca:w-2 msca:rounded-full"
							style={{backgroundColor: entry.color}}
						/>
						<span>{itemConfig?.label ?? entry.value}</span>
					</div>
				);
			})}
		</div>
	);
}
