import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Backpack,
  Bomb,
  Cloud,
  Crosshair,
  GripVertical,
  HeartPulse,
  Layers,
  Package,
  Radio,
  ScanSearch,
  Shield,
  Target,
  Thermometer,
  Trash2,
  VolumeX,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  ATTACHMENTS,
  AttachmentId,
  computeEffectiveWeaponStats,
  getCompatibleAttachments,
} from '../game/attachments';
import { GRENADE_TYPES, GRENADES } from '../game/grenades';
import {
  GrenadeType,
  HudSnapshot,
  MAX_THROWABLES,
  MEDKIT_HEAL_AMOUNT,
  WeaponId,
  WEAPONS,
} from '../game/types';

interface BackpackModalProps {
  hud: HudSnapshot;
  onEquipSlot: (slotIndex: number) => void;
  onSwapSlots: (slotA: number, slotB: number) => void;
  onDropSlot: (slotIndex: number) => void;
  onAttachWeapon: (weaponId: WeaponId, attachmentId: AttachmentId) => void;
  onDetachWeapon: (weaponId: WeaponId, attachmentId: AttachmentId) => void;
  onSelectGrenade: (type: GrenadeType) => void;
  onUseMedkit: () => void;
  onToggleThermal: () => void;
  onClose: () => void;
}

function getAttachmentIcon(id: AttachmentId) {
  switch (id) {
    case 'red_dot':
      return <Target className="w-3.5 h-3.5 text-red-400" />;
    case 'scope_2x':
    case 'scope_4x':
      return <ScanSearch className="w-3.5 h-3.5 text-sky-400" />;
    case 'ext_mag':
      return <Layers className="w-3.5 h-3.5 text-amber-400" />;
    case 'foregrip':
      return <GripVertical className="w-3.5 h-3.5 text-emerald-400" />;
    case 'suppressor':
      return <VolumeX className="w-3.5 h-3.5 text-purple-300" />;
  }
}

const AMMO_GROUPS: { weaponId: WeaponId; groupName: string; colorClass: string }[] = [
  { weaponId: 'pistol', groupName: 'Pistol', colorClass: 'text-blue-300 border-blue-400/35 bg-blue-500/10' },
  { weaponId: 'smg', groupName: 'SMG', colorClass: 'text-amber-300 border-amber-400/35 bg-amber-500/10' },
  { weaponId: 'carbine', groupName: 'Assault Rifle', colorClass: 'text-emerald-300 border-emerald-400/35 bg-emerald-500/10' },
  { weaponId: 'shotgun', groupName: 'Shotgun', colorClass: 'text-red-300 border-red-400/35 bg-red-500/10' },
  { weaponId: 'dmr', groupName: 'Sniper Rifle', colorClass: 'text-purple-300 border-purple-400/35 bg-purple-500/10' },
];

export const BackpackModal = React.memo<BackpackModalProps>(({
  hud,
  onEquipSlot,
  onSwapSlots,
  onDropSlot,
  onAttachWeapon,
  onDetachWeapon,
  onSelectGrenade,
  onUseMedkit,
  onToggleThermal,
  onClose,
}) => {
  const [selectedAttachWeapon, setSelectedAttachWeapon] = useState<WeaponId>(hud.activeWeapon);

  const carriedWeapons = hud.weaponSlots.filter((w): w is WeaponId => w !== null);
  useEffect(() => {
    if (!carriedWeapons.includes(selectedAttachWeapon)) {
      setSelectedAttachWeapon(hud.activeWeapon);
    }
  }, [carriedWeapons, hud.activeWeapon, selectedAttachWeapon]);

  const carriedCount = carriedWeapons.length;
  const canSwapOneTwo = Boolean(hud.weaponSlots[0] || hud.weaponSlots[1]);
  const canUseMedkit = hud.medkits > 0 && hud.health < hud.maxHealth;
  const completedObjs = hud.objectives.filter((o) => o.completed).length;

  const visibleSlots = hud.weaponSlots[2] ? [0, 1, 2] : [0, 1];
  const equippedForSelected = hud.weaponAttachments[selectedAttachWeapon] || [];
  const compatibleForSelected = getCompatibleAttachments(selectedAttachWeapon);
  const effectiveSelectedStats = computeEffectiveWeaponStats(
    selectedAttachWeapon,
    equippedForSelected
  );

  return (
    <div
      className="pointer-events-auto absolute inset-0 z-30 bg-zinc-950/42 flex items-center justify-center p-2 pt-11"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onClose}
    >
      <div
        className="bg-zinc-950/95 border border-white/18 rounded-lg max-w-[496px] w-full flex flex-col shadow-2xl overflow-hidden"
        style={{
          transform: 'scale(var(--ui-panel-scale, 1))',
          transformOrigin: 'center center',
          maxHeight: 'min(410px, calc(80% / var(--ui-panel-scale, 1)))',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Compact Header */}
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-white/10 bg-zinc-900/80 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <Backpack className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <h2 className="font-display text-xs sm:text-sm font-bold text-zinc-100 tracking-wide truncate">
              BACKPACK
            </h2>
            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-[8.5px] font-mono-tac text-amber-300">
              PAUSED
            </span>
          </div>
          <button
            onClick={onClose}
            className="flex items-center gap-1 min-h-[28px] px-2 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 border border-white/15 text-[11px] font-medium text-zinc-200"
            aria-label="Close Backpack"
          >
            <X className="w-3.5 h-3.5" />
            <span>Close</span>
          </button>
        </div>

        {/* Compact Scrollable 2-Column Inventory Content */}
        <div className="overflow-y-auto p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
          {/* LEFT COLUMN: WEAPON SLOTS + ATTACHMENTS + ARMOR/MEDKIT */}
          <div className="flex flex-col gap-2">
            {/* Weapons Section */}
            <section className="bg-zinc-900/55 border border-white/10 rounded-md p-2">
              <div className="flex items-center justify-between gap-1.5 mb-1.5">
                <span className="text-[9.5px] font-mono-tac tracking-wider text-amber-400 font-semibold">
                  WEAPONS
                </span>
                <button
                  onClick={() => onSwapSlots(0, 1)}
                  disabled={!canSwapOneTwo}
                  className={`flex items-center gap-1 min-h-[24px] px-1.5 py-0.5 rounded border text-[9px] font-mono-tac transition-colors ${
                    canSwapOneTwo
                      ? 'bg-zinc-800 hover:bg-zinc-700 border-amber-400/45 text-amber-200'
                      : 'bg-zinc-900 border-white/10 text-zinc-500 cursor-not-allowed'
                  }`}
                >
                  <ArrowLeftRight className="w-2.5 h-2.5" />
                  <span>Swap 1↔2</span>
                </button>
              </div>

              <div className="flex flex-col gap-1.5">
                {visibleSlots.map((slotIdx) => {
                  const weaponId = hud.weaponSlots[slotIdx];
                  const isEquipped = weaponId !== null && hud.activeSlotIndex === slotIdx;
                  if (!weaponId) {
                    return (
                      <div
                        key={`slot_${slotIdx}`}
                        className="flex items-center justify-between px-2 py-1.5 rounded border border-dashed border-white/15 bg-zinc-950/45"
                      >
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded bg-zinc-900 border border-white/10 flex items-center justify-center text-zinc-500">
                            <Crosshair className="w-3.5 h-3.5" />
                          </div>
                          <div>
                            <div className="text-[8.5px] font-mono-tac text-zinc-400">
                              SLOT {slotIdx + 1}
                            </div>
                            <div className="text-[11px] text-zinc-500 leading-tight">Empty</div>
                          </div>
                        </div>
                        <span className="text-[8.5px] font-mono-tac px-1 py-0.5 rounded bg-zinc-900 text-zinc-500 border border-white/10">
                          EMPTY
                        </span>
                      </div>
                    );
                  }

                  const spec = WEAPONS[weaponId];
                  const ammoRt = hud.ammo[weaponId];

                  return (
                    <div
                      key={`slot_${slotIdx}_${weaponId}`}
                      onClick={() => onEquipSlot(slotIdx)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onEquipSlot(slotIdx);
                        }
                      }}
                      className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded border transition-colors cursor-pointer ${
                        isEquipped
                          ? 'bg-amber-500/12 border-amber-400/65'
                          : 'bg-zinc-950/65 hover:bg-zinc-900 border-white/12'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className={`w-6 h-6 rounded border flex items-center justify-center shrink-0 ${
                            isEquipped
                              ? 'bg-amber-500/20 border-amber-400/60 text-amber-300'
                              : 'bg-zinc-900 border-white/15 text-zinc-300'
                          }`}
                        >
                          <Crosshair className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1">
                            <span className="text-[8.5px] font-mono-tac text-zinc-400">
                              S{slotIdx + 1}
                            </span>
                            <span
                              className={`text-[8px] font-mono-tac px-1 rounded border ${
                                isEquipped
                                  ? 'bg-amber-500/25 border-amber-400/60 text-amber-200 font-semibold'
                                  : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                              }`}
                            >
                              {isEquipped ? 'EQUIPPED' : 'READY'}
                            </span>
                          </div>
                          <div className="text-[11px] font-semibold text-zinc-100 truncate leading-tight">
                            {spec.shortLabel}
                          </div>
                          <div className="text-[9px] font-mono-tac text-zinc-400 tabular-nums">
                            {ammoRt.mag}/{ammoRt.reserve}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {!isEquipped && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onEquipSlot(slotIdx);
                            }}
                            className="min-h-[24px] px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 text-[9.5px] font-bold"
                          >
                            Equip
                          </button>
                        )}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onDropSlot(slotIdx);
                          }}
                          disabled={carriedCount <= 1}
                          className={`min-h-[24px] px-1.5 py-0.5 rounded border text-[9.5px] font-medium flex items-center gap-0.5 ${
                            carriedCount <= 1
                              ? 'bg-zinc-900/50 border-white/10 text-zinc-600 cursor-not-allowed'
                              : 'bg-zinc-900 hover:bg-red-950/60 border-white/15 hover:border-red-400/50 text-zinc-300 hover:text-red-200'
                          }`}
                          title={
                            carriedCount <= 1
                              ? 'Must carry at least 1 weapon'
                              : `Drop ${spec.shortLabel}`
                          }
                        >
                          <Trash2 className="w-2.5 h-2.5" />
                          <span>Drop</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* WEAPON ATTACHMENTS SECTION */}
            <section className="bg-zinc-900/55 border border-white/10 rounded-md p-2">
              <div className="flex items-center justify-between gap-1.5 mb-1.5">
                <span className="text-[9.5px] font-mono-tac tracking-wider text-sky-400 font-semibold flex items-center gap-1">
                  <Wrench className="w-2.5 h-2.5" />
                  <span>ATTACHMENTS</span>
                </span>
                <span className="text-[8.5px] font-mono-tac text-zinc-400">
                  MAG {effectiveSelectedStats.magSize} · {equippedForSelected.length} ON
                </span>
              </div>

              <div className="flex flex-wrap gap-1 mb-1.5">
                {carriedWeapons.map((wId) => {
                  const isSel = wId === selectedAttachWeapon;
                  return (
                    <button
                      key={`att_sel_${wId}`}
                      onClick={() => setSelectedAttachWeapon(wId)}
                      className={`px-1.5 py-0.5 rounded text-[9px] font-mono-tac border transition-colors ${
                        isSel
                          ? 'bg-sky-500/20 border-sky-400/65 text-sky-200 font-semibold'
                          : 'bg-zinc-950/65 border-white/12 text-zinc-300 hover:bg-zinc-800'
                      }`}
                    >
                      {WEAPONS[wId].shortLabel} ({(hud.weaponAttachments[wId] || []).length})
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col gap-1">
                {compatibleForSelected.map((att) => {
                  const isMounted = equippedForSelected.includes(att.id);
                  return (
                    <div
                      key={`${selectedAttachWeapon}_${att.id}`}
                      className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded border transition-colors ${
                        isMounted
                          ? 'bg-sky-500/12 border-sky-400/55'
                          : 'bg-zinc-950/60 border-white/10'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <div className="w-6 h-6 rounded bg-zinc-900 border border-white/15 flex items-center justify-center shrink-0">
                          {getAttachmentIcon(att.id)}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[10.5px] font-medium text-zinc-100 truncate leading-tight">
                            {att.name}
                          </div>
                          <div className="text-[8.5px] font-mono-tac text-zinc-400 truncate">
                            {att.statSummary}
                          </div>
                        </div>
                      </div>

                      <button
                        onClick={() =>
                          isMounted
                            ? onDetachWeapon(selectedAttachWeapon, att.id)
                            : onAttachWeapon(selectedAttachWeapon, att.id)
                        }
                        className={`min-h-[24px] px-2 py-0.5 rounded text-[9.5px] font-semibold border transition-colors shrink-0 ${
                          isMounted
                            ? 'bg-zinc-900 hover:bg-red-950/60 border-white/15 hover:border-red-400/50 text-zinc-200 hover:text-red-200'
                            : 'bg-sky-500 hover:bg-sky-400 border-sky-300 text-zinc-950 font-bold'
                        }`}
                      >
                        {isMounted ? 'Off' : 'Mount'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Armor & Medkit Row */}
            <div className="grid grid-cols-2 gap-1.5">
              <section className="bg-zinc-900/55 border border-white/10 rounded-md p-2 flex flex-col justify-between gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-mono-tac text-sky-400 font-semibold">ARMOR</span>
                  <span className="text-[8.5px] font-mono-tac text-sky-300 tabular-nums">
                    {hud.armor}/{hud.maxArmor}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="w-6 h-6 rounded bg-sky-500/15 border border-sky-400/40 flex items-center justify-center text-sky-300 shrink-0">
                    <Shield className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-[10px] font-semibold text-zinc-100 truncate">Vest</div>
                </div>
                <div className="w-full h-1 bg-zinc-800 rounded overflow-hidden">
                  <div
                    className="h-full bg-sky-400"
                    style={{ width: `${Math.max(0, Math.min(100, (hud.armor / hud.maxArmor) * 100))}%` }}
                  />
                </div>
              </section>

              <section className="bg-zinc-900/55 border border-white/10 rounded-md p-2 flex flex-col justify-between gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-mono-tac text-emerald-400 font-semibold">MEDKIT</span>
                  <span className="text-[8.5px] font-mono-tac text-emerald-300 tabular-nums">
                    ×{hud.medkits}/{hud.maxMedkits}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="w-6 h-6 rounded bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shrink-0">
                    <HeartPulse className="w-3.5 h-3.5" />
                  </div>
                  <div className="text-[10px] font-mono-tac text-zinc-300 truncate">
                    +{MEDKIT_HEAL_AMOUNT} HP
                  </div>
                </div>
                <button
                  onClick={onUseMedkit}
                  disabled={!canUseMedkit}
                  className={`w-full min-h-[24px] px-1.5 py-0.5 rounded text-[9.5px] font-bold transition-colors ${
                    canUseMedkit
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950'
                      : 'bg-zinc-900 border border-white/10 text-zinc-500 cursor-not-allowed'
                  }`}
                >
                  {hud.health >= hud.maxHealth
                    ? 'Full HP'
                    : hud.medkits <= 0
                      ? 'None'
                      : 'Use Medkit'}
                </button>
              </section>
            </div>
          </div>

          {/* RIGHT COLUMN: AMMO + THROWABLES + OPTICS */}
          <div className="flex flex-col gap-2">
            <section className="bg-zinc-900/55 border border-white/10 rounded-md p-2">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[9.5px] font-mono-tac tracking-wider text-amber-400 font-semibold">
                  AMMO
                </span>
                <span className="text-[8.5px] font-mono-tac text-zinc-400">RES (+MAG)</span>
              </div>
              <div className="flex flex-col gap-1">
                {AMMO_GROUPS.map((grp) => {
                  const spec = WEAPONS[grp.weaponId];
                  const rt = hud.ammo[grp.weaponId];
                  const isActiveAmmo = hud.activeWeapon === grp.weaponId;
                  const isCarried = hud.weaponSlots.includes(grp.weaponId);
                  const total = rt.reserve + (isCarried ? rt.mag : 0);
                  return (
                    <div
                      key={grp.weaponId}
                      className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded border ${
                        isActiveAmmo
                          ? 'bg-amber-500/10 border-amber-400/50'
                          : 'bg-zinc-950/60 border-white/10'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <div
                          className={`w-6 h-6 rounded border flex items-center justify-center shrink-0 ${grp.colorClass}`}
                        >
                          <Package className="w-3 h-3" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[10.5px] font-medium text-zinc-100 truncate leading-tight">
                            {grp.groupName}
                          </div>
                          <div className="text-[8.5px] font-mono-tac text-zinc-400 truncate">
                            {spec.caliber}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="text-right font-mono-tac text-[10.5px] font-bold text-zinc-100 tabular-nums">
                          {rt.reserve}
                          {isCarried && (
                            <span className="text-[9px] font-normal text-amber-300">
                              {' '}
                              (+{rt.mag})
                            </span>
                          )}
                        </div>
                        <span
                          className={`text-[8px] font-mono-tac px-1 py-0.5 rounded border w-[46px] text-center ${
                            isActiveAmmo
                              ? 'bg-amber-500/20 border-amber-400/55 text-amber-200 font-semibold'
                              : total > 0
                                ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                                : 'bg-zinc-900 border-white/10 text-zinc-500'
                          }`}
                        >
                          {isActiveAmmo ? 'ACTIVE' : total > 0 ? 'READY' : 'EMPTY'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* THROWABLES SECTION */}
            <section className="bg-zinc-900/55 border border-white/10 rounded-md p-2">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[9.5px] font-mono-tac tracking-wider text-amber-400 font-semibold">
                  THROWABLES
                </span>
                <span className="text-[8.5px] font-mono-tac text-zinc-400">
                  {GRENADES[hud.activeGrenade].shortLabel}
                </span>
              </div>
              <div className="flex flex-col gap-1">
                {GRENADE_TYPES.map((gType) => {
                  const spec = GRENADES[gType];
                  const qty = hud.throwables[gType] ?? 0;
                  const cap = MAX_THROWABLES[gType];
                  const isActive = hud.activeGrenade === gType;
                  return (
                    <div
                      key={gType}
                      onClick={() => onSelectGrenade(gType)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectGrenade(gType);
                        }
                      }}
                      className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded border cursor-pointer transition-colors ${
                        isActive
                          ? 'bg-amber-500/12 border-amber-400/55'
                          : 'bg-zinc-950/60 hover:bg-zinc-900 border-white/10'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <div
                          className={`w-6 h-6 rounded border flex items-center justify-center shrink-0 ${
                            gType === 'frag'
                              ? 'text-red-300 border-red-400/35 bg-red-500/10'
                              : gType === 'smoke'
                                ? 'text-emerald-300 border-emerald-400/35 bg-emerald-500/10'
                                : 'text-sky-300 border-sky-400/35 bg-sky-500/10'
                          }`}
                        >
                          {gType === 'smoke' ? (
                            <Cloud className="w-3 h-3" />
                          ) : gType === 'flash' ? (
                            <Zap className="w-3 h-3" />
                          ) : (
                            <Bomb className="w-3 h-3" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[10.5px] font-medium text-zinc-100 truncate leading-tight">
                            {spec.shortLabel}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-[10.5px] font-mono-tac font-bold text-zinc-100 tabular-nums">
                          {qty}/{cap}
                        </span>
                        <span
                          className={`text-[8px] font-mono-tac px-1 py-0.5 rounded border w-[46px] text-center ${
                            isActive
                              ? 'bg-amber-500/20 border-amber-400/55 text-amber-200 font-semibold'
                              : qty > 0
                                ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                                : 'bg-zinc-900 border-white/10 text-zinc-500'
                          }`}
                        >
                          {isActive ? 'ACTIVE' : qty > 0 ? 'READY' : 'EMPTY'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* OTHER GEAR */}
            <section className="bg-zinc-900/55 border border-white/10 rounded-md p-2">
              <div className="text-[9.5px] font-mono-tac tracking-wider text-zinc-300 font-semibold mb-1.5">
                GEAR
              </div>
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-1.5 px-2 py-1 rounded border bg-zinc-950/60 border-white/10">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <div className="w-6 h-6 rounded border bg-sky-500/15 border-sky-400/40 text-sky-300 flex items-center justify-center shrink-0">
                      <Thermometer className="w-3 h-3" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10.5px] font-medium text-zinc-100 truncate leading-tight">
                        Thermal Optic
                      </div>
                      <div className="text-[8.5px] font-mono-tac text-zinc-400">
                        Bat {hud.thermalBattery}%
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={onToggleThermal}
                    disabled={!hud.thermalActive && hud.thermalBattery < 6}
                    className={`min-h-[24px] px-2 py-0.5 rounded border text-[9px] font-mono-tac disabled:opacity-45 ${
                      hud.thermalActive
                        ? 'bg-sky-500/25 border-sky-400/60 text-sky-200 font-semibold'
                        : 'bg-zinc-800 hover:bg-zinc-700 border-white/15 text-zinc-200'
                    }`}
                  >
                    {hud.thermalActive ? 'ON' : 'OFF'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-1.5 px-2 py-1 rounded border bg-zinc-950/60 border-white/10">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <div className="w-6 h-6 rounded border bg-amber-500/15 border-amber-400/35 text-amber-300 flex items-center justify-center shrink-0">
                      <Radio className="w-3 h-3" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10.5px] font-medium text-zinc-100 truncate leading-tight">
                        Intel Comms
                      </div>
                      <div className="text-[8.5px] font-mono-tac text-zinc-400">
                        Obj {completedObjs}/{hud.objectives.length}
                      </div>
                    </div>
                  </div>
                  <span className="text-[8px] font-mono-tac px-1 py-0.5 rounded border bg-amber-500/20 border-amber-400/45 text-amber-200 shrink-0">
                    ACTIVE
                  </span>
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
});
