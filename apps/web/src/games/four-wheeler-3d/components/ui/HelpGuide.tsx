"use client";
import { useEffect, useState, type FormEvent } from "react";
import {
  askHelp,
  HELP_SECTIONS,
  HELP_TOPICS,
  helpPictureUrl,
  POPULAR_QUESTIONS,
  type HelpAnswer,
  type HelpTopic,
} from "../../lib/helpTopics";
import {
  hideAircraftOffer,
  hideAircraftReady,
  openHelp,
  useHelpState,
  type ReadyKind,
} from "../../lib/helpState";
import { useFourWheeler3dStore } from "../../lib/store";
import { useAdventureSession } from "../../lib/adventureSession";
import { AIRCRAFT_PACKAGE_PRICE } from "../../lib/catalog";
import {
  buyOffer,
  STARTER_AIRCRAFT_PRICES,
  unlockStarterAircraft,
} from "../../lib/economy";
import { transact } from "../../lib/transactions";
import { announceAircraft, flyNow } from "../AdventureRuntime";

const dollars = (n: number) => "$" + Math.round(n).toLocaleString("en-US");
import { ReadAloudButton } from "@/shared/components/ReadAloudButton";

/** Keys typed into a Help box must never drive the truck or pause the game. */
const keepKeys = {
  onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation(),
  onKeyUp: (e: React.KeyboardEvent) => e.stopPropagation(),
};

/**
 * A small "❓ Ask Question" button that opens Help with a question already
 * asked. Put one anywhere a kid tends to get stuck.
 */
export function AskQuestionButton({
  question,
  label = "❓ Ask Question",
}: {
  question: string;
  label?: string;
}) {
  return (
    <button
      type="button"
      className="fw-ask-question"
      onClick={() => openHelp(question)}
    >
      {label}
    </button>
  );
}

/**
 * The drawing shown when a topic has no game screenshot yet: a little screen
 * with the buttons to tap, numbered in order, the first one glowing.
 */
export function HelpSketch({ topic }: { topic: HelpTopic }) {
  const { scene, buttons } = topic.picture;
  const W = 320;
  // Lay the buttons out in rows that fit the little screen.
  const placed: { label: string; x: number; y: number; w: number }[] = [];
  let x = 14,
    y = 104;
  for (const label of buttons) {
    const w = Math.min(W - 28, 30 + [...label].length * 7.2);
    if (x + w > W - 14) {
      x = 14;
      y += 38;
    }
    placed.push({ label, x, y, w });
    x += w + 10;
  }
  const H = y + 46;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`Picture: ${topic.title}`}
      className="fw-help-sketch"
    >
      <rect
        x="2"
        y="2"
        width={W - 4}
        height={H - 4}
        rx="16"
        fill="#24402f"
        stroke="#9fd6a5"
        strokeWidth="2"
      />
      <rect x="2" y="2" width={W - 4} height="88" rx="16" fill="#3d6b8a" />
      <rect x="2" y="60" width={W - 4} height="30" fill="#4d7a3a" />
      <text x={W / 2} y="66" fontSize="52" textAnchor="middle">
        {scene}
      </text>
      {placed.map((b, i) => (
        <g key={`${b.label}-${i}`}>
          <rect
            x={b.x}
            y={b.y}
            width={b.w}
            height="30"
            rx="12"
            fill={i === 0 ? "#ffd75e" : "#17201d"}
            stroke={i === 0 ? "#fff3c4" : "#9fd6a5"}
            strokeWidth="2"
          />
          <text
            x={b.x + b.w / 2 + 6}
            y={b.y + 20}
            fontSize="13"
            fontWeight="800"
            textAnchor="middle"
            fill={i === 0 ? "#263122" : "#f6f1e2"}
            fontFamily="system-ui, sans-serif"
          >
            {b.label}
          </text>
          <circle cx={b.x + 4} cy={b.y + 2} r="9" fill="#e0481a" />
          <text
            x={b.x + 4}
            y={b.y + 6}
            fontSize="11"
            fontWeight="900"
            textAnchor="middle"
            fill="#fff"
            fontFamily="system-ui, sans-serif"
          >
            {i + 1}
          </text>
        </g>
      ))}
      {placed[0] && (
        <text
          x={placed[0].x + placed[0].w - 8}
          y={placed[0].y + 46}
          fontSize="24"
        >
          👆
        </text>
      )}
    </svg>
  );
}

/**
 * The picture for a topic: a real screenshot from the game when one has been
 * saved (public/games/four-wheeler-3d/help/<id>.jpg), else the drawing.
 */
export function HelpPicture({ topic }: { topic: HelpTopic }) {
  const [photo, setPhoto] = useState<string | null>(null);
  // Load the screenshot off to the side; show it only once it really exists,
  // so a missing file never flashes a broken picture.
  useEffect(() => {
    const url = helpPictureUrl(topic.id);
    const probe = new Image();
    probe.onload = () => setPhoto(url);
    probe.src = url;
    return () => {
      probe.onload = null;
    };
  }, [topic.id]);
  return (
    <div className="fw-help-picture">
      {photo ? (
        <div
          role="img"
          aria-label={`What it looks like: ${topic.title}`}
          className="fw-help-photo"
          style={{ backgroundImage: `url(${photo})` }}
        />
      ) : (
        <HelpSketch topic={topic} />
      )}
    </div>
  );
}

function TopicAnswer({ topic }: { topic: HelpTopic }) {
  return (
    <article className="fw-help-answer" data-read-aloud>
      <h3>
        <span aria-hidden="true">{topic.emoji}</span> {topic.title}
      </h3>
      <HelpPicture key={topic.id} topic={topic} />
      <ol>
        {topic.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </article>
  );
}

/**
 * The Help window. A kid can ask a question in their own words, tap a popular
 * question, or open any section of the full guide. Everything is local.
 */
export function HelpGuide() {
  const asked = useHelpState((s) => s.asked),
    preset = useHelpState((s) => s.question);
  const [text, setText] = useState(preset ?? "");
  const [result, setResult] = useState<
    (HelpAnswer & { question: string }) | null
  >(() => (preset ? { ...askHelp(preset), question: preset } : null));
  // An Ask Question button somewhere else asked while Help was already open.
  const [seen, setSeen] = useState(asked);
  if (seen !== asked) {
    setSeen(asked);
    if (preset) {
      setText(preset);
      setResult({ ...askHelp(preset), question: preset });
    }
  }
  const ask = (question: string) => {
    setText(question);
    setResult(question.trim() ? { ...askHelp(question), question } : null);
  };
  const show = (topic: HelpTopic) => {
    setText(topic.title);
    setResult({ best: topic, others: [], question: topic.title });
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    ask(text);
  };
  const chips = (questions: string[]) => (
    <div className="fw-help-chips">
      {questions.map((q) => (
        <button key={q} type="button" onClick={() => ask(q)}>
          {q}
        </button>
      ))}
    </div>
  );
  return (
    <div className="fw-guide fw-help">
      <form className="fw-help-ask" onSubmit={submit} role="search">
        <input
          type="text"
          enterKeyHint="search"
          aria-label="Ask a question"
          placeholder="Ask a question..."
          value={text}
          onChange={(e) => setText(e.target.value)}
          {...keepKeys}
        />
        <button type="submit" className="fw-primary">
          Ask
        </button>
      </form>
      {!result && (
        <div data-read-aloud>
          <p className="fw-muted">
            Type a question, like “how do I make money?”, or tap one:
          </p>
          {chips(POPULAR_QUESTIONS)}
        </div>
      )}
      {result && !result.best && (
        <div data-read-aloud>
          <p className="fw-help-unknown">
            I don’t know that one yet! Try one of these:
          </p>
          {chips(POPULAR_QUESTIONS)}
        </div>
      )}
      {result?.best && (
        <>
          <TopicAnswer topic={result.best} />
          {result.others.length > 0 && (
            <>
              <p className="fw-muted">Did you mean:</p>
              <div className="fw-help-chips">
                {result.others.map((t) => (
                  <button key={t.id} type="button" onClick={() => show(t)}>
                    {t.emoji} {t.title}
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )}
      <h3 className="fw-help-all">📖 Everything you can do</h3>
      {HELP_SECTIONS.map((section) => (
        <details key={section.id} className="fw-help-section">
          <summary>{section.title}</summary>
          {HELP_TOPICS.filter((t) => t.section === section.id).map((t) => (
            <div key={t.id} className="fw-help-topic">
              <h4>
                <span aria-hidden="true">{t.emoji}</span> {t.title}
              </h4>
              <ul>
                {t.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ul>
              <button type="button" onClick={() => show(t)}>
                Show me a picture
              </button>
            </div>
          ))}
        </details>
      ))}
    </div>
  );
}

const READY_STEPS: Record<ReadyKind, string[]> = {
  package: [
    "Tap Fly now! below, or walk up to a plane and tap 🚗 Get in.",
    "Hold 🦶 GAS and zoom down the runway until you lift off.",
    "Tap Climb to go up, Level to fly flat, Descend to come down. Steer with ← and →.",
    "Tap Parachute to jump out!",
  ],
  plane: [
    "Tap Fly now! below, or walk up to your plane and tap 🚗 Get in.",
    "Hold 🦶 GAS and zoom down the runway until you lift off.",
    "Tap Climb to go up, Level to fly flat, Descend to come down. Steer with ← and →.",
    "Tap Parachute to jump out!",
  ],
  heli: [
    "Tap Fly now! below, or walk up to your helicopter and tap 🚗 Get in.",
    "Tap Climb. Helicopters go straight up, no runway needed!",
    "Hold 🦶 GAS to fly forward. Tap Level to hover, Descend to come down.",
    "Tap Parachute to jump out!",
  ],
};
const READY_TITLE: Record<ReadyKind, string> = {
  package: "Your aircraft are ready!",
  plane: "Your plane is ready!",
  heli: "Your helicopter is ready!",
};

/** "Your aircraft are ready!": where they are, how to fly, and a Fly now! button. */
export function AircraftReadyCard() {
  const kind = useHelpState((s) => s.aircraftReady);
  if (!kind) return null;
  const steps = READY_STEPS[kind];
  const where =
    kind === "package" ? (
      <>
        🛬 Planes and the jet: at the airport runway.
        <br />
        🚁 Helicopters: on their helipads.
      </>
    ) : kind === "plane" ? (
      <>🛬 Your plane is on the airport runway.</>
    ) : (
      <>🚁 Your helicopter is on the helipad.</>
    );
  const words = `${READY_TITLE[kind]} ${steps.join(" ")}`;
  return (
    <div
      className="fw-buy-confirm fw-aircraft-ready"
      role="dialog"
      aria-modal="true"
      aria-label={READY_TITLE[kind]}
    >
      <div>
        <ReadAloudButton variant="icon" text={words} />
        <h3>
          {kind === "heli" ? "🚁" : "✈️"} {READY_TITLE[kind]}
        </h3>
        <p className="fw-ready-where">{where}</p>
        <ol className="fw-ready-steps">
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <div className="fw-buy-choices">
          <button
            type="button"
            className="fw-buy-yes"
            autoFocus
            onClick={() => {
              hideAircraftReady();
              flyNow();
            }}
          >
            ✈️ Fly now!
          </button>
          <button type="button" onClick={hideAircraftReady}>
            Later
          </button>
        </div>
        <AskQuestionButton question="How do I fly a plane?" />
      </div>
    </div>
  );
}

/**
 * The buy card at a locked starter plane or helicopter, the way the train
 * asks: the whole Aircraft Package, or just this one aircraft.
 */
export function AircraftOfferCard() {
  const vehicleId = useHelpState((s) => s.aircraftOffer);
  const money = useFourWheeler3dStore((s) => s.progress.money);
  const vehicle = useFourWheeler3dStore((s) =>
    vehicleId ? s.progress.adventure.fleet[vehicleId] : undefined,
  );
  if (!vehicleId || !vehicle) return null;
  const heli = vehicle.type === "heli" || vehicle.type === "chopper";
  const single = Object.hasOwn(STARTER_AIRCRAFT_PRICES, vehicleId)
    ? STARTER_AIRCRAFT_PRICES[vehicleId]
    : undefined;
  const name = heli ? "helicopter" : "plane";
  const packageShort = Math.max(0, AIRCRAFT_PACKAGE_PRICE - money);
  const singleShort = single ? Math.max(0, single - money) : 0;
  const buyPackage = () => {
    const at = useAdventureSession.getState().playerSnapshot;
    if (!transact((p) => buyOffer(p, "anyStore:aircraft", at))) return;
    hideAircraftOffer();
    announceAircraft("package");
  };
  const buySingle = () => {
    if (!transact((p) => unlockStarterAircraft(p, vehicleId))) return;
    hideAircraftOffer();
    announceAircraft(heli ? "heli" : "plane");
  };
  const title = "Would you like to buy the plane package for $1,000,000?";
  const spoken = single
    ? `${title} You get the Plane, Biplane, Jet, Helicopter and Chopper. Or would you like to buy only the ${name}? It is ${dollars(single)}.`
    : `${title} You get the Plane, Biplane, Jet, Helicopter and Chopper.`;
  return (
    <div
      className="fw-buy-confirm fw-aircraft-offer"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div>
        <ReadAloudButton variant="icon" text={spoken} />
        <h3>
          {heli ? "🚁" : "✈️"} {title}
        </h3>
        <p>
          You get every one: Plane, Biplane, Jet, Helicopter and Chopper, each
          with its own landing spot.
        </p>
        <button
          type="button"
          className="fw-offer-main"
          disabled={packageShort > 0}
          onClick={buyPackage}
        >
          {packageShort > 0
            ? `You need ${dollars(packageShort)} more`
            : "✈️ Buy the plane package · $1,000,000"}
        </button>
        {single !== undefined && (
          <div className="fw-offer-single">
            <p>Or would you like to buy only the {name}?</p>
            <button
              type="button"
              disabled={singleShort > 0}
              onClick={buySingle}
            >
              {singleShort > 0
                ? `You need ${dollars(singleShort)} more`
                : `Accept · ${dollars(single)}`}
            </button>
          </div>
        )}
        {(packageShort > 0 || singleShort > 0) && (
          <AskQuestionButton
            question="How do I make money?"
            label="❓ How do I get money?"
          />
        )}
        <button
          type="button"
          className="fw-offer-no"
          onClick={hideAircraftOffer}
        >
          No thanks
        </button>
      </div>
    </div>
  );
}
