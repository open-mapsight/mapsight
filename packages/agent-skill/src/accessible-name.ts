import {type Element, type Page, attr, selfAndAncestors} from "./html.ts";

/**
 * The name a screen reader announces, as far as the HTML shows it. Covers the
 * usual cases of the accessible name computation; text from CSS is unknown here.
 */
export function accessibleName(element: Element, page: Page): string {
	const referenced = (attr(element, "aria-labelledby") ?? "")
		.split(/\s+/)
		.flatMap((id) => (id && page.byId.get(id)?.[0]) || [])
		.map((other) => attr(other, "aria-label")?.trim() || content(other))
		.join(" ");
	const alt = element.tagName === "img" ? attr(element, "alt") : undefined;
	return clean(
		referenced.trim() ||
			attr(element, "aria-label")?.trim() ||
			// An empty alt means "no name", so not even the title counts.
			(alt ??
				(native(element, page).trim() ||
					(namedByContent(element) ? content(element) : "") ||
					attr(element, "title")?.trim() ||
					attr(element, "placeholder"))),
	);
}

/** Hidden from screen readers by the element itself or something around it. CSS files are unknown here. */
export function isHidden(element: Element): boolean {
	return selfAndAncestors(element).some(hides);
}

function hides(element: Element): boolean {
	return (
		attr(element, "aria-hidden") === "true" ||
		attr(element, "hidden") !== undefined ||
		attr(element, "inert") !== undefined ||
		/(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(
			attr(element, "style") ?? "",
		)
	);
}

const WIDGETS = [
	"button",
	"checkbox",
	"combobox",
	"link",
	"menuitem",
	"menuitemcheckbox",
	"menuitemradio",
	"option",
	"radio",
	"searchbox",
	"slider",
	"spinbutton",
	"switch",
	"tab",
	"textbox",
];

/** Something people can operate: a native control or an element with such a role. */
export function isControl(element: Element): boolean {
	const role = roleOf(element);
	if (role) {
		return WIDGETS.includes(role);
	}
	return (
		["button", "select", "summary", "textarea"].includes(element.tagName) ||
		(["a", "area"].includes(element.tagName) &&
			attr(element, "href") !== undefined) ||
		(element.tagName === "input" && attr(element, "type") !== "hidden")
	);
}

/** The `role` attribute. Browsers use the first role they know; one is the usual case. */
export function roleOf(element: Element): string | undefined {
	return (
		attr(element, "role")?.trim().toLowerCase().split(/\s+/)[0] || undefined
	);
}

function native(element: Element, page: Page): string {
	if (element.tagName === "area") {
		return attr(element, "alt") ?? "";
	}
	if (element.tagName === "input") {
		const type = attr(element, "type")?.toLowerCase() ?? "text";
		if (["button", "submit", "reset"].includes(type)) {
			// Browsers name these two themselves.
			return attr(element, "value") ?? (type === "button" ? "" : type);
		}
		if (type === "image") {
			return attr(element, "alt") ?? "";
		}
	}
	if (["input", "select", "textarea"].includes(element.tagName)) {
		return labelsOf(element, page).map(content).join(" ");
	}
	return "";
}

function labelsOf(element: Element, {labels}: Page): Element[] {
	const around = selfAndAncestors(element).filter(
		(node) => node.tagName === "label" && attr(node, "for") === undefined,
	);
	const id = attr(element, "id");
	return [...around, ...((id && labels.get(id)) || [])];
}

function namedByContent(element: Element): boolean {
	return (
		["a", "button", "summary"].includes(element.tagName) ||
		[
			"button",
			"checkbox",
			"link",
			"menuitem",
			"menuitemcheckbox",
			"menuitemradio",
			"option",
			"radio",
			"switch",
			"tab",
		].includes(roleOf(element) ?? "")
	);
}

/** Visible text, image texts and nested labels in reading order. */
function content(element: Element): string {
	return clean(
		element.childNodes
			.map((child) => {
				if ("value" in child) {
					return child.value;
				}
				if (
					!("tagName" in child) ||
					hides(child) ||
					// A field inside its own label is not part of the name.
					["script", "select", "style", "textarea"].includes(
						child.tagName,
					)
				) {
					return "";
				}
				return (
					attr(child, "aria-label")?.trim() ||
					(child.tagName === "img" && attr(child, "alt")) ||
					content(child)
				);
			})
			.join(" "),
	);
}

function clean(text = ""): string {
	return text.replace(/\s+/g, " ").trim();
}
