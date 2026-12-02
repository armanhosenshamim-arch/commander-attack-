import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Backpack,
  Bomb,
  Check,
  ChevronsDown,
  ChevronsUp,
  Crosshair,
  HeartPulse,
  Move,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  Shield,
  Thermometer,
  X,
} from 'lucide-react';
import {
  cloneHudLayout,
  HUD_CONTROL_IDS,
  HUD_CONTROL_META,
  HudControlId,
  HudLayoutMap,
  resetAllHudControls,
  resetHudControl,
} from '../game/settings';
import { mapScreenDeltaToStage } from '../game/useLandscapeOrientation';

interface CustomizeHudOverlayProps {
  layout: HudLayoutMap;
  stageWidth: number;
  stageHeight: number;
  isForcedRotated: boolean;
  onSave: (nextLayout: HudLayoutMap) => void;
  onCancel: () => void;
}

export const CustomizeHudOverlay: React.FC<CustomizeHudOverlayProps> = ({
  layout,
  stageWidth,
  stageHeight,
  isForcedRotated,
  onSave,
  onCancel,
}) => {
  const [draft, setDraft] = useState<HudLayoutMap>(() => cloneHudLayout(layout));
  const [selectedId, setSelectedId] = useState<HudControlId>('fire');
  const [testMode, setTestMode] = useState(false);
  const [testStatus, setTestStatus] = useState<string>('Drag any control to reposition');
  const [testStickKnob, setTestStickKnob] = useState({ x: 0, y: 0 });

  const dragRef = useRef<{
    id: HudControlId;
    pointerId: number;
    lastX: number;
    lastY: number;
  } | null>(null);

  const testStickRef = useRef<{
    pointerId: number;
    cx: number;
    cy: number;
  } | null>(null);

  const selectedLayout = draft[selectedId];
  const selectedMeta = HUD_CONTROL_META[selectedId];

  const handleControlPointerDown = (
    id: HudControlId,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.stopPropagation();
    if (testMode) {
      if (id === 'joystick') {
        e.currentTarget.setPointerCapture(e.pointerId);
        const rect = e.currentTarget.getBoundingClientRect();
        testStickRef.current = {
          pointerId: e.pointerId,
          cx: rect.left + rect.width / 2,
          cy: rect.top + rect.height / 2,
        };
        setTestStatus('Testing Joystick response...');
      } else {
        setTestStatus(`Tested ${HUD_CONTROL_META[id].label}`);
      }
      return;
    }

    setSelectedId(id);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      id,
      pointerId: e.pointerId,
      lastX: e.clientX,
      lastY: e.clientY,
    };
  };

  const handleControlPointerMove = (
    id: HudControlId,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.stopPropagation();
    if (testMode) {
      if (id === 'joystick' && testStickRef.current?.pointerId === e.pointerId) {
        const mapped = mapScreenDeltaToStage(
          e.clientX - testStickRef.current.cx,
          e.clientY - testStickRef.current.cy,
          isForcedRotated
        );
        const maxR = 46;
        const dist = Math.hypot(mapped.x, mapped.y);
        const sx = dist > maxR ? (mapped.x / dist) * maxR : mapped.x;
        const sy = dist > maxR ? (mapped.y / dist) * maxR : mapped.y;
        setTestStickKnob({ x: sx, y: sy });
      }
      return;
    }

    if (!dragRef.current || dragRef.current.id !== id || dragRef.current.pointerId !== e.pointerId) {
      return;
    }
    const rawDx = e.clientX - dragRef.current.lastX;
    const rawDy = e.clientY - dragRef.current.lastY;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;

    const mapped = mapScreenDeltaToStage(rawDx, rawDy, isForcedRotated);
    const dxPct = (mapped.x / Math.max(1, stageWidth)) * 100;
    const dyPct = (mapped.y / Math.max(1, stageHeight)) * 100;

    setDraft((prev) => {
      const cur = prev[id];
      return {
        ...prev,
        [id]: {
          ...cur,
          xPct: Math.min(96, Math.max(4, cur.xPct + dxPct)),
          yPct: Math.min(94, Math.max(12, cur.yPct + dyPct)),
        },
      };
    });
  };

  const handleControlPointerUp = (id: HudControlId, e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (testMode && id === 'joystick' && testStickRef.current?.pointerId === e.pointerId) {
      testStickRef.current = null;
      setTestStickKnob({ x: 0, y: 0 });
      setTestStatus('Joystick ready');
      return;
    }
    if (dragRef.current?.id === id && dragRef.current.pointerId === e.pointerId) {
      dragRef.current = null;
    }
  };

  const updateSelected = (patch: Partial<HudLayoutMap[HudControlId]>) => {
    setDraft((prev) => ({
      ...prev,
      [selectedId]: {
        ...prev[selectedId],
        ...patch,
      },
    }));
  };

  const renderControlVisual = (id: HudControlId) => {
    switch (id) {
      case 'joystick':
        return (
          <div className="w-36 h-36 rounded-full border-2 border-white/35 bg-zinc-950/45 flex items-center justify-center relative">
            <div className="absolute inset-8 rounded-full border border-white/15" />
            <div className="absolute inset-2.5 rounded-full border border-dashed border-amber-400/35" />
            <div
              className="w-14 h-14 rounded-full bg-zinc-100/80 border border-white shadow-lg"
              style={{ transform: `translate(${testStickKnob.x}px, ${testStickKnob.y}px)` }}
            />
          </div>
        );
      case 'fire':
        return (
          <div className="w-[76px] h-[76px] rounded-full bg-amber-500/80 border-2 border-amber-200/85 text-zinc-950 font-display font-bold text-sm flex items-center justify-center shadow-lg">
            FIRE
          </div>
        );
      case 'aim':
        return (
          <div className="w-[54px] h-[54px] rounded-full bg-zinc-950/60 border-2 border-white/30 text-zinc-100 flex flex-col items-center justify-center">
            <Crosshair className="w-4 h-4" />
            <span className="text-[7px] font-semibold mt-0.5">AIM</span>
          </div>
        );
      case 'reload':
        return (
          <div className="w-[42px] h-[42px] rounded-full bg-zinc-950/60 border border-white/25 text-zinc-100 flex flex-col items-center justify-center">
            <RotateCw className="w-3.5 h-3.5" />
            <span className="text-[7px] font-semibold mt-0.5">RELOAD</span>
          </div>
        );
      case 'crouch':
        return (
          <div className="w-12 h-12 rounded-full bg-zinc-950/60 border-2 border-white/25 text-zinc-100 flex flex-col items-center justify-center">
            <ArrowDown className="w-4 h-4" />
            <span className="text-[7.5px] font-semibold mt-0.5">CROUCH</span>
          </div>
        );
      case 'prone':
        return (
          <div className="w-11 h-11 rounded-full bg-zinc-950/60 border-2 border-white/25 text-zinc-100 flex flex-col items-center justify-center">
            <ChevronsDown className="w-4 h-4" />
            <span className="text-[7px] font-semibold mt-0.5">PRONE</span>
          </div>
        );
      case 'jump':
        return (
          <div className="w-12 h-12 rounded-full bg-zinc-950/60 border-2 border-white/25 text-zinc-100 flex flex-col items-center justify-center">
            <ArrowUp className="w-4 h-4" />
            <span className="text-[7.5px] font-semibold mt-0.5">JUMP</span>
          </div>
        );
      case 'sprint':
        return (
          <div className="w-14 h-14 rounded-full bg-zinc-950/65 border-2 border-white/30 text-zinc-100 flex flex-col items-center justify-center shadow-md">
            <ChevronsUp className="w-5 h-5" />
            <span className="text-[8px] font-semibold tracking-tight">SPRINT</span>
          </div>
        );
      case 'cover':
        return (
          <div className="w-10 h-10 rounded-full bg-zinc-950/60 border border-white/25 text-zinc-100 flex flex-col items-center justify-center">
            <Shield className="w-3.5 h-3.5" />
            <span className="text-[6.5px] font-semibold mt-0.5">COVER</span>
          </div>
        );
      case 'heal':
        return (
          <div className="relative w-12 h-12 rounded-full bg-zinc-950/65 border-2 border-emerald-400/75 text-emerald-200 flex flex-col items-center justify-center shadow-md">
            <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 text-zinc-950 text-[9px] font-mono-tac font-bold flex items-center justify-center">
              2
            </span>
            <HeartPulse className="w-4 h-4" />
            <span className="text-[7px] font-bold mt-0.5">HEAL</span>
          </div>
        );
      case 'grenade':
        return (
          <div className="relative w-[52px] h-[52px] rounded-full bg-zinc-950/65 border-2 border-red-400/75 text-red-200 flex flex-col items-center justify-center shadow-md">
            <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-500 text-white text-[9px] font-mono-tac font-bold flex items-center justify-center">
              2
            </span>
            <Bomb className="w-4 h-4" />
            <span className="text-[6.5px] font-bold mt-0.5">FRAG</span>
          </div>
        );
      case 'cycleWeapon':
        return (
          <div className="w-12 h-12 rounded-full bg-zinc-950/65 border border-white/25 text-zinc-100 flex flex-col items-center justify-center">
            <Repeat className="w-4 h-4 text-amber-400" />
            <span className="text-[7px] font-semibold mt-0.5">SWAP</span>
          </div>
        );
      case 'holster':
        return (
          <div className="w-[42px] h-[42px] rounded-full bg-zinc-950/65 border border-white/25 text-zinc-100 flex flex-col items-center justify-center">
            <ArrowDown className="w-3.5 h-3.5 text-zinc-200" />
            <span className="text-[6.5px] font-semibold mt-0.5">HOLST</span>
          </div>
        );
      case 'thermal':
        return (
          <div className="flex items-center gap-1.5 min-h-[36px] px-2.5 py-1 text-[11px] font-mono-tac rounded border bg-zinc-950/70 border-white/25 text-zinc-100">
            <Thermometer className="w-3.5 h-3.5 text-sky-400" />
            <span>THERMAL</span>
          </div>
        );
      case 'weaponSwitch':
        return (
          <div className="bg-zinc-950/75 border border-white/20 rounded px-2.5 py-1.5 flex flex-col items-end gap-1">
            <div className="flex items-center gap-1 text-[10px]">
              <span className="px-1.5 py-0.5 rounded bg-amber-500 text-zinc-950 font-semibold">VX-4</span>
              <span className="px-1.5 py-0.5 rounded text-zinc-300">P9</span>
            </div>
            <div className="text-[11px] font-mono-tac text-zinc-200 tabular-nums">30 / 120</div>
          </div>
        );
      case 'backpack':
        return (
          <div className="w-12 h-11 rounded-xl bg-zinc-950/75 border border-amber-400/55 text-zinc-100 flex flex-col items-center justify-center shadow-md">
            <Backpack className="w-4 h-4 text-amber-400" />
            <span className="text-[7px] font-semibold mt-0.5">BAG</span>
          </div>
        );
      case 'interact':
        return (
          <div className="min-h-[42px] px-4 py-2 bg-zinc-950/85 border border-amber-400/60 text-amber-200 text-xs font-medium rounded whitespace-nowrap flex items-center">
            Hold: Interact Objective
          </div>
        );
    }
  };

  return (
    <div
      className="pointer-events-auto absolute inset-0 z-50 bg-zinc-950/45 overflow-hidden select-none"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Subtle Blueprint Grid Guide in Edit Mode */}
      {!testMode && (
        <div
          className="absolute inset-0 pointer-events-none opacity-25"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.08) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
      )}

      {/* Top Inspector & Action Bar */}
      <div className="absolute top-2 left-2 right-2 z-30 flex flex-wrap items-center justify-between gap-2 bg-zinc-950/95 border border-white/15 rounded-lg px-3 py-2 shadow-xl">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-display font-bold text-amber-400">
            <Move className="w-3.5 h-3.5" />
            <span>{testMode ? testStatus : `Editing: ${selectedMeta.label}`}</span>
          </div>

          {!testMode && (
            <>
              {/* Size Presets & Slider */}
              <div className="flex items-center gap-1 bg-zinc-900 border border-white/10 rounded px-2 py-1">
                <span className="text-[10px] text-zinc-400 mr-1">Size</span>
                {[
                  { label: 'S', val: 0.82 },
                  { label: 'M', val: 1.0 },
                  { label: 'L', val: 1.24 },
                ].map((p) => (
                  <button
                    key={p.label}
                    onClick={() => updateSelected({ scale: p.val })}
                    className={`px-1.5 py-0.5 text-[10px] font-semibold rounded ${
                      Math.abs(selectedLayout.scale - p.val) < 0.05
                        ? 'bg-amber-500 text-zinc-950'
                        : 'text-zinc-300 hover:bg-zinc-800'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
                <input
                  type="range"
                  min={0.65}
                  max={1.45}
                  step={0.05}
                  value={selectedLayout.scale}
                  onChange={(e) => updateSelected({ scale: Number(e.target.value) })}
                  className="w-16 sm:w-20 accent-amber-500 ml-1"
                />
                <span className="text-[10px] font-mono-tac text-zinc-300 w-8 text-right">
                  {Math.round(selectedLayout.scale * 100)}%
                </span>
              </div>

              {/* Opacity Slider */}
              <div className="flex items-center gap-1.5 bg-zinc-900 border border-white/10 rounded px-2 py-1">
                <span className="text-[10px] text-zinc-400">Opacity</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(selectedLayout.opacity * 100)}
                  onChange={(e) => updateSelected({ opacity: Number(e.target.value) / 100 })}
                  className="w-16 sm:w-20 accent-amber-500"
                />
                <span className="text-[10px] font-mono-tac text-zinc-300 w-8 text-right">
                  {Math.round(selectedLayout.opacity * 100)}%
                </span>
              </div>
            </>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => {
              setTestMode((v) => !v);
              setTestStatus(testMode ? 'Drag any control to reposition' : 'Test mode active — tap or drag controls');
            }}
            className={`flex items-center gap-1 min-h-[34px] px-2.5 py-1 text-[11px] font-semibold rounded border ${
              testMode
                ? 'bg-sky-500 text-zinc-950 border-sky-300'
                : 'bg-zinc-900 text-zinc-200 border-white/15 hover:bg-zinc-800'
            }`}
          >
            <Play className="w-3 h-3" />
            <span>{testMode ? 'Edit Layout' : 'Test Mode'}</span>
          </button>

          {!testMode && (
            <>
              <button
                onClick={() => setDraft((prev) => resetHudControl(prev, selectedId))}
                className="min-h-[34px] px-2.5 py-1 text-[11px] font-medium rounded border border-white/15 bg-zinc-900 hover:bg-zinc-800 text-zinc-200"
                title="Reset Selected Button"
              >
                Reset Item
              </button>
              <button
                onClick={() => setDraft(resetAllHudControls())}
                className="flex items-center gap-1 min-h-[34px] px-2.5 py-1 text-[11px] font-medium rounded border border-white/15 bg-zinc-900 hover:bg-zinc-800 text-zinc-200"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset All</span>
              </button>
            </>
          )}

          <button
            onClick={onCancel}
            className="flex items-center gap-1 min-h-[34px] px-2.5 py-1 text-[11px] font-medium rounded border border-white/15 bg-zinc-900 hover:bg-zinc-800 text-zinc-300"
          >
            <X className="w-3.5 h-3.5" />
            <span>Cancel</span>
          </button>

          <button
            onClick={() => onSave(draft)}
            className="flex items-center gap-1 min-h-[34px] px-3 py-1 text-[11px] font-bold rounded bg-emerald-500 hover:bg-emerald-400 text-zinc-950"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Save Layout</span>
          </button>
        </div>
      </div>

      {/* Draggable / Testable Live HUD Controls */}
      {HUD_CONTROL_IDS.map((id) => {
        const cfg = draft[id];
        const isSelected = !testMode && selectedId === id;
        const effectiveOpacity = Math.max(testMode ? 0.15 : 0.28, cfg.opacity);
        return (
          <div
            key={id}
            onPointerDown={(e) => handleControlPointerDown(id, e)}
            onPointerMove={(e) => handleControlPointerMove(id, e)}
            onPointerUp={(e) => handleControlPointerUp(id, e)}
            onPointerCancel={(e) => handleControlPointerUp(id, e)}
            className={`absolute touch-none select-none cursor-grab active:cursor-grabbing ${
              isSelected ? 'ring-2 ring-amber-400 ring-offset-2 ring-offset-zinc-950 rounded-xl' : ''
            }`}
            style={{
              left: `${cfg.xPct}%`,
              top: `${cfg.yPct}%`,
              transform: `translate(-50%, -50%) scale(${cfg.scale})`,
              opacity: effectiveOpacity,
              zIndex: isSelected ? 20 : 10,
            }}
          >
            {renderControlVisual(id)}
          </div>
        );
      })}
    </div>
  );
};
