import styles from "./dot-metric.module.css";

const digitRows=["11111/10001/10001/10001/10001/10001/11111","00100/01100/00100/00100/00100/00100/01110","11111/00001/00001/11111/10000/10000/11111","11111/00001/00001/01111/00001/00001/11111","10001/10001/10001/11111/00001/00001/00001","11111/10000/10000/11111/00001/00001/11111","11111/10000/10000/11111/10001/10001/11111","11111/00001/00010/00100/01000/01000/01000","11111/10001/10001/11111/10001/10001/11111","11111/10001/10001/11111/00001/00001/11111"];

/** Spectrum's shared numeric glyphs. Units stay in the normal typeface. */
export function DotDigits({ digits }: { digits: string }) {
  const widths = [...digits].map(char => char === "," || char === "." ? 7 : 18);
  const width = widths.reduce((sum, size) => sum + size, 0) - 3;
  let start = 0;
  const cells = [...digits].flatMap((char, index) => {
    const x = start;
    start += widths[index];
    if (char === ".") return <circle key={index * 100} cx={x + 2.5} cy="19.5" r="1" fill="currentColor" />;
    if (char === ",") return [
      <circle key={index * 100} cx={x + 2.5} cy="18.5" r="1" fill="currentColor" />,
      <circle key={index * 100 + 1} cx={x + 1.5} cy="20.5" r="1" fill="currentColor" />,
    ];
    return digitRows[Number(char)].split("/").flatMap((row, y) => [...row].map((cell, col) => cell === "1"
      ? <circle key={index * 100 + y * 5 + col} cx={x + col * 3 + 1.5} cy={y * 3 + 1.5} r="1" fill="currentColor" />
      : null));
  });
  return <svg aria-hidden="true" viewBox={`0 0 ${width} 22`} width={Math.min(135, width * 1.35)} height="32">{cells}</svg>;
}

export function SpectrumMetric({ value }: { value: string }) {
  const parts = value.split(/([0-9]+(?:[.,][0-9]+)*)/);
  if (parts.length === 1) return <>{value}</>;
  return <span className={styles.metric}>
    <span className={styles.text}>{value}</span>
    <span className={styles.art} aria-hidden="true">{parts.map((part, index) =>
      part.trim() ? index % 2 ? <DotDigits key={index} digits={part} /> : <span className={styles.unit} key={index}>{part.trim()}</span> : null
    )}</span>
  </span>;
}
