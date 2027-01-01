import type {Status} from "./rules/types.ts";
import type {Finding, Report} from "./verify.ts";

const POLICY: Record<Report["policy"], string> = {
	enforced: "enforced",
	"report-only": "only reports",
	none: "none",
	unknown: "unknown",
};

const LABELS: Record<Exclude<Status, "ok">, string> = {
	fail: "FAIL",
	warn: "WARN",
	incomplete: "CHECK",
};

/** Enough to find the cause. A page with thousands of problems must not flood the reader. */
const SHOWN = 5;

/** The report as plain text for people and agents. Lines with `>` are quoted from the page. */
export function toText({
	target,
	redirectedTo,
	policy,
	findings,
	summary,
	manualChecks,
	notice,
}: Report): string {
	const open = findings.filter(({status}) => status !== "ok");
	const met = findings.filter(({status}) => status === "ok");
	return [
		[
			target,
			...(redirectedTo ? [`  > redirects to ${redirectedTo}`] : []),
			`Content Security Policy: ${POLICY[policy]}`,
		].join("\n"),
		...groupByRule(open).map((group) => {
			const [{rule, status, fix, wcag, source}] = group;
			return [
				...group
					.slice(0, SHOWN)
					.flatMap(({message, evidence}) => [
						`${LABELS[status as Exclude<Status, "ok">]} ${rule}: ${message}`,
						...evidence
							.slice(0, SHOWN)
							.map((line) => `  > ${line}`),
						...(evidence.length > SHOWN ? ["  > …"] : []),
					]),
				...(group.length > SHOWN
					? [`  … and ${group.length - SHOWN} more like this`]
					: []),
				...(fix ? [`  Fix: ${fix}`] : []),
				...(wcag.length > 0
					? [
							`  WCAG ${wcag.join(", ")} (EN 301 549: ${wcag.map((criterion) => `9.${criterion}`).join(", ")})`,
						]
					: []),
				`  More: ${source}`,
			].join("\n");
		}),
		...(met.length > 0
			? [
					[
						"As expected:",
						...met.map(
							({rule, message}) => `- ${message} (${rule})`,
						),
					].join("\n"),
				]
			: []),
		...(manualChecks.length > 0
			? [
					[
						"A person still has to do this:",
						...manualChecks.map((check) => `- ${check}`),
					].join("\n"),
				]
			: []),
		`${summary.fail} FAIL, ${summary.warn} WARN, ${summary.incomplete} CHECK, ${summary.ok} as expected\n${notice}`,
	].join("\n\n");
}

/** Problems of the same kind share one fix. */
function groupByRule(findings: Finding[]): [Finding, ...Finding[]][] {
	return [
		...Map.groupBy(
			findings,
			({rule, status}) => `${status} ${rule}`,
		).values(),
	] as [Finding, ...Finding[]][];
}
