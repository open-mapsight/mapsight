import type {Dispatch, SetStateAction} from "react";
import {useCallback, useEffect, useRef, useState} from "react";

import useCallbackRef from "./useCallbackRef";

const noop = () => {
	// empty
};

export default function useControllableState<T>({
	prop,
	defaultProp,
	onChange = noop,
}: {
	prop?: T | undefined;
	defaultProp?: T | undefined;
	onChange?: (state: T) => void;
}) {
	const [state, setState] = useState<T | undefined>(defaultProp);
	const handleChange = useCallbackRef(onChange);
	const isControlled = prop !== undefined;
	const prevStateRef = useRef(state);

	useEffect(() => {
		if (prevStateRef.current !== state) {
			prevStateRef.current = state;
			if (!isControlled) {
				handleChange(state as T);
			}
		}
	}, [state, isControlled, handleChange]);

	const value = isControlled ? prop : state;

	const setValue: Dispatch<SetStateAction<T | undefined>> = useCallback(
		(nextValue) => {
			if (isControlled) {
				const controlledValue =
					typeof nextValue === "function"
						? (nextValue as (prevState?: T) => T)(prop)
						: nextValue;
				if (controlledValue !== prop)
					handleChange(controlledValue as T);
			} else {
				setState(nextValue);
			}
		},
		[isControlled, prop, setState, handleChange],
	);

	return [value, setValue] as const;
}
