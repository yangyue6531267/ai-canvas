export interface StoryboardSegment {
  index: number;
  title: string;
  sourceText: string;
  characters: string[];
  scene: string;
  imagePrompt: string;
  videoPrompt: string;
}

export interface StoryboardStyleSettings {
  era: string;
  visualStyle: string;
  shotStyle: string;
  costumeStyle: string;
  negativePrompt: string;
}

export interface StoryboardCharacterProfile {
  id: string;
  name: string;
  identity: string;
  appearance: string;
  costume: string;
  props: string;
  negativePrompt: string;
}

function normalizeNameKey(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, '')
    .replace(/[·•・]/g, '')
    .toLowerCase();
}

function normalizeText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeCharacters(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean);
  }

  if (typeof value !== 'string') {
    return [];
  }

  return value
    .split(/[、,，/|]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function buildSegmentTitle(index: number, sourceText: string): string {
  const preview = sourceText.replace(/\s+/g, ' ').slice(0, 18);
  return preview ? `第 ${index} 段 · ${preview}` : `第 ${index} 段`;
}

function normalizeSegment(rawSegment: unknown, index: number): StoryboardSegment | null {
  if (!rawSegment || typeof rawSegment !== 'object') {
    return null;
  }

  const record = rawSegment as Record<string, unknown>;
  const sourceText = normalizeText(record.sourceText)
    || normalizeText(record.text)
    || normalizeText(record.content)
    || normalizeText(record.summary);

  if (!sourceText) {
    return null;
  }

  const title = normalizeText(record.title) || buildSegmentTitle(index, sourceText);
  const scene = normalizeText(record.scene)
    || normalizeText(record.location)
    || normalizeText(record.environment);
  const imagePrompt = normalizeText(record.imagePrompt)
    || normalizeText(record.image_prompt)
    || `根据以下剧情生成关键画面：${sourceText}`;
  const videoPrompt = normalizeText(record.videoPrompt)
    || normalizeText(record.video_prompt)
    || `基于该画面生成短视频，突出人物动作、镜头运动和情绪变化：${sourceText}`;

  return {
    index,
    title,
    sourceText,
    characters: normalizeCharacters(record.characters),
    scene,
    imagePrompt,
    videoPrompt,
  };
}

export function normalizeStoryboardSegments(rawValue: unknown): StoryboardSegment[] {
  if (!Array.isArray(rawValue)) {
    return [];
  }

  return rawValue
    .map((item, idx) => normalizeSegment(item, idx + 1))
    .filter((item): item is StoryboardSegment => Boolean(item));
}

function tryParseSegments(rawValue: unknown): StoryboardSegment[] {
  if (Array.isArray(rawValue)) {
    return normalizeStoryboardSegments(rawValue);
  }

  if (!rawValue || typeof rawValue !== 'object') {
    return [];
  }

  const record = rawValue as Record<string, unknown>;
  return normalizeStoryboardSegments(record.segments || record.items || record.data);
}

function collectJsonCandidates(text: string): string[] {
  const candidates: string[] = [];
  const stack: string[] = [];
  let startIndex = -1;
  let inString = false;
  let escaped = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];

    if (inString) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (char === '\\') {
        escaped = true;
        continue;
      }
      if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }

    if (char === '{' || char === '[') {
      if (stack.length === 0) {
        startIndex = index;
      }
      stack.push(char);
      continue;
    }

    if (char === '}' || char === ']') {
      const expected = char === '}' ? '{' : '[';
      if (stack[stack.length - 1] !== expected) {
        continue;
      }
      stack.pop();
      if (stack.length === 0 && startIndex >= 0) {
        candidates.push(text.slice(startIndex, index + 1));
        startIndex = -1;
      }
    }
  }

  return candidates;
}

export function parseStoryboardPlanText(rawText: string): StoryboardSegment[] {
  const trimmedText = rawText.trim();
  if (!trimmedText) {
    return [];
  }

  const directCandidates = [trimmedText];
  const fencedMatch = trimmedText.match(/```(?:json)?\s*([\s\S]+?)\s*```/i);
  if (fencedMatch?.[1]) {
    directCandidates.push(fencedMatch[1].trim());
  }
  directCandidates.push(...collectJsonCandidates(trimmedText));

  for (const candidate of directCandidates) {
    try {
      const parsed = JSON.parse(candidate);
      const segments = tryParseSegments(parsed);
      if (segments.length > 0) {
        return segments;
      }
    } catch {
      continue;
    }
  }

  return [];
}

export function clampStoryboardSegmentLimit(rawValue: unknown): number {
  if (typeof rawValue !== 'number' || Number.isNaN(rawValue)) {
    return 6;
  }

  return Math.max(3, Math.min(12, Math.round(rawValue)));
}

export function normalizeStoryboardStyleSettings(rawValue: unknown): StoryboardStyleSettings {
  if (!rawValue || typeof rawValue !== 'object') {
    return {
      era: '',
      visualStyle: '',
      shotStyle: '',
      costumeStyle: '',
      negativePrompt: '',
    };
  }

  const record = rawValue as Record<string, unknown>;
  return {
    era: normalizeText(record.era),
    visualStyle: normalizeText(record.visualStyle),
    shotStyle: normalizeText(record.shotStyle),
    costumeStyle: normalizeText(record.costumeStyle),
    negativePrompt: normalizeText(record.negativePrompt),
  };
}

function normalizeCharacterProfile(rawValue: unknown, index: number): StoryboardCharacterProfile | null {
  if (!rawValue || typeof rawValue !== 'object') {
    return null;
  }

  const record = rawValue as Record<string, unknown>;
  const name = normalizeText(record.name);
  const identity = normalizeText(record.identity);
  const appearance = normalizeText(record.appearance);
  const costume = normalizeText(record.costume);
  const props = normalizeText(record.props);
  const negativePrompt = normalizeText(record.negativePrompt);

  if (!name && !identity && !appearance && !costume && !props && !negativePrompt) {
    return null;
  }

  return {
    id: normalizeText(record.id) || `character_${index}`,
    name,
    identity,
    appearance,
    costume,
    props,
    negativePrompt,
  };
}

export function normalizeStoryboardCharacterProfiles(rawValue: unknown): StoryboardCharacterProfile[] {
  if (!Array.isArray(rawValue)) {
    return [];
  }

  return rawValue
    .map((item, index) => normalizeCharacterProfile(item, index + 1))
    .filter((item): item is StoryboardCharacterProfile => Boolean(item));
}

export function buildStoryboardStyleAnchor(styleSettings: StoryboardStyleSettings): string {
  const sections = [
    styleSettings.era ? `时代背景：${styleSettings.era}` : '',
    styleSettings.visualStyle ? `画风基调：${styleSettings.visualStyle}` : '',
    styleSettings.shotStyle ? `镜头语言：${styleSettings.shotStyle}` : '',
    styleSettings.costumeStyle ? `服化道约束：${styleSettings.costumeStyle}` : '',
  ].filter(Boolean);

  return sections.join('\n');
}

export function buildStoryboardCharacterProfileSummary(profile: StoryboardCharacterProfile): string {
  const sections = [
    profile.identity ? `身份与年龄感：${profile.identity}` : '',
    profile.appearance ? `外观特征：${profile.appearance}` : '',
    profile.costume ? `服装与造型：${profile.costume}` : '',
    profile.props ? `识别物与气质：${profile.props}` : '',
  ].filter(Boolean);

  const body = sections.join('；');
  if (!body) {
    return profile.name || '未命名角色';
  }

  return profile.name ? `${profile.name}：${body}` : body;
}

export function matchStoryboardCharactersToProfiles<T extends Pick<StoryboardCharacterProfile, 'name'>>(
  segmentCharacters: string[],
  characterProfiles: T[],
): T[] {
  const normalizedNames = segmentCharacters
    .map((item) => normalizeNameKey(item))
    .filter(Boolean);

  if (normalizedNames.length === 0) {
    return [];
  }

  return characterProfiles.filter((profile) => {
    const profileKey = normalizeNameKey(profile.name);
    if (!profileKey) {
      return false;
    }

    return normalizedNames.some((name) => (
      name === profileKey
      || name.includes(profileKey)
      || profileKey.includes(name)
    ));
  });
}

export function buildStoryboardCharacterAnchor(
  characterProfiles: StoryboardCharacterProfile[],
  segmentCharacters: string[] = [],
  options?: { fallbackToAll?: boolean },
): string {
  const matchedProfiles = segmentCharacters.length > 0
    ? matchStoryboardCharactersToProfiles(segmentCharacters, characterProfiles)
    : options?.fallbackToAll
      ? characterProfiles.filter((profile) => profile.name.trim())
      : [];

  return matchedProfiles
    .map((profile) => buildStoryboardCharacterProfileSummary(profile))
    .filter(Boolean)
    .join('\n');
}

export function buildStoryboardNegativePrompt(
  styleSettings: StoryboardStyleSettings,
  characterProfiles: StoryboardCharacterProfile[],
  segmentCharacters: string[] = [],
  options?: { fallbackToAll?: boolean },
): string {
  const matchedProfiles = segmentCharacters.length > 0
    ? matchStoryboardCharactersToProfiles(segmentCharacters, characterProfiles)
    : options?.fallbackToAll
      ? characterProfiles
      : [];

  const sections = [
    styleSettings.negativePrompt,
    ...matchedProfiles.map((profile) => profile.negativePrompt),
  ]
    .map((item) => item.trim())
    .filter(Boolean);

  return sections.join('；');
}

interface BuildResolvedStoryboardPromptInput {
  basePrompt: string;
  mode: 'image' | 'video';
  styleSettings: StoryboardStyleSettings;
  characterProfiles: StoryboardCharacterProfile[];
  segmentCharacters?: string[];
}

export function buildResolvedStoryboardPrompt(input: BuildResolvedStoryboardPromptInput): string {
  const {
    basePrompt,
    mode,
    styleSettings,
    characterProfiles,
    segmentCharacters = [],
  } = input;

  const styleAnchor = buildStoryboardStyleAnchor(styleSettings);
  const characterAnchor = buildStoryboardCharacterAnchor(characterProfiles, segmentCharacters);
  const negativePrompt = buildStoryboardNegativePrompt(styleSettings, characterProfiles, segmentCharacters);
  const currentRequirementTitle = mode === 'video' ? '当前分镜视频要求' : '当前分镜图片要求';
  const sections = [
    styleAnchor ? `【章节统一风格】\n${styleAnchor}` : '',
    characterAnchor ? `【角色一致性】\n${characterAnchor}` : '',
    basePrompt.trim() ? `【${currentRequirementTitle}】\n${basePrompt.trim()}` : '',
    negativePrompt ? `【负面约束】\n${negativePrompt}` : '',
  ].filter(Boolean);

  return sections.join('\n\n');
}

export function buildStoryboardCharacterReferencePrompt(
  styleSettings: StoryboardStyleSettings,
  profile: StoryboardCharacterProfile,
): string {
  const styleAnchor = buildStoryboardStyleAnchor(styleSettings);
  const characterSummary = buildStoryboardCharacterProfileSummary(profile);
  const negativePrompt = buildStoryboardNegativePrompt(styleSettings, [profile], [], { fallbackToAll: true });
  const sections = [
    styleAnchor ? `【章节统一风格】\n${styleAnchor}` : '',
    characterSummary ? `【角色设定】\n${characterSummary}` : '',
    '【参考图要求】\n请生成单人角色设定参考图，重点保证脸部、发型、服装、饰品和时代感稳定，画面干净，便于后续作为分镜参考图复用。',
    negativePrompt ? `【负面约束】\n${negativePrompt}` : '',
  ].filter(Boolean);

  return sections.join('\n\n');
}

export function hasStoryboardStyleOrCharacters(
  styleSettings: StoryboardStyleSettings,
  characterProfiles: StoryboardCharacterProfile[],
): boolean {
  return Boolean(
    buildStoryboardStyleAnchor(styleSettings)
    || buildStoryboardCharacterAnchor(characterProfiles, [], { fallbackToAll: true }),
  );
}

function splitStoryBlocks(storyText: string): string[] {
  const normalized = storyText.replace(/\r\n?/g, '\n').trim();
  if (!normalized) {
    return [];
  }

  const paragraphBlocks = normalized
    .split(/\n{2,}/)
    .map((item) => item.trim())
    .filter(Boolean);

  if (paragraphBlocks.length > 1) {
    return paragraphBlocks;
  }

  const lineBlocks = normalized
    .split(/\n+/)
    .map((item) => item.trim())
    .filter(Boolean);

  if (lineBlocks.length > 1) {
    return lineBlocks;
  }

  return normalized
    .split(/(?<=[。！？!?])/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function fallbackSplitStoryboardSegments(storyText: string, segmentLimit: number): StoryboardSegment[] {
  const blocks = splitStoryBlocks(storyText);
  if (blocks.length === 0) {
    return [];
  }

  const safeLimit = clampStoryboardSegmentLimit(segmentLimit);
  const chunkSize = Math.max(1, Math.ceil(blocks.length / safeLimit));
  const segments: StoryboardSegment[] = [];

  for (let start = 0; start < blocks.length; start += chunkSize) {
    const chunk = blocks.slice(start, start + chunkSize).join('\n\n').trim();
    const index = segments.length + 1;
    segments.push({
      index,
      title: buildSegmentTitle(index, chunk),
      sourceText: chunk,
      characters: [],
      scene: '',
      imagePrompt: `根据以下剧情生成关键画面，突出人物、场景、构图和情绪：${chunk}`,
      videoPrompt: `基于该画面生成短视频，突出人物动作、镜头推进和情绪变化：${chunk}`,
    });
  }

  return segments.slice(0, safeLimit);
}
