import { WeaponId } from './types';

function finiteOr(v: number, fallback: number): number {
  return Number.isFinite(v) ? v : fallback;
}

function clampExpTarget(v: number): number {
  return Number.isFinite(v) ? Math.max(0.0001, v) : 0.001;
}

export class TacticalAudio {
  private ctx: AudioContext | null = null;
  private sfxBus: GainNode | null = null;
  private voiceBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private musicTimer: number | null = null;
  private musicOsc1: OscillatorNode | null = null;
  private musicOsc2: OscillatorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public muted = false;
  private masterGainValue = 1.0;
  private sfxGainValue = 0.85;
  private voiceGainValue = 0.85;
  private musicGainValue = 0.25;
  private musicStep = 0;
  private activeReloadNodes: { osc: OscillatorNode; gain: GainNode }[] = [];

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    try {
      if (!this.ctx) {
        if (typeof window === 'undefined') return null;
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();

        this.sfxBus = this.ctx.createGain();
        this.sfxBus.gain.value = this.sfxGainValue * this.masterGainValue;
        this.sfxBus.connect(this.ctx.destination);

        this.voiceBus = this.ctx.createGain();
        this.voiceBus.gain.value = this.voiceGainValue * this.masterGainValue;
        this.voiceBus.connect(this.ctx.destination);

        this.musicBus = this.ctx.createGain();
        this.musicBus.gain.value = this.musicGainValue * this.masterGainValue * 0.16;
        this.musicBus.connect(this.ctx.destination);

        // Pre-generate 1.5s white noise buffer safely even on quirky WebView sampleRates
        const sampleRate =
          Number.isFinite(this.ctx.sampleRate) && this.ctx.sampleRate >= 8000
            ? this.ctx.sampleRate
            : 44100;
        const length = Math.max(1024, Math.floor(sampleRate * 1.5));
        this.noiseBuffer = this.ctx.createBuffer(1, length, sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
          data[i] = Math.random() * 2 - 1;
        }

        this.startAmbientMusicLoop();
      }
      if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private getSfxTarget(): AudioNode | null {
    if (!this.ctx) return null;
    return this.sfxBus || this.ctx.destination;
  }

  private getVoiceTarget(): AudioNode | null {
    if (!this.ctx) return null;
    return this.voiceBus || this.sfxBus || this.ctx.destination;
  }

  public setVolumes(sfxPercent: number, musicPercent: number, masterPercent = 100, voicePercent = 85) {
    const sfx = finiteOr(sfxPercent, 85);
    const music = finiteOr(musicPercent, 25);
    const master = finiteOr(masterPercent, 100);
    const voice = finiteOr(voicePercent, 85);
    this.sfxGainValue = Math.max(0, Math.min(1, sfx / 100));
    this.musicGainValue = Math.max(0, Math.min(1, music / 100));
    this.masterGainValue = Math.max(0, Math.min(1, master / 100));
    this.voiceGainValue = Math.max(0, Math.min(1, voice / 100));
    try {
      const now = this.ctx && Number.isFinite(this.ctx.currentTime) ? this.ctx.currentTime : 0;
      if (this.ctx && this.sfxBus) {
        this.sfxBus.gain.setTargetAtTime(
          this.muted ? 0 : this.sfxGainValue * this.masterGainValue,
          now,
          0.04
        );
      }
      if (this.ctx && this.voiceBus) {
        this.voiceBus.gain.setTargetAtTime(
          this.muted ? 0 : this.voiceGainValue * this.masterGainValue,
          now,
          0.04
        );
      }
      if (this.ctx && this.musicBus) {
        this.musicBus.gain.setTargetAtTime(
          this.muted ? 0 : this.musicGainValue * this.masterGainValue * 0.16,
          now,
          0.08
        );
      }
    } catch {
      // ignore WebAudio param scheduling errors
    }
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    try {
      const now = this.ctx && Number.isFinite(this.ctx.currentTime) ? this.ctx.currentTime : 0;
      if (this.ctx && this.sfxBus && this.musicBus) {
        this.sfxBus.gain.setTargetAtTime(
          muted ? 0 : this.sfxGainValue * this.masterGainValue,
          now,
          0.03
        );
        if (this.voiceBus) {
          this.voiceBus.gain.setTargetAtTime(
            muted ? 0 : this.voiceGainValue * this.masterGainValue,
            now,
            0.03
          );
        }
        this.musicBus.gain.setTargetAtTime(
          muted ? 0 : this.musicGainValue * this.masterGainValue * 0.16,
          now,
          0.04
        );
      }
    } catch {
      // ignore WebAudio mute errors
    }
  }

  private startAmbientMusicLoop() {
    if (!this.ctx || !this.musicBus || this.musicOsc1) return;
    try {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 210;
      filter.connect(this.musicBus);

      const osc1 = this.ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 55; // A1 low tactical drone
      const g1 = this.ctx.createGain();
      g1.gain.value = 0.25;
      osc1.connect(g1);
      g1.connect(filter);
      osc1.start();

      const osc2 = this.ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 82.41; // E2 fifth harmonic
      const g2 = this.ctx.createGain();
      g2.gain.value = 0.22;
      osc2.connect(g2);
      g2.connect(filter);
      osc2.start();

      this.musicOsc1 = osc1;
      this.musicOsc2 = osc2;

      const droneNotes = [55.0, 55.0, 49.0, 61.74]; // A1, A1, G1, B1 subtle stealth progression
      this.musicTimer = window.setInterval(() => {
        try {
          if (!this.ctx || !this.musicBus || !this.musicOsc1 || !this.musicOsc2) return;
          if (this.muted || this.musicGainValue <= 0.01 || this.ctx.state !== 'running') return;
          const now = finiteOr(this.ctx.currentTime, 0);
          const root = droneNotes[this.musicStep % droneNotes.length];
          this.musicOsc1.frequency.setTargetAtTime(root, now, 0.35);
          this.musicOsc2.frequency.setTargetAtTime(root * 1.5, now, 0.35);

          // Subtle muted tactical pulse every beat
          const pulseOsc = this.ctx.createOscillator();
          const pulseGain = this.ctx.createGain();
          pulseOsc.type = 'sine';
          pulseOsc.frequency.setValueAtTime(this.musicStep % 2 === 0 ? 110 : 92, now);
          pulseOsc.frequency.exponentialRampToValueAtTime(48, now + 0.14);
          pulseGain.gain.setValueAtTime(0.18, now);
          pulseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
          pulseOsc.connect(pulseGain);
          pulseGain.connect(this.musicBus);
          pulseOsc.start(now);
          pulseOsc.stop(now + 0.18);

          this.musicStep++;
        } catch {
          // ignore transient music tick errors
        }
      }, 1500);
    } catch {
      // ignore audio initialization edge errors
    }
  }

  public unlock() {
    this.ensureContext();
  }

  public playGunshot(weapon: WeaponId, distance = 0, suppressed = false) {
    try {
      const ctx = this.ensureContext();
      const out = this.getSfxTarget();
      if (!ctx || !out || !this.noiseBuffer || this.sfxGainValue <= 0.01) return;

      const now = finiteOr(ctx.currentTime, 0);
      const safeDist = Math.max(0, finiteOr(distance, 0));
      const suppFactor = suppressed && weapon !== 'pistol' ? 0.52 : 1.0;
      const attenuation = Math.max(0.04, 1 / (1 + safeDist * 0.045)) * suppFactor;

      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = weapon === 'dmr' ? 'sawtooth' : 'triangle';

      if (weapon === 'carbine') {
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(52, now + 0.085);
        oscGain.gain.setValueAtTime(clampExpTarget(0.34 * attenuation), now);
        oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      } else if (weapon === 'smg') {
        osc.frequency.setValueAtTime(295, now);
        osc.frequency.exponentialRampToValueAtTime(76, now + 0.052);
        oscGain.gain.setValueAtTime(clampExpTarget(0.28 * attenuation), now);
        oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.062);
      } else if (weapon === 'shotgun') {
        osc.frequency.setValueAtTime(165, now);
        osc.frequency.exponentialRampToValueAtTime(32, now + 0.21);
        oscGain.gain.setValueAtTime(clampExpTarget(0.56 * attenuation), now);
        oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
      } else if (weapon === 'dmr') {
        osc.frequency.setValueAtTime(280, now);
        osc.frequency.exponentialRampToValueAtTime(34, now + 0.16);
        oscGain.gain.setValueAtTime(clampExpTarget(0.48 * attenuation), now);
        oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      } else {
        osc.frequency.setValueAtTime(245, now);
        osc.frequency.exponentialRampToValueAtTime(68, now + 0.048);
        oscGain.gain.setValueAtTime(clampExpTarget(0.22 * attenuation), now);
        oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      }

      osc.connect(oscGain);
      oscGain.connect(out);
      osc.start(now);
      osc.stop(now + 0.24);

      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = weapon === 'pistol' || suppressed ? 'bandpass' : 'lowpass';
      const baseCutoff =
        weapon === 'dmr'
          ? 3200
          : weapon === 'shotgun'
            ? 2100
            : weapon === 'smg'
              ? 2800
              : weapon === 'carbine'
                ? 2400
                : 1350;
      filter.frequency.setValueAtTime(
        suppressed && weapon !== 'pistol' ? baseCutoff * 0.56 : baseCutoff,
        now
      );
      filter.frequency.exponentialRampToValueAtTime(
        weapon === 'dmr' || weapon === 'shotgun' ? 290 : 440,
        now + (weapon === 'shotgun' ? 0.34 : weapon === 'dmr' ? 0.30 : weapon === 'carbine' ? 0.15 : 0.08)
      );

      const nGain = ctx.createGain();
      const dur =
        weapon === 'shotgun'
          ? 0.40
          : weapon === 'dmr'
            ? 0.36
            : weapon === 'carbine'
              ? 0.17
              : weapon === 'smg'
                ? 0.11
                : 0.09;
      nGain.gain.setValueAtTime(
        clampExpTarget(
          (weapon === 'shotgun'
            ? 0.62
            : weapon === 'dmr'
              ? 0.56
              : weapon === 'carbine'
                ? 0.38
                : weapon === 'smg'
                  ? 0.31
                  : 0.22) * attenuation
        ),
        now
      );
      nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(out);
      noise.start(now);
      noise.stop(now + dur + 0.02);
    } catch {
      // ignore WebAudio playback error
    }
  }

  public playEnemyShot(distance: number) {
    const safeDist = finiteOr(distance, 999);
    if (safeDist > 115) return;
    this.playGunshot('dmr', Math.max(4, safeDist * 0.9));
  }

  public playDryFire() {
    try {
      const ctx = this.ensureContext();
      const out = this.getSfxTarget();
      if (!ctx || !out || this.sfxGainValue <= 0.01) return;
      const now = finiteOr(ctx.currentTime, 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1420, now);
      osc.frequency.exponentialRampToValueAtTime(380, now + 0.026);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.036);
    } catch {
      // ignore WebAudio playback error
    }
  }

  public cancelReload() {
    if (this.activeReloadNodes.length === 0) return;
    const nodes = this.activeReloadNodes.splice(0, this.activeReloadNodes.length);
    for (const item of nodes) {
      try {
        item.gain.disconnect();
        item.osc.stop();
        item.osc.disconnect();
      } catch {
        // ignore already-stopped oscillators
      }
    }
  }

  public playReload(weapon: WeaponId = 'carbine') {
    this.cancelReload();
    try {
      const ctx = this.ensureContext();
      const out = this.getSfxTarget();
      if (!ctx || !out || this.sfxGainValue <= 0.01) return;
      const now = finiteOr(ctx.currentTime, 0);
      const scale = weapon === 'pistol' ? 0.68 : weapon === 'dmr' ? 1.25 : 1.0;

      const clack = (offset: number, freq: number, dur: number, vol = 0.09) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(clampExpTarget(freq), now + offset);
        osc.frequency.exponentialRampToValueAtTime(clampExpTarget(freq * 0.48), now + offset + dur);
        gain.gain.setValueAtTime(clampExpTarget(vol), now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now + offset);
        osc.stop(now + offset + dur + 0.01);
        const entry = { osc, gain };
        this.activeReloadNodes.push(entry);
        osc.onended = () => {
          const idx = this.activeReloadNodes.indexOf(entry);
          if (idx >= 0) this.activeReloadNodes.splice(idx, 1);
        };
      };

      clack(0.08 * scale, 540, 0.045, 0.085);
      clack(0.92 * scale, 340, 0.065, 0.11);
      clack(1.48 * scale, weapon === 'pistol' ? 840 : 680, 0.055, 0.095);
    } catch {
      // ignore WebAudio playback error
    }
  }

  public playWeaponSwitch() {
    try {
      const ctx = this.ensureContext();
      const out = this.getSfxTarget();
      if (!ctx || !out || this.sfxGainValue <= 0.01) return;
      const now = finiteOr(ctx.currentTime, 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(590, now + 0.055);
      gain.gain.setValueAtTime(0.075, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.07);
    } catch {
      // ignore WebAudio playback error
    }
  }

  public playPickup(kind: 'weapon' | 'ammo' | 'armor' | 'medkit' | 'grenade') {
    try {
      const ctx = this.ensureContext();
      const out = this.getSfxTarget();
      if (!ctx || !out || this.sfxGainValue <= 0.01) return;
      const now = finiteOr(ctx.currentTime, 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = kind === 'weapon' || kind === 'armor' || kind === 'grenade' ? 'triangle' : 'sine';
      if (kind === 'weapon') {
        osc.frequency.setValueAtTime(420, now);
        osc.frequency.setValueAtTime(660, now + 0.06);
        gain.gain.setValueAtTime(0.11, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.15);
      } else if (kind === 'armor') {
        osc.frequency.setValueAtTime(310, now);
        osc.frequency.setValueAtTime(490, now + 0.055);
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.16);
      } else if (kind === 'grenade') {
        osc.frequency.setValueAtTime(480, now);
        osc.frequency.setValueAtTime(720, now + 0.05);
        gain.gain.setValueAtTime(0.11, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.14);
      } else if (kind === 'medkit') {
        osc.frequency.setValueAtTime(580, now);
        osc.frequency.setValueAtTime(840, now + 0.055);
        gain.gain.setValueAtTime(0.10, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.15);
      } else {
        osc.frequency.setValueAtTime(740, now);
        osc.frequency.exponentialRampToValueAtTime(980, now + 0.055);
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.08);
      }
    } catch {
      // ignore WebAudio playback error
    }
  }

  public playHealUse() {
    try {
      const ctx = this.ensureContext();
      const out = this.getSfxTarget();
      if (!ctx || !out || this.sfxGainValue <= 0.01) return;
      const now = finiteOr(ctx.currentTime, 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.14);
      gain.gain.setValueAtTime(0.095, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.19);
    } catch {
      // ignore WebAudio playback error
    }
  }

  public playBulletImpact(surface: 'metal' | 'concrete' | 'wood' | 'ground' | 'flesh', distance: number) {
    const safeDist = Math.max(0, finiteOr(distance, 999));
    if (safeDist > 95) return;
    try {
      const ctx = this.ensureContext();
      const out = this.getSfxTarget();
      if (!ctx || !out || !this.noiseBuffer || this.sfxGainValue <= 0.01) return;

      const now = finiteOr(ctx.currentTime, 0);
      const atten = Math.max(0.04, 1 / (1 + safeDist * 0.08));

      if (surface === 'metal') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const base = 1650 + Math.random() * 550;
        osc.frequency.setValueAtTime(base, now);
        osc.frequency.exponentialRampToValueAtTime(base * 0.62, now + 0.14);
        gain.gain.setValueAtTime(clampExpTarget(0.14 * atten), now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.16);
      } else {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filter = ctx.createBiquadFilter();
        filter.type = surface === 'wood' ? 'bandpass' : 'lowpass';
        filter.frequency.setValueAtTime(
          surface === 'concrete' ? 1450 : surface === 'wood' ? 820 : surface === 'flesh' ? 520 : 460,
          now
        );
        const gain = ctx.createGain();
        const vol = surface === 'flesh' ? 0.18 : 0.14;
        const dur = surface === 'ground' ? 0.085 : 0.065;
        gain.gain.setValueAtTime(clampExpTarget(vol * atten), now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(out);
        src.start(now);
        src.stop(now + dur + 0.01);
      }
    } catch {
      // ignore WebAudio playback error
    }
  }

  public playHitMarker(headshot: boolean) {
    try {
      const ctx = this.ensureContext();
      const out = this.getSfxTarget();
      if (!ctx || !out || this.sfxGainValue <= 0.01) return;
      const now = finiteOr(ctx.currentTime, 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(headshot ? 1320 : 880, now);
      osc.frequency.exponentialRampToValueAtTime(headshot ? 1860 : 540, now + 0.055);
      gain.gain.setValueAtTime(headshot ? 0.16 : 0.13, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.075);

      if (headshot) {
        const ping = ctx.createOscillator();
        const pingGain = ctx.createGain();
        ping.type = 'triangle';
        ping.frequency.setValueAtTime(2150, now + 0.012);
        ping.frequency.exponentialRampToValueAtTime(1480, now + 0.075);
        pingGain.gain.setValueAtTime(0.11, now + 0.012);
        pingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        ping.connect(pingGain);
        pingGain.connect(out);
        ping.start(now + 0.012);
        ping.stop(now + 0.085);
      }
    } catch {
      // ignore WebAudio playback error
    }
  }

  public playFootstep(
    sprintingOrOpts:
      | boolean
      | {
          surface?: 'asphalt' | 'concrete' | 'metal' | 'wood' | 'dirt';
          stance?: 'prone' | 'crouch' | 'walk' | 'run' | 'sprint';
          volume?: number;
          distance?: number;
          sprinting?: boolean;
          crouching?: boolean;
        },
    crouching = false
  ) {
    try {
      const ctx = this.ensureContext();
      const out = this.getSfxTarget();
      if (!ctx || !out || !this.noiseBuffer || this.sfxGainValue <= 0.01) return;

      const opts =
        typeof sprintingOrOpts === 'boolean'
          ? {
              sprinting: sprintingOrOpts,
              crouching,
              surface: 'dirt' as const,
              stance: (crouching ? 'crouch' : sprintingOrOpts ? 'sprint' : 'run') as
                | 'crouch'
                | 'sprint'
                | 'run',
            }
          : sprintingOrOpts;

      const surface = opts.surface ?? 'dirt';
      const stance =
        opts.stance ?? (opts.crouching ? 'crouch' : opts.sprinting ? 'sprint' : 'run');
      const dist = Math.max(0, finiteOr(opts.distance ?? 0, 0));
      if (dist > 24) return;
      const distAtten = dist > 0 ? Math.max(0.08, 1 / (1 + dist * 0.16)) : 1;

      const now = finiteOr(ctx.currentTime, 0);
      const pitchJitter = 0.92 + Math.random() * 0.16;
      const rawVol = finiteOr(
        opts.volume ??
          (stance === 'prone'
            ? 0.014
            : stance === 'crouch'
              ? 0.025
              : stance === 'sprint'
                ? 0.082
                : stance === 'walk'
                  ? 0.034
                  : 0.052),
        0.04
      );
      const finalVol = Math.min(1, Math.max(0, rawVol * distAtten));
      if (finalVol <= 0.002) return;

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      if (stance === 'prone') {
        // Soft cloth & gear brush sound
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(520 * pitchJitter, now);
        filter.Q.value = 1.4;
      } else if (surface === 'metal') {
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime((stance === 'sprint' ? 1150 : 880) * pitchJitter, now);
        filter.Q.value = 3.2;
      } else if (surface === 'wood') {
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime((stance === 'sprint' ? 540 : 410) * pitchJitter, now);
        filter.Q.value = 2.0;
      } else if (surface === 'concrete' || surface === 'asphalt') {
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(
          (stance === 'crouch' ? 320 : stance === 'sprint' ? 760 : 540) * pitchJitter,
          now
        );
      } else {
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(
          (stance === 'crouch' ? 240 : stance === 'sprint' ? 520 : 370) * pitchJitter,
          now
        );
      }

      const dur = stance === 'prone' ? 0.11 : stance === 'sprint' ? 0.078 : 0.068;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(clampExpTarget(finalVol), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      src.start(now);
      src.stop(now + dur + 0.01);

      // Subtle boot heel thud or hollow knock for crisp tactile weight on sprint / metal / wood
      if (stance !== 'prone' && (stance === 'sprint' || surface === 'metal' || surface === 'wood')) {
        const thud = ctx.createOscillator();
        const thudGain = ctx.createGain();
        thud.type = surface === 'metal' ? 'triangle' : 'sine';
        const startFreq =
          surface === 'metal' ? 290 * pitchJitter : surface === 'wood' ? 145 * pitchJitter : 96 * pitchJitter;
        thud.frequency.setValueAtTime(clampExpTarget(startFreq), now);
        thud.frequency.exponentialRampToValueAtTime(clampExpTarget(startFreq * 0.48), now + 0.055);
        thudGain.gain.setValueAtTime(clampExpTarget(finalVol * (surface === 'metal' ? 0.55 : 0.45)), now);
        thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        thud.connect(thudGain);
        thudGain.connect(out);
        thud.start(now);
        thud.stop(now + 0.065);
      }
    } catch {
      // ignore WebAudio footstep error
    }
  }

  public playRadioCue() {
    try {
      const ctx = this.ensureContext();
      const out = this.getVoiceTarget();
      if (!ctx || !out || this.voiceGainValue * this.masterGainValue <= 0.01) return;
      const now = finiteOr(ctx.currentTime, 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1040, now);
      osc.frequency.setValueAtTime(1380, now + 0.06);
      gain.gain.setValueAtTime(0.075, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.16);
    } catch {
      // ignore WebAudio playback error
    }
  }

  public playEnemyAlertCue(level: 'suspicious' | 'escalated' | 'combat') {
    try {
      const ctx = this.ensureContext();
      const out = this.getVoiceTarget();
      if (!ctx || !out || this.voiceGainValue * this.masterGainValue <= 0.01) return;
      const now = finiteOr(ctx.currentTime, 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      if (level === 'combat') {
        osc.frequency.setValueAtTime(780, now);
        osc.frequency.setValueAtTime(1020, now + 0.055);
        gain.gain.setValueAtTime(0.068, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.17);
      } else if (level === 'escalated') {
        osc.frequency.setValueAtTime(590, now);
        osc.frequency.setValueAtTime(740, now + 0.06);
        gain.gain.setValueAtTime(0.055, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.16);
      } else {
        osc.frequency.setValueAtTime(510, now);
        osc.frequency.exponentialRampToValueAtTime(420, now + 0.11);
        gain.gain.setValueAtTime(0.042, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.13);
      }
    } catch {
      // ignore WebAudio playback error
    }
  }

  public playGrenadePinPull() {
    try {
      const ctx = this.ensureContext();
      const out = this.getSfxTarget();
      if (!ctx || !out || this.sfxGainValue <= 0.01) return;
      const now = finiteOr(ctx.currentTime, 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1450, now);
      osc.frequency.exponentialRampToValueAtTime(2200, now + 0.045);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.07);
    } catch {
      // ignore WebAudio playback error
    }
  }

  public playGrenadeThrow() {
    try {
      const ctx = this.ensureContext();
      const out = this.getSfxTarget();
      if (!ctx || !out || !this.noiseBuffer || this.sfxGainValue <= 0.01) return;
      const now = finiteOr(ctx.currentTime, 0);
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(380, now);
      filter.frequency.exponentialRampToValueAtTime(1150, now + 0.11);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      src.start(now);
      src.stop(now + 0.15);
    } catch {
      // ignore WebAudio playback error
    }
  }

  public playGrenadeBounce(speed: number, distance: number) {
    const safeDist = Math.max(0, finiteOr(distance, 999));
    if (safeDist > 55) return;
    try {
      const ctx = this.ensureContext();
      const out = this.getSfxTarget();
      if (!ctx || !out || this.sfxGainValue <= 0.01) return;
      const now = finiteOr(ctx.currentTime, 0);
      const atten = Math.max(0.04, 1 / (1 + safeDist * 0.08));
      const safeSpeed = Math.max(0, finiteOr(speed, 2));
      const speedGain = Math.min(1, Math.max(0.25, safeSpeed / 9));
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(860 + Math.random() * 140, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.045);
      gain.gain.setValueAtTime(clampExpTarget(0.11 * atten * speedGain), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.065);
    } catch {
      // ignore WebAudio playback error
    }
  }

  public playFragExplosion(distance: number) {
    const safeDist = Math.max(0, finiteOr(distance, 999));
    if (safeDist > 140) return;
    try {
      const ctx = this.ensureContext();
      const out = this.getSfxTarget();
      if (!ctx || !out || !this.noiseBuffer || this.sfxGainValue <= 0.01) return;
      const now = finiteOr(ctx.currentTime, 0);
      const atten = Math.max(0.06, 1 / (1 + safeDist * 0.038));

      // Sub-bass concussion punch
      const osc = ctx.createOscillator();
      const oGain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(125, now);
      osc.frequency.exponentialRampToValueAtTime(26, now + 0.42);
      oGain.gain.setValueAtTime(clampExpTarget(0.68 * atten), now);
      oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
      osc.connect(oGain);
      oGain.connect(out);
      osc.start(now);
      osc.stop(now + 0.48);

      // Filtered blast roar + shrapnel tail
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2400, now);
      filter.frequency.exponentialRampToValueAtTime(190, now + 0.85);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(clampExpTarget(0.72 * atten), now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(out);
      noise.start(now);
      noise.stop(now + 0.94);
    } catch {
      // ignore WebAudio playback error
    }
  }

  public playSmokeDeploy(distance: number) {
    const safeDist = Math.max(0, finiteOr(distance, 999));
    if (safeDist > 90) return;
    try {
      const ctx = this.ensureContext();
      const out = this.getSfxTarget();
      if (!ctx || !out || !this.noiseBuffer || this.sfxGainValue <= 0.01) return;
      const now = finiteOr(ctx.currentTime, 0);
      const atten = Math.max(0.05, 1 / (1 + safeDist * 0.06));

      // Canister pop
      const osc = ctx.createOscillator();
      const oGain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.09);
      oGain.gain.setValueAtTime(clampExpTarget(0.24 * atten), now);
      oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(oGain);
      oGain.connect(out);
      osc.start(now);
      osc.stop(now + 0.12);

      // Pressurized hiss
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2600, now);
      filter.Q.value = 1.1;
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(clampExpTarget(0.22 * atten), now + 0.03);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(out);
      noise.start(now);
      noise.stop(now + 1.2);
    } catch {
      // ignore WebAudio playback error
    }
  }

  public playFlashbang(distance: number, earRingIntensity = 0) {
    const safeDist = Math.max(0, finiteOr(distance, 999));
    if (safeDist > 110) return;
    try {
      const ctx = this.ensureContext();
      const out = this.getSfxTarget();
      if (!ctx || !out || !this.noiseBuffer || this.sfxGainValue <= 0.01) return;
      const now = finiteOr(ctx.currentTime, 0);
      const atten = Math.max(0.05, 1 / (1 + safeDist * 0.045));

      // Sharp concussive crack
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(650, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(clampExpTarget(0.62 * atten), now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(out);
      noise.start(now);
      noise.stop(now + 0.28);

      // Brief ear-ringing sine ONLY when player is directly flashed (clean decay)
      const safeRing = finiteOr(earRingIntensity, 0);
      if (safeRing > 0.18) {
        const ringOsc = ctx.createOscillator();
        const ringGain = ctx.createGain();
        ringOsc.type = 'sine';
        ringOsc.frequency.setValueAtTime(3450, now + 0.02);
        ringGain.gain.setValueAtTime(clampExpTarget(0.065 * Math.min(1, safeRing)), now + 0.02);
        ringGain.gain.exponentialRampToValueAtTime(0.0005, now + 1.45);
        ringOsc.connect(ringGain);
        ringGain.connect(out);
        ringOsc.start(now + 0.02);
        ringOsc.stop(now + 1.5);
      }
    } catch {
      // ignore WebAudio playback error
    }
  }

  public playDoorToggle(open: boolean) {
    try {
      const ctx = this.ensureContext();
      const out = this.getSfxTarget();
      if (!ctx || !out || this.sfxGainValue <= 0.01) return;
      const now = finiteOr(ctx.currentTime, 0);

      // Metallic latch click
      const latch = ctx.createOscillator();
      const lGain = ctx.createGain();
      latch.type = 'triangle';
      latch.frequency.setValueAtTime(open ? 680 : 540, now);
      latch.frequency.exponentialRampToValueAtTime(open ? 360 : 210, now + 0.05);
      lGain.gain.setValueAtTime(0.11, now);
      lGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      latch.connect(lGain);
      lGain.connect(out);
      latch.start(now);
      latch.stop(now + 0.065);

      // Subtle hinge creak / frame thud
      if (this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(open ? 420 : 280, now + (open ? 0.02 : 0.09));
        const nGain = ctx.createGain();
        const tStart = now + (open ? 0.02 : 0.09);
        nGain.gain.setValueAtTime(open ? 0.055 : 0.11, tStart);
        nGain.gain.exponentialRampToValueAtTime(0.001, tStart + (open ? 0.14 : 0.09));
        src.connect(filter);
        filter.connect(nGain);
        nGain.connect(out);
        src.start(tStart);
        src.stop(tStart + 0.16);
      }
    } catch {
      // ignore WebAudio playback error
    }
  }

  public dispose() {
    this.cancelReload();
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    try {
      this.musicOsc1?.stop();
      this.musicOsc2?.stop();
    } catch {
      // ignore stop errors
    }
    this.musicOsc1 = null;
    this.musicOsc2 = null;
    if (this.ctx) {
      try {
        this.ctx.close().catch(() => {});
      } catch {
        // ignore close errors
      }
      this.ctx = null;
    }
  }
}
