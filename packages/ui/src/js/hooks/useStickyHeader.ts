import type {DependencyList} from "react";
import {useCallback, useEffect, useRef, useState} from "react";

type Options = {
	stuckHeaderHeight?: number;
	resetDeps?: DependencyList;
};

export default function useStickyHeader<
	TElement extends HTMLElement = HTMLElement,
>({stuckHeaderHeight = 30, resetDeps = []}: Options) {
	const [isHeaderStuck, setIsHeaderStuck] = useState(false);

	const stickyHeaderRef = useRef<TElement | null>(null);
	const stickyScrollAreaRef = useRef<{scrollTop: number} | null>(null);

	const onScroll = useCallback(
		(e: React.UIEvent<HTMLDivElement, UIEvent>) => {
			// Measured here because the header's content decides its height.
			const headerSize = stickyHeaderRef.current?.offsetHeight ?? 0;
			setIsHeaderStuck(
				headerSize - stuckHeaderHeight < e.currentTarget.scrollTop,
			);
		},
		[stuckHeaderHeight],
	);

	useEffect(
		() => {
			if (stickyScrollAreaRef.current) {
				stickyScrollAreaRef.current.scrollTop = 0;
			}

			setIsHeaderStuck(false);
		},
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[...resetDeps],
	);

	return {
		isHeaderStuck,
		stickyHeaderRef,
		stickyScrollAreaRef,
		onScroll,
	};
}
