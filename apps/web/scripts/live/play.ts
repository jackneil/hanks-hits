import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer, WebSocket } from "ws";
import { verifyLiveTicket } from "../../src/lib/live/ticket";
import { LIMITS, PLAY_PATH, PLAY_PROTOCOL } from "../../src/games/four-wheeler-3d/multiplayer/protocol";
import { PlayHub } from "../../src/games/four-wheeler-3d/multiplayer/server/hub";

/**
 * Sockets opened with each live ticket, until the ticket expires. One page
 * load (or one reconnect) fetches one ticket, so a ticket may open only
 * LIMITS.socketsPerTicket sockets: a copied ticket cannot open a hundred.
 */
export class TicketUses {
  private readonly uses = new Map<string, { count: number; expires: number }>();
  constructor(private readonly max: number) {}
  /** Count one more socket for this ticket; false if it has had its share. */
  take(ticket: string, expires: number, now = Date.now()): boolean {
    const use = this.uses.get(ticket);
    if (use && use.count >= this.max) return false;
    this.uses.set(ticket, { count: (use?.count ?? 0) + 1, expires });
    if (this.uses.size > 50_000) this.sweep(now);
    return true;
  }
  sweep(now = Date.now()) {
    for (const [ticket, use] of this.uses) if (use.expires <= now) this.uses.delete(ticket);
  }
  get size() { return this.uses.size; }
}

/**
 * Four-Wheeler Adventure 3D multiplayer, on its own WebSocket server and
 * path (/api/play, subprotocol hh-play), next to the notifications socket.
 * Its own payload cap, heartbeat and limits; the notifications socket is
 * untouched. Rooms live in this one process (design/games/four-wheeler-3d-multiplayer.md).
 *
 * Environment:
 *   MULTIPLAYER=off                      refuse every play socket (kill switch)
 *   MULTIPLAYER_PUBLIC_FREE_CHAT=off     quick chat only in "Play with everybody"
 */
export type PlayOptions = {
  secret: string;
  originAllowed: (req: IncomingMessage) => boolean;
  env?: NodeJS.ProcessEnv;
};

const off = (value: string | undefined) => /^(off|false|0|no)$/i.test(value?.trim() ?? "");

export function createPlayServer(options: PlayOptions) {
  const env = options.env ?? process.env;
  const enabled = !off(env.MULTIPLAYER);
  const hub = new PlayHub({ publicFreeChat: !off(env.MULTIPLAYER_PUBLIC_FREE_CHAT) });
  const sockets = new WebSocketServer({ noServer: true, maxPayload: LIMITS.maxPayload,
    perMessageDeflate: false, handleProtocols: () => PLAY_PROTOCOL });
  const alive = new Map<WebSocket, boolean>();
  const tickets = new TicketUses(LIMITS.socketsPerTicket);
  const reject = (socket: Duplex, status: number) => socket.end(`HTTP/1.1 ${status} Refused\r\nConnection: close\r\n\r\n`);

  function handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    if (!enabled) { reject(socket, 503); return; }
    const protocols = req.headers["sec-websocket-protocol"]?.split(",").map(part => part.trim()) ?? [];
    const token = protocols.find(part => part.startsWith("ticket."))?.slice(7) ?? "";
    // The ticket only proves the page came from this site. Its account id is
    // deliberately dropped here: multiplayer never knows who anyone is.
    const ticket = options.originAllowed(req) && protocols.includes(PLAY_PROTOCOL) ? verifyLiveTicket(token, options.secret) : null;
    if (!ticket) { reject(socket, 403); return; }
    // X-Real-IP as the rest of the gateway trusts it (set by Railway's edge).
    const ip = String(req.headers["x-real-ip"] ?? req.socket.remoteAddress ?? "unknown");
    if (!hub.admit(ip)) { reject(socket, 429); return; }
    if (!tickets.take(token, ticket.expires)) { reject(socket, 429); return; }
    sockets.handleUpgrade(req, socket, head, ws => {
      const id = hub.connect({
        send: data => {
          if (ws.readyState !== WebSocket.OPEN) return;
          if (ws.bufferedAmount > 256 * 1024) { ws.terminate(); return; }
          ws.send(data);
        },
        close: (code, reason) => ws.close(code, reason),
        buffered: () => ws.bufferedAmount,
      }, ip);
      alive.set(ws, true);
      ws.on("pong", () => alive.set(ws, true));
      ws.on("message", (data, binary) => {
        if (binary) { ws.close(1003, "Text only"); return; }
        // A bug in one message must never take the whole site down: this
        // process also serves every page. Nothing about the message is logged.
        try { hub.message(id, data.toString()); } catch (error) {
          console.error("[play] message failed", error instanceof Error ? error.name : "Error");
          ws.close(1011, "Try again");
        }
      });
      ws.on("error", () => ws.terminate());
      ws.on("close", () => { alive.delete(ws); try { hub.disconnect(id); } catch { /* already gone */ } });
    });
  }

  const tick = setInterval(() => {
    try { hub.tick(); } catch (error) { console.error("[play] tick failed", error instanceof Error ? error.name : "Error"); }
  }, 1000 / LIMITS.tickHz);
  tick.unref();
  const heartbeat = setInterval(() => {
    for (const [ws, ok] of alive) {
      if (!ok) { ws.terminate(); continue; }
      alive.set(ws, false); ws.ping();
    }
    try { hub.sweep(); tickets.sweep(); } catch { /* counters only */ }
  }, LIMITS.heartbeatMs);
  heartbeat.unref();

  return {
    path: PLAY_PATH,
    hub,
    handleUpgrade,
    close() {
      clearInterval(tick); clearInterval(heartbeat);
      for (const ws of alive.keys()) ws.terminate();
      hub.close();
      sockets.close();
    },
  };
}
