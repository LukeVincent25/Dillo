export type TiltSample = { x: number; z: number; source: "gyro" | "dev" | "none" };

type MotionPermissionState = "granted" | "denied";

type MotionPermissionEvent = {
  requestPermission?: () => Promise<MotionPermissionState>;
};

function permissionApi(ctor: unknown): MotionPermissionEvent | undefined {
  if (!ctor || (typeof ctor !== "function" && typeof ctor !== "object")) return undefined;
  return ctor as MotionPermissionEvent;
}

/** iOS 13+ shows this only from a tap. Start both prompts before any await. */
async function requestIosMotionAccess(): Promise<boolean> {
  const orientationApi = permissionApi(window.DeviceOrientationEvent);
  const motionApi = permissionApi(window.DeviceMotionEvent);
  const needsOrientation = typeof orientationApi?.requestPermission === "function";
  const needsMotion = typeof motionApi?.requestPermission === "function";
  if (!needsOrientation && !needsMotion) return true;

  try {
    const orientationAsk = needsOrientation
      ? orientationApi!.requestPermission!()
      : Promise.resolve<MotionPermissionState>("granted");
    const motionAsk = needsMotion
      ? motionApi!.requestPermission!()
      : Promise.resolve<MotionPermissionState>("granted");
    const [orientation, motion] = await Promise.all([orientationAsk, motionAsk]);
    if (needsOrientation) return orientation === "granted";
    return motion === "granted";
  } catch {
    return false;
  }
}

export function motionPermissionRequired(): boolean {
  const orientationApi = permissionApi(window.DeviceOrientationEvent);
  const motionApi = permissionApi(window.DeviceMotionEvent);
  return (
    typeof orientationApi?.requestPermission === "function" ||
    typeof motionApi?.requestPermission === "function"
  );
}

export class TiltInput {
  readonly dev: boolean;
  private beta0: number | null = null;
  private gamma0: number | null = null;
  private beta = 0;
  private gamma = 0;
  private filteredBeta = 0;
  private filteredGamma = 0;
  private primedFilter = false;
  private gotGyro = false;
  private lastOrientationAt = 0;
  private devX = 0;
  private devZ = 0;
  private tiltDegrees: number;
  private tiltGain: number;
  private listening = false;

  constructor(dev: boolean, tiltDegrees: number, tiltGain: number) {
    this.dev = dev;
    this.tiltDegrees = tiltDegrees;
    this.tiltGain = tiltGain;
  }

  async requestPermission(): Promise<boolean> {
    if (!window.isSecureContext) return false;
    if (typeof window.DeviceOrientationEvent === "undefined" && typeof window.DeviceMotionEvent === "undefined") {
      return false;
    }
    return requestIosMotionAccess();
  }

  start(): void {
    if (this.listening) return;
    this.listening = true;
    const opts: AddEventListenerOptions = { capture: true, passive: true };
    window.addEventListener("deviceorientation", this.onOrientation, opts);
    window.addEventListener("deviceorientationabsolute", this.onOrientation, opts);
    window.addEventListener("devicemotion", this.onMotion, opts);
    if (this.dev) window.addEventListener("keydown", this.onKey);
    if (this.dev) window.addEventListener("keyup", this.onKeyUp);
  }

  stop(): void {
    window.removeEventListener("deviceorientation", this.onOrientation, true);
    window.removeEventListener("deviceorientationabsolute", this.onOrientation, true);
    window.removeEventListener("devicemotion", this.onMotion, true);
    window.removeEventListener("keydown", this.onKey);
    window.removeEventListener("keyup", this.onKeyUp);
    this.listening = false;
  }

  calibrate(): void {
    if (this.gotGyro) {
      this.beta0 = this.beta;
      this.gamma0 = this.gamma;
    }
  }

  hasGyro(): boolean {
    return this.gotGyro;
  }

  setDevTilt(x: number, z: number): void {
    if (!this.dev) return;
    this.devX = clamp(x, -1, 1);
    this.devZ = clamp(z, -1, 1);
  }

  sample(): TiltSample {
    if (this.dev && (this.devX !== 0 || this.devZ !== 0 || !this.gotGyro)) {
      return { x: this.devX * this.tiltGain, z: this.devZ * this.tiltGain, source: "dev" };
    }
    if (!this.gotGyro || this.beta0 === null || this.gamma0 === null) {
      return { x: 0, z: 0, source: "none" };
    }
    const max = (this.tiltDegrees * Math.PI) / 180;
    const screen = screenAngle();
    let dBeta = degToRad(this.filteredBeta - this.beta0);
    let dGamma = degToRad(this.filteredGamma - this.gamma0);
    if (screen === 90) {
      const swap = dBeta;
      dBeta = -dGamma;
      dGamma = swap;
    } else if (screen === -90 || screen === 270) {
      const swap = dBeta;
      dBeta = dGamma;
      dGamma = -swap;
    } else if (screen === 180) {
      dBeta = -dBeta;
      dGamma = -dGamma;
    }
    const span = Math.sin(max) || 1;
    return {
      x: deadzone(clamp(Math.sin(dGamma) / span, -1, 1), 0.035) * this.tiltGain,
      // Forward phone tilt decreases beta on iPhone. Negate so that rolls the ball down the course (−Z).
      z: -deadzone(clamp(Math.sin(dBeta) / span, -1, 1), 0.035) * this.tiltGain,
      source: "gyro",
    };
  }

  private onOrientation = (event: DeviceOrientationEvent): void => {
    const beta = event.beta ?? (this.gotGyro ? this.beta : null);
    const gamma = event.gamma ?? (this.gotGyro ? this.gamma : null);
    if (beta === null || gamma === null) return;
    this.lastOrientationAt = performance.now();
    this.applyAngles(beta, gamma);
  };

  private onMotion = (event: DeviceMotionEvent): void => {
    if (performance.now() - this.lastOrientationAt < 400) return;
    const gravity = event.accelerationIncludingGravity;
    if (!gravity || gravity.x === null || gravity.y === null || gravity.z === null) return;
    const beta = (Math.atan2(gravity.y, gravity.z) * 180) / Math.PI;
    const gamma = (Math.atan2(-gravity.x, Math.hypot(gravity.y, gravity.z)) * 180) / Math.PI;
    this.applyAngles(beta, gamma);
  };

  private applyAngles(beta: number, gamma: number): void {
    this.beta = beta;
    this.gamma = gamma;
    if (!this.primedFilter) {
      this.filteredBeta = beta;
      this.filteredGamma = gamma;
      this.primedFilter = true;
    } else {
      this.filteredBeta += (beta - this.filteredBeta) * 0.28;
      this.filteredGamma += (gamma - this.filteredGamma) * 0.28;
    }
    this.gotGyro = true;
    if (this.beta0 === null || this.gamma0 === null) this.calibrate();
  }

  private keys = new Set<string>();

  private onKey = (event: KeyboardEvent): void => {
    if (!this.dev) return;
    this.keys.add(event.key);
    this.syncKeys();
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.key);
    this.syncKeys();
  };

  private syncKeys(): void {
    let x = 0;
    let z = 0;
    if (this.keys.has("ArrowLeft") || this.keys.has("a")) x -= 1;
    if (this.keys.has("ArrowRight") || this.keys.has("d")) x += 1;
    if (this.keys.has("ArrowUp") || this.keys.has("w")) z -= 1;
    if (this.keys.has("ArrowDown") || this.keys.has("s")) z += 1;
    this.devX = x;
    this.devZ = z;
  }
}

function degToRad(value: number): number {
  return (value * Math.PI) / 180;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function deadzone(value: number, width: number): number {
  const magnitude = Math.abs(value);
  if (magnitude <= width) return 0;
  return Math.sign(value) * ((magnitude - width) / (1 - width));
}

function screenAngle(): number {
  const orientation = window.screen?.orientation?.angle;
  if (typeof orientation === "number") return orientation;
  const legacy = (window as unknown as { orientation?: number }).orientation;
  return typeof legacy === "number" ? legacy : 0;
}
