import {useEffect, useRef} from "react";

export default function usePrevious<T>(value: T): T | null {
	const ref = useRef<T | null>(null);

	useEffect(() => {
		ref.current = value;
	}, [value]);

	// eslint-disable-next-line react-hooks/refs -- intentional: returns the value from the previous committed render without triggering an extra render
	return ref.current;
}
