// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { createServer } from "node:http";
import { once } from "node:events";
import { WebSocket } from "ws";
import { startGateway } from "../../../../scripts/live/gateway";
import { issueLiveTicket } from "../ticket";

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => { for (const cleanup of cleanups.reverse()) await cleanup(); cleanups.length = 0; vi.unstubAllEnvs(); });

async function setup() {
  vi.stubEnv("AUTH_URL", "http://127.0.0.1");
  const upstream = createServer((_req, res) => res.end("page"));
  upstream.listen(0, "127.0.0.1"); await once(upstream, "listening");
  cleanups.push(() => new Promise<void>(resolve => { upstream.close(() => resolve()); upstream.closeAllConnections(); }));
  const up = upstream.address();
  if (!up || typeof up === "string") throw new Error("port");
  const gateway = startGateway({ port: 0, host: "127.0.0.1", upstreamPort: up.port, secret: "test-secret", release: { id: "r", builtAt: 1 } });
  await once(gateway.server, "listening"); cleanups.push(() => gateway.close());
  const address = gateway.server.address();
  if (!address || typeof address === "string") throw new Error("port");
  return `127.0.0.1:${address.port}`;
}

type Client = { ws: WebSocket; got: Record<string, unknown>[]; raw: string[]; next: (t: string) => Promise<Record<string, unknown>> };
function connect(host: string, owner: string | null, opts: { origin?: string; protocol?: string; ticket?: string } = {}): Client {
  const ws = new WebSocket(`ws://${host}/api/play`, [opts.protocol ?? "hh-play", `ticket.${opts.ticket ?? issueLiveTicket(owner, "test-secret")}`], { origin: opts.origin ?? "http://127.0.0.1" });
  cleanups.push(async () => { ws.terminate(); });
  const client: Client = {
    ws, got: [], raw: [],
    next: (t) => new Promise((resolve, reject) => {
      const seen = client.got.find(m => m.t === t);
      if (seen) { client.got.splice(client.got.indexOf(seen), 1); resolve(seen); return; }
      const timer = setTimeout(() => reject(new Error(`no ${t}`)), 5000);
      const on = () => {
        const found = client.got.find(m => m.t === t);
        if (found) { clearTimeout(timer); ws.off("message", on); client.got.splice(client.got.indexOf(found), 1); resolve(found); }
      };
      ws.on("message", on);
    }),
  };
  ws.on("message", data => { client.raw.push(String(data)); client.got.push(JSON.parse(String(data))); });
  return client;
}
const join = (c: Client, body: Record<string, unknown>) => c.ws.send(JSON.stringify({ t: "join", name: "Speedy Moose 42", ride: "atv", paint: "#e0241f", ...body }));

describe("multiplayer on the live gateway", () => {
  it("runs a PIN game end to end on /api/play, without anyone's account on the wire", async () => {
    const host = await setup();
    const a = connect(host, "secret-account-a"), b = connect(host, "secret-account-b");
    await Promise.all([once(a.ws, "open"), once(b.ws, "open")]);
    expect(a.ws.protocol).toBe("hh-play");
    join(a, { how: "new" });
    const hi = await a.next("hi");
    expect(String(hi.pin)).toMatch(/^\d{6}$/);
    join(b, { how: "pin", pin: hi.pin, name: "Happy Otter 7" });
    const hiB = await b.next("hi");
    expect(hiB.players).toEqual([{ id: hi.id, name: "Speedy Moose 42", r: "atv", p: "#e0241f" }]);
    expect((await a.next("add")).p).toMatchObject({ name: "Happy Otter 7" });
    a.ws.send(JSON.stringify({ t: "s", x: 1, y: 2, z: 3, h: 0, v: 1, a: "ride", r: "atv", p: "#e0241f" }));
    const w = await b.next("w");
    expect(w.s).toEqual([{ id: hi.id, x: 1, y: 2, z: 3, h: 0, v: 1, a: "ride", r: "atv", p: "#e0241f" }]);
    a.ws.send(JSON.stringify({ t: "e", e: "wave" }));
    expect(await b.next("e")).toEqual({ t: "e", id: hi.id, e: "wave" });
    b.ws.close();
    expect(await a.next("rm")).toEqual({ t: "rm", id: hiB.id });
    for (const raw of [...a.raw, ...b.raw]) expect(raw).not.toMatch(/secret-account|127\.0\.0\.1|userId/);
  });

  it("lets one ticket open only two sockets", async () => {
    const host = await setup();
    const ticket = issueLiveTicket(null, "test-secret");
    const first = connect(host, null, { ticket }), second = connect(host, null, { ticket });
    await Promise.all([once(first.ws, "open"), once(second.ws, "open")]);
    const third = connect(host, null, { ticket });
    await expect(once(third.ws, "open")).rejects.toThrow(/429/);
    // A fresh ticket (what a reconnect fetches) works.
    const fresh = connect(host, null);
    await once(fresh.ws, "open");
  });

  it("refuses other sites, the wrong protocol and forged tickets", async () => {
    const host = await setup();
    for (const c of [
      connect(host, null, { origin: "https://evil.example" }),
      connect(host, null, { ticket: "forged" }),
      connect(host, null, { protocol: "hh-live" }),
    ]) await expect(once(c.ws, "open")).rejects.toThrow(/403|Server sent no subprotocol/);
  });

  it("caps the frame size and leaves the notifications socket as it was", async () => {
    const host = await setup();
    const c = connect(host, null);
    await once(c.ws, "open");
    const closed = once(c.ws, "close");
    c.ws.send("x".repeat(5000));
    expect((await closed)[0]).toBe(1009);
    const live = new WebSocket(`ws://${host}/api/live`, ["hh-live", `ticket.${issueLiveTicket(null, "test-secret")}`], { origin: "http://127.0.0.1" });
    cleanups.push(async () => { live.terminate(); });
    const [data] = await once(live, "message");
    expect(JSON.parse(String(data)).type).toBe("release");
  });

  it("can be switched off", async () => {
    vi.stubEnv("MULTIPLAYER", "off");
    const host = await setup();
    await expect(once(connect(host, null).ws, "open")).rejects.toThrow(/503/);
  });
});
