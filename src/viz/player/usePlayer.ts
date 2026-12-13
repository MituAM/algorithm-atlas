import { useCallback, useEffect, useRef, useState } from 'react';

export interface Player {
  /** Current position, 0..total (fractional while playing). */
  step: number;
  total: number;
  playing: boolean;
  /** Playback rate multiplier; 1 plays the whole trace in `baseSeconds`. */
  rate: number;
  play(): void;
  pause(): void;
  toggle(): void;
  stepBy(delta: number): void;
  seek(step: number): void;
  setRate(rate: number): void;
}

/**
 * Drives a step counter with requestAnimationFrame. Visualisations read `step`
 * and decide what is visible; the player knows nothing about the algorithm.
 */
export function usePlayer(
  total: number,
  /** Changing this (e.g. a new trace object) restarts playback from the beginning. */
  resetKey: unknown,
  { baseSeconds = 6, autoplay = true } = {},
): Player {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const stepRef = useRef(0);

  // A new trace starts from the beginning.
  useEffect(() => {
    stepRef.current = 0;
    setStep(0);
    setPlaying(autoplay && total > 0 && !prefersReducedMotion());
    if (!autoplay || prefersReducedMotion()) {
      stepRef.current = total;
      setStep(total);
    }
  }, [total, resetKey, autoplay]);

  useEffect(() => {
    if (!playing) return;
    const perSecond = Math.max(total / baseSeconds, 20) * rate;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      // Cap the frame delta so returning from a background tab doesn't jump to the
      // end, but leave room for slow devices that only manage a few frames a second.
      // rAF timestamps are frame start times and can precede `last`.
      const dt = Math.max(0, Math.min(now - last, 250)) / 1000;
      last = now;
      const next = Math.min(total, stepRef.current + perSecond * dt);
      stepRef.current = next;
      setStep(next);
      if (next >= total) setPlaying(false);
      else frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, total, rate, baseSeconds]);

  const seek = useCallback(
    (s: number) => {
      const clamped = Math.max(0, Math.min(total, s));
      stepRef.current = clamped;
      setStep(clamped);
    },
    [total],
  );

  return {
    step,
    total,
    playing,
    rate,
    play: () => {
      if (stepRef.current >= total) seek(0);
      setPlaying(true);
    },
    pause: () => setPlaying(false),
    toggle: () => {
      if (playing) setPlaying(false);
      else {
        if (stepRef.current >= total) seek(0);
        setPlaying(true);
      }
    },
    stepBy: (delta) => {
      setPlaying(false);
      seek(Math.round(stepRef.current) + delta);
    },
    seek: (s) => {
      setPlaying(false);
      seek(s);
    },
    setRate,
  };
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}
