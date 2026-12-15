// eight-pixel silhouettes. s = shadow, m = metal, h = highlight, a = accent.
const patterns: Record<string, [string, string[]]> = {
  astronaut: [
    "#b8eea7",
    [
      "..mmmm..",
      ".hmmmhm.",
      ".maaaam.",
      "..mssm..",
      ".hmmmmh.",
      "smmaamms",
      "smhmmmms",
      "..mssm..",
      "..ms.ms.",
    ],
  ],
  dancer: [
    "#73d9de",
    [
      "...hh...",
      "..mahm..",
      "...mm...",
      "..haam..",
      ".maaasm.",
      "smmaamhs",
      "..mmmm..",
      "..ms.m..",
      ".ms..ms.",
    ],
  ],
  fleeing: [
    "#ffbd51",
    [
      "....hh..",
      "...mah..",
      "...mm..m",
      "..haams.",
      ".msaam..",
      "ms.mm...",
      "..msmm..",
      ".ms..s..",
      "ms...ms.",
    ],
  ],
  F: [
    "#b3efff",
    [
      "........",
      "........",
      "..mmmm..",
      ".mhaaam.",
      ".maaaam.",
      "..mmmm..",
      "........",
    ],
  ],
  L: [
    "#ffdf9c",
    [
      "..hhhh..",
      ".haaaah.",
      ".haaaah.",
      "..maam..",
      "...mm...",
      "...mm...",
      "..mhhm..",
      "..ssss..",
    ],
  ],
  "/": [
    "#daa35b",
    [
      "hm....mh",
      "hm....mh",
      "hm....mh",
      "ha....ah",
      "hm....mh",
      "hm....mh",
      "hm....mh",
      "hm....mh",
      "ss....ss",
    ],
  ],
  H: [
    "#69abb9",
    [
      ".hhhhhh.",
      ".mhhhhm.",
      ".maaaam.",
      ".mssaam.",
      ".maaaam.",
      ".maaaam.",
      ".mhhhhm.",
      ".ssssss.",
      ".m....m.",
    ],
  ],
  B: [
    "#73d9a0",
    [
      "........",
      "smmmmmms",
      "mahamham",
      "msmsmsms",
      "mhmsmsms",
      "msmhmhms",
      "msmsmsms",
      "smmmmmms",
      "ssssssss",
    ],
  ],
  T: [
    "#b9875a",
    [
      "........",
      ".ssssss.",
      "haaaaaam",
      "mahhhham",
      "maaaaasm",
      ".mmmmmm.",
      "..m..m..",
      "..s..s..",
    ],
  ],
  C: [
    "#ca885d",
    [
      "..hhhh..",
      "..maam..",
      "..maam..",
      ".hssssm.",
      ".maaaam.",
      "..mmmm..",
      "...hm...",
      "..mssm..",
      ".s....s.",
    ],
  ],
  K: [
    "#dfac62",
    [
      ".hhhhhh.",
      ".mammam.",
      ".mssmsm.",
      ".mssmsm.",
      ".mmmmmm.",
      ".mhmhmm.",
      ".msmsmm.",
      ".mmmmmm.",
      ".ssssss.",
    ],
  ],
  W: [
    "#5fe6c3",
    [
      ".hhhhhh.",
      ".maaaam.",
      ".masasm.",
      ".msssam.",
      ".ssssss.",
      "hmmmmmmh",
      "maahaasm",
      ".mmmmmm.",
      ".s....s.",
    ],
  ],
  E: [
    "#f39e55",
    [
      "..hmmh..",
      ".hssssm.",
      "hmmhhmmh",
      "maassaam",
      "hmmhhmmh",
      "maassaam",
      "hmmhhmmh",
      ".mssssm.",
      "..m..m..",
    ],
  ],
  J: [
    "#eadc6a",
    [
      ".hhhhhh.",
      ".msmsmm.",
      ".mahamm.",
      ".msmsmm.",
      ".mmmmmm.",
      ".mssham.",
      ".mssmam.",
      ".mmmmmm.",
      ".ssssss.",
    ],
  ],
  A: [
    "#8cd6ba",
    [
      "..hhhh..",
      ".hmmmmh.",
      "hmmashmh",
      "mashhsam",
      "msmhhmsm",
      "mhasasmm",
      ".mmmmmm.",
      ".hsmssh.",
      ".ssssss.",
    ],
  ],
  "+": [
    "#b4926e",
    [
      "........",
      ".hhhhhh.",
      "hammmmah",
      "mahssham",
      "mashhsam",
      "mashhsam",
      "mahssham",
      ".maaaam.",
      ".ssssss.",
    ],
  ],
  S: [
    "#bc91d9",
    [
      ".hhhhhh.",
      ".msahsm.",
      ".msmmsm.",
      ".mmmmmm.",
      ".mshhsm.",
      ".mhsshm.",
      ".mhsshm.",
      ".mshhsm.",
      ".ssssss.",
    ],
  ],
  D: [
    "#daa35b",
    [
      "hhhhhhhh",
      "hmmssmmh",
      "hmmssmmh",
      "haassaah",
      "hmmssmmh",
      "hmhsshmh",
      "hmmssmmh",
      "hmmssmmh",
      "ssssssss",
    ],
  ],
};

const palettes = ["#202d32", "#50636b", "#aabec1"];

function tint(hex: string, amount: number) {
  const value = parseInt(hex.slice(1), 16);

  return (
    "rgb(" +
    [16, 8, 0]
      .map((shift) => Math.round(((value >> shift) & 255) * amount))
      .join(",") +
    ")"
  );
}

// precompute horizontal runs and lighting shades once for the canvas renderer.
const sprites = new Map(
  Object.entries(patterns).map(([symbol, [accent, rows]]) => {
    const runs = rows.flatMap((row, y) =>
      Array.from(row.matchAll(/(s+|m+|h+|a+)/g), (match) => ({
        x: match.index,
        y,
        width: match[0].length,
        ink: "smha".indexOf(match[0][0]),
      })),
    );

    const shades = [0.38, 0.55, 0.7, 0.86, 1].map((amount) =>
      [...palettes, accent].map((c) => tint(c, amount)),
    );

    return [symbol, { runs, shades }] as const;
  }),
);

// return false when the caller should fall back to a map glyph.
export function drawTileArt(
  ctx: CanvasRenderingContext2D,
  symbol: string,
  x: number,
  y: number,
  level: number,
  visible: boolean,
) {
  const sprite = sprites.get(symbol);
  if (!sprite) return false;

  const colors = visible
    ? sprite.shades[level]
    : ["#141414", "#2d2d2d", "#525252", "#383838"];

  for (const run of sprite.runs) {
    ctx.fillStyle = colors[run.ink];
    ctx.fillRect(x + run.x, y + run.y + 1, run.width, 1);
  }

  return true;
}
