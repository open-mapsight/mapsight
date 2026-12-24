import {type CheckContext, axOfMark, reportRule, settle} from "./context.ts";

interface Trigger {
	key: string;
	mark: string;
	info: {selector: string; html: string; owner: string};
	expanded: string | null;
	haspopup: string | null;
	label: string;
}

interface ControlSnapshot {
	mark: string;
	expanded: string | null;
	controlsVisible: boolean | null;
}

interface Observation {
	url: string;
	triggerVisible: boolean;
	expanded: string | null;
	popups: string[];
	modalPopups: string[];
	controlledPopupMark: string | null;
	controlsVisible: boolean | null;
	blockedByModal: boolean;
	controls: ControlSnapshot[];
	activeMark: string | null;
	activeKey: string | null;
	activeIsBody: boolean;
}

const POPUP_SELECTOR =
	'dialog[open], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [aria-modal="true"]';
const DIALOG_SELECTOR =
	'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]';
const TRIGGER_ATTR_SELECTOR =
	'[aria-expanded], [aria-haspopup]:not([aria-haspopup="false"])';
const TRIGGER_ROLE_SELECTOR = 'button, a[href], [role="button"], summary';

async function collectTriggers(context: CheckContext): Promise<Trigger[]> {
	return context.page.evaluate(
		({attrSelector, roleSelector}) => {
			const api = window.__mapsightA11y!;
			const root = api.root();
			if (!root) {
				return [];
			}
			return [...root.querySelectorAll(attrSelector)]
				.filter(
					(element) =>
						element.matches(roleSelector) &&
						api.isVisible(element) &&
						!(element as HTMLButtonElement).disabled &&
						element.getAttribute("aria-disabled") !== "true",
				)
				.map((element) => {
					const info = api.describe(element);
					const label = (
						element.getAttribute("aria-label") ??
						(element as HTMLElement).innerText ??
						""
					)
						.replace(/\s+/g, " ")
						.trim()
						.slice(0, 50);
					return {
						key: `${info.selector}|${label}`,
						mark: api.mark(element),
						info,
						expanded: element.getAttribute("aria-expanded"),
						haspopup: element.getAttribute("aria-haspopup"),
						label,
					};
				});
		},
		{
			attrSelector: TRIGGER_ATTR_SELECTOR,
			roleSelector: TRIGGER_ROLE_SELECTOR,
		},
	);
}

async function observe(
	context: CheckContext,
	trigger: Trigger | null,
): Promise<Observation> {
	return context.page.evaluate(
		({mark, popupSelector, key, attrSelector, roleSelector}) => {
			const api = window.__mapsightA11y!;
			let element = mark ? api.byMark(mark) : null;
			if (!element && key) {
				// re-rendered trigger: find it again by selector and label
				const [selector] = key.split("|");
				element =
					[...document.querySelectorAll("*")].find(
						(candidate) =>
							api.stableSelector(candidate) === selector &&
							candidate.hasAttribute("aria-expanded"),
					) ?? null;
			}
			const visiblePopups = [
				...document.querySelectorAll(popupSelector),
			].filter((popup) => api.isVisible(popup));
			const popups = visiblePopups.map((popup) => api.mark(popup));
			const modalElements = [
				...document.querySelectorAll(':modal, [aria-modal="true"]'),
			].filter((modal) => api.isVisible(modal));
			const modalPopups = modalElements.map((modal) => api.mark(modal));
			const blockedByModal = Boolean(
				element &&
				(element.closest("[inert]") ||
					modalElements.some((modal) => !modal.contains(element))),
			);
			const controlsIds = (element?.getAttribute("aria-controls") ?? "")
				.trim()
				.split(/\s+/)
				.filter(Boolean);
			const hasAriaControls = controlsIds.length > 0;
			const controlledElements = controlsIds
				.map((id) => document.getElementById(id))
				.filter((target): target is HTMLElement => target !== null);
			const controlledVisible = controlledElements.some((target) =>
				api.isVisible(target),
			);
			const controlledPopups = controlledElements.filter(
				(target) =>
					api.isVisible(target) && target.matches(popupSelector),
			);
			let associatedPopup: Element | null =
				controlledPopups.find((target) =>
					target.matches(
						'dialog, [role="dialog"], [role="alertdialog"]',
					),
				) ??
				controlledPopups[0] ??
				null;
			if (!associatedPopup && !hasAriaControls && element) {
				const ownsIds = (element.getAttribute("aria-owns") ?? "")
					.trim()
					.split(/\s+/)
					.filter(Boolean);
				const ownedPopups = ownsIds
					.map((id) => document.getElementById(id))
					.filter(
						(target): target is HTMLElement =>
							target !== null &&
							api.isVisible(target) &&
							target.matches(popupSelector),
					);
				const elementId = element.id;
				associatedPopup =
					ownedPopups.find((target) =>
						target.matches(
							'dialog, [role="dialog"], [role="alertdialog"]',
						),
					) ??
					ownedPopups[0] ??
					visiblePopups.find(
						(popup) =>
							element.contains(popup) ||
							Boolean(
								elementId &&
								(popup.getAttribute("aria-labelledby") ?? "")
									.trim()
									.split(/\s+/)
									.includes(elementId),
							),
					) ??
					null;
			}
			const controlledPopupMark = associatedPopup
				? api.mark(associatedPopup)
				: null;
			const root = api.root();
			const controls: ControlSnapshot[] = root
				? [...root.querySelectorAll(attrSelector)]
						.filter(
							(candidate) =>
								candidate.matches(roleSelector) &&
								api.isVisible(candidate) &&
								!(candidate as HTMLButtonElement).disabled &&
								candidate.getAttribute("aria-disabled") !==
									"true",
						)
						.map((candidate) => {
							const cids = (
								candidate.getAttribute("aria-controls") ?? ""
							)
								.trim()
								.split(/\s+/)
								.filter(Boolean);
							return {
								mark: api.mark(candidate),
								expanded:
									candidate.getAttribute("aria-expanded"),
								controlsVisible:
									cids.length > 0
										? cids.some((cid) => {
												const target =
													document.getElementById(
														cid,
													);
												return Boolean(
													target &&
													api.isVisible(target),
												);
											})
										: null,
							};
						})
				: [];
			const active = api.deepActiveElement();
			const activeElement =
				!active ||
				active === document.body ||
				active === document.documentElement
					? null
					: active;
			const activeIsBody = activeElement === null;
			return {
				url: location.href,
				triggerVisible: Boolean(element && api.isVisible(element)),
				expanded: element?.getAttribute("aria-expanded") ?? null,
				popups,
				modalPopups,
				controlledPopupMark,
				controlsVisible: hasAriaControls ? controlledVisible : null,
				blockedByModal,
				controls,
				activeMark: activeElement ? api.mark(activeElement) : null,
				activeKey: !activeElement
					? null
					: `${api.stableSelector(activeElement)}|${(
							activeElement.getAttribute("aria-label") ??
							(activeElement as HTMLElement).innerText ??
							""
						)
							.replace(/\s+/g, " ")
							.trim()
							.slice(0, 50)}`,
				activeIsBody,
			};
		},
		{
			mark: trigger?.mark ?? null,
			popupSelector: POPUP_SELECTOR,
			key: trigger?.key ?? null,
			attrSelector: TRIGGER_ATTR_SELECTOR,
			roleSelector: TRIGGER_ROLE_SELECTOR,
		},
	);
}

function opened(before: Observation, after: Observation): string[] {
	return after.popups.filter((mark) => !before.popups.includes(mark));
}

function closedPopups(before: Observation, after: Observation): string[] {
	return before.popups.filter((mark) => !after.popups.includes(mark));
}

function changed(before: Observation, after: Observation): boolean {
	return (
		before.url !== after.url ||
		before.expanded !== after.expanded ||
		before.controlsVisible !== after.controlsVisible ||
		opened(before, after).length > 0 ||
		closedPopups(before, after).length > 0
	);
}

function controlsMatch(
	expected: readonly ControlSnapshot[],
	actual: readonly ControlSnapshot[],
): boolean {
	if (expected.length !== actual.length) {
		return false;
	}
	const actualByMark = new Map(actual.map((entry) => [entry.mark, entry]));
	return expected.every((entry) => {
		const current = actualByMark.get(entry.mark);
		return (
			current !== undefined &&
			current.expanded === entry.expanded &&
			current.controlsVisible === entry.controlsVisible
		);
	});
}

function isPageRestored(
	before: Observation,
	after: Observation,
	allowRemountedPopups: boolean,
): boolean {
	if (
		before.url !== after.url ||
		before.expanded !== after.expanded ||
		before.controlsVisible !== after.controlsVisible ||
		!controlsMatch(before.controls, after.controls)
	) {
		return false;
	}
	if (allowRemountedPopups) {
		return before.popups.length === after.popups.length;
	}
	return (
		opened(before, after).length === 0 &&
		closedPopups(before, after).length === 0
	);
}

type ActivationMethod = "Enter" | " " | "click";

interface ActivationResult {
	after: Observation;
	method: ActivationMethod | null;
	focusFailed: boolean;
	blockedByModal: boolean;
	keyboardFailed: boolean;
}

async function activateTrigger(
	context: CheckContext,
	trigger: Trigger,
	before: Observation,
): Promise<ActivationResult> {
	const {page} = context;
	if (before.blockedByModal) {
		return {
			after: before,
			method: null,
			focusFailed: true,
			blockedByModal: true,
			keyboardFailed: false,
		};
	}
	let focusFailed = false;
	for (const key of ["Enter", " "] as const) {
		if (!(await focusTrigger(context, trigger.mark))) {
			focusFailed = true;
			break;
		}
		await page.keyboard.press(key);
		await settle(page, 450);
		const after = await observe(context, trigger);
		if (changed(before, after)) {
			return {
				after,
				method: key,
				focusFailed: false,
				blockedByModal: false,
				keyboardFailed: false,
			};
		}
	}
	const locator = page.locator(`[data-a11y-audit-id="${trigger.mark}"]`);
	await locator.click({timeout: 1500}).catch(() => undefined);
	await settle(page, 450);
	const after = await observe(context, trigger);
	if (changed(before, after)) {
		return {
			after,
			method: "click",
			focusFailed,
			blockedByModal: false,
			keyboardFailed: true,
		};
	}
	return {
		after,
		method: null,
		focusFailed,
		blockedByModal: false,
		keyboardFailed: false,
	};
}

async function triggerWithMethod(
	context: CheckContext,
	trigger: Trigger,
	method: ActivationMethod,
): Promise<void> {
	const {page} = context;
	if (method === "click") {
		const locator = page.locator(`[data-a11y-audit-id="${trigger.mark}"]`);
		await locator.click({timeout: 1500}).catch(() => undefined);
		await settle(page, 400);
		return;
	}
	if (await focusTrigger(context, trigger.mark)) {
		await page.keyboard.press(method);
		await settle(page, 400);
	}
}

async function focusTrigger(
	context: CheckContext,
	mark: string,
): Promise<boolean> {
	return context.page.evaluate((id) => {
		const api = window.__mapsightA11y!;
		const element = api.byMark(id) as HTMLElement | null;
		element?.focus();
		return Boolean(element) && api.deepActiveElement() === element;
	}, mark);
}

async function popupInfo(context: CheckContext, mark: string) {
	return context.page.evaluate((id) => {
		const api = window.__mapsightA11y!;
		const popup = api.byMark(id);
		if (!popup) {
			return null;
		}
		const domPath = (element: Element): string => {
			const parts: string[] = [];
			let current: Element | null = element;
			while (current) {
				const tag = current.tagName.toLowerCase();
				let index = 1;
				let sibling = current.previousElementSibling;
				while (sibling) {
					if (sibling.tagName === current.tagName) {
						index += 1;
					}
					sibling = sibling.previousElementSibling;
				}
				const parent: Element | null = current.parentElement;
				if (parent) {
					parts.unshift(`${tag}:nth-of-type(${index})`);
					current = parent;
					continue;
				}
				const root = current.getRootNode();
				if (root instanceof ShadowRoot) {
					parts.unshift(`::shadow/${tag}:nth-of-type(${index})`);
					current = root.host;
					continue;
				}
				parts.unshift(tag);
				break;
			}
			return parts.join(">");
		};
		const active = api.deepActiveElement();
		return {
			key: domPath(popup),
			info: api.describe(popup),
			dialogLike: popup.matches(
				'dialog, [role="dialog"], [role="alertdialog"]',
			),
			modal:
				popup.matches(":modal") ||
				popup.getAttribute("aria-modal") === "true",
			focusInside: Boolean(active && popup.contains(active)),
		};
	}, mark);
}

interface OpenDialogInfo {
	mark: string;
	key: string;
	focusInside: boolean;
	deferToTrigger: boolean;
	controllingTrigger: Trigger | null;
}

async function collectOpenDialogs(
	context: CheckContext,
): Promise<OpenDialogInfo[]> {
	return context.page.evaluate(
		({dialogSelector, popupSelector, attrSelector, roleSelector}) => {
			const api = window.__mapsightA11y!;
			const domPath = (element: Element): string => {
				const parts: string[] = [];
				let current: Element | null = element;
				while (current) {
					const tag = current.tagName.toLowerCase();
					let index = 1;
					let sibling = current.previousElementSibling;
					while (sibling) {
						if (sibling.tagName === current.tagName) {
							index += 1;
						}
						sibling = sibling.previousElementSibling;
					}
					const parent: Element | null = current.parentElement;
					if (parent) {
						parts.unshift(`${tag}:nth-of-type(${index})`);
						current = parent;
						continue;
					}
					const root = current.getRootNode();
					if (root instanceof ShadowRoot) {
						parts.unshift(`::shadow/${tag}:nth-of-type(${index})`);
						current = root.host;
						continue;
					}
					parts.unshift(tag);
					break;
				}
				return parts.join(">");
			};
			const visiblePopups = [
				...document.querySelectorAll(popupSelector),
			].filter((popup) => api.isVisible(popup));
			const modalElements = [
				...document.querySelectorAll(':modal, [aria-modal="true"]'),
			].filter((modal) => api.isVisible(modal));
			const root = api.root();
			const triggers = root
				? [...root.querySelectorAll(attrSelector)].filter(
						(element) =>
							element.matches(roleSelector) &&
							api.isVisible(element) &&
							!(element as HTMLButtonElement).disabled &&
							element.getAttribute("aria-disabled") !== "true",
					)
				: [];
			const associatedPopupOf = (element: Element): Element | null => {
				const controlsIds = (
					element.getAttribute("aria-controls") ?? ""
				)
					.trim()
					.split(/\s+/)
					.filter(Boolean);
				if (controlsIds.length > 0) {
					const controlledPopups = controlsIds
						.map((id) => document.getElementById(id))
						.filter(
							(target): target is HTMLElement =>
								target !== null &&
								api.isVisible(target) &&
								target.matches(popupSelector),
						);
					return (
						controlledPopups.find((target) =>
							target.matches(
								'dialog, [role="dialog"], [role="alertdialog"]',
							),
						) ??
						controlledPopups[0] ??
						null
					);
				}
				const ownsIds = (element.getAttribute("aria-owns") ?? "")
					.trim()
					.split(/\s+/)
					.filter(Boolean);
				const ownedPopups = ownsIds
					.map((id) => document.getElementById(id))
					.filter(
						(target): target is HTMLElement =>
							target !== null &&
							api.isVisible(target) &&
							target.matches(popupSelector),
					);
				const elementId = element.id;
				return (
					ownedPopups.find((target) =>
						target.matches(
							'dialog, [role="dialog"], [role="alertdialog"]',
						),
					) ??
					ownedPopups[0] ??
					visiblePopups.find(
						(popup) =>
							element.contains(popup) ||
							Boolean(
								elementId &&
								(popup.getAttribute("aria-labelledby") ?? "")
									.trim()
									.split(/\s+/)
									.includes(elementId),
							),
					) ??
					null
				);
			};
			const active = api.deepActiveElement();
			return [...document.querySelectorAll(dialogSelector)]
				.filter((dialog) => api.isVisible(dialog))
				.map((dialog) => {
					const controller =
						triggers.find(
							(candidate) =>
								!dialog.contains(candidate) &&
								associatedPopupOf(candidate) === dialog,
						) ?? null;
					let deferToTrigger = false;
					let controllingTrigger: Trigger | null = null;
					if (controller) {
						const blockedByModal = Boolean(
							controller.closest("[inert]") ||
							modalElements.some(
								(modal) => !modal.contains(controller),
							),
						);
						const expanded =
							controller.getAttribute("aria-expanded");
						const hasAriaControls = Boolean(
							(controller.getAttribute("aria-controls") ?? "")
								.trim()
								.split(/\s+/)
								.filter(Boolean).length,
						);
						const initiallyExpanded =
							expanded === "true" ||
							(expanded === null && hasAriaControls);
						if (!blockedByModal && initiallyExpanded) {
							deferToTrigger = true;
						} else if (blockedByModal) {
							const info = api.describe(controller);
							const label = (
								controller.getAttribute("aria-label") ??
								(controller as HTMLElement).innerText ??
								""
							)
								.replace(/\s+/g, " ")
								.trim()
								.slice(0, 50);
							controllingTrigger = {
								key: `${info.selector}|${label}`,
								mark: api.mark(controller),
								info,
								expanded,
								haspopup:
									controller.getAttribute("aria-haspopup"),
								label,
							};
						}
					}
					return {
						mark: api.mark(dialog),
						key: domPath(dialog),
						focusInside: Boolean(active && dialog.contains(active)),
						deferToTrigger,
						controllingTrigger,
					};
				});
		},
		{
			dialogSelector: DIALOG_SELECTOR,
			popupSelector: POPUP_SELECTOR,
			attrSelector: TRIGGER_ATTR_SELECTOR,
			roleSelector: TRIGGER_ROLE_SELECTOR,
		},
	);
}

async function checkModalContainment(
	context: CheckContext,
	popup: NonNullable<Awaited<ReturnType<typeof popupInfo>>>,
	popupMark: string,
	label: string,
): Promise<void> {
	const {page} = context;
	for (let index = 0; index < 25; index++) {
		await page.keyboard.press("Tab");
		await settle(page, 30);
		const inside = await page.evaluate((id) => {
			const api = window.__mapsightA11y!;
			const container = api.byMark(id);
			const active = api.deepActiveElement();
			// body = focus went to the browser UI, which a modal allows
			if (!active || active === document.body) {
				return true;
			}
			return Boolean(container?.contains(active));
		}, popupMark);
		if (!inside) {
			reportRule(
				context,
				"dialog/focus-containment",
				popup.info,
				`Tab ${index + 1} moved focus out of the open modal dialog ("${label}").`,
			);
			break;
		}
	}
}

async function focusInsidePopup(
	context: CheckContext,
	popupMark: string,
	preferredMark: string | null,
): Promise<void> {
	await context.page.evaluate(
		({id, preferred}) => {
			const api = window.__mapsightA11y!;
			const popup = api.byMark(id) as HTMLElement | null;
			if (!popup) {
				return;
			}
			if (preferred) {
				const target = api.byMark(preferred) as HTMLElement | null;
				if (target && popup.contains(target)) {
					if (api.deepActiveElement() !== target) {
						target.focus();
					}
					return;
				}
			}
			const active = api.deepActiveElement();
			if (active && popup.contains(active)) {
				return;
			}
			const focusable = popup.querySelector<HTMLElement>(
				'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
			);
			if (focusable) {
				focusable.focus();
			} else {
				popup.focus();
			}
		},
		{id: popupMark, preferred: preferredMark},
	);
}

function findExistingPopupMark(obs: Observation): string | undefined {
	// Only associate a pre-existing visible popup with a trigger when an
	// explicit relationship (aria-controls, aria-owns, DOM containment, or
	// aria-labelledby when aria-controls is absent) was established.
	// Unrelated open dialogs are audited on their own without blaming
	// expanded disclosure controls.
	return obs.controlledPopupMark ?? undefined;
}

/**
 * Audits a dialog/popup that is already open (e.g. an initially open native
 * modal `<dialog>` whose external trigger is inert) without requiring
 * `focusTrigger` to succeed first.
 */
async function auditAlreadyOpenPopup(
	context: CheckContext,
	trigger: Trigger | null,
	popupMark: string,
	before: Observation,
	onOpen: (label: string) => Promise<void>,
	initialFocusInside?: boolean,
): Promise<boolean> {
	const {page} = context;
	const popup = await popupInfo(context, popupMark);
	if (!popup) {
		return false;
	}
	const label =
		trigger?.label || trigger?.info.selector || popup.info.selector;
	const reportTarget = trigger
		? {...trigger.info, name: trigger.label}
		: popup.info;

	if (popup.dialogLike) {
		const ax = await axOfMark(context, popupMark);
		if (ax && !ax.name) {
			reportRule(
				context,
				"dialog/name",
				popup.info,
				trigger
					? `Dialog opened by "${trigger.label}" has no accessible name.`
					: "Initially open dialog has no accessible name.",
			);
		}
	}
	const focusInside = initialFocusInside ?? popup.focusInside;
	if (!focusInside && (popup.modal || trigger?.haspopup === "dialog")) {
		reportRule(
			context,
			"dialog/initial-focus",
			reportTarget,
			trigger
				? `After opening "${trigger.label}", focus stays outside the ${popup.modal ? "modal " : ""}dialog.`
				: `Initially open ${popup.modal ? "modal " : ""}dialog does not contain focus.`,
			popup.modal ? {} : {status: "needs-review", impact: "moderate"},
		);
	}

	await onOpen(label);

	if (popup.modal) {
		await checkModalContainment(context, popup, popupMark, label);
	}

	await focusInsidePopup(context, popupMark, before.activeMark);
	await page.keyboard.press("Escape");
	await settle(page, 400);
	const closed = await observe(context, trigger);
	const visuallyStillOpen =
		closed.popups.includes(popupMark) || closed.controlsVisible === true;

	if (visuallyStillOpen) {
		reportRule(
			context,
			"dialog/escape",
			reportTarget,
			trigger
				? `Escape left the popup of "${trigger.label}" open.`
				: `Escape left the initially open ${popup.modal ? "modal " : ""}dialog open.`,
			// an always-visible non-modal dialog without a trigger may be
			// intentionally persistent
			trigger || popup.modal
				? {}
				: {status: "needs-review", impact: "moderate"},
		);
		return isPageRestored(before, closed, true);
	}

	if (trigger && closed.expanded === "true") {
		reportRule(
			context,
			"dialog/expanded-state",
			reportTarget,
			`After closing "${trigger.label}" with Escape, aria-expanded is still "true".`,
		);
	}
	if (trigger) {
		const returned =
			closed.activeMark === trigger.mark ||
			closed.activeKey === trigger.key;
		if (!returned) {
			reportRule(
				context,
				"dialog/focus-return",
				reportTarget,
				closed.activeIsBody
					? `After closing "${trigger.label}" with Escape, focus is lost (document body).`
					: `After closing "${trigger.label}" with Escape, focus moved to ${closed.activeKey?.split("|")[0]} instead of the trigger.`,
				closed.activeIsBody ? {} : {impact: "moderate"},
			);
		}
		const reopen = await activateTrigger(context, trigger, closed);
		if (reopen.method && isPageRestored(before, reopen.after, true)) {
			return true;
		}
	}
	return false;
}

async function auditOpenDialogs(
	context: CheckContext,
	onOpen: (label: string) => Promise<void>,
	tested: Set<string>,
	testedPopups: Set<string>,
	initialFocusByKey: Map<string, boolean>,
	deferControlled: boolean,
): Promise<void> {
	for (let round = 0; round < context.config.maxDialogTriggers; round++) {
		const openDialogs = await collectOpenDialogs(context);
		const next = openDialogs.find(
			(candidate) =>
				!testedPopups.has(candidate.key) &&
				(!deferControlled || !candidate.deferToTrigger),
		);
		if (!next) {
			return;
		}
		testedPopups.add(next.key);
		if (next.controllingTrigger) {
			tested.add(next.controllingTrigger.key);
		}
		let restored = false;
		try {
			const before = await observe(context, next.controllingTrigger);
			restored =
				(await auditAlreadyOpenPopup(
					context,
					next.controllingTrigger,
					next.mark,
					before,
					onOpen,
					initialFocusByKey.get(next.key),
				)) &&
				isPageRestored(
					before,
					await observe(context, next.controllingTrigger),
					true,
				);
		} catch (error) {
			context.note(
				`dialogs: ${next.key}: ${(error as Error).message.split("\n")[0]}`,
			);
		}
		if (!restored) {
			await context.reload();
		}
	}
}

/**
 * For every aria-expanded / aria-haspopup trigger in the integration: opens it
 * with the keyboard, checks state, name, focus placement and containment,
 * runs `onOpen` (axe) on the open state, closes it with Escape and checks
 * that focus returns. Also audits initially open dialogs whose trigger is
 * inert or absent.
 */
export async function dialogContract(
	context: CheckContext,
	onOpen: (label: string) => Promise<void>,
): Promise<void> {
	const tested = new Set<string>();
	const testedPopups = new Set<string>();
	// Snapshot initial focus placement of every initially open dialog before
	// interacting with any dialog or trigger so later focus moves cannot mask
	// missing initial focus (or cause false failures on a second open dialog).
	const initialFocusByKey = new Map(
		(await collectOpenDialogs(context)).map((dialog) => [
			dialog.key,
			dialog.focusInside,
		]),
	);

	// Audit initially open dialogs before touching triggers so internal or
	// sibling trigger interactions cannot move focus into a dialog and mask
	// missing initial focus.
	await auditOpenDialogs(
		context,
		onOpen,
		tested,
		testedPopups,
		initialFocusByKey,
		true,
	);

	for (let round = 0; round < context.config.maxDialogTriggers; round++) {
		const triggers = await collectTriggers(context);
		const trigger = triggers.find(
			(candidate) => !tested.has(candidate.key),
		);
		if (!trigger) {
			break;
		}
		tested.add(trigger.key);
		const snapshot = await observe(context, null);
		let restored = false;
		try {
			restored = await testTrigger(
				context,
				trigger,
				onOpen,
				testedPopups,
				initialFocusByKey,
			);
			if (restored) {
				// The trigger-level check only looks at its own state; verify that
				// no other control (e.g. a single-select accordion sibling) or
				// popup drifted from the state before this trigger was tested.
				restored = isPageRestored(
					snapshot,
					await observe(context, null),
					true,
				);
			}
		} catch (error) {
			context.note(
				`dialogs: ${trigger.label || trigger.info.selector}: ${(error as Error).message.split("\n")[0]}`,
			);
		}
		if (!restored) {
			await context.reload();
		}
	}

	// Audit any initially open visible dialog that was deferred to a trigger
	// which did not end up covering it.
	await auditOpenDialogs(
		context,
		onOpen,
		tested,
		testedPopups,
		initialFocusByKey,
		false,
	);
}

async function testTrigger(
	context: CheckContext,
	trigger: Trigger,
	onOpen: (label: string) => Promise<void>,
	testedPopups: Set<string>,
	initialFocusByKey: Map<string, boolean>,
): Promise<boolean> {
	const {page} = context;
	const element = {...trigger.info, name: trigger.label};
	const before = await observe(context, trigger);
	const initiallyExpanded =
		before.expanded === "true" ||
		(before.expanded === null && before.controlsVisible === true);
	const beforeControlledPopupKey =
		initiallyExpanded && before.controlledPopupMark
			? (await popupInfo(context, before.controlledPopupMark))?.key
			: undefined;

	let baseline = before;
	let reportedActivationKey = false;
	if (before.blockedByModal && !before.controlledPopupMark) {
		// Inert behind an unrelated open modal: nothing to exercise now. The
		// modal itself is audited separately, without a guessed trigger.
		return true;
	}
	if (initiallyExpanded || before.blockedByModal) {
		const collapse = await activateTrigger(context, trigger, before);
		if (!collapse.method) {
			const existingPopupMark = findExistingPopupMark(before);
			if (existingPopupMark) {
				const existingPopup = await popupInfo(
					context,
					existingPopupMark,
				);
				if (existingPopup) {
					const popupKey = existingPopup.key;
					if (testedPopups.has(popupKey)) {
						return true;
					}
					testedPopups.add(popupKey);
					return auditAlreadyOpenPopup(
						context,
						trigger,
						existingPopupMark,
						before,
						onOpen,
						initialFocusByKey.get(popupKey),
					);
				}
			}
			if (collapse.focusFailed) {
				context.note(
					`dialogs: "${trigger.label || trigger.info.selector}" is expanded but could neither be focused nor collapsed; its contract was not checked.`,
					false,
				);
			}
			// Nothing reacted; the caller verifies that the page is unchanged.
			return true;
		}
		if (collapse.keyboardFailed) {
			reportRule(
				context,
				"dialog/activation-key",
				element,
				collapse.focusFailed
					? `"${trigger.label}" reacts to click, but cannot receive keyboard focus.`
					: `"${trigger.label}" reacts to click, but neither Enter nor Space does anything.`,
			);
			reportedActivationKey = true;
		}
		if (collapse.after.url !== before.url) {
			return false;
		}
		if (trigger.expanded !== null && collapse.after.expanded !== "false") {
			reportRule(
				context,
				"dialog/expanded-state",
				element,
				`After closing, aria-expanded is "${collapse.after.expanded}".`,
			);
			await triggerWithMethod(context, trigger, collapse.method);
			const restored = await observe(context, trigger);
			return isPageRestored(before, restored, true);
		}
		baseline = collapse.after;
	}

	const open = await activateTrigger(context, trigger, baseline);
	if (!open.method) {
		if (open.focusFailed) {
			context.note(
				`dialogs: "${trigger.label || trigger.info.selector}" could neither be focused nor activated; its contract was not checked.`,
				false,
			);
		}
		// untouched if initially closed (verified by the caller); needs
		// recovery if we collapsed it and cannot reopen it
		return !initiallyExpanded;
	}
	if (open.keyboardFailed && !reportedActivationKey) {
		reportRule(
			context,
			"dialog/activation-key",
			element,
			open.focusFailed
				? `"${trigger.label}" opens on click, but cannot receive keyboard focus.`
				: `"${trigger.label}" opens on click, but neither Enter nor Space does anything.`,
		);
	}
	const after = open.after;
	if (after.url !== baseline.url) {
		return false;
	}

	const newPopups = opened(baseline, after);
	let popup: Awaited<ReturnType<typeof popupInfo>> = null;
	let popupMark: string | undefined;
	for (const mark of newPopups) {
		const info = await popupInfo(context, mark);
		if (info && (!popup || (info.dialogLike && !popup.dialogLike))) {
			popup = info;
			popupMark = mark;
		}
	}
	if (popup) {
		testedPopups.add(popup.key);
		if (beforeControlledPopupKey) {
			testedPopups.add(beforeControlledPopupKey);
		}
	}
	const isPopup = Boolean(trigger.haspopup) || Boolean(popup);

	if (trigger.expanded !== null && after.expanded !== "true") {
		reportRule(
			context,
			"dialog/expanded-state",
			element,
			`After opening, aria-expanded is "${after.expanded}".`,
		);
	}

	if (popup && popupMark) {
		if (popup.dialogLike) {
			const ax = await axOfMark(context, popupMark);
			if (ax && !ax.name) {
				reportRule(
					context,
					"dialog/name",
					popup.info,
					`Dialog opened by "${trigger.label}" has no accessible name.`,
				);
			}
		}
		if (
			!popup.focusInside &&
			(popup.modal || trigger.haspopup === "dialog")
		) {
			reportRule(
				context,
				"dialog/initial-focus",
				element,
				`After opening "${trigger.label}", focus stays outside the ${popup.modal ? "modal " : ""}dialog.`,
				popup.modal ? {} : {status: "needs-review", impact: "moderate"},
			);
		}
	}

	await onOpen(trigger.label || trigger.info.selector);

	if (popup?.modal && popupMark) {
		await checkModalContainment(
			context,
			popup,
			popupMark,
			trigger.label || trigger.info.selector,
		);
	}

	// press Escape where the user would be: on the element focused at opening
	if (after.activeMark) {
		await page.evaluate((mark) => {
			const api = window.__mapsightA11y!;
			const element = api.byMark(mark) as HTMLElement | null;
			if (element && api.deepActiveElement() !== element) {
				element.focus();
			}
		}, after.activeMark);
	}
	await page.keyboard.press("Escape");
	await settle(page, 400);
	let closed = await observe(context, trigger);

	if (
		after.triggerVisible &&
		!closed.triggerVisible &&
		closedPopups(baseline, closed).length > 0
	) {
		// Escape dismissed an enclosing popup/dialog (hiding this internal
		// trigger along with its controlled region) rather than closing the
		// trigger's own disclosure; request recovery without false failures.
		return false;
	}

	// Judge visual openness separately from aria-expanded so a stale
	// aria-expanded="true" on a visually closed dialog is reported as
	// dialog/expanded-state and still runs focus-return checks.
	const hasVisualTarget =
		popupMark !== undefined || after.controlsVisible === true;
	const visuallyStillOpen =
		(popupMark !== undefined && closed.popups.includes(popupMark)) ||
		closed.controlsVisible === true;
	const stillOpen = hasVisualTarget
		? visuallyStillOpen
		: closed.expanded === "true";

	if (stillOpen) {
		if (isPopup) {
			reportRule(
				context,
				"dialog/escape",
				element,
				`Escape left the popup of "${trigger.label}" open.`,
			);
		}
		if (initiallyExpanded) {
			return isPageRestored(before, closed, true);
		}
		// close it the way it was opened
		await triggerWithMethod(context, trigger, open.method);
		closed = await observe(context, trigger);
		return isPageRestored(before, closed, false);
	}

	if (closed.expanded === "true") {
		reportRule(
			context,
			"dialog/expanded-state",
			element,
			`After closing "${trigger.label}" with Escape, aria-expanded is still "true".`,
		);
	}

	if (isPopup) {
		const returned =
			closed.activeMark === trigger.mark ||
			closed.activeKey === trigger.key;
		if (!returned) {
			reportRule(
				context,
				"dialog/focus-return",
				element,
				closed.activeIsBody
					? `After closing "${trigger.label}" with Escape, focus is lost (document body).`
					: `After closing "${trigger.label}" with Escape, focus moved to ${closed.activeKey?.split("|")[0]} instead of the trigger.`,
				closed.activeIsBody ? {} : {impact: "moderate"},
			);
		}
	}
	if (initiallyExpanded) {
		await triggerWithMethod(context, trigger, open.method);
		const restored = await observe(context, trigger);
		return isPageRestored(before, restored, true);
	}
	return isPageRestored(before, closed, false);
}
