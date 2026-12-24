import {useState} from "react";

import {wmsCapabilitiesToLayers} from "@mapsight/ui/config/ogc/wms";

const sample = `<WMS_Capabilities version="1.3.0" xmlns="http://www.opengis.net/wms" xmlns:xlink="http://www.w3.org/1999/xlink">
  <Capability>
    <Request><GetMap>
      <Format>image/png</Format>
      <DCPType><HTTP><Get><OnlineResource xlink:href="https://example.org/wms?"/></Get></HTTP></DCPType>
    </GetMap></Request>
    <Layer>
      <Title>City atlas</Title>
      <CRS>EPSG:4326</CRS>
      <Layer><Name>rivers</Name><Title>Rivers</Title><CRS>EPSG:3857</CRS></Layer>
      <Layer><Name>parks</Name><Title>Parks</Title></Layer>
    </Layer>
  </Capability>
</WMS_Capabilities>`;

function Catalogue({xml, projection}: {xml: string; projection: string}) {
	let layers;
	try {
		layers = wmsCapabilitiesToLayers(xml, {projection});
	} catch (error) {
		return (
			<p role="alert">
				{error instanceof Error ? error.message : "Invalid XML"}
			</p>
		);
	}

	if (!layers.length) return <p>No layers support {projection}.</p>;
	return layers.map(({name, title, definition}) => (
		<details key={name} open>
			<summary className="cursor-pointer font-semibold">
				{title} · {name}
			</summary>
			<pre className="mt-2 overflow-auto rounded-lg bg-slate-950 p-3 text-xs text-teal-100">
				{JSON.stringify(definition, null, 2)}
			</pre>
		</details>
	));
}

export default function WmsCatalogue() {
	const [xml, setXml] = useState(sample);
	const [projection, setProjection] = useState("EPSG:3857");

	return (
		<div className="grid gap-5 p-4 text-sm md:grid-cols-2">
			<div className="grid content-start gap-3">
				<label htmlFor="capabilities">
					Paste a WMS GetCapabilities response
				</label>
				<textarea
					id="capabilities"
					rows={18}
					spellCheck={false}
					value={xml}
					className="w-full rounded-lg border border-slate-400 bg-white p-3 font-mono text-xs"
					onChange={(event) => setXml(event.target.value)}
				/>
				<button
					type="button"
					className="justify-self-start rounded bg-teal-800 px-3 py-2 text-white"
					onClick={() => setXml(sample)}
				>
					Restore sample XML
				</button>
			</div>
			<div className="grid min-w-0 content-start gap-3">
				<label>
					Layer definitions for{" "}
					<select
						value={projection}
						onChange={(event) => setProjection(event.target.value)}
					>
						<option>EPSG:3857</option>
						<option>EPSG:4326</option>
					</select>
				</label>
				<Catalogue xml={xml} projection={projection} />
			</div>
		</div>
	);
}
