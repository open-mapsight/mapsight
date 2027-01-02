import {type ReactNode, useEffect, useId, useRef, useState} from "react";

import Button from "@mapsight/ui/components/button";
import Modal from "@mapsight/ui/components/modal";
import NativeDialog from "@mapsight/ui/components/native-dialog";
import PopoverDialog from "@mapsight/ui/components/popover-dialog";
import {configureReactModalAppElement} from "@mapsight/ui/react-modal-app-element";

function PlusIcon() {
	return (
		<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
			<path
				d="M8 3v10M3 8h10"
				fill="none"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
			/>
		</svg>
	);
}

function Section({title, children}: {title: string; children: ReactNode}) {
	const id = useId();
	return (
		<section aria-labelledby={id} className="surfaces-demo__section">
			<h2 id={id}>{title}</h2>
			{children}
		</section>
	);
}

function ButtonRow({disabled = false}: {disabled?: boolean}) {
	return (
		<div className="surfaces-demo__row">
			<Button variant="primary" disabled={disabled}>
				Apply
			</Button>
			<Button variant="secondary" disabled={disabled}>
				Cancel
			</Button>
			<Button variant="quiet" disabled={disabled}>
				More options
			</Button>
			<Button variant="icon" label="Zoom in" disabled={disabled}>
				<PlusIcon />
			</Button>
			<Button variant="close" label="Close" disabled={disabled} />
		</div>
	);
}

function SurfaceCard() {
	const titleId = useId();
	return (
		<div
			className="ms3-surface surfaces-demo__card"
			role="group"
			aria-labelledby={titleId}
		>
			<header className="ms3-surface__header">
				<h3 id={titleId} className="ms3-surface__title">
					Surface title
				</h3>
				<Button
					variant="close"
					label="Close surface"
					className="ms3-surface__close"
				/>
			</header>
			<div className="ms3-surface__body">
				<p>
					Header, body and footer share one border, radius and shadow.
					Hosts restyle every surface through the
					<code> --ms3-surface-*</code> tokens.
				</p>
			</div>
			<footer className="ms3-surface__footer">
				<Button variant="primary">Apply</Button>
				<Button variant="secondary">Cancel</Button>
			</footer>
		</div>
	);
}

function SurfaceMenu() {
	return (
		<div className="ms3-surface surfaces-demo__menu">
			<ul>
				{["Measure distance", "Share location", "Print map"].map(
					(label) => (
						<li key={label}>
							<button
								type="button"
								className="ms3-surface__menu-item"
							>
								{label}
							</button>
						</li>
					),
				)}
			</ul>
		</div>
	);
}

function ModalExample() {
	const [isOpen, setOpen] = useState(false);
	return (
		<>
			<Button onClick={() => setOpen(true)}>Open modal</Button>
			<Modal
				isOpen={isOpen}
				onRequestClose={() => setOpen(false)}
				headline="Modal title"
				closeLabel="Close modal"
			>
				<div className="ms3-surface__body">
					<p>
						<code>Modal</code>, a react-modal dialog.
					</p>
				</div>
			</Modal>
		</>
	);
}

function NativeDialogExample() {
	const [isOpen, setOpen] = useState(false);
	return (
		<>
			<Button onClick={() => setOpen(true)}>Open native dialog</Button>
			<NativeDialog
				isOpen={isOpen}
				onClose={() => setOpen(false)}
				title="Native dialog title"
				closeLabel="Close dialog"
				className="surfaces-demo__native-dialog"
			>
				<p>
					<code>NativeDialog</code>. Without the flag it is an
					unstyled shell that the host styles.
				</p>
				<div className="surfaces-demo__row">
					<Button variant="primary" onClick={() => setOpen(false)}>
						Done
					</Button>
				</div>
			</NativeDialog>
		</>
	);
}

function PopoverDialogExample() {
	const triggerRef = useRef<HTMLButtonElement>(null);
	const [isOpen, setOpen] = useState(false);
	return (
		<>
			<Button ref={triggerRef} onClick={() => setOpen(true)}>
				Open popover
			</Button>
			<PopoverDialog
				triggerRef={triggerRef}
				isOpen={isOpen}
				onClose={() => setOpen(false)}
				title="Popover title"
				closeLabel="Close popover"
				placement="bottom start"
			>
				<div className="ms3-surface__body">
					<p>
						<code>PopoverDialog</code>, a non-modal dialog.
					</p>
				</div>
			</PopoverDialog>
		</>
	);
}

export function SurfacesPage() {
	useEffect(() => configureReactModalAppElement("#root"), []);
	return (
		<div className="demos-page surfaces-demo">
			<h1>Surfaces and buttons</h1>
			<p>
				Shared building blocks from <code>@mapsight/ui</code>. Existing
				overlays adopt them when the host sets{" "}
				<code>$ms3-future-v8-unifiedSurfaces: true</code>.
			</p>
			<Section title="Buttons">
				<ButtonRow />
				<ButtonRow disabled />
			</Section>
			<Section title="Surface">
				<div className="surfaces-demo__row surfaces-demo__row--top">
					<SurfaceCard />
					<SurfaceMenu />
					<span className="ms3-surface ms3-surface--tooltip">
						Tooltip label
					</span>
				</div>
			</Section>
			<Section title="Dialogs">
				<div className="surfaces-demo__row">
					<ModalExample />
					<NativeDialogExample />
					<PopoverDialogExample />
				</div>
			</Section>
		</div>
	);
}
