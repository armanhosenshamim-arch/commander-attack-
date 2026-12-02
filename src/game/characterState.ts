import { STEALTH_SOUND_CONFIG, WeaponId } from './types';

export type CharacterLocomotionState =
  | 'Idle'
  | 'Walk'
  | 'Run'
  | 'Sprint'
  | 'Crouch'
  | 'Prone'
  | 'Jump'
  | 'Fall'
  | 'Vault'
  | 'Dead';

export type CharacterUpperState =
  | 'Ready'
  | 'Holstered'
  | 'Aim'
  | 'Fire'
  | 'Reload'
  | 'Switch'
  | 'Heal'
  | 'Hit';

export type GroundSurfaceType = 'asphalt' | 'concrete' | 'metal' | 'wood' | 'dirt';

export interface CharacterStateInput {
  dead: boolean;
  grounded: boolean;
  verticalVel: number;
  speedRatio: number; // 0..1+
  sprinting: boolean;
  walking?: boolean;
  crouching: boolean;
  prone: boolean;
  vaulting: boolean;
  aiming: boolean;
  firing: boolean;
  reloading: boolean;
  switching: boolean;
  healing: boolean;
  holstered?: boolean;
  hitStagger: number;
  weaponId?: WeaponId;
}

export interface ResolvedCharacterState {
  locomotion: CharacterLocomotionState;
  upper: CharacterUpperAction;
  isDead: boolean;
  isAirborne: boolean;
  isFalling: boolean;
  isJumping: boolean;
  isSprinting: boolean;
  isCrouching: boolean;
  isProne: boolean;
  isVaulting: boolean;
  isAiming: boolean;
  isFiring: boolean;
  isReloading: boolean;
  isSwitching: boolean;
  isHealing: boolean;
  isHolstered: boolean;
  isHit: boolean;
  effectiveSpeedRatio: number;
}

export type CharacterUpperAction = CharacterUpperState;

/**
 * Canonical, non-conflicting character state resolver shared across
 * Single Player and 4-Player Multiplayer.
 */
export function resolveCharacterState(input: CharacterStateInput): ResolvedCharacterState {
  if (input.dead) {
    return {
      locomotion: 'Dead',
      upper: 'Ready',
      isDead: true,
      isAirborne: false,
      isFalling: false,
      isJumping: false,
      isSprinting: false,
      isCrouching: false,
      isProne: false,
      isVaulting: false,
      isAiming: false,
      isFiring: false,
      isReloading: false,
      isSwitching: false,
      isHealing: false,
      isHolstered: false,
      isHit: false,
      effectiveSpeedRatio: 0,
    };
  }

  const isVaulting = Boolean(input.vaulting);
  const isAirborne = !input.grounded && !isVaulting;
  const isFalling = isAirborne && input.verticalVel < -1.15;
  const isJumping = isAirborne && !isFalling;

  const isProne = Boolean(input.prone) && !isAirborne && !isVaulting;
  const isCrouching = Boolean(input.crouching) && !isProne && !isAirborne && !isVaulting;

  const isHealing = Boolean(input.healing) && !isVaulting;
  const isSwitching = Boolean(input.switching) && !isHealing;
  const isHolstered = Boolean(input.holstered) && !isHealing && !isSwitching;
  const isReloading = Boolean(input.reloading) && !isHealing && !isSwitching && !isHolstered;
  const isAiming = Boolean(input.aiming) && !isVaulting && !isHealing && !isSwitching && !isHolstered;
  const isFiring = Boolean(input.firing) && !isVaulting && !isHealing && !isSwitching && !isReloading && !isHolstered;
  const isHit = input.hitStagger > 0.16;

  // Sprint posture relaxes smoothly while ADS aiming or prone/crouched, without blocking Sprint+Fire hipfire
  const rawSpeed = Math.max(0, Math.min(1.25, Number.isFinite(input.speedRatio) ? input.speedRatio : 0));
  const isSprinting =
    Boolean(input.sprinting) &&
    !isProne &&
    !isCrouching &&
    !isVaulting &&
    !isAiming &&
    (rawSpeed > 0.25 || isAirborne);

  let locomotion: CharacterLocomotionState;
  if (isVaulting) {
    locomotion = 'Vault';
  } else if (isFalling) {
    locomotion = 'Fall';
  } else if (isJumping) {
    locomotion = 'Jump';
  } else if (isProne) {
    locomotion = 'Prone';
  } else if (isCrouching) {
    locomotion = 'Crouch';
  } else if (isSprinting) {
    locomotion = 'Sprint';
  } else if (rawSpeed > 0.48 && !input.walking) {
    locomotion = 'Run';
  } else if (rawSpeed > 0.04) {
    locomotion = 'Walk';
  } else {
    locomotion = 'Idle';
  }

  let upper: CharacterUpperAction = 'Ready';
  if (isHealing) {
    upper = 'Heal';
  } else if (isSwitching) {
    upper = 'Switch';
  } else if (isHolstered) {
    upper = 'Holstered';
  } else if (isReloading) {
    upper = 'Reload';
  } else if (isHit && !isFiring) {
    upper = 'Hit';
  } else if (isFiring) {
    upper = 'Fire';
  } else if (isAiming) {
    upper = 'Aim';
  }

  return {
    locomotion,
    upper,
    isDead: false,
    isAirborne,
    isFalling,
    isJumping,
    isSprinting,
    isCrouching,
    isProne,
    isVaulting,
    isAiming,
    isFiring,
    isReloading,
    isSwitching,
    isHealing,
    isHolstered,
    isHit,
    effectiveSpeedRatio: rawSpeed,
  };
}

export interface SurfaceSample {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  getY: (x: number, z: number) => number;
  tag?: string;
}

/**
 * Classifies ground surface under a soldier for realistic footstep acoustics.
 */
export function detectCharacterGroundSurface(
  x: number,
  y: number,
  z: number,
  nearbySurfaces?: Iterable<SurfaceSample>
): GroundSurfaceType {
  if (y < -0.5) return 'concrete';

  if (nearbySurfaces) {
    for (const s of nearbySurfaces) {
      if (x >= s.minX - 0.15 && x <= s.maxX + 0.15 && z >= s.minZ - 0.15 && z <= s.maxZ + 0.15) {
        const sy = s.getY(x, z);
        if (Math.abs(sy - y) <= 0.45) {
          if (s.tag === 'wood') return 'wood';
          if (s.tag === 'metal' || sy > 1.8) return 'metal';
          return 'concrete';
        }
      }
    }
  }

  // Elevated watchtowers & platforms above base ground
  if (y > 1.65) return 'metal';

  // Main paved compound roadways (North-South spine & East-West cross road)
  if (
    (Math.abs(x) <= 7.5 && z >= -72 && z <= 78) ||
    (Math.abs(z - 12) <= 6.2 && Math.abs(x) <= 78) ||
    (Math.abs(z + 36) <= 5.5 && Math.abs(x) <= 72)
  ) {
    return 'asphalt';
  }

  // Central compound concrete pads, helipad, and interior slabs
  if (Math.abs(x) <= 56 && z >= -62 && z <= 32) {
    return 'concrete';
  }

  return 'dirt';
}

export interface FootstepProfile {
  cadenceRate: number; // steps per second multiplier on base timer
  audioVolume: number; // 0..1 base synth gain
  stealthRadius: number; // meters enemy AI can hear
  suspicionScale: number; // stealth suspicion sensitivity factor
  stanceTag: 'prone' | 'crouch' | 'walk' | 'run' | 'sprint';
}

const SURFACE_NOISE_MULT: Record<GroundSurfaceType, number> = {
  metal: 1.24,
  wood: 1.08,
  concrete: 1.02,
  asphalt: 0.96,
  dirt: 0.84,
};

/**
 * Computes consistent footstep cadence, audio volume, and enemy stealth alert radius.
 */
export function computeFootstepProfile(
  state: ResolvedCharacterState,
  surface: GroundSurfaceType
): FootstepProfile {
  const surfMult = SURFACE_NOISE_MULT[surface];
  const spd = state.effectiveSpeedRatio;

  if (state.isProne) {
    return {
      cadenceRate: 0.62 + spd * 0.25,
      audioVolume: 0.013 * surfMult,
      stealthRadius: 0,
      suspicionScale: 0,
      stanceTag: 'prone',
    };
  }
  if (state.isCrouching) {
    return {
      cadenceRate: 0.72 + spd * 0.35,
      audioVolume: (0.020 + spd * 0.012) * surfMult,
      stealthRadius: STEALTH_SOUND_CONFIG.crouchFootstepRadius,
      suspicionScale: 0.35,
      stanceTag: 'crouch',
    };
  }
  if (state.isSprinting) {
    return {
      cadenceRate: 1.85 + Math.min(0.45, spd * 0.35),
      audioVolume: 0.086 * surfMult,
      stealthRadius: STEALTH_SOUND_CONFIG.sprintFootstepRadius * surfMult,
      suspicionScale: 1.0,
      stanceTag: 'sprint',
    };
  }
  if (state.locomotion === 'Run' || spd > 0.45) {
    return {
      cadenceRate: 1.25 + spd * 0.38,
      audioVolume: (0.044 + spd * 0.016) * surfMult,
      stealthRadius: STEALTH_SOUND_CONFIG.walkFootstepRadius * 1.45 * surfMult,
      suspicionScale: 0.78,
      stanceTag: 'run',
    };
  }
  return {
    cadenceRate: 0.76 + spd * 0.35,
    audioVolume: (0.024 + spd * 0.016) * surfMult,
    stealthRadius: spd > 0.28 ? STEALTH_SOUND_CONFIG.walkFootstepRadius * 0.85 * surfMult : 0,
    suspicionScale: 0.55,
    stanceTag: 'walk',
  };
}
