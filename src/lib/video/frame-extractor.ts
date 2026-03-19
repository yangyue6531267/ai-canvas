import { clampFrameTimes, formatFrameSecondLabel } from './frame-times';

const MAX_FRAME_WIDTH = 1024;

export interface ExtractedVideoFrame {
  blob: Blob;
  filename: string;
  seconds: number;
}

export interface ExtractVideoFramesResult {
  duration: number;
  frames: ExtractedVideoFrame[];
}

export async function extractVideoFrames(videoUrl: string, requestedTimes: number[]): Promise<ExtractVideoFramesResult> {
  const video = document.createElement('video');
  video.preload = 'auto';
  video.muted = true;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';
  video.src = videoUrl;

  try {
    await waitForVideoMetadata(video);

    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const frameTimes = clampFrameTimes(requestedTimes, duration);
    if (frameTimes.length === 0) {
      throw new Error('没有可用的抽帧时间');
    }

    const { canvas, context } = createCanvas(video.videoWidth, video.videoHeight);
    const frames: ExtractedVideoFrame[] = [];

    for (const seconds of frameTimes) {
      await seekVideo(video, seconds);
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await canvasToBlob(canvas);
      frames.push({
        blob,
        filename: `frame-${formatFrameSecondLabel(seconds).replace(/[:.]/g, '-')}.jpg`,
        seconds,
      });
    }

    return { duration, frames };
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
}

function waitForVideoMetadata(video: HTMLVideoElement): Promise<void> {
  if (video.readyState >= 1) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const handleLoaded = () => {
      cleanup();
      resolve();
    };
    const handleError = () => {
      cleanup();
      reject(new Error('视频元数据读取失败'));
    };
    const cleanup = () => {
      video.removeEventListener('loadedmetadata', handleLoaded);
      video.removeEventListener('error', handleError);
    };

    video.addEventListener('loadedmetadata', handleLoaded, { once: true });
    video.addEventListener('error', handleError, { once: true });
  });
}

function seekVideo(video: HTMLVideoElement, seconds: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const handleSeeked = () => {
      cleanup();
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    };
    const handleError = () => {
      cleanup();
      reject(new Error(`跳转到 ${seconds} 秒失败`));
    };
    const cleanup = () => {
      video.removeEventListener('seeked', handleSeeked);
      video.removeEventListener('error', handleError);
    };

    video.addEventListener('seeked', handleSeeked, { once: true });
    video.addEventListener('error', handleError, { once: true });
    video.currentTime = seconds;
  });
}

function createCanvas(width: number, height: number): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } {
  const scale = width > MAX_FRAME_WIDTH ? MAX_FRAME_WIDTH / width : 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('浏览器画布初始化失败');
  }
  return { canvas, context };
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('抽帧图片生成失败'));
        return;
      }
      resolve(blob);
    }, 'image/jpeg', 0.92);
  });
}
