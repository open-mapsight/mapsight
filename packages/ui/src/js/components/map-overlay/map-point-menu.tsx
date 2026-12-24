import {type Key, useState} from "react";
import {
	OverlayContainer,
	OverlayProvider,
	UNSAFE_PortalProvider as PortalProvider,
} from "react-aria";
import {
	Button,
	Menu,
	MenuItem,
	MenuTrigger,
	Popover,
	SubmenuTrigger,
} from "react-aria-components";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";

import type {ResolvedNavTarget} from "../place-actions/types";

const MENU_OFFSET_X = 16;
const MENU_OFFSET_Y = 12;

export type MapPointMenuProps = {
	/** Where the menu opens, relative to the viewport. */
	x: number;
	y: number;
	showCrosshair: boolean;
	fromTargets: ResolvedNavTarget[];
	toTargets: ResolvedNavTarget[];
	/** A new key replaces an open menu instead of moving it. */
	menuKey: number;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
	shouldCloseOnInteractOutside: () => boolean;
	onAction: (key: Key) => void;
};

/**
 * The menu of `MapPointContextMenu`, which loads it when it opens first.
 *
 * Its popovers would be children of the `body`, which the full map view makes
 * inert. In the marked container they stay usable, like everything else there.
 */
export default function MapPointMenu({
	x,
	y,
	showCrosshair,
	fromTargets,
	toTargets,
	menuKey,
	isOpen,
	onOpenChange,
	shouldCloseOnInteractOutside,
	onAction,
}: MapPointMenuProps) {
	const translate = useTranslate();
	const [container, setContainer] = useState<HTMLElement | null>(null);

	return (
		<OverlayProvider>
			<OverlayContainer data-ms3-portal="">
				<div ref={setContainer} />
				{showCrosshair ? (
					<div
						className="ms3-map-point-menu__crosshair"
						style={{left: x, top: y}}
						aria-hidden="true"
					/>
				) : null}
				{container ? (
					<PortalProvider getContainer={() => container}>
						<MenuTrigger
							key={menuKey}
							isOpen={isOpen}
							onOpenChange={onOpenChange}
						>
							<Button
								className="ms3-map-point-menu__anchor"
								style={{
									left: x + MENU_OFFSET_X,
									top: y + MENU_OFFSET_Y,
								}}
								aria-label={translate("ui.map-point.menu")}
							/>
							<Popover
								placement="bottom start"
								offset={12}
								className="ms3-map-point-menu__popover"
								shouldCloseOnInteractOutside={
									shouldCloseOnInteractOutside
								}
							>
								<Menu
									aria-label={translate("ui.map-point.menu")}
									className="ms3-map-point-menu"
									onAction={onAction}
								>
									<MenuItem
										id="copy-coords"
										className="ms3-map-point-menu__item"
									>
										{translate("ui.map-point.copy-coords")}
									</MenuItem>
									{fromTargets.length > 0 ? (
										<SubmenuTrigger>
											<MenuItem
												id="from-here"
												className="ms3-map-point-menu__item"
											>
												{translate(
													"ui.map-point.from-here",
												)}
											</MenuItem>
											<Popover className="ms3-map-point-menu__popover">
												<Menu
													aria-label={translate(
														"ui.map-point.from-here",
													)}
													className="ms3-map-point-menu"
												>
													{fromTargets.map(
														(target) => (
															<MenuItem
																key={target.id}
																id={`from:${target.id}`}
																href={
																	target.href
																}
																target="_blank"
																rel="noreferrer"
																className="ms3-map-point-menu__item"
															>
																{target.label}
															</MenuItem>
														),
													)}
												</Menu>
											</Popover>
										</SubmenuTrigger>
									) : null}
									{toTargets.length > 0 ? (
										<SubmenuTrigger>
											<MenuItem
												id="to-here"
												className="ms3-map-point-menu__item"
											>
												{translate(
													"ui.map-point.to-here",
												)}
											</MenuItem>
											<Popover className="ms3-map-point-menu__popover">
												<Menu
													aria-label={translate(
														"ui.map-point.to-here",
													)}
													className="ms3-map-point-menu"
												>
													{toTargets.map((target) => (
														<MenuItem
															key={target.id}
															id={`to:${target.id}`}
															href={target.href}
															target="_blank"
															rel="noreferrer"
															className="ms3-map-point-menu__item"
														>
															{target.label}
														</MenuItem>
													))}
												</Menu>
											</Popover>
										</SubmenuTrigger>
									) : null}
								</Menu>
							</Popover>
						</MenuTrigger>
					</PortalProvider>
				) : null}
			</OverlayContainer>
		</OverlayProvider>
	);
}
