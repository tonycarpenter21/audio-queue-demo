import { type JSX, useEffect, useRef } from 'react';
import './V3Panels.css';

const BANDS: number = 16;

interface SpectrumBarsProps {
  /** The analyzer to draw (undefined draws flat bars). */
  analyzer: AnalyserNode | undefined;
  /** What the bars show, for screen readers and the caption under them. */
  label: string;
}

/**
 * A live 16-band spectrum. Bar heights are written straight to the DOM each animation frame, so
 * React does not re-render 60 times a second.
 */
function SpectrumBars({ analyzer, label }: SpectrumBarsProps): JSX.Element {
  const barsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const bars = barsRef.current;
    if (!analyzer || !bars) return undefined;
    analyzer.fftSize = BANDS * 2;
    analyzer.smoothingTimeConstant = 0.75;
    const levels = new Uint8Array(analyzer.frequencyBinCount);
    let frame: number = 0;
    const draw = (): void => {
      analyzer.getByteFrequencyData(levels);
      Array.from(bars.children).forEach((bar, index) => {
        (bar as HTMLElement).style.height = `${Math.max(4, ((levels[index] ?? 0) / 255) * 100)}%`;
      });
      frame = requestAnimationFrame(draw);
    };
    draw();
    return (): void => cancelAnimationFrame(frame);
  }, [analyzer]);

  return (
    <figure className="v3-spectrum-figure">
      <div aria-label={`${label} spectrum`} className="v3-spectrum" ref={barsRef} role="img">
        {Array.from({ length: BANDS }, (_, index) => (
          <div className="v3-spectrum-bar" key={index} />
        ))}
      </div>
      <figcaption className="v3-meta">{label}</figcaption>
    </figure>
  );
}

export default SpectrumBars;
