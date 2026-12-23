import { useEffect, useRef } from 'react';

export function WaveformCanvas({
  analyser,
  active,
}: {
  analyser: AnalyserNode | null;
  active: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const data = analyser ? new Uint8Array(analyser.frequencyBinCount) : new Uint8Array(24);

    const draw = () => {
      const { width, height } = canvas;
      ctx.clearRect(0, 0, width, height);
      if (analyser) analyser.getByteFrequencyData(data);

      const bars = Math.min(28, data.length);
      const step = width / bars;
      const barWidth = Math.max(3, step * 0.55);

      for (let i = 0; i < bars; i += 1) {
        const norm = analyser ? data[i] / 255 : 0.08;
        const barHeight = Math.max(4, norm * (height - 6));
        const x = i * step + (step - barWidth) / 2;
        const y = (height - barHeight) / 2;
        ctx.fillStyle = active ? '#0f766e' : '#94a3b8';
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, 3);
        ctx.fill();
      }
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [analyser, active]);

  return (
    <canvas
      ref={canvasRef}
      width={320}
      height={44}
      aria-label="Ovoz to'lqini vizualizatsiyasi"
      className="h-11 w-full rounded-xl bg-slate-100 dark:bg-slate-800"
    />
  );
}
