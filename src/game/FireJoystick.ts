import Phaser from 'phaser';
import { getGameState, getLocalIdentity } from './stdbBridge';

const BASE_RADIUS = 56;
const KNOB_RADIUS = 22;
const DEPTH = 3000;
const BASE_ALPHA = 0.35;
const KNOB_ALPHA = 0.6;
const BASE_COLOR = 0x662222;
const KNOB_COLOR = 0xcc4444;
const DEAD_ZONE = 10;
const ZONE_RADIUS = 85;

/**
 * Fire joystick in the bottom-left (same fashion as movement joystick).
 * Touch in zone to show base at your finger; drag to aim. Gun points in joystick direction.
 */
export class FireJoystick {
  private scene: Phaser.Scene;
  private base: Phaser.GameObjects.Arc;
  private knob: Phaser.GameObjects.Arc;
  private maxKnobOffset: number;
  private active = false;
  private activePointerId: number | null = null;
  private originX = 0;
  private originY = 0;
  private zoneCenterX = 0;
  private zoneCenterY = 0;
  private dirX = 0;
  private dirY = 0;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.maxKnobOffset = BASE_RADIUS - KNOB_RADIUS;
    this.updateZoneCenter();

    this.base = scene.add.circle(0, 0, BASE_RADIUS, BASE_COLOR, BASE_ALPHA);
    this.base.setScrollFactor(0);
    this.base.setDepth(DEPTH);
    this.base.setVisible(false);

    this.knob = scene.add.circle(0, 0, KNOB_RADIUS, KNOB_COLOR, KNOB_ALPHA);
    this.knob.setScrollFactor(0);
    this.knob.setDepth(DEPTH + 1);
    this.knob.setVisible(false);

    this.excludeFromMinimap();
    this.bindEvents();
  }

  private updateZoneCenter(): void {
    const w = this.scene.scale.width;
    const h = this.scene.scale.height;
    this.zoneCenterX = 72;
    this.zoneCenterY = h - 88;
  }

  private excludeFromMinimap(): void {
    const cam = (this.scene as Phaser.Scene & { minimapCam?: Phaser.Cameras.Scene2D.Camera })
      .minimapCam;
    if (cam) {
      this.base.cameraFilter |= cam.id;
      this.knob.cameraFilter |= cam.id;
    }
  }

  private isSurvivalAndHuman(): boolean {
    const { players, config } = getGameState();
    const localHex = getLocalIdentity();
    const me = localHex ? players?.find((p) => p.identity.toHexString() === localHex) : null;
    return !!(
      config?.gameMode === 'survival' &&
      config?.roundActive &&
      me &&
      !me.isZombie &&
      me.health > 0
    );
  }

  /** Whether the pointer is inside the fire joystick zone (so canvas doesn't treat it as shoot). */
  isInZone(screenX: number, screenY: number): boolean {
    this.updateZoneCenter();
    const dx = screenX - this.zoneCenterX;
    const dy = screenY - this.zoneCenterY;
    return dx * dx + dy * dy <= ZONE_RADIUS * ZONE_RADIUS;
  }

  private bindEvents(): void {
    this.scene.input.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
      if (this.active) return;
      this.updateZoneCenter();
      if (!this.isInZone(ptr.x, ptr.y)) return;
      if (!this.isSurvivalAndHuman()) return;

      this.active = true;
      this.activePointerId = ptr.id;
      this.originX = ptr.x;
      this.originY = ptr.y;

      this.base.setPosition(ptr.x, ptr.y);
      this.knob.setPosition(ptr.x, ptr.y);
      this.base.setVisible(true);
      this.knob.setVisible(true);
      this.updateFromPointer(ptr);
    });

    this.scene.input.on('pointermove', (ptr: Phaser.Input.Pointer) => {
      if (!this.active || ptr.id !== this.activePointerId) return;
      this.updateFromPointer(ptr);
    });

    const release = (ptr: Phaser.Input.Pointer) => {
      if (!this.active || ptr.id !== this.activePointerId) return;
      this.active = false;
      this.activePointerId = null;
      this.dirX = 0;
      this.dirY = 0;
      this.base.setVisible(false);
      this.knob.setVisible(false);
    };

    this.scene.input.on('pointerup', release);
    this.scene.input.on('pointerupoutside', release);
  }

  private updateFromPointer(ptr: Phaser.Input.Pointer): void {
    let dx = ptr.x - this.originX;
    let dy = ptr.y - this.originY;
    const len = Math.sqrt(dx * dx + dy * dy);

    if (len < DEAD_ZONE) {
      this.dirX = 0;
      this.dirY = 0;
      this.knob.setPosition(this.originX, this.originY);
      return;
    }

    if (len > this.maxKnobOffset) {
      const s = this.maxKnobOffset / len;
      dx *= s;
      dy *= s;
    }

    this.knob.setPosition(this.originX + dx, this.originY + dy);
    this.dirX = dx / this.maxKnobOffset;
    this.dirY = dy / this.maxKnobOffset;
  }

  isActive(): boolean {
    return this.active;
  }

  getDirX(): number {
    return this.dirX;
  }

  getDirY(): number {
    return this.dirY;
  }
}
