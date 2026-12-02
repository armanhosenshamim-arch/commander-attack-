import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Crosshair,
  Gamepad2,
  Globe,
  Monitor,
  RotateCcw,
  Sliders,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { LANGUAGE_OPTIONS, t } from '../game/i18n';
import {
  AimAssistMode,
  ButtonSizePreset,
  CAMERA_PRESETS,
  CameraPreset,
  cloneGameSettings,
  EffectsQuality,
  GameSettings,
  getPresetScale,
  GraphicsQuality,
  HUD_CONTROL_IDS,
  LanguageCode,
  ShadowQuality,
  TargetFps,
} from '../game/settings';

interface SettingsModalProps {
  settings: GameSettings;
  isMatchActive: boolean;
  onUpdateSettings: (next: GameSettings) => void;
  onOpenCustomizeHud: () => void;
  onResetControls: () => void;
  onResetSettings: () => void;
  onResetAllLocalData: () => void;
  onClose: () => void;
}

type SettingsTab = 'gameplay' | 'controls' | 'sensitivity' | 'audio' | 'graphics' | 'data';

export const SettingsModal = React.memo<SettingsModalProps>(({
  settings,
  isMatchActive,
  onUpdateSettings,
  onOpenCustomizeHud,
  onResetControls,
  onResetSettings,
  onResetAllLocalData,
  onClose,
}) => {
  const [tab, setTab] = useState<SettingsTab>('controls');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [gyroNotice, setGyroNotice] = useState<string | null>(null);
  const [confirmResetAllOpen, setConfirmResetAllOpen] = useState(false);
  const savedNoticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (savedNoticeTimerRef.current !== null) {
        window.clearTimeout(savedNoticeTimerRef.current);
      }
    };
  }, []);

  const flashSavedNotice = (notice: string, durationMs = 1800) => {
    setSavedNotice(notice);
    if (savedNoticeTimerRef.current !== null) {
      window.clearTimeout(savedNoticeTimerRef.current);
    }
    savedNoticeTimerRef.current = window.setTimeout(() => {
      savedNoticeTimerRef.current = null;
      setSavedNotice(null);
    }, durationMs);
  };

  const lang = settings.gameplay.language;

  const gyroSupported =
    typeof window !== 'undefined' && typeof window.DeviceOrientationEvent !== 'undefined';
  const vibrationSupported =
    typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

  const commit = (next: GameSettings, notice?: string) => {
    onUpdateSettings(next);
    if (notice) {
      flashSavedNotice(notice, 1800);
    }
  };

  const handleGlobalButtonSize = (preset: Exclude<ButtonSizePreset, 'custom'>) => {
    const scale = getPresetScale(preset);
    const next = cloneGameSettings(settings);
    next.hudSizePreset = preset;
    for (const id of HUD_CONTROL_IDS) {
      next.hudLayout[id].scale = scale;
    }
    commit(next);
  };

  const handleGlobalOpacity = (pct: number) => {
    const next = cloneGameSettings(settings);
    next.hudGlobalOpacity = pct;
    const op = pct / 100;
    for (const id of HUD_CONTROL_IDS) {
      next.hudLayout[id].opacity = op;
    }
    commit(next);
  };

  const handleResetHud = () => {
    onResetControls();
    flashSavedNotice('Controls reset', 1600);
  };

  const handleCameraPreset = (preset: Exclude<CameraPreset, 'custom'>) => {
    const next = cloneGameSettings(settings);
    next.camera = {
      preset,
      ...CAMERA_PRESETS[preset],
    };
    commit(next);
  };

  const handleCameraSlider = (
    key: 'cameraSens' | 'aimSens' | 'adsSens' | 'scopeSens' | 'verticalSens' | 'horizontalSens',
    value: number
  ) => {
    const next = cloneGameSettings(settings);
    next.camera.preset = 'custom';
    next.camera[key] = value;
    commit(next);
  };

  const handleToggleGyro = async (enabled: boolean) => {
    setGyroNotice(null);
    if (!gyroSupported) {
      setGyroNotice('Device gyroscope sensor not available on this browser.');
      return;
    }
    if (enabled) {
      const DOE = window.DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (typeof DOE?.requestPermission === 'function') {
        try {
          const perm = await DOE.requestPermission();
          if (perm !== 'granted') {
            setGyroNotice('Motion sensor permission denied.');
            return;
          }
        } catch {
          setGyroNotice('Could not access motion sensor.');
          return;
        }
      }
    }
    const next = cloneGameSettings(settings);
    next.gameplay.gyroscope = enabled;
    commit(next);
  };

  const updateGameplay = <K extends keyof GameSettings['gameplay']>(
    key: K,
    value: GameSettings['gameplay'][K]
  ) => {
    const next = cloneGameSettings(settings);
    next.gameplay[key] = value;
    if (key === 'graphics') {
      const q = value as GraphicsQuality;
      next.gameplay.shadowQuality = q === 'low' ? 'off' : q === 'medium' ? 'low' : 'high';
      next.gameplay.effectsQuality = q;
      next.gameplay.renderScale = q === 'low' ? 0.75 : q === 'medium' ? 0.9 : 1.0;
    }
    commit(next);
  };

  const renderToggleRow = (
    label: string,
    value: boolean,
    onChange: (nextVal: boolean) => void,
    disabledOnFalseReason?: string
  ) => (
    <div className="p-2 rounded border border-white/10 bg-zinc-900/50 space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-zinc-200 text-[11px]">{label}</span>
        <span className="font-mono-tac text-[10px] text-amber-400">
          {disabledOnFalseReason || (value ? 'ON' : 'OFF')}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-1">
        {[false, true].map((v) => (
          <button
            key={String(v)}
            disabled={Boolean(disabledOnFalseReason && v)}
            onClick={() => onChange(v)}
            className={`min-h-[28px] rounded border text-[10.5px] font-semibold ${
              value === v
                ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                : disabledOnFalseReason && v
                  ? 'bg-zinc-950/40 border-white/5 text-zinc-600 cursor-not-allowed'
                  : 'bg-zinc-950 border-white/10 text-zinc-300 hover:bg-zinc-900'
            }`}
          >
            {v ? 'ON' : 'OFF'}
          </button>
        ))}
      </div>
    </div>
  );

  const tabs: { id: SettingsTab; label: string; icon: React.ReactNode }[] = [
    { id: 'gameplay', label: t(lang, 'gameplay'), icon: <Gamepad2 className="w-3 h-3" /> },
    { id: 'controls', label: t(lang, 'controls'), icon: <Sliders className="w-3 h-3" /> },
    { id: 'sensitivity', label: t(lang, 'sensitivity'), icon: <Crosshair className="w-3 h-3" /> },
    { id: 'audio', label: t(lang, 'audio'), icon: <Volume2 className="w-3 h-3" /> },
    { id: 'graphics', label: t(lang, 'graphics'), icon: <Monitor className="w-3 h-3" /> },
    { id: 'data', label: t(lang, 'languageAndData'), icon: <Globe className="w-3 h-3" /> },
  ];

  return (
    <div
      className="pointer-events-auto absolute inset-0 z-40 bg-zinc-950/45 flex items-center justify-center p-2"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClose}
    >
      <div
        className="w-full max-w-[480px] bg-zinc-950/96 border border-white/18 rounded-lg shadow-2xl flex flex-col overflow-hidden relative"
        style={{
          transform: 'scale(var(--ui-panel-scale, 1))',
          transformOrigin: 'center center',
          maxHeight: 'min(420px, calc(82% / var(--ui-panel-scale, 1)))',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Compact Header Bar */}
        <div className="flex items-center justify-between px-3 py-1.5 border-b border-white/10 bg-zinc-900/80 shrink-0">
          <div className="flex items-center gap-2">
            <Sliders className="w-3.5 h-3.5 text-amber-400" />
            <h2 className="font-display text-sm font-bold text-zinc-100 tracking-wide">
              {t(lang, 'settings')}
            </h2>
            {savedNotice && (
              <span className="text-[10px] font-mono-tac text-emerald-400 bg-emerald-500/10 border border-emerald-400/30 px-1.5 py-0.5 rounded">
                {savedNotice}
              </span>
            )}
          </div>
          <button
            onClick={onClose}
            className="min-h-[28px] min-w-[28px] px-1.5 flex items-center justify-center rounded border border-white/15 bg-zinc-900 hover:bg-zinc-800 text-zinc-200"
            aria-label={t(lang, 'close')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Compact Scrollable Horizontal Tabs */}
        <div className="flex items-center gap-1 px-2.5 py-1.5 border-b border-white/10 bg-zinc-950 shrink-0 overflow-x-auto">
          {tabs.map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`flex items-center gap-1 min-h-[28px] px-2 py-1 text-[10px] font-semibold rounded border transition-colors whitespace-nowrap shrink-0 ${
                tab === item.id
                  ? 'bg-amber-500 text-zinc-950 border-amber-400'
                  : 'bg-zinc-900 text-zinc-300 border-white/10 hover:bg-zinc-800'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        {/* Compact Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-3 py-2.5 space-y-2 text-[11px]">
          {/* TAB 1: GAMEPLAY */}
          {tab === 'gameplay' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="p-2 rounded border border-white/10 bg-zinc-900/50 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-zinc-200">{t(lang, 'aimAssist')}</span>
                  <span className="font-mono-tac text-[10px] text-amber-400 uppercase">
                    {settings.gameplay.aimAssist}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(['off', 'low', 'high'] as AimAssistMode[]).map((mode) => (
                    <button
                      key={mode}
                      onClick={() => updateGameplay('aimAssist', mode)}
                      className={`min-h-[28px] rounded border text-[10px] font-semibold uppercase ${
                        settings.gameplay.aimAssist === mode
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-zinc-950 border-white/10 text-zinc-300'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              {renderToggleRow(t(lang, 'autoReload'), settings.gameplay.autoReload, (v) =>
                updateGameplay('autoReload', v)
              )}

              {renderToggleRow(t(lang, 'autoPickup'), settings.gameplay.autoPickup, (v) =>
                updateGameplay('autoPickup', v)
              )}

              {renderToggleRow(t(lang, 'autoSprint'), settings.gameplay.autoSprint, (v) =>
                updateGameplay('autoSprint', v)
              )}

              {renderToggleRow(
                t(lang, 'vibration'),
                settings.gameplay.vibration,
                (v) => updateGameplay('vibration', v),
                vibrationSupported ? undefined : 'UNAVAILABLE'
              )}
            </div>
          )}

          {/* TAB 2: CONTROLS & CUSTOM HUD */}
          {tab === 'controls' && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded border border-amber-400/35 bg-zinc-900/75">
                <div>
                  <div className="font-display text-xs font-bold text-zinc-100">
                    {t(lang, 'customizeHud')}
                  </div>
                  <p className="text-[10px] text-zinc-400">
                    Drag controls, adjust scale/opacity, and test multi-touch.
                  </p>
                </div>
                <button
                  onClick={onOpenCustomizeHud}
                  className="min-h-[32px] px-3 py-1 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display font-bold text-[11px] rounded whitespace-nowrap shrink-0"
                >
                  {t(lang, 'customizeHud')}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="p-2 rounded border border-white/10 bg-zinc-900/50 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-zinc-200">{t(lang, 'buttonSize')}</span>
                    <span className="font-mono-tac text-[10px] text-amber-400 uppercase">
                      {settings.hudSizePreset}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['small', 'medium', 'large'] as const).map((preset) => (
                      <button
                        key={preset}
                        onClick={() => handleGlobalButtonSize(preset)}
                        className={`min-h-[28px] rounded border text-[10.5px] font-semibold capitalize transition-colors ${
                          settings.hudSizePreset === preset
                            ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                            : 'bg-zinc-950 border-white/10 text-zinc-300 hover:bg-zinc-900'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-2 rounded border border-white/10 bg-zinc-900/50 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-zinc-200">{t(lang, 'buttonOpacity')}</span>
                    <span className="font-mono-tac text-amber-400 text-[10.5px]">
                      {settings.hudGlobalOpacity}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={settings.hudGlobalOpacity}
                    onChange={(e) => handleGlobalOpacity(Number(e.target.value))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-1.5 pt-0.5">
                <button
                  onClick={handleResetHud}
                  className="flex items-center gap-1 min-h-[30px] px-2.5 py-1 rounded border border-white/15 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 font-medium text-[10.5px]"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{t(lang, 'resetControls')}</span>
                </button>
                <button
                  onClick={() => commit(settings, 'Saved')}
                  className="flex items-center gap-1 min-h-[30px] px-3 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold text-[10.5px]"
                >
                  <Check className="w-3 h-3" />
                  <span>Save</span>
                </button>
              </div>
            </>
          )}

          {/* TAB 3: SENSITIVITY */}
          {tab === 'sensitivity' && (
            <>
              <div className="p-2 rounded border border-white/10 bg-zinc-900/50 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1 font-semibold text-zinc-200">
                    <Camera className="w-3 h-3 text-amber-400" />
                    Preset
                  </span>
                  <span className="font-mono-tac text-[10px] text-amber-400 uppercase">
                    {settings.camera.preset}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(['low', 'medium', 'high'] as const).map((preset) => (
                    <button
                      key={preset}
                      onClick={() => handleCameraPreset(preset)}
                      className={`min-h-[28px] rounded border text-[10.5px] font-semibold capitalize transition-colors ${
                        settings.camera.preset === preset
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-zinc-950 border-white/10 text-zinc-300 hover:bg-zinc-900'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(
                  [
                    { key: 'cameraSens', label: t(lang, 'cameraSens') },
                    { key: 'aimSens', label: t(lang, 'aimSens') },
                    { key: 'adsSens', label: t(lang, 'adsSens') },
                    { key: 'scopeSens', label: t(lang, 'scopeSens') },
                    { key: 'horizontalSens', label: t(lang, 'horizontalSens') },
                    { key: 'verticalSens', label: t(lang, 'verticalSens') },
                  ] as const
                ).map((item) => {
                  const val = settings.camera[item.key];
                  return (
                    <div
                      key={item.key}
                      className="p-2 rounded border border-white/10 bg-zinc-900/50 space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-zinc-200 font-medium">{item.label}</span>
                        <span className="font-mono-tac text-amber-400 text-[10.5px]">
                          {Math.round(val * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.25}
                        max={2.4}
                        step={0.05}
                        value={val}
                        onChange={(e) => handleCameraSlider(item.key, Number(e.target.value))}
                        className="w-full accent-amber-500 cursor-pointer"
                      />
                    </div>
                  );
                })}

                <div className="p-2 rounded border border-white/10 bg-zinc-900/50 space-y-1 sm:col-span-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-zinc-200">{t(lang, 'gyroscope')}</span>
                    <span className="font-mono-tac text-[10px] text-zinc-400">
                      {gyroSupported
                        ? settings.gameplay.gyroscope
                          ? 'ON'
                          : 'OFF'
                        : 'UNSUPPORTED'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {[false, true].map((v) => (
                      <button
                        key={String(v)}
                        disabled={!gyroSupported && v}
                        onClick={() => void handleToggleGyro(v)}
                        className={`min-h-[28px] rounded border text-[10.5px] font-semibold ${
                          settings.gameplay.gyroscope === v
                            ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                            : !gyroSupported && v
                              ? 'bg-zinc-950/40 border-white/5 text-zinc-600 cursor-not-allowed'
                              : 'bg-zinc-950 border-white/10 text-zinc-300'
                        }`}
                      >
                        {v ? 'ON' : 'OFF'}
                      </button>
                    ))}
                  </div>
                  {gyroNotice && <p className="text-[9.5px] text-amber-400">{gyroNotice}</p>}
                </div>
              </div>
            </>
          )}

          {/* TAB 4: AUDIO */}
          {tab === 'audio' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(
                [
                  { key: 'masterVolume', label: t(lang, 'masterVolume') },
                  { key: 'musicVolume', label: t(lang, 'musicVolume') },
                  { key: 'sfxVolume', label: t(lang, 'sfxVolume') },
                  { key: 'voiceVolume', label: t(lang, 'voiceVolume') },
                ] as const
              ).map((item) => (
                <div
                  key={item.key}
                  className="p-2 rounded border border-white/10 bg-zinc-900/50 space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1 font-semibold text-zinc-200">
                      <Volume2 className="w-3 h-3 text-amber-400" />
                      {item.label}
                    </span>
                    <span className="font-mono-tac text-amber-400 text-[10.5px]">
                      {settings.gameplay[item.key]}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={settings.gameplay[item.key]}
                    onChange={(e) => updateGameplay(item.key, Number(e.target.value))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </div>
              ))}
            </div>
          )}

          {/* TAB 5: GRAPHICS */}
          {tab === 'graphics' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="p-2 rounded border border-white/10 bg-zinc-900/50 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-zinc-200">{t(lang, 'graphicsQuality')}</span>
                  <span className="font-mono-tac text-[10px] text-amber-400 uppercase">
                    {settings.gameplay.graphics}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(['low', 'medium', 'high'] as GraphicsQuality[]).map((g) => (
                    <button
                      key={g}
                      onClick={() => updateGameplay('graphics', g)}
                      className={`min-h-[28px] rounded border text-[10.5px] font-semibold capitalize ${
                        settings.gameplay.graphics === g
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-zinc-950 border-white/10 text-zinc-300'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-2 rounded border border-white/10 bg-zinc-900/50 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-zinc-200">{t(lang, 'shadowQuality')}</span>
                  <span className="font-mono-tac text-[10px] text-amber-400 uppercase">
                    {settings.gameplay.shadowQuality}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(['off', 'low', 'high'] as ShadowQuality[]).map((sq) => (
                    <button
                      key={sq}
                      onClick={() => updateGameplay('shadowQuality', sq)}
                      className={`min-h-[28px] rounded border text-[10.5px] font-semibold capitalize ${
                        settings.gameplay.shadowQuality === sq
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-zinc-950 border-white/10 text-zinc-300'
                      }`}
                    >
                      {sq}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-2 rounded border border-white/10 bg-zinc-900/50 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-zinc-200">{t(lang, 'effectsQuality')}</span>
                  <span className="font-mono-tac text-[10px] text-amber-400 uppercase">
                    {settings.gameplay.effectsQuality}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(['low', 'medium', 'high'] as EffectsQuality[]).map((eq) => (
                    <button
                      key={eq}
                      onClick={() => updateGameplay('effectsQuality', eq)}
                      className={`min-h-[28px] rounded border text-[10.5px] font-semibold capitalize ${
                        settings.gameplay.effectsQuality === eq
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-zinc-950 border-white/10 text-zinc-300'
                      }`}
                    >
                      {eq}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-2 rounded border border-white/10 bg-zinc-900/50 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-zinc-200">{t(lang, 'targetFps')}</span>
                  <span className="font-mono-tac text-[10px] text-amber-400">
                    {settings.gameplay.targetFps} FPS
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {([30, 60] as TargetFps[]).map((fps) => (
                    <button
                      key={fps}
                      onClick={() => updateGameplay('targetFps', fps)}
                      className={`min-h-[28px] rounded border text-[10.5px] font-semibold ${
                        settings.gameplay.targetFps === fps
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-zinc-950 border-white/10 text-zinc-300'
                      }`}
                    >
                      {fps} FPS
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-2 rounded border border-white/10 bg-zinc-900/50 space-y-1 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-zinc-200">{t(lang, 'renderScale')}</span>
                  <span className="font-mono-tac text-[10.5px] text-amber-400">
                    {Math.round(settings.gameplay.renderScale * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.65}
                  max={1.0}
                  step={0.05}
                  value={settings.gameplay.renderScale}
                  onChange={(e) => updateGameplay('renderScale', Number(e.target.value))}
                  className="w-full accent-amber-500 cursor-pointer"
                />
              </div>
            </div>
          )}

          {/* TAB 6: LANGUAGE & DATA */}
          {tab === 'data' && (
            <div className="space-y-2">
              <div className="p-2 rounded border border-white/10 bg-zinc-900/50 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1 font-semibold text-zinc-200">
                    <Globe className="w-3 h-3 text-amber-400" />
                    {t(lang, 'language')}
                  </span>
                  <span className="font-mono-tac text-[10px] text-amber-400 uppercase">{lang}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {LANGUAGE_OPTIONS.map((opt) => (
                    <button
                      key={opt.code}
                      onClick={() => updateGameplay('language', opt.code as LanguageCode)}
                      className={`min-h-[32px] px-2 py-1 rounded border text-left transition-colors ${
                        lang === opt.code
                          ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                          : 'bg-zinc-950 border-white/10 text-zinc-300 hover:bg-zinc-900'
                      }`}
                    >
                      <div className="text-[11px] font-semibold leading-tight">{opt.nativeLabel}</div>
                      <div className="text-[9px] text-zinc-400">{opt.label}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="p-2 rounded border border-white/10 bg-zinc-900/50 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-zinc-200">{t(lang, 'resetControls')}</div>
                    <div className="text-[9.5px] text-zinc-400">Restore HUD layout defaults.</div>
                  </div>
                  <button
                    onClick={handleResetHud}
                    className="min-h-[28px] px-2.5 py-1 rounded border border-white/15 bg-zinc-950 hover:bg-zinc-800 text-zinc-200 font-semibold text-[10px] shrink-0"
                  >
                    {t(lang, 'reset')}
                  </button>
                </div>

                <div className="p-2 rounded border border-white/10 bg-zinc-900/50 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-zinc-200">{t(lang, 'resetSettings')}</div>
                    <div className="text-[9.5px] text-zinc-400">Restore audio & gfx defaults.</div>
                  </div>
                  <button
                    onClick={() => {
                      onResetSettings();
                      flashSavedNotice('Settings reset', 1600);
                    }}
                    className="min-h-[28px] px-2.5 py-1 rounded border border-white/15 bg-zinc-950 hover:bg-zinc-800 text-zinc-200 font-semibold text-[10px] shrink-0"
                  >
                    {t(lang, 'reset')}
                  </button>
                </div>
              </div>

              <div className="p-2.5 rounded border border-red-500/35 bg-red-950/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1 font-display font-bold text-xs text-red-300">
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t(lang, 'resetAllLocalData')}</span>
                  </div>
                  <p className="text-[9.5px] text-zinc-400">
                    {isMatchActive
                      ? 'Disabled during an active match.'
                      : 'Clears local stats, unlocks, and settings.'}
                  </p>
                </div>
                <button
                  disabled={isMatchActive}
                  onClick={() => setConfirmResetAllOpen(true)}
                  className={`min-h-[30px] px-3 py-1 rounded font-display font-bold text-[10.5px] whitespace-nowrap shrink-0 border transition-colors ${
                    isMatchActive
                      ? 'bg-zinc-900/60 border-white/10 text-zinc-500 cursor-not-allowed'
                      : 'bg-red-600/90 hover:bg-red-500 border-red-400 text-white'
                  }`}
                >
                  {t(lang, 'resetAllLocalData')}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Two-Step Explicit Confirmation Modal */}
        {confirmResetAllOpen && !isMatchActive && (
          <div className="absolute inset-0 z-50 bg-zinc-950/88 flex items-center justify-center p-3">
            <div className="max-w-xs w-full bg-zinc-950 border border-red-500/50 rounded-lg p-3 shadow-2xl">
              <div className="flex items-center gap-1.5 text-red-400 mb-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <h3 className="font-display text-sm font-bold text-zinc-100">
                  {t(lang, 'resetDataQuestion')}
                </h3>
              </div>
              <p className="text-[11px] text-zinc-300 leading-snug mb-3">
                Permanently clears saved profile, stats, unlocks, and settings.
              </p>
              <div className="flex items-center justify-end gap-1.5">
                <button
                  onClick={() => setConfirmResetAllOpen(false)}
                  className="min-h-[30px] px-3 py-1 rounded border border-white/15 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 font-semibold text-[11px]"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  onClick={() => {
                    onResetAllLocalData();
                    setConfirmResetAllOpen(false);
                    flashSavedNotice('Local data reset', 1800);
                  }}
                  className="min-h-[30px] px-3 py-1 rounded bg-red-600 hover:bg-red-500 text-white font-display font-bold text-[11px]"
                >
                  {t(lang, 'reset')}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
