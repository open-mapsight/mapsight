import {
	type ComponentProps,
	type RefObject,
	useLayoutEffect,
	useState,
} from "react";
import {FocusScope} from "react-aria";

type Props = ComponentProps<typeof FocusScope> & {
	scopeRef: RefObject<HTMLElement | null>;
};

/**
 * With `restoreFocus`, `FocusScope` also sends Tab from its end to what follows
 * the opener. If the opener comes before the scope, Tab would go round in
 * circles and miss the rest of the app. Then Tab leaves the scope in page
 * order, and only `useFocusScopeTarget` returns the focus on closing.
 */
export default function DetailsFocusScope({
	scopeRef,
	restoreFocus,
	...props
}: Props) {
	const [opener] = useState(() =>
		typeof document === "undefined" ? null : document.activeElement,
	);
	const [isOpenerBefore, setIsOpenerBefore] = useState(false);

	useLayoutEffect(() => {
		const position =
			opener?.isConnected &&
			scopeRef.current?.compareDocumentPosition(opener);
		setIsOpenerBefore(
			Boolean(position && position & Node.DOCUMENT_POSITION_PRECEDING),
		);
	}, [opener, scopeRef]);

	return (
		<FocusScope {...props} restoreFocus={restoreFocus && !isOpenerBefore} />
	);
}
