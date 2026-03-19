export function readTextReferenceImageNodeIds(meta: Record<string, unknown>): string[] {
  if (!Array.isArray(meta.referenceImageNodeIds)) {
    return [];
  }

  return meta.referenceImageNodeIds.filter((item): item is string => typeof item === 'string');
}

export function readTextPrimaryImageNodeId(meta: Record<string, unknown>): string {
  return typeof meta.primaryImageNodeId === 'string' ? meta.primaryImageNodeId : '';
}

export function readCharacterAnchorPrompt(meta: Record<string, unknown>): string {
  return typeof meta.characterAnchorPrompt === 'string' ? meta.characterAnchorPrompt : '';
}

export function readStyleAnchorPrompt(meta: Record<string, unknown>): string {
  return typeof meta.storyboardStyleAnchorPrompt === 'string' ? meta.storyboardStyleAnchorPrompt : '';
}

export function readStoryboardNegativePrompt(meta: Record<string, unknown>): string {
  return typeof meta.storyboardNegativePrompt === 'string' ? meta.storyboardNegativePrompt : '';
}

export function hasCharacterAnchorPrompt(meta: Record<string, unknown>): boolean {
  return readCharacterAnchorPrompt(meta).trim().length > 0;
}

export function buildTextReferenceImageNodeIds(meta: Record<string, unknown>): string[] {
  const primaryImageNodeId = readTextPrimaryImageNodeId(meta);
  const referenceImageNodeIds = readTextReferenceImageNodeIds(meta);
  const orderedNodeIds = primaryImageNodeId
    ? [primaryImageNodeId, ...referenceImageNodeIds]
    : [...referenceImageNodeIds];

  return orderedNodeIds.filter((item, index) => item && orderedNodeIds.indexOf(item) === index);
}

export function buildTextNodeGenerationPrompt(content: string, meta: Record<string, unknown>): string {
  const styleAnchorPrompt = readStyleAnchorPrompt(meta).trim();
  const characterAnchorPrompt = readCharacterAnchorPrompt(meta).trim();
  const negativePrompt = readStoryboardNegativePrompt(meta).trim();
  const sections = [
    styleAnchorPrompt ? `【章节统一风格】\n${styleAnchorPrompt}` : '',
    characterAnchorPrompt ? `【人物定性】\n${characterAnchorPrompt}` : '',
    content.trim(),
    negativePrompt ? `【负面约束】\n${negativePrompt}` : '',
  ].filter(Boolean);

  return sections.join('\n\n');
}
