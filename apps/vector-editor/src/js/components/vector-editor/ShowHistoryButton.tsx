import {useCallback, useState} from "react";

import Button from "./Button.tsx";
import History from "./History.tsx";
import Modal from "./Modal.tsx";

function ShowHistoryButton({featureSource, ...props}: {featureSource: string}) {
	const [isHistoryOpen, setHistoryOpen] = useState(false);
	const open = useCallback(() => setHistoryOpen(true), [setHistoryOpen]);

	return (
		<>
			<Button
				icon="icon-history"
				label="Versionsgeschichte"
				onClick={open}
				{...props}
			/>

			<Modal
				isOpen={isHistoryOpen}
				setIsOpen={setHistoryOpen}
				contentLabel="Versionsgeschichte"
				title="Versionsgeschichte"
			>
				<History featureSource={featureSource} />
			</Modal>
		</>
	);
}

export default ShowHistoryButton;
