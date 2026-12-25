import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeClock } from "../session/fakeClock";
import { createIceServers } from "./iceServers";

const stun = [{ urls: "stun:stun.example.com" }];
const relay = { domain: "our-app.metered.live", apiKey: "key & more" };

/** What Metered answers, as its docs show it. */
const way = { username: "someone", credential: "secret" };
const answer = [
	{ urls: "stun:relay.metered.ca:80" },
	{ urls: "turn:relay.metered.ca:80", ...way },
	{ urls: "turns:relay.metered.ca:443?transport=tcp", ...way },
];

type Fetch = typeof globalThis.fetch;

const setUp = (
	fetch: Fetch,
	options: { domain?: string | undefined; apiKey?: string | undefined } = relay,
) => {
	const clock = createFakeClock();
	const servers = createIceServers({
		stun,
		relay: options,
		giveUpAfter: 5000,
		clock,
		fetch,
	});
	return { clock, servers };
};

beforeEach(() => {
	vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
	vi.restoreAllMocks();
});

describe("the servers that a Room connects through", () => {
	it("are our STUN servers and Metered's relay, if there is a key", async () => {
		const fetch = vi.fn<Fetch>(async () => Response.json(answer));
		const { servers } = setUp(fetch);

		expect(await servers()).toEqual([...stun, answer[1], answer[2]]);
		expect(await servers()).toHaveLength(3);
		expect(fetch).toHaveBeenCalledOnce();
		expect(String(fetch.mock.calls[0]?.[0])).toBe(
			"https://our-app.metered.live/api/v1/turn/credentials?apiKey=key+%26+more",
		);
	});

	it.each([
		["key", { domain: relay.domain, apiKey: "" }],
		["domain", { domain: undefined, apiKey: relay.apiKey }],
	])("are only STUN servers without a %s, and nobody is asked", async (_, options) => {
		const fetch = vi.fn<Fetch>();
		const { servers } = setUp(fetch, options);

		expect(await servers()).toEqual(stun);
		expect(fetch).not.toHaveBeenCalled();
	});

	it.each<[string, Fetch]>([
		["can't be reached", () => Promise.reject(new TypeError("offline"))],
		[
			"refuses the key",
			async () => Response.json({ error: "Invalid API Key" }, { status: 401 }),
		],
		["answers something else", async () => Response.json({ hello: 1 })],
		["answers no JSON", async () => new Response("<html>")],
		["has no relay", async () => Response.json([null, answer[0]])],
	])("are only STUN servers if Metered %s", async (_, fetch) => {
		expect(await setUp(fetch).servers()).toEqual(stun);
	});

	it("are only STUN servers if Metered takes too long", async () => {
		const { clock, servers } = setUp(
			(_, init) =>
				new Promise((_resolve, reject) => {
					init?.signal?.addEventListener("abort", () =>
						reject(new Error("aborted")),
					);
				}),
		);
		const asked = servers();
		clock.advance(5000);
		expect(await asked).toEqual(stun);
	});

	it("get the relay later if Metered failed at first", async () => {
		const fetch = vi
			.fn<Fetch>()
			.mockRejectedValueOnce(new TypeError("offline"))
			.mockImplementation(async () => Response.json(answer));
		const { servers } = setUp(fetch);
		expect(await servers()).toEqual(stun);
		expect(await servers()).toHaveLength(3);
	});
});
