"use client";

/**
 * The multiplayer controls over the game:
 *  - top left: the PIN, big ("PIN 482 913") with a Share button, or the
 *    "Everybody" badge; how many players; Leave game (always there);
 *  - a small chat log; the 💬 button opens chat: type a message, quick
 *    chat phrases, emotes, and the player list with Mute.
 * Bad words vanish while you type; personal info never leaves the device.
 */
import { useEffect, useRef, useState } from "react";
import { EMOTES, EMOTE_IDS, QUICK_CHAT, QUICK_CHAT_IDS, formatPin, LIMITS } from "../../multiplayer/protocol";
import { personalInfo, scrubTyping } from "../../multiplayer/textFilter";
import {
  BLOCKED_CHAT,
  REFUSALS,
  sendChat,
  sendEmote,
  sendQuickChat,
  stopMultiplayer,
  removePlayer,
  reportPlayer,
  setLocked,
  toggleMute,
  useMultiplayerStore,
} from "../../multiplayer/session";
import { NO_BAD_WORDS } from "./PlayChoice";
import "./multiplayer.css";
import { askToLeave, getUp, setLend, slideToDriver, takeBack, useSharedCarUiStore } from "./SharedCars";
import { setFirstPerson } from "../ui/CameraControls";
import { isFirstPersonPreset } from "../../lib/cameraPresets";
import { useAdventureSession } from "../../lib/adventureSession";

export const LEFT_GAME = "You're playing by yourself now. 🙋";

/** The PIN, large, with Share (the phone's share sheet, else copy). */
export function PinBadge({ pin }: { pin: string }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const text = `Come play Four-Wheeler Adventure with me! Tap Play with friends, then Join with a PIN: ${formatPin(pin)}`;
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title: "Play with me!", text });
        return;
      }
      await navigator.clipboard?.writeText(pin);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* The kid closed the share sheet. */
    }
  };
  return (
    <div className="fw-mp-pinbadge" aria-label={`Your game PIN is ${pin.split("").join(" ")}`}>
      <span className="fw-mp-pinlabel">PIN</span>
      <strong data-testid="fw-mp-pin">{formatPin(pin)}</strong>
      <button type="button" className="fw-mp-small" onClick={() => void share()}>
        {copied ? "Copied! ✅" : "📤 Share"}
      </button>
    </div>
  );
}

export function MultiplayerHud({ onHint }: { onHint: (text: string) => void }) {
  const status = useMultiplayerStore((s) => s.status);
  const room = useMultiplayerStore((s) => s.room);
  const pin = useMultiplayerStore((s) => s.pin);
  const error = useMultiplayerStore((s) => s.error);
  const freeChat = useMultiplayerStore((s) => s.freeChat);
  const roster = useMultiplayerStore((s) => s.roster);
  const muted = useMultiplayerStore((s) => s.muted);
  const reported = useMultiplayerStore((s) => s.reported);
  const locked = useMultiplayerStore((s) => s.locked);
  const isHost = useMultiplayerStore((s) => s.room === "friends" && s.host !== null && s.host === s.myId);
  const canRemove = useMultiplayerStore((s) => s.canRemove);
  const chat = useMultiplayerStore((s) => s.chat);
  const alert = useMultiplayerStore((s) => s.alert);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const noteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (noteTimer.current && clearTimeout(noteTimer.current)), []);
  useEffect(() => {
    if (!alert) return;
    const timer = setTimeout(() => useMultiplayerStore.setState({ alert: null }), 2200);
    return () => clearTimeout(timer);
  }, [alert]);

  if (status === "off") return null;
  const flash = (message: string) => {
    setNote(message);
    if (noteTimer.current) clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setNote(null), 1500);
  };
  const leave = () => {
    stopMultiplayer();
    onHint(LEFT_GAME);
  };
  const submit = () => {
    const clean = scrubTyping(text.trim() + " ").text.trim();
    if (!clean) return;
    // Personal info never leaves this device (the server checks again).
    if (personalInfo(clean)) {
      useMultiplayerStore.setState((s) => ({
        chat: [...s.chat.slice(-29), { key: Date.now(), id: null, name: "", text: BLOCKED_CHAT, mine: true, system: true }],
      }));
      setText("");
      return;
    }
    if (sendChat(clean)) setText("");
    else flash("Slow down a little! ⏳");
  };
  const players = Object.values(roster).filter((p) => !reported[p.id]);
  // Out of the game (refused, removed, offline): only the message and Leave game.
  const inRoom = room !== null && status !== "error";
  const recent = chat.slice(-3);
  // Each line fades away on its own after a few seconds (multiplayer.css).
  const showRecent = !open && recent.length > 0;

  return (
    <div className="fw-mp-hud">
      <div className="fw-mp-top">
        {inRoom && room === "friends" && pin && <PinBadge pin={pin} />}
        {inRoom && room === "everybody" && (
          <div className="fw-mp-pinbadge">
            <strong>🌎 Everybody</strong>
          </div>
        )}
        <div className="fw-mp-row">
          {inRoom && (
            <span className="fw-mp-count" aria-label={`${players.length + 1} players`}>
              👥 {players.length + 1}
            </span>
          )}
          <button type="button" className="fw-mp-small fw-mp-leave" onClick={leave}>
            🚪 Leave game
          </button>
          {inRoom && isHost && (
            <button
              type="button"
              className="fw-mp-small"
              aria-pressed={locked}
              onClick={() => setLocked(!locked)}
            >
              {locked ? "🔒 Locked" : "🔓 Lock game"}
            </button>
          )}
        </div>
        {status === "connecting" && <p className="fw-mp-status">Reconnecting… 📡</p>}
        {status === "error" && error && (
          <p className="fw-mp-error" role="alert">
            {REFUSALS[error]}
          </p>
        )}
      </div>

      {inRoom && <SharedCarButtons />}

      {alert && (
        <p key={alert.key} className="fw-mp-alert" role="alert">
          {alert.text}
        </p>
      )}

      {inRoom && showRecent && (
        <ul className="fw-mp-recent" aria-label="Latest chat">
          {recent.map((line) => (
            <li key={line.key} className={line.system ? "is-system" : undefined}>
              {!line.system && <b>{line.name}: </b>}
              {line.text}
            </li>
          ))}
        </ul>
      )}

      {inRoom && (
        <button
          type="button"
          className="fw-mp-chatbutton"
          aria-expanded={open}
          aria-label={open ? "Close chat" : "Open chat"}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? "✖️" : "💬"}
        </button>
      )}

      {inRoom && open && (
        <section className="fw-mp-chat" aria-label="Chat">
          <ul className="fw-mp-log" aria-live="polite">
            {chat.slice(-8).map((line) => (
              <li key={line.key} className={line.system ? "is-system" : line.mine ? "is-mine" : undefined}>
                {!line.system && <b>{line.name}: </b>}
                {line.text}
              </li>
            ))}
          </ul>
          {freeChat && (
            <form
              className="fw-mp-send"
              onSubmit={(event) => {
                event.preventDefault();
                submit();
              }}
            >
              <input
                className="fw-mp-input"
                aria-label="Type a message"
                placeholder="Say something nice!"
                value={text}
                maxLength={LIMITS.chatChars}
                autoComplete="off"
                enterKeyHint="send"
                onKeyDown={(event) => event.stopPropagation()}
                onChange={(event) => {
                  const clean = scrubTyping(event.target.value);
                  if (clean.removed) flash(NO_BAD_WORDS);
                  setText(clean.text);
                }}
              />
              <button type="submit" className="fw-mp-small">
                Send
              </button>
            </form>
          )}
          {note && (
            <p className="fw-mp-oops" role="status">
              {note}
            </p>
          )}
          <div className="fw-mp-emotes" aria-label="Emotes">
            {EMOTE_IDS.map((id) => (
              <button key={id} type="button" className="fw-mp-emote" aria-label={`Emote ${id}`} onClick={() => sendEmote(id)}>
                {EMOTES[id]}
              </button>
            ))}
          </div>
          <div className="fw-mp-quick" aria-label="Quick chat">
            {QUICK_CHAT_IDS.map((id) => (
              <button
                key={id}
                type="button"
                className="fw-mp-chip"
                onClick={() => {
                  if (!sendQuickChat(id)) flash("Slow down a little! ⏳");
                }}
              >
                {QUICK_CHAT[id]}
              </button>
            ))}
          </div>
          {players.length > 0 && (
            <ul className="fw-mp-players" aria-label="Players">
              {players.map((p) => (
                <li key={p.id}>
                  <span>{p.name}</span>
                  <button type="button" className="fw-mp-small" onClick={() => toggleMute(p.id)}>
                    {muted[p.id] ? "🔈 Unmute" : "🔇 Mute"}
                  </button>
                  <button type="button" className="fw-mp-small" aria-label={`Report ${p.name}`} onClick={() => reportPlayer(p.id)}>
                    🚩 Report
                  </button>
                  {isHost && canRemove && (
                    <button type="button" className="fw-mp-small" aria-label={`Remove ${p.name} from your game`} onClick={() => removePlayer(p.id)}>
                      🚪 Remove player
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

/**
 * Shared car buttons (components/multiplayer/SharedCars.tsx): riding along in
 * a friend's ride, and the owner's buttons for their own ride.
 */
function SharedCarButtons() {
  const ui = useSharedCarUiStore();
  const firstPerson = useAdventureSession((s) => isFirstPersonPreset(s.cameraPreset));
  if (!ui.along && !ui.takeBack && !ui.askLeave && !ui.lend) return null;
  return (
    <div className="fw-mp-carbar" role="group" aria-label="Shared car">
      {ui.along && (
        <>
          <span className="fw-mp-carnote">💺 Riding in {ui.along.name}</span>
          <button type="button" className="fw-mp-carbutton" onClick={getUp}>
            👋 Get up
          </button>
          <button type="button" className="fw-mp-carbutton" aria-pressed={firstPerson} onClick={() => setFirstPerson(!firstPerson)}>
            👀 Inside view
          </button>
          {ui.along.canDrive && (
            <button type="button" className="fw-mp-carbutton" onClick={slideToDriver}>
              💺 Drive
            </button>
          )}
        </>
      )}
      {ui.takeBack && (
        <button type="button" className="fw-mp-carbutton fw-mp-carkey" onClick={() => takeBack(ui.takeBack!.k)}>
          🔑 Get my car back
        </button>
      )}
      {ui.askLeave && (
        <button type="button" className="fw-mp-carbutton" onClick={() => askToLeave(ui.askLeave!.k)}>
          👋 Ask to leave
        </button>
      )}
      {ui.lend && (
        <>
          <button type="button" className="fw-mp-carbutton" aria-pressed={ui.lend.ride} onClick={() => setLend(ui.lend!.k, !ui.lend!.ride, "ride")}>
            {ui.lend.ride ? "💺 Others can ride: ON" : "💺 Let others ride"}
          </button>
          <button type="button" className="fw-mp-carbutton" aria-pressed={ui.lend.on} onClick={() => setLend(ui.lend!.k, !ui.lend!.on)}>
            {ui.lend.on ? "🔑 Others can drive: ON" : "🔑 Let others drive"}
          </button>
        </>
      )}
    </div>
  );
}
