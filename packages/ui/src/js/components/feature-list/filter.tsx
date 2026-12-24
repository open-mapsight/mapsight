import {memo, useCallback, useEffect, useRef, useState} from "react";
import {useDispatch, useSelector, useStore} from "react-redux";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";

import {announceStatus} from "../../helpers/announce-status";
import useDebounce from "../../hooks/useDebounce";
import {filterListQuery} from "../../store/actions";
import {listQueryEpochSelector, listQuerySelector} from "../../store/selectors";
import type {MapsightUiStore} from "../../types";
import {useFeatureListContext} from "./context";
import FeaturesQueryInput from "./query-input";

function FeatureFilter() {
	const translate = useTranslate();
	const dispatch = useDispatch<MapsightUiStore["dispatch"]>();
	const store = useStore<ReturnType<MapsightUiStore["getState"]>>();
	const listQuery = useSelector(listQuerySelector) ?? "";
	const listQueryEpoch = useSelector(listQueryEpochSelector);
	const isOwnWriteRef = useRef(false);
	const seenEpochRef = useRef(listQueryEpoch);
	const {
		state: {featureCount, features},
	} = useFeatureListContext();
	const totalFeatureCount = features.length;
	const resultKey = JSON.stringify([
		listQuery,
		featureCount,
		totalFeatureCount,
	]);
	const announcedResult = useRef(resultKey);

	const [input, setInput] = useState(listQuery);

	// Follow queries written by anyone else, even if the text is unchanged: an
	// external reset must also discard keystrokes that are still debounced.
	// Subscribe before the effects below dispatch this field's own writes.
	useEffect(() => {
		const syncInput = () => {
			const state = store.getState();
			const epoch = listQueryEpochSelector(state);
			if (epoch === seenEpochRef.current) {
				return;
			}
			seenEpochRef.current = epoch;
			if (!isOwnWriteRef.current) {
				setInput(listQuerySelector(state) ?? "");
			}
		};
		// The query may have changed between rendering and subscribing.
		syncInput();
		return store.subscribe(syncInput);
	}, [store]);

	const writeQuery = useCallback(
		(query: string) => {
			// Subscribers are notified synchronously during the dispatch.
			isOwnWriteRef.current = true;
			try {
				dispatch(filterListQuery(query));
			} finally {
				isOwnWriteRef.current = false;
			}
		},
		[dispatch],
	);

	const debouncedInput = useDebounce(input, 200);

	useEffect(() => {
		// A query that is already in the store was not typed here.
		if (
			debouncedInput === input &&
			debouncedInput !== "" &&
			debouncedInput !== listQuerySelector(store.getState())
		) {
			writeQuery(debouncedInput);
		}
	}, [store, writeQuery, debouncedInput, input]);

	const handleChange = useCallback(
		(query: string) => {
			setInput(query);
			// Clearing the field does not wait for the debounce.
			if (query === "") {
				writeQuery("");
			}
		},
		[writeQuery],
	);

	useEffect(() => {
		// Wait for the query debounce and the resulting list render. In
		// particular, never announce an older query while typing continues.
		if (input !== listQuery || announcedResult.current === resultKey) {
			return;
		}
		const timer = setTimeout(() => {
			announceStatus(
				featureCount === 0
					? translate("ui.feature-list.filter.empty")
					: translate("ui.feature-list.filter.status")
							.replace("{n}", String(featureCount))
							.replace("{total}", String(totalFeatureCount)),
			);
			announcedResult.current = resultKey;
		}, 300);
		return () => clearTimeout(timer);
	}, [
		input,
		listQuery,
		resultKey,
		featureCount,
		totalFeatureCount,
		translate,
	]);

	return (
		<div className="ms3-list__filter-box">
			<FeaturesQueryInput query={input} onChange={handleChange} />
		</div>
	);
}

export default memo(FeatureFilter);
