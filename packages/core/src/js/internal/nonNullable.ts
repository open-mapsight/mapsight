export function isNonNullable<T>(val: null | undefined | void | T): val is T {
	return val !== null && val !== undefined;
}

export function assertNonNullable<T>(
	value: null | undefined | void | T,
	msg: string = "NonNullable assertion failure on value",
): asserts value is T {
	if (value === null || value === undefined) {
		throw new Error(msg);
	}
}

export function ensureNonNullable<T>(
	value: null | undefined | void | T,
	msg: string = "NonNullable assertion failure on value",
): T {
	if (value === null || value === undefined) {
		throw new Error(msg);
	}
	return value;
}

export type ExtractNullable<T> = Extract<T, null | undefined | void>;

export function mapNonNullable<T, U>(
	value: T,
	mapFn: (value: NonNullable<T>) => U,
): ExtractNullable<T> | U {
	if (value === null || value === undefined) {
		return value as unknown as U;
	}
	return mapFn(value);
}
