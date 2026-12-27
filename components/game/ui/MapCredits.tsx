type Source = { short: string; rest?: string; href?: string };

// The first two stay on a narrow screen: their licences ask for a visible credit.
const SOURCES: Source[] = [
  { short: "© OpenStreetMap", rest: " contributors (ODbL)", href: "https://www.openstreetmap.org/copyright" },
  { short: "Weather: Open-Meteo", rest: ".com", href: "https://open-meteo.com/" },
  { short: "Maps3D" },
  { short: "Satlas", rest: ", Allen Institute for AI", href: "https://satlas.allen.ai/" },
  { short: "SRTM", rest: " / Terrain Tiles elevation", href: "https://registry.opendata.aws/terrain-tiles/" },
];

/** Map attribution. `restClass` marks the words a narrow screen may hide. */
export function MapCredits({ className, restClass }: { className: string; restClass?: string }) {
  return <p className={className}>
    {SOURCES.map(({ short, rest, href }) => {
      const text = <>{short}{rest && <span className={restClass}>{rest}</span>}</>;
      // A new tab: leaving the page would end the run.
      return href
        ? <a key={short} href={href} target="_blank" rel="noreferrer" aria-label={`${short}${rest ?? ""}, opens in a new tab`}>{text}</a>
        : <span key={short}>{text}</span>;
    })}
  </p>;
}
