// Use a simplified silhouette for the 16–24 px favicon.
export function mascotSvg(
  colors: { primary: string; deep: string; glow: string },
  dark: boolean,
  small = false
) {
  const { primary, deep, glow } = colors;
  const ink = "#17152f";
  const trim = dark ? "#ffffff" : "#f3efff";
  const frame = dark ? glow : primary;
  const cat =
    "M12 50 10 14Q10 6 17 10L37 23Q48 20 59 23L79 10Q86 6 86 14L84 50Q91 75 65 83L48 89 31 83Q5 75 12 50Z";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
  <title>蓝猫电竞</title>
  <defs>
    <linearGradient id="fur" x2="0" y2="1">
      <stop stop-color="${glow}"/><stop offset="1" stop-color="${primary}"/>
    </linearGradient>
  </defs>
  <g stroke-linejoin="round" stroke-linecap="round">
    <path d="${cat}" stroke="${trim}" stroke-width="9"/>
    <path d="${cat}" fill="url(#fur)" stroke="${ink}" stroke-width="5"/>
    ${
      small
        ? ""
        : `<path d="M19 33 18 20 30 28M77 33 78 20 66 28" fill="${deep}"/>
    <path d="M10 54C10 8 86 8 86 54" fill="none" stroke="${ink}" stroke-width="10"/>
    <path d="M11 51C11 10 85 10 85 51" fill="none" stroke="${frame}" stroke-width="5"/>
    <path d="M23 30Q48 10 73 30" stroke="white" stroke-opacity=".65" stroke-width="2.4" fill="none"/>`
    }
    <path d="M15 61Q14 32 33 39L48 46 63 39Q82 32 81 61Q81 76 48 84Q15 76 15 61" fill="#fff"/>
    <path d="M24 49 41 55Q40 67 31 64Q25 62 24 49M72 49 55 55Q56 67 65 64Q71 62 72 49" fill="${ink}"/>
    <path d="M53 25 40 36H47L43 44 57 33H50Z" fill="white"/>
    ${
      small
        ? ""
        : `<path d="M28 64l-3 4m8-3-2 3m37-4 3 4m-8-3 2 3" stroke="${glow}" stroke-width="2.5"/>
    <circle cx="35" cy="57" r="2" fill="white"/><circle cx="61" cy="57" r="2" fill="white"/>
    <path d="M44 63Q48 61 52 63L48 67Z" fill="${ink}"/>
    <path d="M40 69Q44 73 48 67Q52 73 56 69" stroke="${ink}" stroke-width="3" fill="none"/>`
    }
    <g stroke="${ink}" stroke-width="4.5" fill="${frame}">
      <rect x="4" y="43" width="14" height="26" rx="6"/>
      <rect x="78" y="43" width="14" height="26" rx="6"/>
    </g>
    ${
      small
        ? ""
        : `<path d="M10 50v8m76-8v8" stroke="white" stroke-width="3"/>
    <path d="M84 68Q82 80 64 78" fill="none" stroke="${ink}" stroke-width="5"/>
    <rect x="55" y="73" width="14" height="9" rx="4.5" fill="${glow}" stroke="${ink}" stroke-width="3.5"/>`
    }
  </g>
</svg>`.replace(/^ +$/gm, "");
}
