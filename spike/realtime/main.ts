import { runGuest } from "./guest.ts";
import { runHost } from "./host.ts";
import { rtcConfig } from "./network.ts";

const field = (id: string) =>
	document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement;
const button = (id: string) =>
	document.getElementById(id) as HTMLButtonElement;

const status = document.getElementById("status")!;
const say = (text: string) => {
	status.textContent = text;
	// The scripted runs follow a page by its title, without touching it.
	document.title = text;
};

/** Any setting but the relay's can come from the URL, as `#room=...`. */
const given = new URLSearchParams(location.hash.slice(1));
for (const id of ["room", "guests", "seconds", "bytes", "label"]) {
	const value = given.get(id);
	if (value !== null) field(id).value = value;
}
field("room").value ||= `teamquest-spike-${Array.from(
	crypto.getRandomValues(new Uint8Array(8)),
	(byte) => byte.toString(16).padStart(2, "0"),
).join("")}`;

const config = () =>
	rtcConfig({
		domain: field("domain").value.trim(),
		apiKey: field("key").value.trim(),
		force: (field("force") as HTMLInputElement).checked,
	});

const start = async (run: () => Promise<void>) => {
	button("host").disabled = true;
	button("guest").disabled = true;
	try {
		await run();
	} catch (error) {
		say(`Failed: ${error instanceof Error ? error.message : error}`);
	}
};

const host = () =>
	start(async () => {
		const result = await runHost({
			room: field("room").value.trim(),
			guests: Number(field("guests").value),
			seconds: Number(field("seconds").value),
			stateBytes: Number(field("bytes").value),
			label: field("label").value,
			config: await config(),
			say,
		});
		field("result").value = JSON.stringify(result, null, "\t");
		button("save").disabled = false;
		say("Done. Save the results.");
	});

const guest = () =>
	start(async () => {
		const ice = await config();
		const room = field("room").value.trim();
		// Several Guests in one page is only for testing alone.
		const here = Number(given.get("here") ?? 1);
		await Promise.all(
			Array.from({ length: here }, () => runGuest(room, ice, say)),
		);
	});

button("host").onclick = host;
button("guest").onclick = guest;
button("save").onclick = () => {
	const link = document.createElement("a");
	link.href = URL.createObjectURL(
		new Blob([field("result").value], { type: "application/json" }),
	);
	link.download = `${field("label").value.replace(/\W+/g, "-") || "run"}.json`;
	link.click();
};

if (given.get("start") === "host") void host();
if (given.get("start") === "guest") void guest();
