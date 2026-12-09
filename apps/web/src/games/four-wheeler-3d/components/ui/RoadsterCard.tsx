"use client";
/**
 * The Tesla Roadster info card (lib/teslaRoadster.ts): the real numbers in
 * kid words, and the honest note about flying. Shown in the dealership
 * viewer; the same words are the Help topic "tesla-roadster".
 */
import { ROADSTER_CARD } from "../../lib/teslaRoadster";
import { isTeslaModel, TESLA_CARDS } from "../../lib/teslaModels";
import { CYBERTRUCK_CARD } from "../../lib/cybertruck";
import { KING, KING_CARD } from "../../lib/seaCar";

export function RoadsterCard() {
  return (
    <section
      aria-label="Tesla Roadster facts"
      data-testid="roadster-card"
      style={{
        margin: "6px 0 10px",
        padding: "10px 12px",
        borderRadius: 12,
        background: "#1b2430",
        border: "1px solid #d40000aa",
        color: "#eef2f6",
      }}
    >
      <h3 style={{ margin: "0 0 6px", font: "800 17px system-ui" }}>
        ⚡ {ROADSTER_CARD.title}: the real numbers
      </h3>
      <ul style={{ margin: 0, padding: 0, listStyle: "none", fontSize: 14, lineHeight: 1.45 }}>
        {ROADSTER_CARD.facts.map((fact) => (
          <li key={fact}>{fact}</li>
        ))}
      </ul>
      <p style={{ margin: "8px 0 0", fontSize: 13, color: "#ffd86b" }}>
        {ROADSTER_CARD.honest}
      </p>
      <p style={{ margin: "6px 0 0", fontSize: 14, color: "#7cc8ff", fontWeight: 800 }}>
        🔋 Long-lasting battery ($200,000): the battery lasts as long flying as driving. It wears a MAX badge and a glowing blue stripe.
      </p>
    </section>
  );
}

/** The same card for the Model S, X and Y (lib/teslaModels.ts). */
export function TeslaModelCard({ id }: { id: string }) {
  const card = isTeslaModel(id) ? TESLA_CARDS[id] : id === "cybertruck" ? CYBERTRUCK_CARD : id === KING ? KING_CARD : null;
  if (!card) return null;
  return (
    <section
      aria-label={card.title}
      data-testid="tesla-model-card"
      style={{
        margin: "6px 0 10px",
        padding: "10px 12px",
        borderRadius: 12,
        background: "#1b2430",
        border: "1px solid #8fa3b8aa",
        color: "#eef2f6",
      }}
    >
      <h3 style={{ margin: "0 0 6px", font: "800 17px system-ui" }}>⚡ {card.title}</h3>
      <ul style={{ margin: 0, padding: 0, listStyle: "none", fontSize: 14, lineHeight: 1.45 }}>
        {card.facts.map((fact) => (
          <li key={fact}>{fact}</li>
        ))}
      </ul>
    </section>
  );
}

export default RoadsterCard;
