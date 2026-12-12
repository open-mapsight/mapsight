export function ensureNonNullable<T>(
	value: null | undefined | void | T,
	msg: string = "NonNullable assertion failure on value",
): T {
	if (value === null || value === undefined) {
		throw new Error(msg);
	}
	return value;
}
