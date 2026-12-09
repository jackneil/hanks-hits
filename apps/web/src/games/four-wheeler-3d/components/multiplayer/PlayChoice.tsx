"use client";

/**
 * Hank's three ways to play, on the start screen:
 *   🙋 Play by myself      (no internet at all)
 *   👫 Play with friends   (start a game with a 6-digit PIN, or join one)
 *   🌎 Play with everybody (one big public world, in rooms of 16)
 */
import { useEffect, useRef, useState } from "react";
import { suggestNickname, suggestNicknames } from "../../multiplayer/nicknames";
import { checkName, nameCharsOnly, scrubTyping } from "../../multiplayer/textFilter";
import { REFUSALS, setNickname, startMultiplayer, stopMultiplayer, useMultiplayerStore, type JoinHow } from "../../multiplayer/session";
import "./multiplayer.css";

export type PlayView = "menu" | "friends" | "pin" | "everybody";

export const NAME_WARNING = "Pick a fun nickname. Don't use your real name! 🛡️";
export const NAME_REJECTED = "Let's pick a different one!";
export const NO_BAD_WORDS = "Oops, no bad words! 🧼";
/** A nickname that looks like a first and last name ("Jake Smith"). */
export const REAL_NAME = "That looks like a real name! Pick a fun nickname instead. 🛡️";
export const EVERYBODY_NOTE = "Other players can see your character, your nickname and your chat. Keep personal stuff private!";

/** The nickname box: pre-filled, suggestions, bad words vanish as you type. */
export function NicknamePicker({ rejected }: { rejected: boolean }) {
  const nickname = useMultiplayerStore((s) => s.nickname);
  // Fresh ideas each time the picker appears (it is remounted after a "no").
  const [chips] = useState(() => suggestNicknames(3));
  const [oops, setOops] = useState(false);
  const check = checkName(nickname);
  const realName = !check.ok && check.reason === "realname";
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const flashOops = () => {
    setOops(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setOops(false), 1500);
  };
  return (
    <div className="fw-mp-name">
      <label htmlFor="fw-mp-nickname" className="fw-mp-name-warning">
        {NAME_WARNING}
      </label>
      <div className="fw-mp-name-row">
        <input
          id="fw-mp-nickname"
          className="fw-mp-input"
          value={nickname}
          maxLength={32}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          onChange={(event) => {
            const typed = nameCharsOnly(event.target.value);
            const clean = scrubTyping(typed);
            if (clean.removed) flashOops();
            setNickname(Array.from(clean.text).slice(0, 16).join(""));
          }}
        />
        <button type="button" className="fw-mp-small" onClick={() => setNickname(suggestNickname())}>
          🎲 Suggest another
        </button>
      </div>
      {oops && (
        <p className="fw-mp-oops" role="status">
          {NO_BAD_WORDS}
        </p>
      )}
      {rejected && (
        <p className="fw-mp-error" role="alert">
          {realName ? REAL_NAME : NAME_REJECTED}{" "}
          Try one of these:
        </p>
      )}
      <div className="fw-mp-chips" aria-label="Nickname ideas">
        {chips.map((chip) => (
          <button key={chip} type="button" className="fw-mp-chip" onClick={() => setNickname(chip)}>
            {chip}
          </button>
        ))}
      </div>
    </div>
  );
}

/** A big phone-style number pad. Digits only, six of them. */
export function PinPad({ value, onChange }: { value: string; onChange: (pin: string) => void }) {
  const press = (key: string) => {
    if (key === "⌫") onChange(value.slice(0, -1));
    else if (/^\d$/.test(key) && value.length < 6) onChange(value + key);
  };
  return (
    <div className="fw-mp-pin">
      <div className="fw-mp-pin-slots" aria-label={`PIN so far: ${value.split("").join(" ") || "empty"}`}>
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className={i === 3 ? "fw-mp-pin-gap" : undefined}>
            {value[i] ?? ""}
          </span>
        ))}
      </div>
      {/* A real input too, so a keyboard works; anything but digits is ignored. */}
      <input
        className="fw-mp-pin-input"
        aria-label="Type the PIN"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, 6))}
      />
      <div className="fw-mp-keys">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"].map((key, i) =>
          key ? (
            <button key={i} type="button" className="fw-mp-key" aria-label={key === "⌫" ? "Delete" : key} onClick={() => press(key)}>
              {key}
            </button>
          ) : (
            <span key={i} />
          ),
        )}
      </div>
    </div>
  );
}

export function PlayChoice({
  view,
  setView,
  onStart,
}: {
  view: PlayView;
  setView: (view: PlayView) => void;
  /** Go into the world (multiplayer joins first, then this runs). */
  onStart: () => void;
}) {
  const status = useMultiplayerStore((s) => s.status);
  const error = useMultiplayerStore((s) => s.error);
  const [pin, setPin] = useState("");
  const [rejections, setRejections] = useState(0);
  // The "pick a different one" note belongs to the name that was refused:
  // it goes away as soon as the kid picks or types another one.
  const [refusedName, setRefusedName] = useState<string | null>(null);
  const nickname = useMultiplayerStore((s) => s.nickname);
  const waiting = useRef(false);

  // In the room: into the world we go.
  useEffect(() => {
    if (status === "in" && waiting.current) {
      waiting.current = false;
      onStart();
    }
  }, [status, onStart]);
  const nameRejected = refusedName !== null ? refusedName === nickname : error === "name";

  const join = (how: JoinHow) => {
    const name = checkName(useMultiplayerStore.getState().nickname);
    if (!name.ok) {
      setRejections((n) => n + 1);
      setRefusedName(useMultiplayerStore.getState().nickname);
      return;
    }
    setRefusedName(null);
    setNickname(name.name);
    waiting.current = true;
    startMultiplayer(how, { pin: how === "pin" ? pin : undefined });
  };
  const back = (to: PlayView) => {
    waiting.current = false;
    stopMultiplayer();
    setView(to);
  };
  const busy = status === "connecting";
  const problem = status === "error" && error && error !== "name" ? REFUSALS[error] : null;

  if (view === "menu")
    return (
      <div className="fw-mp-choices">
        <button autoFocus className="fw-start-play fw-mp-choice" onClick={() => { stopMultiplayer(); onStart(); }}>
          🙋 Play by myself <span aria-hidden="true">↗</span>
        </button>
        <button className="fw-start-play fw-mp-choice" onClick={() => setView("friends")}>
          👫 Play with friends <span aria-hidden="true">↗</span>
        </button>
        <button className="fw-start-play fw-mp-choice" onClick={() => setView("everybody")}>
          🌎 Play with everybody <span aria-hidden="true">↗</span>
        </button>
      </div>
    );

  return (
    <div className="fw-mp-panel" role="group" aria-label={view === "everybody" ? "Play with everybody" : "Play with friends"}>
      <button type="button" className="fw-mp-back" onClick={() => back(view === "pin" ? "friends" : "menu")}>
        ← Back
      </button>
      <NicknamePicker key={`${rejections}-${error === "name"}`} rejected={nameRejected} />
      {view === "friends" && (
        <div className="fw-mp-choices">
          <button className="fw-start-play fw-mp-choice" disabled={busy} onClick={() => join("new")}>
            ✨ Start a new game <span aria-hidden="true">↗</span>
          </button>
          <button className="fw-start-play fw-mp-choice" disabled={busy} onClick={() => { stopMultiplayer(); setPin(""); setView("pin"); }}>
            🔢 Join with a PIN <span aria-hidden="true">↗</span>
          </button>
        </div>
      )}
      {view === "pin" && (
        <>
          <PinPad value={pin} onChange={setPin} />
          <button className="fw-start-play fw-mp-choice" disabled={pin.length !== 6 || busy} onClick={() => join("pin")}>
            Join! <span aria-hidden="true">↗</span>
          </button>
        </>
      )}
      {view === "everybody" && (
        <>
          <p className="fw-mp-note">{EVERYBODY_NOTE}</p>
          <button className="fw-start-play fw-mp-choice" disabled={busy} onClick={() => join("everybody")}>
            🌎 Let&apos;s go! <span aria-hidden="true">↗</span>
          </button>
        </>
      )}
      {busy && <p className="fw-mp-status" role="status">Getting the game ready… 🚜</p>}
      {problem && (
        <p className="fw-mp-error" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}
