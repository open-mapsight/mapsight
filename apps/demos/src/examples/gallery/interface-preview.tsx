// Small, non-interactive diagrams of the controls in the custom UI examples.
// All labels are SVG text so they stay sharp without loading a second map.
function Pin({
	at,
	label,
	active = false,
}: {
	at: [number, number];
	label: string;
	active?: boolean;
}) {
	return (
		<g transform={`translate(${at.join(" ")})`}>
			{active && <circle r="23" fill="#5842da" opacity=".16" />}
			<rect
				x="-14"
				y="-14"
				width="28"
				height="28"
				rx="7"
				stroke="white"
				strokeWidth="2"
				fill={active ? "#4338ca" : "#143249"}
			/>
			{label === "bolt" ? (
				<path d="M1 -10 -7 2H-1L-2 10 7 -2H1Z" fill="#ffdb6c" />
			) : (
				<text
					fill="#fff"
					y="5"
					textAnchor="middle"
					fontSize="14"
					fontWeight="bold"
				>
					{label}
				</text>
			)}
		</g>
	);
}

function Rows({
	title,
	labels,
	dark = false,
}: {
	title: string;
	labels: string[];
	dark?: boolean;
}) {
	return (
		<g fill={dark ? "white" : "#14243c"}>
			<rect width="157" height="150" fill={dark ? "#101f32" : "#fff"} />
			<text x="14" y="25" fontSize="15" fontWeight="bold">
				{title}
			</text>
			{labels.map((label, index) => (
				<g key={label} transform={`translate(11 ${37 + index * 36})`}>
					<rect
						width="135"
						height="30"
						rx="5"
						fill={
							index === 1
								? "#4841c8"
								: dark
									? "#24364e"
									: "#edf2f5"
						}
					/>
					<text
						x="10"
						y="20"
						fontSize="13"
						fill={index === 1 ? "#fff" : undefined}
					>
						{label}
					</text>
				</g>
			))}
		</g>
	);
}

function Action({
	title,
	detail,
	action,
}: {
	title: string;
	detail: string;
	action: string;
}) {
	return (
		<g transform="translate(22 16)">
			<rect
				y="3"
				width="186"
				height="118"
				fill="#11253a"
				opacity=".14"
				rx="11"
			/>
			<rect width="186" height="118" fill="#fff" rx="11" />
			<text x="14" y="28" fontWeight="bold" fontSize="16">
				{title}
			</text>
			<text x="14" y="50" fontSize="13" fill="#455f75">
				{detail}
			</text>
			<rect x="14" y="68" width="158" height="34" rx="6" fill="#4338ca" />
			<text
				x="93"
				y="90"
				textAnchor="middle"
				fontWeight="bold"
				fill="#fff"
				fontSize="14"
			>
				{action}
			</text>
		</g>
	);
}

export function InterfacePreview({id}: {id: number}) {
	switch (id) {
		case 81:
			return (
				<>
					<Rows
						title="Open studios"
						labels={[
							"01   Oker Bikes",
							"02   Studio Echo",
							"03   Nordlicht",
						]}
						dark
					/>
					<Pin at={[202, 99]} label="01" />
					<Pin at={[273, 70]} label="02" active />
					<Pin at={[199, 36]} label="03" />
					<rect
						x="257"
						y="11"
						width="90"
						height="27"
						rx="7"
						fill="white"
						stroke="#cdd8dd"
					/>
					<text x="302" y="30" textAnchor="middle" fontWeight="bold">
						− 15 +
					</text>
				</>
			);
		case 82:
			return (
				<>
					<Action
						title="Atrium quiet pod"
						detail="A1 · Available today"
						action="Reserve desk"
					/>
					<Pin at={[260, 89]} label="A1" active />
					<Pin at={[313, 43]} label="B4" />
				</>
			);
		case 86:
			return (
				<>
					<rect width="360" height="43" fill="#122638" />
					<text
						x="16"
						y="27"
						fontSize="16"
						fill="white"
						fontWeight="bold"
					>
						Network control
					</text>
					<text
						x="228"
						y="26"
						textAnchor="middle"
						fontSize="14"
						fill="#d2e6f4"
					>
						Night mode
					</text>
					<rect
						x="285"
						y="10"
						width="48"
						height="23"
						rx="12"
						fill="#67e8d1"
					/>
					<circle cx="321" cy="21.5" r="8" fill="#122638" />
					<Pin at={[136, 76]} label="01" />
					<Pin at={[245, 94]} label="02" />
					<rect y="109" width="360" height="41" fill="#144e54" />
					<text
						x="16"
						y="135"
						fill="white"
						fontWeight="bold"
						fontSize="15"
					>
						01 City fiber exchange
					</text>
					<text
						x="339"
						y="135"
						textAnchor="end"
						fill="#99f6e4"
						fontSize="14"
					>
						62% load
					</text>
				</>
			);
		case 84:
			return (
				<>
					<rect
						x="18"
						y="14"
						width="324"
						height="44"
						rx="9"
						fill="#0b4142"
					/>
					<rect
						x="26"
						y="22"
						width="83"
						height="28"
						rx="5"
						fill="white"
					/>
					<text x="34" y="41" fontSize="14">
						150 kW ▾
					</text>
					{["Open 24/7", "Step-free"].map((item, i) => (
						<g
							key={item}
							transform={`translate(${122 + i * 113} 29)`}
						>
							<rect
								width="14"
								height="14"
								rx="3"
								fill="#9ce6da"
							/>
							<path
								d="m3 7 3 3 5-6"
								fill="none"
								stroke="#0b4142"
								strokeWidth="2"
							/>
							<text x="20" y="12" fill="white" fontSize="14">
								{item}
							</text>
						</g>
					))}
					<Pin at={[100, 94]} label="bolt" />
					<Pin at={[273, 115]} label="bolt" />
				</>
			);
		case 83:
			return (
				<>
					<rect
						x="12"
						y="11"
						width="166"
						height="60"
						rx="8"
						fill="#0f1b30"
					/>
					<text
						x="24"
						y="34"
						fontWeight="bold"
						fill="#fff"
						fontSize="14"
					>
						Nearest crew · Bravo
					</text>
					<text
						x="24"
						y="56"
						fontWeight="bold"
						fill="#fcd456"
						fontSize="13"
					>
						Assign to map center
					</text>
					<path
						d="M206 83 293 48"
						stroke="#be123c"
						strokeDasharray="4,4"
						strokeWidth="2"
					/>
					<circle
						cx="206"
						cy="83"
						r="15"
						fill="white"
						fillOpacity=".8"
						stroke="#be123c"
						strokeWidth="2"
					/>
					<path
						d="M197 83h18m-9 -9v18"
						stroke="#be123c"
						strokeWidth="2"
					/>
					<Pin at={[293, 48]} label="B" />
				</>
			);
		case 118:
			return (
				<>
					<rect
						width="360"
						height="150"
						fill="#11273b"
						opacity=".42"
					/>
					<rect
						x="71"
						y="14"
						width="218"
						height="122"
						rx="11"
						fill="white"
					/>
					<text x="89" y="42" fontSize="16" fontWeight="bold">
						Choose an entrance
					</text>
					{["West gate", "North gate"].map((name, i) => (
						<g
							key={name}
							transform={`translate(88 ${53 + i * 37})`}
						>
							<rect
								width="184"
								height="30"
								rx="6"
								fill={i ? "#fff" : "#e0f6f0"}
								stroke="#84c9bd"
							/>
							<text x="10" y="20" fontSize="14">
								{name}
							</text>
							<text x="167" y="20">
								›
							</text>
						</g>
					))}
				</>
			);
		case 85:
			return (
				<>
					<Pin at={[79, 95]} label="A" />
					<Pin at={[268, 63]} label="B" />
					<Pin at={[146, 46]} label="C" />
					<rect
						x="95"
						y="97"
						width="170"
						height="37"
						rx="19"
						fill="#0d534f"
					/>
					<text
						x="180"
						y="121"
						fill="white"
						textAnchor="middle"
						fontWeight="bold"
					>
						Search this area
					</text>
				</>
			);
		case 90:
			return (
				<>
					<rect
						x="180"
						width="180"
						height="150"
						fill="#efb335"
						opacity=".12"
					/>
					<path d="M180 0v150" stroke="white" strokeWidth="6" />
					<Pin at={[91, 93]} label="bolt" />
					<Pin at={[265, 93]} label="!" />
					{["Chargers", "Roadworks"].map((name, i) => (
						<g
							transform={`translate(${19 + i * 180} 14)`}
							key={name}
						>
							<rect
								width="113"
								height="31"
								rx="6"
								fill="#10223b"
							/>
							<text
								x="12"
								y="21"
								fontWeight="bold"
								fontSize="15"
								fill={i ? "#fcd456" : "#a7f3d0"}
							>
								{name}
							</text>
						</g>
					))}
				</>
			);
		case 117:
			return (
				<>
					<Rows
						title="Reading rooms"
						labels={["Archive", "Book loft", "Courtyard"]}
					/>
					<Pin at={[247, 71]} label="B" active />
				</>
			);
		case 88:
			return (
				<>
					<Action
						title="Ladestationen"
						detail="DE / EN"
						action="Station suchen"
					/>
					<Pin at={[269, 57]} label="bolt" />
				</>
			);
		case 87:
			return (
				<>
					<Rows
						title="Heading levels"
						labels={["h2 Directory", "h3 Services", "h4 Details"]}
					/>
					<Pin at={[265, 83]} label="i" />
				</>
			);
		case 89:
			return (
				<>
					<Action
						title="Oker Bridge"
						detail="Reading unavailable"
						action="Retry"
					/>
					<Pin at={[253, 61]} label="A" />
				</>
			);
	}
}
