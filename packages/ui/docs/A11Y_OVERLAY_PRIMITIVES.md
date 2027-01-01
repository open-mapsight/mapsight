# A11y overlay primitives (`@mapsight/ui`)

Tracking plan for reusable dialog / sheet / popover shells extracted from host
apps. No customer branding, module names, or hard-coded locale copy in these
APIs — hosts pass labels, children, and `className`.

## Status

| Primitive                         | Status   | Entry                                           |
| --------------------------------- | -------- | ----------------------------------------------- |
| `useNativeDialog`                 | **done** | `hooks/useNativeDialog`                         |
| `NativeDialog`                    | **done** | `components/native-dialog`                      |
| `usePopoverDialog`                | **done** | `hooks/usePopoverDialog`                        |
| `PopoverDialog`                   | **done** | `components/popover-dialog`                     |
| `BottomSheet` + snap helpers      | **done** | `components/bottom-sheet` (APG Window Splitter) |
| `SegmentedControl` / `MapToolbar` | optional | only if a second host needs them                |

Existing (keep / migrate toward):

- `components/modal` — react-modal shell (search/layers today). react-modal loads when a dialog opens for the first time.
  Import it from `components/lazy-react-modal`, otherwise it is part of the first load again.
- `hooks/useOverlayDismiss` — outside click + Escape for non-modal panels
- `components/close-overlay-button`

## Design rules

1. Prefer native `<dialog showModal>` for **modal** drawers (focus trap + inert).
2. Prefer react-aria hooks for **non-modal** popovers (position + dismiss + focus restore).
3. Do not wrap native dialogs in `useModalOverlay`.
4. Public names: no `CityMap*`, Stadtplan, or deployment-specific terms.

## Suggested adoption

1. Host apps replace hand-rolled `showModal` sync with `useNativeDialog` / `NativeDialog`.
2. Later: migrate public map-overlay mobile modals from react-modal → `NativeDialog` where a sheet layout is needed (opt-in, not a breaking flip).
3. Host apps adopt shells; optional SCSS for `ms3-bottom-sheet` / popover later.

### NativeDialog notes

- `useNativeDialog` hides an `autofocus` attribute from `showModal()` and
  focuses that element itself, with `preventScroll`, in the same task. When
  `showModal()` focuses it, WebKit scrolls the page to reveal it, and iOS draws
  the dialog shifted while the on-screen keyboard comes in.
- `fullScreen` covers the screen edge to edge with an opaque dialog, for
  example for search on phones. Its layout comes with
  `scss/blocks/_native-dialog.scss`. The panel keeps to the visual viewport
  (`useVisualViewportFit`), so the keyboard and the browser's toolbars never
  cover it, and the page behind does not scroll. Closing through the close
  button, Escape or the backdrop returns the page to where it was scrolled
  when the dialog opened. Closing through `isOpen`, for example after a
  selection, leaves the page as it is.

```tsx
<NativeDialog
	isOpen={searchOpen}
	onClose={() => setSearchOpen(false)}
	fullScreen
	portal
	title="Search"
	closeLabel="Close search"
>
	<Search autoFocus />
</NativeDialog>
```

### BottomSheet notes

- In-flow (not modal): no focus trap; Escape only if `onDismiss` is passed.
- When composing `FeatureSelectionInfo` inside an already named sheet/region, pass
  `landmark={false}` to the details. Its heading and focus behaviour remain; the
  sheet supplies the landmark name. Keep `enableKeyboardControl={false}` when
  the sheet owns initial focus through `initialFocus`. Standalone details retain
  their named region by default.
- Pass custom `snaps` when a floating viewport bar needs clearance.
- Prefer a snaps **factory** (`() => number[]`) so resize refreshes heights without unstable array deps.

### PopoverDialog usage sketch

```tsx
const triggerRef = useRef<HTMLButtonElement>(null);
const popoverRef = useRef<HTMLDivElement>(null);
const {buttonProps} = useButton({onPress: toggle}, triggerRef);
const {popoverProps, titleProps, triggerAriaProps} = usePopoverDialog({
	isOpen,
	onClose,
	triggerRef,
	popoverRef,
	popoverId: "my-popover",
});

<button {...buttonProps} {...triggerAriaProps} ref={triggerRef} />;
{
	/* or shell: */
}
<PopoverDialog
	isOpen={isOpen}
	onClose={onClose}
	triggerRef={triggerRef}
	title="…"
>
	…
</PopoverDialog>;
```
