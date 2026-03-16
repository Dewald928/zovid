import React, { useState, useRef, useEffect } from "react";
import type { Player } from "../module_bindings/types";
import type { Identity } from "spacetimedb";
import type { DbConnection } from "../module_bindings";

interface PlayerNameSettingProps {
  connection: DbConnection | null;
  identity: Identity | null;
  players: readonly Player[];
}

export function PlayerNameSetting({
  connection,
  identity,
  players,
}: PlayerNameSettingProps) {
  const [nameInput, setNameInput] = useState("");
  const [nameError, setNameError] = useState("");
  const [isEditingName, setIsEditingName] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const localPlayer = identity
    ? players.find((p) => p.identity.toHexString() === identity.toHexString())
    : null;
  const currentName = localPlayer?.name ?? "Player";
  const roomId = localPlayer?.roomId ?? 0n;
  const playersInRoom = players.filter((p) => p.roomId === roomId);

  useEffect(() => {
    if (isEditingName) inputRef.current?.focus();
  }, [isEditingName]);

  const handleStartEditing = () => {
    setNameInput(currentName === "Player" ? "" : currentName);
    setNameError("");
    setIsEditingName(true);
  };

  const handleSubmitName = () => {
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setIsEditingName(false);
      return;
    }
    const taken = playersInRoom.some(
      (p) =>
        identity &&
        p.identity.toHexString() !== identity.toHexString() &&
        p.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (taken) {
      setNameError("Name already taken");
      return;
    }
    if (connection) {
      connection.reducers.setName({ name: trimmed });
    }
    setNameError("");
    setIsEditingName(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleSubmitName();
    if (e.key === "Escape") setIsEditingName(false);
  };

  if (!localPlayer) return null;

  return (
    <div className="app-menu-name">
      {isEditingName ? (
        <div className="app-menu-name-form">
          <input
            ref={inputRef}
            className="hud-name-input app-menu-name-input"
            type="text"
            maxLength={32}
            value={nameInput}
            onChange={(e) => {
              setNameInput(e.target.value);
              setNameError("");
            }}
            onKeyDown={handleKeyDown}
            placeholder="Enter your name..."
          />
          <button type="button" className="hud-name-btn" onClick={handleSubmitName}>
            Set
          </button>
          <button
            type="button"
            className="hud-name-btn hud-name-cancel"
            onClick={() => setIsEditingName(false)}
          >
            Cancel
          </button>
          {nameError && <div className="hud-name-error">{nameError}</div>}
        </div>
      ) : (
        <button
          type="button"
          className="app-menu-name-display"
          onClick={handleStartEditing}
        >
          {currentName} <span className="hud-name-edit-icon">&#9998;</span>
        </button>
      )}
    </div>
  );
}
