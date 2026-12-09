"use client";
// The look of the in-game phone: status bar icons, the wallpaper and the app
// icon colors. Pure presentation; every feature lives in PhonePanel.

/** "8:02" the way a phone status bar shows it (12-hour, no AM or PM). */
export function phoneTime(clock: number): string {
  const wrapped = ((clock % 24) + 24) % 24;
  const hour24 = Math.floor(wrapped);
  const minute = Math.floor((wrapped - hour24) * 60);
  return `${hour24 % 12 === 0 ? 12 : hour24 % 12}:${minute
    .toString()
    .padStart(2, "0")}`;
}

/** A pretend battery that drains a little through the game day. */
export function phoneBattery(clock: number): number {
  const sinceSix = (((clock - 6) % 24) + 24) % 24;
  return Math.max(18, Math.min(100, Math.round(100 - sinceSix * 3.4)));
}

export function PhoneStatusBar({ clock }: { clock: number }) {
  const battery = phoneBattery(clock);
  return (
    <div className="fw-phone-status">
      <time>{phoneTime(clock)}</time>
      <span className="fw-phone-status-icons">
        <svg
          width="18"
          height="12"
          viewBox="0 0 18 12"
          role="img"
          aria-label="Full phone signal"
        >
          {[0, 1, 2, 3].map((i) => (
            <rect
              key={i}
              x={i * 4.6}
              y={9 - i * 3}
              width="3.2"
              height={3 + i * 3}
              rx="0.9"
              fill="currentColor"
            />
          ))}
        </svg>
        <svg
          width="16"
          height="12"
          viewBox="0 0 16 12"
          role="img"
          aria-label="Wi-Fi connected"
        >
          <path
            d="M8 11.2 5.6 8.7a3.4 3.4 0 0 1 4.8 0L8 11.2Z"
            fill="currentColor"
          />
          <path
            d="M3.6 6.7a6.2 6.2 0 0 1 8.8 0"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M1.2 4.2a9.6 9.6 0 0 1 13.6 0"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            fill="none"
          />
        </svg>
        <span
          className="fw-phone-battery"
          role="img"
          aria-label={`Battery ${battery} percent`}
        >
          <span
            style={{
              width: `${battery}%`,
              background: battery <= 20 ? "#ff453a" : undefined,
            }}
          />
        </span>
      </span>
    </div>
  );
}

/** A drawn landscape wallpaper that follows the game's day and night. */
export function PhoneWallpaper({ clock }: { clock: number }) {
  const hour = ((clock % 24) + 24) % 24;
  const night = hour < 6 || hour >= 19.5;
  const dusk = !night && (hour < 8 || hour >= 17.5);
  const sky = night
    ? ["#0b1230", "#1d2a5a", "#3a3f6e"]
    : dusk
      ? ["#2b3f7a", "#d9787a", "#f6c27c"]
      : ["#2f7fd4", "#6fb3ec", "#bfe3f5"];
  const hills = night
    ? ["#1a2a3a", "#13202c", "#0c151d"]
    : dusk
      ? ["#5a5470", "#3f3d58", "#2a2b40"]
      : ["#5f9e6c", "#3d7a50", "#285a3c"];
  return (
    <svg
      className="fw-phone-wallpaper"
      viewBox="0 0 390 844"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="fw-phone-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={sky[0]} />
          <stop offset="0.55" stopColor={sky[1]} />
          <stop offset="1" stopColor={sky[2]} />
        </linearGradient>
      </defs>
      <rect width="390" height="844" fill="url(#fw-phone-sky)" />
      {night ? (
        <>
          <circle cx="292" cy="190" r="34" fill="#f3efd8" />
          <circle cx="306" cy="180" r="30" fill={sky[1]} />
          {Array.from({ length: 26 }, (_, i) => (
            <circle
              key={i}
              cx={(i * 97) % 390}
              cy={40 + ((i * 61) % 360)}
              r={i % 4 ? 1 : 1.6}
              fill="#ffffffcc"
            />
          ))}
        </>
      ) : (
        <circle cx="215" cy={dusk ? 520 : 498} r="22" fill="#fff4cf" />
      )}
      <path
        d="M0 520 C70 460 120 470 180 500 S300 430 390 470 V844 H0Z"
        fill={hills[0]}
      />
      <path
        d="M0 600 C90 560 160 590 230 570 S340 540 390 560 V844 H0Z"
        fill={hills[1]}
      />
      <path
        d="M0 690 C80 660 170 680 250 660 S350 650 390 670 V844 H0Z"
        fill={hills[2]}
      />
      {[30, 64, 330, 360].map((x, i) => (
        <path
          key={x}
          d={`M${x} ${610 + i * 12} l14 -${46 + i * 6} l14 ${46 + i * 6}Z`}
          fill={hills[2]}
          opacity="0.9"
        />
      ))}
    </svg>
  );
}

/** Rounded-square icon colors, one look per app. */
export const PHONE_ICON_STYLE: Record<string, string> = {
  amazon: "linear-gradient(160deg, #ffb755, #e0802a)",
  tesla: "linear-gradient(160deg, #3a3f45, #0d0f11)",
  hunting: "linear-gradient(160deg, #7fa64a, #3e6224)",
  calculator: "linear-gradient(160deg, #4a4a4e, #1c1c1e)",
  gps: "linear-gradient(160deg, #4fc8ff, #0a6fd6)",
  maps: "linear-gradient(160deg, #8fe089, #2e9a58)",
  disney: "linear-gradient(160deg, #2b4fb8, #101c4d)",
  youtube: "linear-gradient(160deg, #ff5a52, #c4161c)",
  games: "linear-gradient(160deg, #a77cff, #5a2fd0)",
  music: "linear-gradient(160deg, #ff6f8e, #e0245e)",
  weather: "linear-gradient(160deg, #5cc0ff, #1d64d6)",
  firetruck: "linear-gradient(160deg, #ff7a48, #d0241c)",
  photos: "linear-gradient(160deg, #ffffff, #e6e6ea)",
};

/** Apps that sit in the dock along the bottom, like a real phone. */
export const PHONE_DOCK = ["gps", "youtube", "music", "photos"];
