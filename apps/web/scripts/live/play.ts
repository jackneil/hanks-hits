import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer, WebSocket } from "ws";
import { verifyLiveTicket } from "../../src/lib/live/ticket";
import { LIMITS, PLAY_PATH, PLAY_PROTOCOL } from "../../src/games/four-wheeler-3d/multiplayer/protocol";
import { PlayHub } from "../../src/games/four-wheeler-3d/multiplayer/server/hub";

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
  const reject = (socket: Duplex, status: number) => socket.end(`HTTP/1.1 ${status} Refused\r\nConnection: close\r\n\r\n`);

  function handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    if (!enabled) { reject(socket, 503); return; }
    const protocols = req.headers["sec-websocket-protocol"]?.split(",").map(part => part.trim()) ?? [];
    const token = protocols.find(part => part.startsWith("ticket."))?.slice(7) ?? "";
    // The ticket only proves the page came from this site. Its account id is
    // deliberately dropped here: multiplayer never knows who anyone is.
    if (!options.originAllowed(req) || !protocols.includes(PLAY_PROTOCOL) || !verifyLiveTicket(token, options.secret)) {
      reject(socket, 403); return;
    }
    const ip = String(req.headers["x-real-ip"] ?? req.socket.remoteAddress ?? "unknown");
    if (!hub.admit(ip)) { reject(socket, 429); return; }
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
    try { hub.sweep(); } catch { /* counters only */ }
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
