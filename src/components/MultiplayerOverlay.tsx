import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  Check,
  Copy,
  LogOut,
  Play,
  Shield,
  Sliders,
  User,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  CHARACTER_PRESETS,
  CLOTHING_OPTIONS,
  HAIRSTYLE_OPTIONS,
  PlayerAppearance,
  sanitizeDisplayName,
  SKIN_TONE_HEX,
  SkinToneId,
} from '../game/characterPresets';
import { t } from '../game/i18n';
import type { MeetingSnapshot } from '../game/multiplayerTypes';
import type { PlayerStats } from '../game/saveSystem';
import type { LanguageCode } from '../game/settings';
import { HudSnapshot, WeaponId, WEAPONS } from '../game/types';

export type MultiplayerMenuView = 'mode' | 'meeting_menu' | 'join_form';

interface MultiplayerOverlayProps {
  hud: HudSnapshot;
  mpView: MultiplayerMenuView;
  meeting: MeetingSnapshot | null;
  localPlayerId: string | null;
  isHost: boolean;
  isConnecting: boolean;
  mpError: string | null;
  mpNotice: string | null;
  appearance: PlayerAppearance;
  savedSessionCode: string | null;
  persistentPlayerId?: string;
  stats?: PlayerStats;
  unlockedWeapons?: WeaponId[];
  language?: LanguageCode;
  onSelectMpView: (view: MultiplayerMenuView) => void;
  onStartSinglePlayer: () => void;
  onCreateMeeting: () => void;
  onJoinMeeting: (code: string) => void;
  onResumeSavedMeeting: () => void;
  onDismissSavedMeeting: () => void;
  onToggleReady: () => void;
  onHostStartGame: () => void;
  onLeaveMeeting: () => void;
  onChangeAppearance: (next: PlayerAppearance, previewWeapon?: WeaponId) => void;
  onOpenControls: () => void;
  onTogglePhotoMode: () => void;
}

const HAIR_COLOR_SWATCHES: { hex: string; label: string }[] = [
  { hex: '#1b1817', label: 'Jet Black' },
  { hex: '#3a2a1e', label: 'Dark Brown' },
  { hex: '#6b4423', label: 'Chestnut' },
  { hex: '#a8844c', label: 'Sand Blonde' },
  { hex: '#7c2d12', label: 'Auburn' },
];

const SKIN_OPTIONS: { id: SkinToneId; label: string; css: string }[] = [
  { id: 'fair', label: 'Light', css: `#${SKIN_TONE_HEX.fair.toString(16).padStart(6, '0')}` },
  { id: 'tan', label: 'Tan', css: `#${SKIN_TONE_HEX.tan.toString(16).padStart(6, '0')}` },
  { id: 'bronze', label: 'Bronze', css: `#${SKIN_TONE_HEX.bronze.toString(16).padStart(6, '0')}` },
  { id: 'deep', label: 'Deep', css: `#${SKIN_TONE_HEX.deep.toString(16).padStart(6, '0')}` },
];

const PREVIEW_WEAPONS: WeaponId[] = ['carbine', 'smg', 'shotgun', 'dmr'];

export const MultiplayerOverlay = React.memo<MultiplayerOverlayProps>(({
  hud,
  mpView,
  meeting,
  localPlayerId,
  isHost,
  isConnecting,
  mpError,
  mpNotice,
  appearance,
  savedSessionCode,
  persistentPlayerId,
  stats,
  unlockedWeapons,
  language = 'en',
  onSelectMpView,
  onStartSinglePlayer,
  onCreateMeeting,
  onJoinMeeting,
  onResumeSavedMeeting,
  onDismissSavedMeeting,
  onToggleReady,
  onHostStartGame,
  onLeaveMeeting,
  onChangeAppearance,
  onOpenControls,
  onTogglePhotoMode,
}) => {
  const [joinCode, setJoinCode] = useState('');
  const [customizerOpen, setCustomizerOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [nameDraft, setNameDraft] = useState(appearance.displayName);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setNameDraft(appearance.displayName);
  }, [appearance.displayName]);

  const scheduleCopiedClear = () => {
    setCopiedCode(true);
    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
    }
    copiedTimerRef.current = window.setTimeout(() => {
      copiedTimerRef.current = null;
      setCopiedCode(false);
    }, 1800);
  };

  const handleCopyCode = async () => {
    if (!meeting?.code) return;
    try {
      await navigator.clipboard.writeText(meeting.code);
      scheduleCopiedClear();
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = meeting.code;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        scheduleCopiedClear();
      } catch {
        // Ignore clipboard denial
      }
    }
  };

  const commitDisplayName = (raw: string) => {
    const clean = sanitizeDisplayName(raw, appearance.displayName || 'OPERATOR');
    setNameDraft(clean);
    if (clean !== appearance.displayName) {
      onChangeAppearance({ ...appearance, displayName: clean });
    }
  };

  const renderCustomizerModal = () => (
    <div
      className="pointer-events-auto absolute inset-0 z-30 bg-zinc-950/48 flex items-center justify-center p-2.5 sm:p-4"
      onClick={() => {
        commitDisplayName(nameDraft);
        setCustomizerOpen(false);
      }}
    >
      <div
        className="w-full max-w-[490px] overflow-y-auto bg-zinc-950/95 border border-white/15 rounded-lg p-3 shadow-2xl"
        style={{
          transform: 'scale(var(--ui-panel-scale, 1))',
          transformOrigin: 'center center',
          maxHeight: 'min(420px, calc(82% / var(--ui-panel-scale, 1)))',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
          <div>
            <div className="text-[9.5px] font-mono-tac tracking-wider text-amber-400">
              OPERATOR APPEARANCE
            </div>
            <h2 className="font-display text-sm font-bold text-zinc-100">
              Customize Operator
            </h2>
          </div>
          <button
            onClick={() => {
              commitDisplayName(nameDraft);
              setCustomizerOpen(false);
            }}
            className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-zinc-200"
            aria-label="Close Customizer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="mt-2.5 space-y-2.5">
          {/* Callsign + Primary Preview Weapon */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-[9.5px] font-mono-tac text-zinc-400 mb-1">
                CALLSIGN
              </label>
              <input
                type="text"
                maxLength={14}
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value.toUpperCase())}
                onBlur={() => commitDisplayName(nameDraft)}
                placeholder="OPERATOR"
                className="w-full min-h-[30px] px-2.5 py-1 rounded bg-zinc-900 border border-white/15 text-xs font-mono-tac text-zinc-100 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <div className="text-[9.5px] font-mono-tac text-zinc-400 mb-1">
                WEAPON PREVIEW
              </div>
              <div className="grid grid-cols-4 gap-1">
                {PREVIEW_WEAPONS.map((wId) => {
                  const active = hud.activeWeapon === wId;
                  return (
                    <button
                      key={wId}
                      onClick={() => onChangeAppearance(appearance, wId)}
                      className={`min-h-[30px] px-1.5 py-0.5 rounded text-[10px] font-mono-tac font-semibold border transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-amber-500 border-amber-300 text-zinc-950'
                          : 'bg-zinc-900 border-white/12 text-zinc-300 hover:bg-zinc-800'
                      }`}
                    >
                      {WEAPONS[wId].shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 6 Original Tactical Presets */}
          <div>
            <div className="text-[9.5px] font-mono-tac text-zinc-400 mb-1">
              PRESETS
            </div>
            <div className="grid grid-cols-3 gap-1">
              {CHARACTER_PRESETS.map((preset) => {
                const selected = appearance.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    onClick={() => {
                      const nextName =
                        nameDraft.trim().length > 0 ? sanitizeDisplayName(nameDraft, preset.label) : preset.label;
                      onChangeAppearance(
                        {
                          presetId: preset.id,
                          displayName: nextName,
                          hairstyle: preset.hairstyle,
                          clothing: preset.clothing,
                          skinTone: preset.skinTone,
                          hairColor: preset.hairColor,
                        },
                        preset.defaultWeapon
                      );
                    }}
                    className={`min-h-[34px] px-2 py-1 rounded text-left border transition-colors ${
                      selected
                        ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                        : 'bg-zinc-900/90 border-white/10 text-zinc-200 hover:bg-zinc-800'
                    }`}
                  >
                    <div className="text-[11px] font-display font-bold truncate">{preset.label}</div>
                    <div className="text-[9px] text-zinc-400 truncate">{preset.roleTitle}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3D Hairstyle / Headgear */}
          <div>
            <div className="text-[9.5px] font-mono-tac text-zinc-400 mb-1">
              HAIRSTYLE & HEADGEAR
            </div>
            <div className="grid grid-cols-3 gap-1">
              {HAIRSTYLE_OPTIONS.map((opt) => {
                const selected = appearance.hairstyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    onClick={() => onChangeAppearance({ ...appearance, hairstyle: opt.id })}
                    className={`min-h-[28px] px-2 py-0.5 rounded text-[11px] font-medium border text-left transition-colors truncate ${
                      selected
                        ? 'bg-amber-500 border-amber-300 text-zinc-950 font-semibold'
                        : 'bg-zinc-900 border-white/10 text-zinc-200 hover:bg-zinc-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Uniform Clothing + Skin Tone + Hair Color */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <div className="text-[9.5px] font-mono-tac text-zinc-400 mb-1">CAMO</div>
              <div className="flex flex-wrap gap-1">
                {CLOTHING_OPTIONS.map((c) => {
                  const selected = appearance.clothing === c.id;
                  return (
                    <button
                      key={c.id}
                      onClick={() => onChangeAppearance({ ...appearance, clothing: c.id })}
                      title={c.label}
                      className={`min-h-[28px] px-1.5 py-0.5 rounded border flex items-center gap-1 text-[10px] ${
                        selected
                          ? 'border-amber-400 bg-zinc-800 text-amber-200'
                          : 'border-white/12 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-sm border border-white/25 shrink-0"
                        style={{ backgroundColor: c.swatch }}
                      />
                      <span className="truncate">{c.label.split(' ')[0]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-[9.5px] font-mono-tac text-zinc-400 mb-1">SKIN</div>
              <div className="flex items-center gap-1.5">
                {SKIN_OPTIONS.map((sk) => {
                  const selected = appearance.skinTone === sk.id;
                  return (
                    <button
                      key={sk.id}
                      onClick={() => onChangeAppearance({ ...appearance, skinTone: sk.id })}
                      title={sk.label}
                      aria-label={`Skin ${sk.label}`}
                      className={`w-7 h-7 rounded border-2 transition-transform ${
                        selected ? 'border-amber-400 scale-105' : 'border-white/20'
                      }`}
                      style={{ backgroundColor: sk.css }}
                    />
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-[9.5px] font-mono-tac text-zinc-400 mb-1">HAIR COLOR</div>
              <div className="flex items-center gap-1.5">
                {HAIR_COLOR_SWATCHES.map((hc) => {
                  const selected = appearance.hairColor.toLowerCase() === hc.hex.toLowerCase();
                  return (
                    <button
                      key={hc.hex}
                      onClick={() => onChangeAppearance({ ...appearance, hairColor: hc.hex })}
                      title={hc.label}
                      aria-label={hc.label}
                      className={`w-7 h-7 rounded border-2 transition-transform ${
                        selected ? 'border-amber-400 scale-105' : 'border-white/20'
                      }`}
                      style={{ backgroundColor: hc.hex }}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-2.5 pt-2 border-t border-white/10 flex justify-end">
          <button
            onClick={() => {
              commitDisplayName(nameDraft);
              setCustomizerOpen(false);
            }}
            className="min-h-[32px] px-4 py-1 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display font-bold text-xs transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );

  const renderProfileModal = () => {
    const unlockedList = unlockedWeapons ?? ['carbine', 'pistol'];
    return (
      <div
        className="pointer-events-auto absolute inset-0 z-30 bg-zinc-950/48 flex items-center justify-center p-2.5 sm:p-4"
        onClick={() => setProfileOpen(false)}
      >
        <div
          className="w-full max-w-[490px] overflow-y-auto bg-zinc-950/95 border border-white/15 rounded-lg p-3 shadow-2xl"
          style={{
            transform: 'scale(var(--ui-panel-scale, 1))',
            transformOrigin: 'center center',
            maxHeight: 'min(420px, calc(82% / var(--ui-panel-scale, 1)))',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
            <div className="flex items-center gap-2 min-w-0">
              <Award className="w-4 h-4 text-amber-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-[9.5px] font-mono-tac tracking-wider text-amber-400 truncate">
                  {persistentPlayerId || 'LOCAL'} · LVL {stats?.level ?? 1}
                </div>
                <h2 className="font-display text-sm font-bold text-zinc-100 truncate">
                  {appearance.displayName} — {stats?.rank ?? 'PRIVATE'}
                </h2>
              </div>
            </div>
            <button
              onClick={() => setProfileOpen(false)}
              className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-zinc-200 shrink-0"
              aria-label="Close Profile"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="mt-2.5 space-y-2 text-[11px]">
            {/* Key Career Stats */}
            <div className="grid grid-cols-4 gap-1.5 font-mono-tac">
              <div className="p-1.5 rounded border border-white/10 bg-zinc-900/70">
                <div className="text-[9px] text-zinc-400">BEST</div>
                <div className="text-sm font-bold text-amber-400 tabular-nums">
                  {stats?.bestScore ?? 0}
                </div>
              </div>
              <div className="p-1.5 rounded border border-white/10 bg-zinc-900/70">
                <div className="text-[9px] text-zinc-400">W / L</div>
                <div className="text-sm font-bold text-zinc-100 tabular-nums">
                  <span className="text-emerald-400">{stats?.wins ?? 0}</span>
                  <span className="text-zinc-500">/</span>
                  <span className="text-red-400">{stats?.losses ?? 0}</span>
                </div>
              </div>
              <div className="p-1.5 rounded border border-white/10 bg-zinc-900/70">
                <div className="text-[9px] text-zinc-400">KILLS</div>
                <div className="text-sm font-bold text-zinc-100 tabular-nums">
                  {stats?.totalKills ?? 0}
                </div>
              </div>
              <div className="p-1.5 rounded border border-white/10 bg-zinc-900/70">
                <div className="text-[9px] text-zinc-400">STEALTH</div>
                <div className="text-sm font-bold text-sky-300 tabular-nums">
                  {stats?.totalStealthKills ?? 0}
                </div>
              </div>
            </div>

            {/* Secondary Combat Metrics */}
            <div className="grid grid-cols-4 gap-1.5 font-mono-tac">
              <div className="px-2 py-1 rounded border border-white/10 bg-zinc-900/45 flex items-center justify-between">
                <span className="text-[9px] text-zinc-400">AST</span>
                <span className="text-[11px] font-bold text-zinc-200 tabular-nums">{stats?.totalAssists ?? 0}</span>
              </div>
              <div className="px-2 py-1 rounded border border-white/10 bg-zinc-900/45 flex items-center justify-between">
                <span className="text-[9px] text-zinc-400">DTH</span>
                <span className="text-[11px] font-bold text-zinc-200 tabular-nums">{stats?.totalDeaths ?? 0}</span>
              </div>
              <div className="px-2 py-1 rounded border border-white/10 bg-zinc-900/45 flex items-center justify-between">
                <span className="text-[9px] text-zinc-400">DMG</span>
                <span className="text-[11px] font-bold text-emerald-300 tabular-nums">{stats?.totalDamage ?? 0}</span>
              </div>
              <div className="px-2 py-1 rounded border border-white/10 bg-zinc-900/45 flex items-center justify-between">
                <span className="text-[9px] text-zinc-400">CR</span>
                <span className="text-[11px] font-bold text-amber-300 tabular-nums">{stats?.totalRewards ?? 0}</span>
              </div>
            </div>

            {/* Favorite Weapon & Missions */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              <div className="p-2 rounded border border-white/10 bg-zinc-900/50">
                <div className="text-[9px] font-mono-tac text-zinc-400 mb-0.5">
                  ARSENAL ({WEAPONS[stats?.favoriteWeapon ?? 'carbine'].shortLabel})
                </div>
                <div className="flex flex-wrap gap-1 mt-1">
                  {unlockedList.map((wId) => (
                    <span
                      key={wId}
                      className="px-1.5 py-0.5 rounded bg-zinc-950 border border-white/15 text-[9.5px] font-mono-tac text-zinc-200"
                    >
                      {WEAPONS[wId]?.shortLabel ?? wId}
                    </span>
                  ))}
                </div>
              </div>

              <div className="p-2 rounded border border-white/10 bg-zinc-900/50">
                <div className="text-[9px] font-mono-tac text-zinc-400 mb-0.5">
                  MISSIONS · {stats?.totalMatches ?? 0} PLAYED · {stats?.xp ?? 0} XP
                </div>
                <div className="flex flex-wrap gap-1 mt-1">
                  {stats && stats.completedMissions.length > 0 ? (
                    stats.completedMissions.map((m) => (
                      <span
                        key={m}
                        className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-[9.5px] font-mono-tac text-emerald-300"
                      >
                        M{String(m).padStart(2, '0')} CLEARED
                      </span>
                    ))
                  ) : (
                    <span className="text-[10px] text-zinc-500">No missions cleared yet</span>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-2.5 pt-2 border-t border-white/10 flex justify-end">
            <button
              onClick={() => setProfileOpen(false)}
              className="min-h-[32px] px-4 py-1 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display font-bold text-xs"
            >
              {t(language, 'close')}
            </button>
          </div>
        </div>
      </div>
    );
  };

  // ==========================================================
  // 3D MEETING LOBBY SCREEN
  // ==========================================================
  if (hud.phase === 'lobby' && meeting) {
    const localSlot = meeting.slots.find((s) => s.playerId === localPlayerId);
    const connectedCount = meeting.slots.filter((s) => s.playerId !== null).length;
    const isReady = Boolean(localSlot?.ready);

    return (
      <>
        {/* Floating 3D-Projected Operator Badges Above Connected 3D Characters */}
        <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
          {hud.lobbyBadges.map((b) => {
            if (!b.visible) return null;
            return (
              <div
                key={b.playerId}
                style={{
                  left: `${b.screenX * 100}%`,
                  top: `${b.screenY * 100}%`,
                  transform: 'translate(-50%, -100%)',
                }}
                className="absolute px-2.5 py-1 rounded bg-zinc-950/88 border border-white/18 text-center shadow-lg whitespace-nowrap"
              >
                <div className="flex items-center justify-center gap-1.5 text-[11px] font-display font-bold text-zinc-100">
                  <span>{b.displayName}</span>
                  {b.isHost && (
                    <span className="text-[9px] font-mono-tac px-1 py-0.5 rounded bg-amber-500 text-zinc-950 font-bold">
                      HOST
                    </span>
                  )}
                </div>
                <div className="text-[9px] font-mono-tac mt-0.5 tracking-wider">
                  {!b.connected ? (
                    <span className="text-red-400">RECONNECTING</span>
                  ) : b.ready ? (
                    <span className="text-emerald-400 font-semibold">READY</span>
                  ) : (
                    <span className="text-zinc-400">NOT READY</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Top Meeting Control Bar */}
        <div className="pointer-events-auto absolute top-2.5 left-2.5 right-2.5 z-20 flex flex-wrap items-center justify-between gap-1.5">
          <div
            className="flex items-center gap-2 bg-zinc-950/90 border border-white/15 rounded-lg px-2.5 py-1 shadow-xl"
            style={{ transform: 'scale(var(--ui-panel-scale, 1))', transformOrigin: 'top left' }}
          >
            <Users className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <div className="flex items-center gap-2 text-[10.5px] font-mono-tac">
              <span className="font-bold text-zinc-100">MEETING</span>
              <span className="text-zinc-500">·</span>
              <span className="text-zinc-300">
                CODE <strong className="text-amber-400 tracking-widest ml-0.5">{meeting.code}</strong>
              </span>
              <span className="text-zinc-500">·</span>
              <span className="tabular-nums text-zinc-300">{connectedCount}/4</span>
            </div>
            <button
              onClick={handleCopyCode}
              className="flex items-center gap-1 min-h-[28px] px-2 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-amber-400/40 text-[10px] font-mono-tac font-semibold text-amber-200 transition-colors whitespace-nowrap"
            >
              {copiedCode ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>{copiedCode ? 'COPIED' : 'COPY CODE'}</span>
            </button>
          </div>

          <div
            className="flex items-center gap-1.5"
            style={{ transform: 'scale(var(--ui-panel-scale, 1))', transformOrigin: 'top right' }}
          >
            <button
              onClick={() => setCustomizerOpen(true)}
              className="flex items-center gap-1 min-h-[30px] px-2.5 py-1 rounded bg-zinc-950/90 hover:bg-zinc-900 border border-white/15 text-[11px] font-semibold text-zinc-100 whitespace-nowrap"
            >
              <Sliders className="w-3 h-3 text-amber-400" />
              <span>Customize</span>
            </button>
            <button
              onClick={onLeaveMeeting}
              className="flex items-center gap-1 min-h-[30px] px-2.5 py-1 rounded bg-zinc-950/90 hover:bg-red-950/80 border border-red-500/35 text-[11px] font-semibold text-red-200 whitespace-nowrap"
            >
              <LogOut className="w-3 h-3 text-red-400" />
              <span>Leave</span>
            </button>
          </div>
        </div>

        {/* Transient Lobby Notice / Error Banner */}
        {(mpNotice || mpError) && (
          <div className="pointer-events-none absolute top-12 left-1/2 -translate-x-1/2 z-20">
            <div
              className={`px-2.5 py-1 rounded border text-[10.5px] font-mono-tac shadow-lg ${
                mpError
                  ? 'bg-red-950/90 border-red-400/60 text-red-200'
                  : 'bg-zinc-950/90 border-amber-400/45 text-amber-200'
              }`}
            >
              {mpError || mpNotice}
            </div>
          </div>
        )}

        {/* Bottom Squad Slots + READY / START GAME Action Dock */}
        <div className="pointer-events-auto absolute bottom-2.5 left-2.5 right-2.5 z-20 flex flex-col sm:flex-row items-stretch sm:items-end justify-between gap-2">
          <div
            className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 flex-1 max-w-xl"
            style={{ transform: 'scale(var(--ui-panel-scale, 1))', transformOrigin: 'bottom left' }}
          >
            {meeting.slots.map((slot) => {
              const occupied = Boolean(slot.playerId && slot.appearance);
              const isMe = slot.playerId === localPlayerId;
              return (
                <div
                  key={slot.slotIndex}
                  className={`px-2 py-1 rounded border text-left ${
                    occupied
                      ? isMe
                        ? 'bg-zinc-950/92 border-amber-400/60'
                        : 'bg-zinc-950/88 border-white/15'
                      : 'bg-zinc-950/60 border-white/8'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-[9px] font-mono-tac text-zinc-400">
                    <span>S{slot.slotIndex + 1}</span>
                    {slot.isHost && <span className="text-amber-400 font-bold">HOST</span>}
                  </div>
                  <div className="text-[11px] font-display font-bold text-zinc-100 truncate">
                    {occupied ? slot.appearance!.displayName : 'Open'}
                  </div>
                  <div className="text-[9px] font-mono-tac">
                    {!occupied ? (
                      <span className="text-zinc-500">Waiting...</span>
                    ) : !slot.connected ? (
                      <span className="text-red-400">OFFLINE</span>
                    ) : slot.ready ? (
                      <span className="text-emerald-400 font-semibold">READY</span>
                    ) : (
                      <span className="text-zinc-400">NOT READY</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div
            className="flex items-center gap-1.5 shrink-0"
            style={{ transform: 'scale(var(--ui-panel-scale, 1))', transformOrigin: 'bottom right' }}
          >
            {meeting.phase !== 'lobby' ? (
              isHost ? (
                <button
                  onClick={onHostStartGame}
                  className="min-h-[38px] px-4 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display font-bold text-xs transition-colors flex items-center gap-1.5 shadow-lg whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>START GAME</span>
                </button>
              ) : (
                <div className="min-h-[38px] px-3 py-1.5 rounded bg-zinc-950/90 border border-white/12 text-[11px] font-mono-tac text-amber-300 flex items-center whitespace-nowrap">
                  Waiting for HOST...
                </div>
              )
            ) : (
              <>
                <button
                  onClick={onToggleReady}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded font-display font-bold text-xs border transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                    isReady
                      ? 'bg-emerald-500 border-emerald-300 text-zinc-950 hover:bg-emerald-400'
                      : 'bg-zinc-900 border-white/20 text-zinc-100 hover:bg-zinc-800'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>{isReady ? 'READY' : 'READY UP'}</span>
                </button>

                {isHost ? (
                  <button
                    onClick={onHostStartGame}
                    className="min-h-[38px] px-4 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display font-bold text-xs transition-colors flex items-center gap-1.5 shadow-lg whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>START GAME</span>
                  </button>
                ) : (
                  <div className="min-h-[38px] px-3 py-1.5 rounded bg-zinc-950/90 border border-white/12 text-[11px] font-mono-tac text-zinc-300 flex items-center whitespace-nowrap">
                    Waiting for HOST...
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {customizerOpen && renderCustomizerModal()}
      </>
    );
  }

  // ==========================================================
  // OPENING MODE & MULTIPLAYER MEETING ENTRY SCREEN
  // ==========================================================
  if (hud.phase !== 'briefing') return null;

  return (
    <>
      <div
        className="pointer-events-auto absolute left-3 bottom-3 sm:left-4 sm:bottom-4 z-10 max-w-[310px] w-[calc(100%-1.5rem)] bg-zinc-950/92 border border-white/15 rounded-lg p-2.5 sm:p-3 shadow-2xl"
        style={{ transform: 'scale(var(--ui-panel-scale, 1))', transformOrigin: 'bottom left' }}
      >
        <div className="flex items-center justify-between gap-2 text-[9px] font-mono-tac text-amber-400 tracking-wider mb-0.5">
          <span className="truncate">{hud.missionTitle}</span>
          <span className="text-zinc-400 shrink-0">{appearance.displayName}</span>
        </div>

        <h1 className="font-display text-base sm:text-lg font-bold text-zinc-100 tracking-tight mb-1">
          Operation Iron Ridge
        </h1>

        {mpView === 'mode' && (
          <>
            <p className="text-[11px] text-zinc-300 leading-snug mb-2">
              Deploy solo or join a 4-player online Meeting.
            </p>

            {savedSessionCode && (
              <div className="mb-2 px-2 py-1.5 rounded bg-amber-500/12 border border-amber-400/40 flex items-center justify-between gap-1.5">
                <div className="text-[10.5px] text-amber-200 font-mono-tac">
                  Meeting <strong className="text-amber-300">{savedSessionCode}</strong>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={onResumeSavedMeeting}
                    className="min-h-[26px] px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 text-[10px] font-bold"
                  >
                    REJOIN
                  </button>
                  <button
                    onClick={onDismissSavedMeeting}
                    className="min-h-[26px] px-1.5 py-0.5 rounded bg-zinc-900 border border-white/15 text-zinc-300 text-[10px]"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5 mb-2">
              <button
                onClick={onStartSinglePlayer}
                className="min-h-[36px] px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display font-bold text-xs rounded transition-colors whitespace-nowrap"
              >
                {t(language, 'singlePlayer')}
              </button>
              <button
                onClick={() => onSelectMpView('meeting_menu')}
                className="min-h-[36px] px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-100 border border-amber-400/50 font-display font-bold text-xs rounded transition-colors flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <Users className="w-3.5 h-3.5 text-amber-400" />
                <span>{t(language, 'multiplayer')}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <button
                onClick={() => setCustomizerOpen(true)}
                className="flex items-center gap-1 min-h-[28px] px-2 py-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-100 border border-white/15 text-[10px] font-semibold rounded transition-colors"
              >
                <Shield className="w-3 h-3 text-amber-400" />
                <span>OPERATOR</span>
              </button>
              <button
                onClick={() => setProfileOpen(true)}
                className="flex items-center gap-1 min-h-[28px] px-2 py-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-100 border border-white/15 text-[10px] font-semibold rounded transition-colors"
              >
                <User className="w-3 h-3 text-sky-400" />
                <span>{t(language, 'profile')}</span>
              </button>
              <button
                onClick={onOpenControls}
                className="flex items-center gap-1 min-h-[28px] px-2 py-1 bg-zinc-900 hover:bg-zinc-800 text-amber-200 border border-amber-400/35 text-[10px] font-semibold rounded transition-colors"
              >
                <Sliders className="w-3 h-3 text-amber-400" />
                <span>{t(language, 'settings')}</span>
              </button>
              <button
                onClick={onTogglePhotoMode}
                className="min-h-[28px] px-2 py-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-white/15 text-[10px] font-medium rounded transition-colors"
              >
                Clean
              </button>
            </div>
          </>
        )}

        {mpView === 'meeting_menu' && (
          <>
            <div className="text-[10px] font-mono-tac tracking-widest text-amber-400 mb-1">
              MEETING · 4-PLAYER CO-OP
            </div>
            <p className="text-[11px] text-zinc-300 leading-snug mb-2">
              Create a Meeting or join with a code.
            </p>

            {mpError && (
              <div className="mb-2 px-2 py-1 rounded bg-red-950/90 border border-red-400/60 text-[10.5px] text-red-200 font-mono-tac">
                {mpError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5 mb-2">
              <button
                onClick={onCreateMeeting}
                disabled={isConnecting}
                className="min-h-[36px] px-2.5 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-zinc-950 font-display font-bold text-xs rounded transition-colors whitespace-nowrap"
              >
                {isConnecting ? 'WAIT...' : 'CREATE'}
              </button>
              <button
                onClick={() => onSelectMpView('join_form')}
                disabled={isConnecting}
                className="min-h-[36px] px-2.5 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-100 border border-white/20 font-display font-bold text-xs rounded transition-colors flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5 text-amber-400" />
                <span>JOIN</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-1.5">
              <button
                onClick={() => onSelectMpView('mode')}
                className="min-h-[28px] px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-white/12 text-[10.5px] font-medium rounded"
              >
                Back
              </button>
              <button
                onClick={() => setCustomizerOpen(true)}
                className="flex items-center gap-1 min-h-[28px] px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-white/15 text-[10.5px] font-medium rounded"
              >
                <Shield className="w-3 h-3 text-amber-400" />
                <span>Operator</span>
              </button>
            </div>
          </>
        )}

        {mpView === 'join_form' && (
          <>
            <div className="text-[10px] font-mono-tac tracking-widest text-amber-400 mb-1">
              MEETING · JOIN SQUAD
            </div>

            {mpError && (
              <div className="mb-2 px-2 py-1 rounded bg-red-950/90 border border-red-400/60 text-[10.5px] text-red-200 font-mono-tac">
                {mpError}
              </div>
            )}

            <label className="block text-[9.5px] font-mono-tac text-zinc-400 mb-1">
              MEETING CODE
            </label>
            <div className="flex items-center gap-1.5 mb-2">
              <input
                type="text"
                maxLength={8}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder="CODE"
                className="flex-1 min-h-[36px] px-2.5 py-1 rounded bg-zinc-900 border border-white/20 text-xs font-mono-tac tracking-widest text-zinc-100 uppercase focus:outline-none focus:border-amber-400"
              />
              <button
                onClick={() => onJoinMeeting(joinCode)}
                disabled={isConnecting || joinCode.trim().length < 4}
                className="min-h-[36px] px-3.5 py-1 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-display font-bold text-xs rounded transition-colors whitespace-nowrap"
              >
                {isConnecting ? '...' : 'JOIN'}
              </button>
            </div>

            <button
              onClick={() => onSelectMpView('meeting_menu')}
              className="min-h-[28px] px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-white/12 text-[10.5px] font-medium rounded"
            >
              Back
            </button>
          </>
        )}
      </div>

      {customizerOpen && renderCustomizerModal()}
      {profileOpen && renderProfileModal()}
    </>
  );
});
