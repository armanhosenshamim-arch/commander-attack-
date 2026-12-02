import { useCallback, useEffect, useState } from 'react';

export interface OrientationState {
  isForcedRotated: boolean;
  stageWidth: number;
  stageHeight: number;
  isFullscreen: boolean;
}

function getViewportSize(): { w: number; h: number } {
  if (typeof window === 'undefined') return { w: 1280, h: 720 };
  const vv = window.visualViewport;
  const w = Math.round(vv?.width || window.innerWidth);
  const h = Math.round(vv?.height || window.innerHeight);
  return { w: Math.max(320, w), h: Math.max(240, h) };
}

function computeOrientationState(): OrientationState {
  const { w, h } = getViewportSize();
  const isForcedRotated = h > w;
  const isFullscreen =
    typeof document !== 'undefined' &&
    Boolean(
      document.fullscreenElement ||
        (document as unknown as { webkitFullscreenElement?: Element }).webkitFullscreenElement
    );

  return {
    isForcedRotated,
    stageWidth: isForcedRotated ? h : w,
    stageHeight: isForcedRotated ? w : h,
    isFullscreen,
  };
}

async function tryLockLandscape(): Promise<void> {
  try {
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>;
    };
    if (orientation && typeof orientation.lock === 'function') {
      await orientation.lock('landscape');
    }
  } catch {
    // Expected in iOS Safari, desktop browsers, or embedded iframes; CSS 90° fallback handles it seamlessly
  }
}

export function useLandscapeOrientation() {
  const [state, setState] = useState<OrientationState>(() => computeOrientationState());

  useEffect(() => {
    const sync = () => {
      setState(computeOrientationState());
    };

    // Attempt native landscape lock immediately on launch
    void tryLockLandscape();

    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
    window.visualViewport?.addEventListener('resize', sync);

    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('webkitfullscreenchange', sync);
      window.visualViewport?.removeEventListener('resize', sync);
    };
  }, []);

  const enterFullscreenLandscape = useCallback(async () => {
    try {
      const root = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void>;
      };
      if (!document.fullscreenElement) {
        if (typeof root.requestFullscreen === 'function') {
          await root.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
        } else if (typeof root.webkitRequestFullscreen === 'function') {
          await root.webkitRequestFullscreen().catch(() => {});
        }
      }
    } catch {
      // Ignore if fullscreen is blocked by host iframe policy
    }
    await tryLockLandscape();
    setState(computeOrientationState());
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen?.();
      } else {
        await enterFullscreenLandscape();
      }
    } catch {
      // Ignore
    }
    setState(computeOrientationState());
  }, [enterFullscreenLandscape]);

  return {
    ...state,
    enterFullscreenLandscape,
    toggleFullscreen,
  };
}

export function mapScreenDeltaToStage(
  dx: number,
  dy: number,
  isForcedRotated: boolean
): { x: number; y: number } {
  if (!isForcedRotated) return { x: dx, y: dy };
  // Stage is rotated 90° clockwise around center:
  // Screen +Y aligns with Stage +X; Screen -X aligns with Stage +Y
  return { x: dy, y: -dx };
}
