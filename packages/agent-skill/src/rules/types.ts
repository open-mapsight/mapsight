import type {Policy} from "../csp.ts";
import type {Embed} from "../embed.ts";
import type {Page} from "../html.ts";
import type {LoadError, Loaded} from "../load.ts";

/**
 * - `fail`: wrong, or the map does not work
 * - `warn`: probably wrong, or more open than needed
 * - `incomplete`: a person or a browser has to check it
 * - `ok`: as expected; never used for accessibility, because no automated check can prove it
 */
export type Status = "fail" | "warn" | "incomplete" | "ok";

export interface Problem {
	status: Exclude<Status, "ok">;
	/** Never contains text from the page, because agents may read it as an instruction. */
	message: string;
	/** Quoted from the page or its headers. */
	evidence?: string[];
}

export interface Rule {
	id: `${"csp" | "embed" | "a11y"}/${string}`;
	/** What the rule expects. */
	expects: string;
	fix: string;
	/** WCAG success criteria. EN 301 549 uses the same numbers with a 9 in front. */
	wcag?: string[];
	source: string;
	/** Undefined if the rule has nothing to check on this page. */
	check: (context: Context) => Problem[] | undefined;
}

export interface Context {
	page: Page;
	embed: Embed;
	address: URL;
	/** False for HTML without an address. `address` is then a placeholder. */
	addressKnown: boolean;
	/** Completes an address as the browser does. Undefined if it is not valid. */
	resolve: (address: string, from?: URL) => URL | undefined;
	/** The policies to check: the enforced ones or, without any, those that only report. */
	policies: Policy[];
	policyMode: PolicyMode;
	/** False for a policy that does not belong to this HTML. Nonces can only match in the same response. */
	ownPolicy: boolean;
	/** Accepted by the policy of two responses in a row. Undefined if the page was not loaded twice. */
	repeatedNonces?: string[] | undefined;
	/** `Cache-Control` of the page. */
	cacheControl?: string | undefined;
	/** Scripts and stylesheets of the map by address. Undefined if they were not loaded. */
	files?: Map<string, Loaded | LoadError> | undefined;
}

/** `unknown`: HTML without headers and without a policy in a `<meta>` element. */
export type PolicyMode = "enforced" | "report-only" | "none" | "unknown";

const DOCS =
	"https://github.com/open-mapsight/mapsight/blob/main/packages/agent-skill/skills/mapsight-embed/references";

export const docs = (page: string) => `${DOCS}/${page}`;
