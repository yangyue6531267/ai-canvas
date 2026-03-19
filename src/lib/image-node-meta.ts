export function readImageDerivativePrompt(meta: Record<string, unknown>): string {
  return typeof meta.imageToVideoPrompt === 'string' ? meta.imageToVideoPrompt : '';
}

export function resolveImageDerivativePrompt(content: string, meta: Record<string, unknown>): string {
  const imageDerivativePrompt = readImageDerivativePrompt(meta).trim();
  return imageDerivativePrompt || content || '';
}
