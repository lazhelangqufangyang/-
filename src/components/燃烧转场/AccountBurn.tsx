import { useEffect, useRef } from 'react';
import { AccountBurnEngine } from './AccountBurnEngine.js';

export type AccountBurnProps = {
  active?: boolean;
  duration?: number;
  onPeak?: () => void;
  onComplete?: () => void;
  className?: string;
};

export default function AccountBurn({
  active = false,
  duration = 1500,
  onPeak,
  onComplete,
  className = '',
}: AccountBurnProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<AccountBurnEngine | null>(null);
  const cbRef = useRef({ onPeak, onComplete });
  cbRef.current = { onPeak, onComplete };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !active) return undefined;

    const engine = new AccountBurnEngine(canvas, {
      duration,
      onPeak: () => cbRef.current.onPeak?.(),
      onComplete: () => cbRef.current.onComplete?.(),
    });
    engineRef.current = engine;
    const onResize = () => engine.resize();
    window.addEventListener('resize', onResize);
    engine.start();

    return () => {
      window.removeEventListener('resize', onResize);
      engine.destroy();
      engineRef.current = null;
    };
  }, [active, duration]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      className={className}
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100dvh',
        zIndex: 999,
        pointerEvents: 'none',
      }}
    />
  );
}
