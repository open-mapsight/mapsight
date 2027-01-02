# Extend the built-in app

Add your own header, footer, columns and map controls to the built-in `App`, or replace single parts of it. To build the
whole interface yourself, see [Bring your own interface](CUSTOM_INTERFACE.md).

Each place for your content is called a slot and has a name. Put your React components under these names into
`createOptions.components`. This works with `create()`, `browserEmbed()` and `<Instance>`:

```tsx
import App from "@mapsight/ui/components/app";
import Instance from "@mapsight/ui/components/instance";
import useAppView from "@mapsight/ui/hooks/useAppView";
import createDefaultPlugins from "@mapsight/ui/plugins/browser-defaults";
import type {CreateOptions} from "@mapsight/ui/types";

import {config, styleFunction} from "./map-config";
import {PrintButton} from "./print-button";

function Header() {
	const {isOverlay, toggleView} = useAppView();
	return (
		<div className="my-header">
			<strong>Hut finder</strong>
			<button type="button" onClick={toggleView}>
				{isOverlay ? "Back to the page" : "Enlarge the map"}
			</button>
		</div>
	);
}

// Outside the component: a new object would start a new map.
const createOptions: CreateOptions = {
	lang: "en",
	plugins: createDefaultPlugins(),
	components: {
		AppHeader: Header,
		MapOverlayTopLeft: ({fallback}) => (
			<>
				{fallback}
				<PrintButton className="ms3-map-overlay__item" />
			</>
		),
	},
	uiState: {map: {show: true}, list: {show: true}},
};

export function HutMap() {
	return (
		<Instance
			baseMapsightConfig={config}
			styleFunction={styleFunction}
			createOptions={createOptions}
		>
			<App />
		</Instance>
	);
}
```

Build the components together with Mapsight, because both need the same copy of React. For a [CMS page](CMS_PHP.md), put
them into your preset, not into the script on the page.

The demo app shows a complete page at `/ui/host-slots`
([source](../../apps/demos/src/pages/ui-demos/host-slots-page.tsx)).

---

## Places for your content

A place with built-in content passes this content to your component. Render it to add something, or leave it out to
replace it.

In these slots, the prop is `children`:

| Slot                    | Where                                | Built-in content              |
| ----------------------- | ------------------------------------ | ----------------------------- |
| `AppHeader`             | Above the app                        | None                          |
| `AppFooter`             | Below the app                        | None                          |
| `SidebarLeft`           | Beside the list, above it on phones  | Layer and tag filters         |
| `SidebarRight`          | Beside the list, below it on phones  | Time filter                   |
| `FeatureDetailsContent` | In the details of the selected place | Description or loaded details |
| `TooltipContent`        | In the tooltip on the map            | Text of the tooltip           |

The last two also get the place as `feature`. `ComponentProps` from `@mapsight/ui/helpers/components` has the types of
all props in this table and of the parts below.

In the slots on the map, the prop is `fallback`:

| Slot                               | Where                         | Built-in content                                         |
| ---------------------------------- | ----------------------------- | -------------------------------------------------------- |
| `MapOverlayTopLeft`                | Top left                      | Search, region selector                                  |
| `MapOverlayTopRight`               | Top right                     | Layer switcher, fullscreen button                        |
| `MapOverlayBottomLeft`             | Bottom left                   | Age of the data, Mapsight mark; on phones an info button |
| `MapOverlayBottomRight`            | Bottom right                  | Zoom, location, list button on phones, attribution       |
| `MapOverlayStart`, `MapOverlayEnd` | You set the position          | None                                                     |
| `MapOverlayModal`                  | In the info dialog of the map | Legend, Mapsight mark; on phones also the attribution    |

Most map data needs a visible credit. The attribution is in `MapOverlayBottomRight`. On phones it is in the info dialog,
which opens with the button in `MapOverlayBottomLeft`. So keep the built-in content in these places, or show the credits
elsewhere with [`useVisibleLayerAttributions()`](CUSTOM_INTERFACE.md#reading-state).

Header, footer and the slots on the map are there in every view. The columns are removed while the map covers the page:
what visitors typed there is lost unless you keep it outside of them, and a button there cannot get the focus back.

On phones, the button that opens the map floats in the bottom right corner of the window. Leave this corner free if your
footer sticks to the bottom. If you set the [future flag](CONFIG_REFERENCE.md#createoptionsfuture) `v8_stackedFilters`,
both columns stand above the list on phones.

## Parts you can replace

| Slot                                        | Part                                                         | Props                                          |
| ------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------- |
| `TitleBar`                                  | Title above the map. The built-in one only shows on phones   | `headlineAs`                                   |
| `FeatureSelectionInfoHeader`                | Heading of the details                                       | `feature`, `headlineAs`, `id` for your heading |
| `FeaturePlaceActions`                       | Actions above the details, none by default                   | `feature`                                      |
| `MapPointContextMenu`                       | Menu of a right click or long press. It has to open itself   | None                                           |
| `MapOverlayDataAge`                         | [Age of the data](FEATURE_SOURCES.md)                        | None                                           |
| `MapOverlayLogo`                            | Mapsight mark                                                | None                                           |
| `AsyncStatusIndicator`, `AsyncStatusRegion` | [Loading and errors](../../packages/ui/docs/ASYNC_STATUS.md) | See their types                                |

`headlineAs` is the element to use for the heading. The app only passes it with the future flag
[`v8_automaticHeadings`](../../packages/ui/docs/HEADINGS.md), so set a default such as `headlineAs: Headline = "h3"`.

To add something to a built-in part, render the part's `NonReplaceable…` export in your component, for example
`NonReplaceableTitleBar` from `@mapsight/ui/components/layout/title-bar`. Do not use the default export there: it renders
your component again, without end.

Use `() => null` to remove a part. There are two exceptions: `AsyncStatusRegion` gets the list as `children` and has to
show it. `FeatureSelectionInfoHeader` has to show a heading with the `id`, which names the details for screen readers.

The older slots `AppWrapperStart`, `AdditionalContainerContent`, `MainPanelContainer` and `MapWrapper` keep working in
this major version. They depend on internal markup, so prefer the slots above.

## Your own controls

These hooks are default exports of `@mapsight/ui/hooks/<name>`.

| To                                | Use                                                                  |
| --------------------------------- | -------------------------------------------------------------------- |
| Enlarge the map or return         | `useAppView()`: `view`, `isOverlay`, `toggleView()`                  |
| Read or change the selected place | `useFeatureSelection()`                                              |
| Show or hide a layer              | `useLayerVisibility()`                                               |
| Zoom or move the map              | `useMapZoom()`, `useMapActions()`                                    |
| Move the focus to the map or list | Events `APP_EVENT_FOCUS_MAP`, `APP_EVENT_FOCUS_FEATURE_LIST`         |
| Scroll to the map or list         | Events `APP_EVENT_SCROLL_TO_MAP`, `APP_EVENT_SCROLL_TO_FEATURE_LIST` |

Send an event with the hook from `@mapsight/ui/app-channel`:

```tsx
import {
	APP_EVENT_FOCUS_MAP,
	useAppChannelDispatchEvent,
} from "@mapsight/ui/app-channel";

function MapButton() {
	const dispatchAppEvent = useAppChannelDispatchEvent();
	return (
		<button
			type="button"
			onClick={() => dispatchAppEvent(new Event(APP_EVENT_FOCUS_MAP))}
		>
			Go to the map
		</button>
	);
}
```

`APP_EVENT_FOCUS_FEATURE_LIST` does not scroll to the list, so also send `APP_EVENT_SCROLL_TO_FEATURE_LIST`. On phones,
there is no list while the map covers the page.

**Controls on the map** need the class `ms3-map-overlay__item`. Without it, clicks go through to the map. The class also
sets the distance to the edge and to other controls.

**Controls that select places**, for example "Next", lose the focus to the selected place each time. To keep it, set
`uiState.featureSelectionInfo.autoFocus` to `false`, and say in an element with `role="status"` what is selected. The
page then does not scroll to the place either, as long as your control has the focus. Safari focuses a clicked button
only if it has a `tabIndex`, so give these buttons `tabIndex={0}`. A menu that closes with the selection has to give the
focus back to its button, like any other menu.

## While the map covers the page

On phones, the map opens in a view of its own (`mapOnly`). The fullscreen button does the same on larger screens
(`fullscreen`). The app then covers the page, and nothing outside it can be clicked or focused. Put the controls that
visitors need there into the header, the footer or a slot on the map.

- **Header and footer** keep their height, and the map gets the rest. Keep them low. In small windows and at high zoom
  levels, the whole view scrolls.
- **Escape** returns to the page. If it should only close a menu of yours, handle the key in the menu itself, for example
  with `onKeyDown`, and call `preventDefault()` there. A listener on `document` can run too late.
- **The focus** returns to the control that opened the view. Keep this control in place and change its text, as in the
  example.
- **Menus and dialogs** that you add to `document.body` are outside the app. Give their outermost element the attribute
  `data-ms3-portal`, and a `z-index` above that of the app (`--ms3-fullscreen-z-index-wrapper`, by default `2`).

If something else has to stay visible above the app, such as the bar of a native app, set its height as
`--ms3-fullscreen-top`.

## Good to know

- Create the options once, outside the component or with `useState`. The components in them can use hooks and context.
- If visitors can leave the map and come back without a page load, use `useState`. With options outside the component,
  only the first visit follows a link to a place (`?feature=…`).
- If you [render on the server](SSR_HYDRATION.md), pass the same components there.
- Slots add no landmarks. Use elements such as `<nav aria-label="…">` where they help.
- If one of your components throws an error while it renders, the rest of the app keeps working. On the server, the whole
  render fails.

To style the outer elements, use `.ms3-app-header`, `.ms3-app-footer`, `.ms3-marginal--left` and `.ms3-marginal--right`.
These tokens set their size:

| Token                  | Default | Sets                                  |
| ---------------------- | ------- | ------------------------------------- |
| `--ms3-marginal-width` | `25%`   | Width of each column on large screens |
| `--ms3-marginal-gap`   | `2%`    | Gap beside each column                |
