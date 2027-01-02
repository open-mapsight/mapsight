import assert from "node:assert/strict";
import {after, before, describe, it} from "node:test";

import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import type ReactModal from "react-modal";

import {type ViteDevServer, createServer} from "vite";

import type {ModalProps} from "./Modal.tsx";

const STUB_REACT_MODAL_ID = "\0stub-react-modal";

type CapturedReactModalProps = ReactModal.Props & {
	children?: React.ReactNode;
};

describe("Modal", () => {
	let server: ViteDevServer;
	let Modal: React.ComponentType<ModalProps>;
	const captured: {props?: CapturedReactModalProps} = {};
	const getCapturedProps = (): CapturedReactModalProps | undefined =>
		captured.props;

	before(async () => {
		(
			globalThis as {
				__captureReactModalProps?: (
					props: CapturedReactModalProps,
				) => void;
			}
		).__captureReactModalProps = (props) => {
			captured.props = props;
		};

		server = await createServer({
			configFile: false,
			optimizeDeps: {noDiscovery: true},
			server: {middlewareMode: true, ws: false},
			ssr: {noExternal: ["react-modal"]},
			appType: "custom",
			logLevel: "error",
			plugins: [
				{
					name: "stub-react-modal-for-ssr-tests",
					enforce: "pre",
					resolveId(source) {
						if (source === "react-modal") {
							return STUB_REACT_MODAL_ID;
						}
						return null;
					},
					load(id) {
						if (id === STUB_REACT_MODAL_ID) {
							return `
								import React from "react";
								export default function StubReactModal(props) {
									globalThis.__captureReactModalProps?.(props);
									if (!props.isOpen) return null;
									return React.createElement(
										"div",
										{
											role: props.role,
											"aria-label": props.contentLabel,
											"aria-labelledby": props.aria?.labelledby,
											"aria-modal": props.aria?.modal ? "true" : undefined,
											className: props.className,
										},
										props.children,
									);
								}
							`;
						}
						return null;
					},
				},
			],
		});

		const mod = (await server.ssrLoadModule(
			"/src/js/components/vector-editor/Modal.tsx",
		)) as {default: React.ComponentType<ModalProps>};
		Modal = mod.default;
	});

	after(async () => {
		Reflect.deleteProperty(globalThis, "__captureReactModalProps");
		await server?.close();
	});

	it("renders accessible dialog role, modal aria attributes, linked h2 title, and close button", () => {
		captured.props = undefined;
		const html = renderToStaticMarkup(
			React.createElement(
				Modal,
				{
					isOpen: true,
					setIsOpen: () => {},
					title: "Versionsgeschichte",
				},
				React.createElement("p", null, "Inhalt"),
			),
		);

		const modalProps = getCapturedProps();
		assert.ok(modalProps);
		assert.equal(modalProps.role, "dialog");
		assert.equal(modalProps.contentLabel, "Versionsgeschichte");
		assert.equal(modalProps.aria?.modal, true);
		assert.equal(modalProps.shouldCloseOnEsc, true);
		assert.equal(modalProps.shouldCloseOnOverlayClick, true);
		assert.equal(modalProps.shouldFocusAfterRender, true);
		assert.equal(modalProps.shouldReturnFocusAfterClose, true);

		const titleId = modalProps.aria?.labelledby;
		assert.ok(titleId);
		assert.match(html, /role="dialog"/);
		assert.match(html, /aria-modal="true"/);
		assert.match(html, /aria-label="Versionsgeschichte"/);
		assert.ok(html.includes(`aria-labelledby="${titleId}"`));
		assert.ok(
			html.includes(
				`<h2 id="${titleId}" class="ms3-vector-editor-modal__title">Versionsgeschichte</h2>`,
			),
		);
		assert.doesNotMatch(html, /<h1\b/);
		assert.match(
			html,
			/<button type="button" class="ms3-vector-editor-modal__close-button">/,
		);
		assert.match(html, /Fenster schließen/);
		assert.match(
			html,
			/<div class="ms3-vector-editor-modal__content"><p>Inhalt<\/p><\/div>/,
		);
	});

	it("closes via setIsOpen(false) and forwards onRequestClose on Escape request", () => {
		captured.props = undefined;
		const openStates: boolean[] = [];
		let customCloseCalls = 0;

		renderToStaticMarkup(
			React.createElement(
				Modal,
				{
					isOpen: true,
					setIsOpen: (next) => openStates.push(next),
					onRequestClose: () => {
						customCloseCalls += 1;
					},
					title: "Hilfe",
				},
				"Text",
			),
		);

		const onRequestClose = getCapturedProps()?.onRequestClose;
		assert.ok(onRequestClose);
		const escapeEvent = {
			key: "Escape",
			code: "Escape",
			keyCode: 27,
		} as unknown as React.KeyboardEvent;
		onRequestClose(escapeEvent);

		assert.deepEqual(openStates, [false]);
		assert.equal(customCloseCalls, 1);
	});
});
