export function getUiPanelScale(stageWidth: number, stageHeight: number): number {
  const safeW = Math.max(320, Number.isFinite(stageWidth) ? stageWidth : 960);
  const safeH = Math.max(240, Number.isFinite(stageHeight) ? stageHeight : 540);
  const wRatio = safeW / 960;
  const hRatio = safeH / 520;
  const raw = Math.min(wRatio, hRatio);
  const clamped = Math.min(1, Math.max(0.75, raw));
  return Math.round(clamped * 1000) / 1000;
}
