import React, { useState, useEffect, useRef } from "react";
import type { Player, GameConfig, BotZombie } from "../module_bindings/types";
import type { Identity } from "spacetimedb";
import type { DbConnection } from "../module_bindings";

const ROUND_RESET_DELAY_MICROS = 10_000_000n; // 10 seconds
const ROUND_DURATION_MICROS = 3n * 60n * 1_000_000n; // 3 minutes

const BOOST_DURATION_MS = 3_000;
const COOLDOWN_DURATION_MS = 15_000;
const CHARGE_DURATION_MS = COOLDOWN_DURATION_MS - BOOST_DURATION_MS; // 12s

interface HUDProps {
  players: Player[];
  config: GameConfig | null;
  botZombies?: BotZombie[];
  localIdentity?: Identity;
  connection: DbConnection | null;
  pingMs?: number | null;
  voiceEnabled?: boolean;
  onVoiceToggle?: () => void;
  onLeaveRoom?: () => void;
}

/** Fire this from anywhere that calls useZombieAbility so the HUD bar animates immediately. */
export const BOOST_ACTIVATED_EVENT = "zovid-boost-activated";
export function fireBoostActivated() {
  window.dispatchEvent(new Event(BOOST_ACTIVATED_EVENT));
}

/**
 * Drives the ability bar from a single activation timestamp.
 * Listens for the 'zovid-boost-activated' custom event so ANY trigger
 * (HUD button, Space key, touch zone) starts the animation.
 *
 * Timeline after activation at T:
 *   T → T+3s   : deplete 1→0  (boosting)
 *   T+3s → T+15s: charge  0→1  (cooldown)
 *   T+15s+      : full, ready
 */
function useAbilityBar(active: boolean) {
  const [fill, setFill] = useState(1);
  const [isBoosting, setIsBoosting] = useState(false);
  const [isReady, setIsReady] = useState(true);
  const activatedAtRef = useRef<number | null>(null);
  const prevRef = useRef({ fill: 1, isBoosting: false, isReady: true });

  useEffect(() => {
    if (!active) return;
    const onActivated = () => {
      activatedAtRef.current = performance.now();
    };
    window.addEventListener(BOOST_ACTIVATED_EVENT, onActivated);
    return () => window.removeEventListener(BOOST_ACTIVATED_EVENT, onActivated);
  }, [active]);

  useEffect(() => {
    if (!active) return;
    let rafId: number;
    const loop = () => {
      const t = activatedAtRef.current;
      let nextFill: number;
      let nextBoosting: boolean;
      let nextReady: boolean;
      if (t == null) {
        nextFill = 1;
        nextBoosting = false;
        nextReady = true;
      } else {
        const elapsed = performance.now() - t;
        if (elapsed < BOOST_DURATION_MS) {
          nextFill = 1 - elapsed / BOOST_DURATION_MS;
          nextBoosting = true;
          nextReady = false;
        } else if (elapsed < COOLDOWN_DURATION_MS) {
          nextFill = (elapsed - BOOST_DURATION_MS) / CHARGE_DURATION_MS;
          nextBoosting = false;
          nextReady = false;
        } else {
          activatedAtRef.current = null;
          nextFill = 1;
          nextBoosting = false;
          nextReady = true;
        }
      }
      const prev = prevRef.current;
      if (
        prev.fill !== nextFill ||
        prev.isBoosting !== nextBoosting ||
        prev.isReady !== nextReady
      ) {
        prevRef.current = { fill: nextFill, isBoosting: nextBoosting, isReady: nextReady };
        setFill(nextFill);
        setIsBoosting(nextBoosting);
        setIsReady(nextReady);
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [active]);

  return { fill, isBoosting, isReady };
}

export function HUD({
  players,
  config,
  localIdentity,
  botZombies = [],
  connection,
  pingMs = null,
  voiceEnabled,
  onVoiceToggle,
  onLeaveRoom,
}: HUDProps) {
  const [tick, setTick] = useState(0);
  const isSurvival = config?.gameMode === "survival";
  const humans = players.filter((p) => !p.isZombie);
  const zombies = players.filter((p) => p.isZombie);
  const humanCount = isSurvival ? players.filter((p) => p.health > 0).length : humans.length;
  const zombieCount =
    isSurvival ? botZombies.length : zombies.length + (config?.gameMode === "vs_bots" ? botZombies.length : 0);

  const localPlayer = localIdentity
    ? players.find(
        (p) => p.identity.toHexString() === localIdentity.toHexString(),
      )
    : null;
  const isZombie = localPlayer?.isZombie ?? false;
  const roundActive = config?.roundActive ?? false;

  const showAbilityBar = isZombie && roundActive && !isSurvival;
  const {
    fill: abilityBarFill,
    isBoosting: boostActive,
    isReady: abilityReady,
  } = useAbilityBar(showAbilityBar);

  const nowMicros = BigInt(Date.now()) * 1000n;
  const weaponReady = localPlayer && nowMicros >= localPlayer.weaponCooldownUntilMicros;
  const weaponCooldownRemainingMs = localPlayer && localPlayer.weaponCooldownUntilMicros > nowMicros
    ? Number(localPlayer.weaponCooldownUntilMicros - nowMicros) / 1000
    : 0;

  const roundElapsedMs = config?.roundStartMicros
    ? Number(nowMicros - config.roundStartMicros) / 1000
    : 0;
  const roundElapsedSec = Math.max(0, Math.floor(roundElapsedMs / 1000));
  const roundDurationMs = Number(ROUND_DURATION_MICROS) / 1000;
  const roundRemainingMs = roundActive
    ? Math.max(0, roundDurationMs - roundElapsedMs)
    : 0;
  const roundRemainingSec = Math.ceil(roundRemainingMs / 1000);
  const timeLeftMin = Math.floor(roundRemainingSec / 60);
  const timeLeftSec = roundRemainingSec % 60;
  const timeLeftStr = `${timeLeftMin}:${String(timeLeftSec).padStart(2, "0")}`;

  const roundWinner = config?.roundWinner;
  const showScoreboard =
    !roundActive && (roundWinner === "zombies" || roundWinner === "humans");
  const sortedByScore = [...players].sort((a, b) => Number(b.score - a.score));

  const nextRoundMicros =
    config?.roundEndMicros != null && config.roundEndMicros > 0n
      ? config.roundEndMicros + ROUND_RESET_DELAY_MICROS
      : 0n;
  const remainingMicros =
    nextRoundMicros > 0n ? nextRoundMicros - nowMicros : 0n;
  const countdownSec = Math.max(
    0,
    Math.ceil(Number(remainingMicros) / 1_000_000),
  );

  useEffect(() => {
    if (!showScoreboard || countdownSec <= 0) return;
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [showScoreboard, countdownSec]);

  const handleBoostClick = () => {
    if (!connection || !abilityReady) return;
    fireBoostActivated();
    connection.reducers.useZombieAbility({});
  };

  return (
    <div className="hud">
      {onLeaveRoom && (
        <button
          type="button"
          className="hud-leave-btn"
          onClick={onLeaveRoom}
          aria-label="Back to menu"
        >
          ← Menu
        </button>
      )}
      {isZombie && roundActive && (
        <div className="hud-ability-bar-wrap" aria-label="Ability charge">
          <div className="hud-ability-bar-track">
            <div
              className={`hud-ability-bar-fill ${boostActive ? "hud-ability-bar-fill-boost" : ""}`}
              style={{ height: `${abilityBarFill * 100}%` }}
            />
          </div>
          <span className="hud-ability-bar-label">Speed</span>
          <span className="hud-ability-bar-key" aria-hidden="true">
            (Space)
          </span>
          <button
            type="button"
            className={`hud-ability-btn ${abilityReady ? "" : "hud-ability-btn-cooldown"}`}
            disabled={!abilityReady}
            onClick={handleBoostClick}
            aria-label="Use speed boost"
          >
            Boost
          </button>
        </div>
      )}
      {isSurvival && roundActive && localPlayer && (
        <div className="hud-survival-wrap" aria-label="Health and weapon">
          <div className="hud-health-bar-wrap">
            <span className="hud-health-label">HP</span>
            <div className="hud-health-bar-track">
              <div
                className="hud-health-bar-fill"
                style={{
                  width: `${Math.max(0, (localPlayer.health / (localPlayer.maxHealth || 1)) * 100)}%`,
                }}
              />
            </div>
            <span className="hud-health-value">{localPlayer.health}/{localPlayer.maxHealth}</span>
          </div>
          <div className="hud-weapon-status">
            {weaponReady ? (
              <span className="hud-weapon-ready">Shoot: click or drag fire joystick (left)</span>
            ) : (
              <span className="hud-weapon-cooldown">Weapon: {(weaponCooldownRemainingMs / 1000).toFixed(1)}s</span>
            )}
          </div>
        </div>
      )}
      <div className="hud-stats">
        <span className="hud-stat hud-stat-humans">
          <span className="hud-stat-label">Humans</span>
          <span className="hud-stat-value">{humanCount}</span>
        </span>
        <span className="hud-stat hud-stat-zombies">
          <span className="hud-stat-label">Zombies</span>
          <span className="hud-stat-value">{zombieCount}</span>
        </span>
        <span className="hud-stat hud-stat-timer">
          <span className="hud-stat-label">{roundActive ? "Time left" : "Round timer"}</span>
          <span className="hud-stat-value">
            {roundActive ? timeLeftStr : `${roundElapsedSec}s`}
          </span>
        </span>
      </div>

      {showScoreboard && (
        <div className="hud-scoreboard">
          <h2>
            Round Over -{" "}
            {roundWinner === "humans" ? "Humans Win!" : "Zombies Win!"}
          </h2>
          <p>Next round in {countdownSec} seconds...</p>
          <ol className="hud-leaderboard">
            {sortedByScore.slice(0, 10).map((p) => (
              <li key={p.identity.toHexString()}>
                {p.name} — {Number(p.score)} infections
              </li>
            ))}
          </ol>
        </div>
      )}

      {pingMs != null && (
        <div className="hud-ping" aria-label={`Network latency ${pingMs} ms`}>
          {pingMs} ms
        </div>
      )}
    </div>
  );
}
