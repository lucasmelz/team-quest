// Runs the scripted measurements in the installed Google Chrome on a Mac, each
// Chrome with its own new profile. Start the dev server first, then:
//
//   node measure-chrome.mjs five <results folder> [bytes per state]
//   node measure-chrome.mjs hidden <results folder>
//
// It opens real windows. Leave them alone, and keep the screen unlocked.
// Chrome is told nothing about throttling, and the script only attaches to a
// page to read its results once the run is over.

import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const page = process.env.SPIKE_URL ?? "http://localhost:5183/";
const [mode, folder, bytes = "1200"] = process.argv.slice(2);
if (!["five", "hidden"].includes(mode) || !folder) {
	console.error("See the top of this file for how to run it.");
	process.exit(1);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const open = [];

const launch = async (url, { left, top, width, height }) => {
	const profile = mkdtempSync(join(process.env.SPIKE_PROFILES ?? tmpdir(), "spike-chrome-"));
	const child = spawn(
		chrome,
		[
			`--user-data-dir=${profile}`,
			"--no-first-run",
			"--no-default-browser-check",
			"--use-mock-keychain",
			"--remote-debugging-port=0",
			`--window-position=${left},${top}`,
			`--window-size=${width},${height}`,
			url,
		],
		{ stdio: "ignore" },
	);
	open.push({ child, profile });
	const portFile = join(profile, "DevToolsActivePort");
	while (!existsSync(portFile)) await sleep(100);
	await sleep(500);
	const [port, path] = readFileSync(portFile, "utf8").split("\n");
	const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`);
	await new Promise((resolve, reject) => {
		socket.onopen = resolve;
		socket.onerror = reject;
	});
	let id = 0;
	const waiting = new Map();
	socket.onmessage = ({ data }) => {
		const message = JSON.parse(data);
		const answer = waiting.get(message.id);
		if (!answer) return;
		waiting.delete(message.id);
		if (message.error) answer.reject(new Error(message.error.message));
		else answer.resolve(message.result);
	};
	const send = (method, params = {}, sessionId) =>
		new Promise((resolve, reject) => {
			waiting.set(++id, { resolve, reject });
			socket.send(JSON.stringify({ id, method, params, sessionId }));
		});
	const find = async () => {
		const { targetInfos } = await send("Target.getTargets");
		return targetInfos.find(
			(target) => target.type === "page" && target.url.startsWith(page),
		);
	};
	return {
		send,
		find,
		titled: async (start, within) => {
			const until = Date.now() + within;
			for (;;) {
				const title = (await find())?.title ?? "";
				if (title.startsWith(start)) return;
				if (title.startsWith("Failed") || Date.now() > until)
					throw new Error(`Waiting for "${start}", got "${title}"`);
				await sleep(500);
			}
		},
		results: async () => {
			const { targetId } = await find();
			const { sessionId } = await send("Target.attachToTarget", {
				targetId,
				flatten: true,
			});
			const { result } = await send(
				"Runtime.evaluate",
				{ expression: "document.getElementById('result').value" },
				sessionId,
			);
			return result.value;
		},
	};
};

const link = (settings) => `${page}#${new URLSearchParams(settings)}`;
const newRoom = () => `teamquest-spike-${randomBytes(8).toString("hex")}`;

const record = async (name, { label, seconds, at, guestPages, here, hide }) => {
	const room = newRoom();
	const host = await launch(
		link({ start: "host", room, label, seconds, bytes, guests: 5 }),
		at,
	);
	await host.titled("Room open", 20_000);
	for (const place of guestPages) {
		await launch(link({ start: "guest", room, here }), place);
	}
	await host.titled("Recording", 60_000);
	console.log(`${name}: recording`);
	if (hide) {
		await sleep(60_000);
		const { targetId } = await host.find();
		await hide(host, targetId);
	}
	await host.titled("Done", (seconds + 60) * 1000);
	const file = join(folder, `${name}.json`);
	writeFileSync(file, `${await host.results()}\n`);
	console.log(`${name}: saved ${file}`);
};

const small = { width: 500, height: 400 };

const runs = {
	five: () =>
		record(`chrome-five-guests-${bytes}-bytes`, {
			label: `Chrome, one computer, five Guest windows, ${bytes} bytes`,
			seconds: 60,
			at: { left: 0, top: 40, ...small },
			here: 1,
			guestPages: [0, 1, 2, 3, 4].map((index) => ({
				left: ((index + 1) % 3) * 520,
				top: index < 2 ? 40 : 480,
				...small,
			})),
		}),
	hidden: () => {
		// A minute in view, then seven hidden: Chrome's strictest limit on
		// hidden tabs only starts after five.
		const hidden = (name, column, state, hide) =>
			record(name, {
				label: `Chrome, one computer, Host ${state} after 60 s`,
				seconds: 480,
				at: { left: column * 520, top: 40, ...small },
				here: 5,
				guestPages: [{ left: column * 520, top: 500, ...small }],
				hide,
			});
		return Promise.all([
			hidden("chrome-host-background-tab", 0, "in a background tab", (host) =>
				host.send("Target.createTarget", { url: "about:blank" }),
			),
			hidden("chrome-host-minimised", 1, "minimised", async (host, targetId) => {
				const { windowId } = await host.send("Browser.getWindowForTarget", {
					targetId,
				});
				await host.send("Browser.setWindowBounds", {
					windowId,
					bounds: { windowState: "minimized" },
				});
			}),
			hidden("chrome-host-covered", 2, "fully covered", async (host, targetId) => {
				const { bounds } = await host.send("Browser.getWindowForTarget", {
					targetId,
				});
				await host.send("Target.createTarget", {
					url: "about:blank",
					newWindow: true,
					left: bounds.left - 10,
					top: bounds.top - 5,
					width: bounds.width + 20,
					height: bounds.height + 20,
				});
			}),
		]);
	},
};

try {
	await runs[mode]();
} finally {
	for (const { child } of open) child.kill();
	await sleep(2000);
	for (const { profile } of open)
		rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}
