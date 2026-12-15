import { useEffect } from "react";
import { create } from "zustand";

export type CaptureKind = "photo" | "audio";

/** A photo/voice note produced by the camera or recorder screens and handed back to the caller. */
export type CaptureResult = {
  target: string;
  kind: CaptureKind;
  uri: string;
  name: string;
  mimeType: string;
};

type CaptureState = {
  result: CaptureResult | null;
  finish: (r: CaptureResult) => void;
  clearResult: () => void;
};

/**
 * Screens can't pass rich values back through router params, so the capture
 * screens park their result here and `router.back()`. The caller passes a
 * `target` route param and consumes only the result that matches it.
 */
export const useCaptureStore = create<CaptureState>()((set) => ({
  result: null,
  finish: (result) => set({ result }),
  clearResult: () => set({ result: null }),
}));

/** Subscribe to a capture result for `target`. Call `startCapture(target)` before opening the screen. */
export function useCaptureResult(target: string, onResult: (r: CaptureResult) => void) {
  const result = useCaptureStore((s) => s.result);
  useEffect(() => {
    if (!result || result.target !== target) return;
    useCaptureStore.getState().clearResult();
    onResult(result);
  }, [result, target, onResult]);
}

export function startCapture(target: string) {
  useCaptureStore.getState().clearResult();
  return target;
}
