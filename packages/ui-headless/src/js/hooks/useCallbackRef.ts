import {useEffect, useMemo, useRef} from "react";

export default function useCallbackRef<T extends (...args: never[]) => unknown>(
	callback: T | undefined,
): T {
	const ref = useRef(callback);

	useEffect(() => {
		ref.current = callback;
	});

	// See https://github.com/facebook/react/issues/19240#issuecomment-652945246
	return useMemo(
		() =>
			((...args: Parameters<T>) =>
				(
					ref.current as
						((...a: Parameters<T>) => unknown) | undefined
				)?.(...args)) as T,
		[],
	);
}
