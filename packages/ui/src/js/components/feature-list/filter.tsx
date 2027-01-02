import {memo, useCallback, useEffect, useRef, useState} from "react";
import {useDispatch, useSelector, useStore} from "react-redux";

import {useTranslate} from "@mapsight/ui-headless/runtime/react";

import {announceStatus} from "../../helpers/announce-status";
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
	const typingTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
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
	// external reset must also discard keystrokes that are not sent on yet.
	useEffect(() => {
		const syncInput = () => {
			const state = store.getState();
			const epoch = listQueryEpochSelector(state);
			if (epoch === seenEpochRef.current) {
				return;
			}
			seenEpochRef.current = epoch;
			if (!isOwnWriteRef.current) {
				clearTimeout(typingTimerRef.current);
				setInput(listQuerySelector(state) ?? "");
			}
		};
		// The query may have changed between rendering and subscribing.
		syncInput();
		const unsubscribe = store.subscribe(syncInput);
		return () => {
			unsubscribe();
			clearTimeout(typingTimerRef.current);
		};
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

	// Only what is typed here is sent on, never a text the field took over.
	const handleChange = useCallback(
		(query: string) => {
			setInput(query);
			clearTimeout(typingTimerRef.current);
			// Clearing the field does not wait.
			if (query === "") {
				writeQuery("");
				return;
			}
			typingTimerRef.current = setTimeout(() => {
				if (query !== listQuerySelector(store.getState())) {
					writeQuery(query);
				}
			}, 200);
		},
		[store, writeQuery],
	);

	useEffect(() => {
		// Wait until the query is sent on and for the resulting list render. In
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
