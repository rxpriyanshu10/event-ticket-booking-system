// Original category illustrations, independent of venue or performer.
export function Poster({ category, seed }: { category: string; seed: string }) {
  const type = category.toLowerCase();
  const variation = [...seed].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 3;
  const theme = ["music", "workshop", "comedy", "art", "food"].includes(type)
    ? type
    : ["art", "pattern", "waves"][variation];
  const rings = Array.from({ length: 16 }, (_, i) => i);
  return (
    <svg
      viewBox="0 0 400 160"
      aria-hidden="true"
      preserveAspectRatio="xMidYMid slice"
    >
      {theme === "music" ? (
        <>
          <rect
            width="400"
            height="160"
            fill={variation === 1 ? "#ff8860" : "#ae9bff"}
          />
          <g transform="translate(268,88)">
            <circle r="151" fill="#201936" />
            {rings.map((i) => (
              <circle key={i} r={64 + i * 5.6} stroke="#625981" fill="none" />
            ))}
            <circle r="58" fill="#ffd46a" />
            <circle r="34" fill="#ff623e" />
            <circle r="7" fill="#241738" />
            <path
              d="M-55 -50L-99 -124L-140 -76Z M55 50L99 124L140 76Z"
              fill="white"
              opacity=".12"
            />
          </g>
          <path
            d="M73 28Q80 95 140 100Q80 103 73 165Q69 103 9 100Q69 96 73 28"
            fill="#fff4d3"
          />
        </>
      ) : theme === "workshop" ? (
        <>
          <rect width="400" height="160" fill="#f7c5a0" />
          <circle cx="284" cy="92" r="102" fill="#ff8463" />
          <path
            d="M230 -10H325V32Q324 43 345 53Q394 76 361 164H207Q169 85 210 53Q230 43 230 32Z"
            fill="#983b27"
          />
          {rings.slice(0, 6).map((i) => (
            <path
              key={i}
              d={"M192 " + (76 + i * 14) + " q92 -54 184 0"}
              fill="none"
              stroke="#f99564"
              strokeWidth="5"
            />
          ))}
          <path d="M55 173Q15 66 165 70Q268 82 218 173" fill="#fff3dc" />
          <ellipse cx="140" cy="77" rx="55" ry="13" fill="#573829" />
          <path
            d="M135 77Q126 22 65 -8Q62 48 135 55Q117 0 175 2Q185 37 133 55"
            fill="#344d30"
          />
        </>
      ) : theme === "comedy" ? (
        <>
          <rect width="400" height="160" fill="#ffcc58" />
          <g transform="translate(260,91) rotate(-15)" fill="#211c2b">
            <circle r="118" fill="#ff7447" stroke="#211c2b" strokeWidth="5" />
            <ellipse cx="-32" cy="-27" rx="10" ry="28" />
            <ellipse cx="30" cy="-27" rx="10" ry="28" />
            <path
              d="M-75 6Q-24 129 78 9"
              fill="none"
              stroke="#211c2b"
              strokeWidth="10"
              strokeLinecap="round"
            />
          </g>
          <path
            d="M60 61L95 146L111 140L96 49ZM7 91L81 152L88 141Z"
            fill="#251e26"
          />
        </>
      ) : theme === "food" ? (
        <>
          <rect width="400" height="160" fill="#ff9784" />
          {rings.slice(0, 4).map((i) => (
            <g
              key={i}
              transform={
                "translate(" + (65 + i * 90) + "," + (i % 2 ? 50 : 130) + ")"
              }
            >
              <circle r="65" fill="#f14e20" />
              <path d="M0 0Q-60 -20 -56 -74Q-2 -58 0 0" fill="#254e35" />
              <circle r="43" fill="#ffce56" />
              {rings.slice(0, 8).map((j) => (
                <path
                  key={j}
                  d="M0 0V44"
                  stroke="white"
                  strokeWidth="3"
                  transform={"rotate(" + j * 45 + ")"}
                />
              ))}
            </g>
          ))}
        </>
      ) : (
        <>
          <rect width="400" height="160" fill="#8dcebd" />
          {rings.map((i) => (
            <ellipse
              key={i}
              cx={76 + i * 17}
              cy={70 + i * 2}
              rx="64"
              ry="134"
              transform={
                "rotate(" +
                i * 9 +
                " " +
                (76 + i * 17) +
                " " +
                (70 + i * 2) +
                ")"
              }
              stroke={theme === "art" ? "#263e8b" : "#4b2789"}
              fill="none"
              strokeWidth="7"
            />
          ))}
          <circle cx="326" cy="36" r="60" fill="#ff7244" />
        </>
      )}
    </svg>
  );
}
