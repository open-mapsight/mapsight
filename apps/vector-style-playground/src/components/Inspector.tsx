import {useMemo} from "react";

import type Feature from "ol/Feature";
import type Geometry from "ol/geom/Geometry";
import type Style from "ol/style/Style";

import type {
	SourceRange,
	StyleProvenance,
} from "@mapsight/vector-style-compiler";
import explainFeatureStyle, {
	type ExplainedDeclaration,
	VISUAL_CATEGORIES,
	type VisualCategory,
} from "@mapsight/vector-style-compiler/explainFeatureStyle";

import type {MapsightStyleFunction} from "@mapsight/lib-ol/style/styleFunction";

import {
	type FeatureState,
	type PlaygroundFeature,
	STATE_VALUES,
	STYLE_ENV,
} from "../lib/playgroundMap.ts";
import {groupOfStyles} from "../lib/styleGroups.ts";
import {
	type RenderedStyleSummary,
	type StrokeSummary,
	summarizeStyle,
} from "../lib/styleSummary.ts";
import SegmentedControl from "./SegmentedControl.tsx";
import SourceLink, {type GetJump} from "./SourceLink.tsx";

type InspectorProps = {
	feature: PlaygroundFeature;
	state: FeatureState;
	onStateChange: (state: FeatureState) => void;
	styleFunction: MapsightStyleFunction;
	provenance: StyleProvenance;
	getJump: GetJump;
};

const STATE_LABELS: Array<[FeatureState, string, string]> = [
	["normal", "Normal", "no state"],
	["highlight", "Hover", 'state="highlight"'],
	["select", "Selected", 'state="select"'],
];

const CATEGORY_LABELS: Record<VisualCategory, string> = {
	fill: "Fill",
	stroke: "Stroke",
	image: "Image (point symbol)",
	text: "Text",
	zIndex: "zIndex",
	other: "Other",
};

const looksLikeColor = (value: unknown): value is string =>
	typeof value === "string" &&
	/^(#[0-9a-f]{3,8}|rgba?\(|hsla?\()/i.test(value.trim());

function Swatch({color}: {color: string | null | undefined}) {
	if (!color) {
		return null;
	}
	return (
		<span
			className="swatch"
			style={{background: color}}
			aria-hidden="true"
		/>
	);
}

function formatValue(value: unknown) {
	if (value === undefined) {
		return "—";
	}
	if (typeof value === "string") {
		return value;
	}
	return JSON.stringify(value);
}

function DeclarationValue({declaration}: {declaration: ExplainedDeclaration}) {
	if (declaration.evaluationError !== undefined) {
		return (
			<span
				className="value is-runtime"
				title={declaration.evaluationError}
			>
				{declaration.cssValue} <em>(runtime)</em>
			</span>
		);
	}
	const shown = formatValue(declaration.evaluated);
	return (
		<span className="value">
			{looksLikeColor(declaration.evaluated) && (
				<Swatch color={declaration.evaluated} />
			)}
			{shown}
			{shown !== declaration.cssValue && (
				<span className="value-source"> ← {declaration.cssValue}</span>
			)}
		</span>
	);
}

function strokeText(stroke: StrokeSummary | null | undefined) {
	if (!stroke) {
		return "none";
	}
	return `${stroke.color ?? "default"} · ${stroke.width ?? 1}px${stroke.lineDash?.length ? ` · dash ${stroke.lineDash.join(",")}` : ""}`;
}

function RenderedStyle({
	summary,
	number,
	group,
}: {
	summary: RenderedStyleSummary;
	number: number;
	/** Null if the group is unknown. */
	group: string | null;
}) {
	const image = summary.image;
	return (
		<div
			className="rendered-style"
			data-testid="rendered-style"
			data-group={group ?? ""}
			data-image-type={image?.type ?? "none"}
			data-image-fill={image?.fill ?? ""}
			data-image-radius={image?.radius ?? ""}
			data-stroke-color={summary.stroke?.color ?? ""}
			data-z-index={summary.zIndex ?? ""}
		>
			<div className="rendered-title">
				Style {number}
				{group !== null && (
					<>
						{" "}
						· <code>{group}</code> group
					</>
				)}
			</div>
			<dl>
				<dt>zIndex</dt>
				<dd>{summary.zIndex ?? "—"}</dd>
				<dt>fill</dt>
				<dd>
					<Swatch color={summary.fill} />
					{summary.fill ?? "none"}
				</dd>
				<dt>stroke</dt>
				<dd>
					<Swatch color={summary.stroke?.color} />
					{strokeText(summary.stroke)}
				</dd>
				<dt>image</dt>
				<dd>
					{image ? (
						<>
							<Swatch color={image.fill} />
							{image.type}
							{image.radius !== undefined &&
								` · r=${image.radius}`}
							{image.fill && ` · ${image.fill}`}
							{image.src &&
								` · ${image.src.startsWith("data:") ? "embedded image" : image.src}`}
						</>
					) : (
						"none (no point symbol)"
					)}
				</dd>
				<dt>text</dt>
				<dd>
					{summary.text?.text ? (
						<>
							“{summary.text.text}”{" "}
							<Swatch color={summary.text.fill} />
							{summary.text.font ?? ""}
						</>
					) : (
						"none"
					)}
				</dd>
			</dl>
		</div>
	);
}

/**
 * Copy of the feature in the inspected state. The map applies states to its
 * features in an effect, after this panel rendered, so the inspector evaluates
 * its own copy instead of reading the live feature.
 */
function featureInState(feature: PlaygroundFeature, state: FeatureState) {
	const copy = feature.feature.clone();
	copy.setId(feature.id);
	copy.set("state", STATE_VALUES[state]);
	return copy;
}

function renderStyles(
	styleFunction: MapsightStyleFunction,
	feature: Feature<Geometry>,
) {
	try {
		const output = styleFunction(STYLE_ENV, feature);
		const styles: Style[] = Array.isArray(output)
			? output
			: output
				? [output]
				: [];
		return {styles: styles.map(summarizeStyle), error: null};
	} catch (error) {
		return {styles: [], error: String(error)};
	}
}

export default function Inspector({
	feature,
	state,
	onStateChange,
	styleFunction,
	provenance,
	getJump,
}: InspectorProps) {
	const subject = useMemo(
		() => featureInState(feature, state),
		[feature, state],
	);
	const explanation = explainFeatureStyle(
		subject,
		{env: STYLE_ENV},
		provenance,
	);
	const rendered = renderStyles(styleFunction, subject);
	const renderedGroups = groupOfStyles(explanation, rendered.styles.length);
	const runtimeError = rendered.error ?? explanation.runtimeError;
	const link = (range: SourceRange | null | undefined) => (
		<SourceLink range={range} getJump={getJump} />
	);
	const allProperties = Object.entries(subject.getProperties()).filter(
		([key]) => key !== "geometry",
	);

	return (
		<div
			className="inspector"
			data-testid="inspector"
			data-feature={feature.id}
		>
			<header className="inspector-header">
				<div>
					<h2>Why did this draw that way?</h2>
					<p className="inspector-subject">
						<strong>{feature.label}</strong> ·{" "}
						{explanation.geometryType} · style{" "}
						<code>#{explanation.style}</code>
					</p>
				</div>
				<SegmentedControl
					label="Feature state"
					options={STATE_LABELS}
					value={state}
					onChange={onStateChange}
					testIdPrefix="state"
				/>
			</header>

			{runtimeError && (
				<div className="banner banner-error" role="alert">
					The style function throws for this feature:{" "}
					<code>{runtimeError}</code>
				</div>
			)}

			{explanation.warnings.length > 0 && (
				<section className="inspector-section">
					<h3>Active warnings</h3>
					<ul className="warning-list">
						{explanation.warnings.map((warning, index) => (
							<li
								key={index}
								className={`warning warning-${warning.severity}`}
								data-testid="inspector-warning"
								data-code={warning.code}
							>
								<span>{warning.message}</span>{" "}
								{link(warning.source)}
							</li>
						))}
					</ul>
				</section>
			)}

			<section className="inspector-section">
				<h3>Rendered OpenLayers styles</h3>
				{rendered.styles.length === 0 ? (
					<p className="muted" data-testid="rendered-nothing">
						The style function returned no styles: nothing is drawn.
					</p>
				) : (
					<div className="rendered-grid">
						{rendered.styles.map((summary, index) => (
							<RenderedStyle
								key={index}
								summary={summary}
								number={index + 1}
								group={renderedGroups[index] ?? null}
							/>
						))}
					</div>
				)}
			</section>

			<section className="inspector-section">
				<h3>Winning declarations</h3>
				{VISUAL_CATEGORIES.filter(
					(c) => explanation.byCategory[c].length,
				).map((category) => (
					<div key={category} className="category">
						<h4>{CATEGORY_LABELS[category]}</h4>
						<table className="decl-table">
							<tbody>
								{explanation.byCategory[category].map((d) => (
									<tr
										key={`${d.group}:${d.property}`}
										data-testid="winning-declaration"
										data-property={d.property}
										data-group={d.group}
										data-value={formatValue(d.evaluated)}
										data-line={d.source?.start.line ?? ""}
									>
										<td className="decl-property">
											{d.group !== "default" && (
												<span className="group-chip">
													{d.group}
												</span>
											)}
											{d.property}
										</td>
										<td>
											<DeclarationValue declaration={d} />
										</td>
										<td className="decl-selector">
											<code>{d.selector}</code>
										</td>
										<td>{link(d.source)}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				))}
				{explanation.winning.length === 0 && (
					<p className="muted">
						No declaration applies to this feature.
					</p>
				)}
			</section>

			{explanation.overridden.length > 0 && (
				<section className="inspector-section">
					<h3>Overridden declarations</h3>
					<table className="decl-table">
						<tbody>
							{explanation.overridden.map((d) => (
								<tr
									key={`${d.order}`}
									data-testid="overridden-declaration"
									data-property={d.property}
									data-value={formatValue(d.evaluated)}
								>
									<td className="decl-property is-overridden">
										{d.property}
									</td>
									<td className="is-overridden">
										<DeclarationValue declaration={d} />
									</td>
									<td>{link(d.source)}</td>
									<td className="overridden-by">
										→{" "}
										<code>
											{d.overriddenBy &&
												d.overriddenBy.property !==
													d.property &&
												`${d.overriddenBy.property}: `}
											{d.overriddenBy?.cssValue}
										</code>{" "}
										by{" "}
										<code>{d.overriddenBy?.selector}</code>{" "}
										{link(d.overriddenBy?.source)}
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</section>
			)}

			<section className="inspector-section">
				<h3>Matched selectors in cascade order</h3>
				<ol className="cascade">
					{explanation.matched.map((match) => (
						<li
							key={match.ruleId}
							data-testid="matched-rule"
							data-selector={match.matchedSelector}
						>
							<code>{match.matchedSelector}</code>
							{match.group !== "default" && (
								<span className="group-chip">
									{match.group}
								</span>
							)}
							{match.condition && (
								<span
									className="condition"
									title="Generated condition"
								>
									if {match.condition}
								</span>
							)}
							{link(match.source)}
						</li>
					))}
				</ol>
				{explanation.matched.length === 0 && (
					<p className="muted">No rule matches this feature.</p>
				)}
				{explanation.skipped.length > 0 && (
					<details className="skipped">
						<summary>
							{explanation.skipped.length} rules of this style did
							not match
						</summary>
						<ul>
							{explanation.skipped.map((rule) => (
								<li key={rule.ruleId}>
									<code>{rule.matchedSelector}</code>{" "}
									<span className="muted">
										{rule.reason === "condition-false"
											? `condition false: ${rule.detail ?? rule.condition ?? ""}`
											: (rule.detail ?? rule.reason)}
									</span>{" "}
									{link(rule.source)}
								</li>
							))}
						</ul>
					</details>
				)}
			</section>

			<section className="inspector-section">
				<h3>Feature properties</h3>
				<table className="props-table">
					<tbody>
						{allProperties.map(([key, value]) => {
							const seen = key in explanation.properties;
							return (
								<tr key={key}>
									<td>
										<code>{key}</code>
									</td>
									<td>{formatValue(value)}</td>
									<td className={seen ? "seen" : "muted"}>
										{seen
											? "used by the style"
											: "ignored by the style"}
									</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			</section>
		</div>
	);
}
