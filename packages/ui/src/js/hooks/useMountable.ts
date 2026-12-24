import {useEffect, useState} from "react";

export type Mountable = {
	/** mount function, receives element as parameter */
	mount(element: Element): void;

	/** unmount function, receives element as parameter */
	unmount(element: Element): void;
};

export function isMountable(obj: object): obj is Mountable {
	return (
		"mount" in obj &&
		typeof obj.mount === "function" &&
		"unmount" in obj &&
		typeof obj.unmount === "function"
	);
}

/**
 * Mounts the mountable object to the element
 *
 * @param mountable mountable object
 * @returns callback to set target
 */
export default function useMountable(mountable: undefined | Mountable) {
	const [target, setTarget] = useState<undefined | Element>();

	useEffect(() => {
		// The target is set after the first render.
		if (!mountable || !target) {
			return;
		}

		mountable.mount(target);
		return () => {
			mountable.unmount(target);
		};
	}, [target, mountable]);

	return setTarget;
}
