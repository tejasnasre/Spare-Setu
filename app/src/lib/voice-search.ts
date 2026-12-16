import type { SupportedLocale } from "./i18n";

/** Whisper's expected sample rate (WHISPER_SAMPLE_RATE_HZ). */
export const WHISPER_RATE = 16_000;

/** Longest clip we hand to Whisper; a search phrase is a few seconds, not a monologue. */
export const MAX_CAPTURE_SEC = 20;

/** Whisper language for the app locale. All three are in WHISPER_LANGUAGES. */
export const whisperLanguage = (locale: SupportedLocale): "en" | "hi" | "mr" => locale;

/**
 * Interleaved PCM → mono Float32Array. The stream is opened with `channels: 1`, but
 * averaging keeps it correct if the hardware ever delivers more.
 */
export function toMono(buffer: ArrayBuffer, channels = 1): Float32Array {
  const all = new Float32Array(buffer);
  if (channels <= 1) return all;
  const frames = Math.floor(all.length / channels);
  const mono = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < channels; c++) sum += all[i * channels + c]!;
    mono[i] = sum / channels;
  }
  return mono;
}

/** Concatenate captured chunks into one waveform. */
export function concatChunks(chunks: Float32Array[]): Float32Array {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Float32Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

/**
 * Linear resampler to 16 kHz. The OS may ignore our requested stream rate
 * (`AudioStreamBuffer.sampleRate` is the actual one), and Whisper only accepts 16 kHz.
 */
export function resampleTo16k(input: Float32Array, fromRate: number): Float32Array {
  if (fromRate === WHISPER_RATE) return input;
  const ratio = fromRate / WHISPER_RATE;
  const outLength = Math.floor(input.length / ratio);
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const j = Math.floor(pos);
    const frac = pos - j;
    out[i] = (input[j] ?? 0) * (1 - frac) + (input[j + 1] ?? input[j] ?? 0) * frac;
  }
  return out;
}

/** Peak amplitude, used to reject a silent recording before paying for a transcription. */
export function peak(input: Float32Array): number {
  let max = 0;
  for (let i = 0; i < input.length; i++) max = Math.max(max, Math.abs(input[i]!));
  return max;
}

/**
 * Whisper annotates non-speech sound as bracketed text ("[MUSIC PLAYING]", "(applause)",
 * "♪"). Searching for those is never what the user meant, so drop them.
 */
export function cleanTranscript(raw: string): string {
  return raw
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/♪/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
