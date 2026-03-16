import React, { useEffect, useRef, useState } from "react";

type Phase = "idle" | "fadeIn" | "hold" | "fadeOut";

const FADE_IN_MS = 1200;
const HOLD_MS = 2500;
const FADE_OUT_MS = 1200;

interface RoleRevealOverlayProps {
  isZombie: boolean;
  roundActive: boolean;
  roundStartMicros: bigint | null;
}

export function RoleRevealOverlay({
  isZombie,
  roundActive,
  roundStartMicros,
}: RoleRevealOverlayProps) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [opacity, setOpacity] = useState(0);
  const lastTriggerRef = useRef<{ roundStart: bigint; isZombie: boolean } | null>(null);
  const phaseStartRef = useRef<number>(0);

  useEffect(() => {
    if (!roundActive || roundStartMicros == null) return;

    const key = { roundStart: roundStartMicros, isZombie };
    const last = lastTriggerRef.current;
    const shouldTrigger =
      !last ||
      last.roundStart !== key.roundStart ||
      last.isZombie !== key.isZombie;

    if (shouldTrigger) {
      lastTriggerRef.current = key;
      phaseStartRef.current = performance.now();
      setPhase("fadeIn");
      setOpacity(0);
    }
  }, [roundActive, roundStartMicros, isZombie]);

  useEffect(() => {
    if (phase === "idle") return;

    let rafId: number;
    const start = () => {
      const elapsed = performance.now() - phaseStartRef.current;

      if (phase === "fadeIn") {
        const t = Math.min(1, elapsed / FADE_IN_MS);
        setOpacity(t * t); // ease-in
        if (t >= 1) {
          setPhase("hold");
          phaseStartRef.current = performance.now();
        }
      } else if (phase === "hold") {
        setOpacity(1);
        if (elapsed >= HOLD_MS) {
          setPhase("fadeOut");
          phaseStartRef.current = performance.now();
        }
      } else if (phase === "fadeOut") {
        const t = Math.min(1, elapsed / FADE_OUT_MS);
        setOpacity(1 - t * t); // ease-out
        if (t >= 1) {
          setPhase("idle");
          setOpacity(0);
          return;
        }
      }

      rafId = requestAnimationFrame(start);
    };
    rafId = requestAnimationFrame(start);
    return () => cancelAnimationFrame(rafId);
  }, [phase]);

  if (phase === "idle" && opacity === 0) return null;

  const label = isZombie ? "YOU ARE A ZOMBIE" : "YOU ARE A HUMAN";
  const tagline = isZombie ? "Eat humans!" : "Run! Don't turn green";

  return (
    <div
      className={`role-reveal-overlay ${isZombie ? "role-reveal-zombie" : "role-reveal-human"}`}
      style={{ opacity }}
      aria-live="polite"
    >
      <div className="role-reveal-content">
        <span className="role-reveal-label">{label}</span>
        <span className="role-reveal-tagline">{tagline}</span>
      </div>
    </div>
  );
}
