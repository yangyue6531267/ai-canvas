const DEFAULT_FRAME_TIMES = [0, 2, 4];
const FRAME_TIME_LIMIT = 8;

export interface ParsedFrameTimes {
  times: number[];
  normalizedInput: string;
}

export function formatFrameSecondLabel(seconds: number): string {
  const safeSeconds = Math.max(0, seconds);
  const minutes = Math.floor(safeSeconds / 60);
  const wholeSeconds = Math.floor(safeSeconds % 60);
  const milliseconds = Math.round((safeSeconds - Math.floor(safeSeconds)) * 1000);
  return `${String(minutes).padStart(2, '0')}:${String(wholeSeconds).padStart(2, '0')}.${String(milliseconds).padStart(3, '0')}`;
}

export function formatFrameTimesInput(times: number[]): string {
  return times.map((time) => trimTrailingZeros(time)).join(', ');
}

export function parseFrameTimesInput(input?: string | null): ParsedFrameTimes {
  const raw = (input || '').trim();
  const segments = (raw || formatFrameTimesInput(DEFAULT_FRAME_TIMES))
    .split(/[\s,，、;；\n]+/)
    .map((item) => item.trim())
    .filter(Boolean);

  const times = Array.from(new Set(segments.map((item) => Number(item)).filter((item) => Number.isFinite(item) && item >= 0)))
    .sort((a, b) => a - b)
    .slice(0, FRAME_TIME_LIMIT)
    .map((item) => roundToMilliseconds(item));

  if (times.length === 0) {
    return {
      times: DEFAULT_FRAME_TIMES,
      normalizedInput: formatFrameTimesInput(DEFAULT_FRAME_TIMES),
    };
  }

  return {
    times,
    normalizedInput: formatFrameTimesInput(times),
  };
}

export function clampFrameTimes(times: number[], duration: number): number[] {
  if (!Number.isFinite(duration) || duration <= 0) {
    return times.map((time) => roundToMilliseconds(Math.max(0, time)));
  }

  const maxTime = Math.max(duration - 0.05, 0);
  return Array.from(new Set(times.map((time) => roundToMilliseconds(Math.min(Math.max(time, 0), maxTime)))))
    .sort((a, b) => a - b);
}

function roundToMilliseconds(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function trimTrailingZeros(value: number): string {
  return value.toFixed(3).replace(/\.?0+$/, '');
}
