'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Clapperboard,
  ImageIcon,
  Loader2,
  Plus,
  ScrollText,
  Sparkles,
  Trash2,
  UserRound,
  Video,
  Wand2,
} from 'lucide-react';
import {
  buildResolvedStoryboardPrompt,
  buildStoryboardCharacterAnchor,
  buildStoryboardCharacterReferencePrompt,
  buildStoryboardNegativePrompt,
  hasStoryboardStyleOrCharacters,
  matchStoryboardCharactersToProfiles,
  type StoryboardCharacterProfile,
  type StoryboardSegment,
  type StoryboardStyleSettings,
} from '@/lib/storyboard-plan';

const SEGMENT_LIMIT_OPTIONS = [4, 6, 8, 10, 12];
const DEFAULT_STORY_TEXT = `夜里十一点，暴雨压着整座城市。\n\n林晚推开旧公寓的门，鞋底带进一串湿漉漉的水痕。客厅没开灯，只有窗外霓虹透进来，把沙发边那个男人的轮廓切得锋利。\n\n“你终于回来了。”顾沉坐在黑暗里，嗓音很低。\n\n林晚攥紧包带，没有往前走。她知道今晚这场谈话躲不过去了。桌上那只录音笔还亮着红点，像一只睁开的眼。\n\n雷声炸开的一瞬间，顾沉起身逼近。林晚下意识后退，后腰撞上餐桌，呼吸一下乱了。两人之间只剩一步距离，空气里全是雨水、烟草和压抑太久的情绪。`;

type WorkflowStatus = 'idle' | 'generating' | 'completed' | 'failed';

interface StoryboardImageResult {
  prompt: string;
  model: string;
  mediaUrl: string;
  originMediaUrl: string;
  mediaFetchMode: string;
  taskId: string;
  durationMs: number;
  retryCount: number;
}

interface StoryboardVideoResult {
  prompt: string;
  model: string;
  mediaUrl: string;
  originMediaUrl: string;
  mediaFetchMode: string;
  taskId: string;
  durationMs: number;
  retryCount: number;
}

interface StoryboardCard extends StoryboardSegment {
  imageStatus: WorkflowStatus;
  imageError: string;
  imageResult?: StoryboardImageResult;
  videoStatus: WorkflowStatus;
  videoError: string;
  videoResult?: StoryboardVideoResult;
  syncStatus: WorkflowStatus;
  syncError: string;
  syncedBoardId: string;
}

interface StoryboardCharacterCard extends StoryboardCharacterProfile {
  referenceStatus: WorkflowStatus;
  referenceError: string;
  referenceImages: StoryboardImageResult[];
}

interface PlannerResponse {
  success: boolean;
  error?: string;
  warning?: string;
  usedFallback?: boolean;
  model?: string;
  segments?: StoryboardSegment[];
}

interface ImageGenerationResponse {
  success: boolean;
  error?: string;
  taskId?: string;
  durationMs?: number;
  retryCount?: number;
  result?: {
    prompt: string;
    model: string;
    mediaUrl: string;
    originMediaUrl: string;
    mediaFetchMode: string;
  };
}

interface VideoGenerationResponse {
  success: boolean;
  error?: string;
  taskId?: string;
  durationMs?: number;
  retryCount?: number;
  result?: {
    prompt: string;
    model: string;
    mediaUrl: string;
    originMediaUrl: string;
    mediaFetchMode: string;
  };
}

interface SyncToBoardResponse {
  success: boolean;
  error?: string;
  boardId?: string;
  createdBoard?: boolean;
}

interface BoardOption {
  id: string;
  name: string;
}

const EMPTY_STYLE_SETTINGS: StoryboardStyleSettings = {
  era: '',
  visualStyle: '',
  shotStyle: '',
  costumeStyle: '',
  negativePrompt: '',
};

function createCharacterCardId(): string {
  return `character_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function createEmptyCharacterCard(): StoryboardCharacterCard {
  return {
    id: createCharacterCardId(),
    name: '',
    identity: '',
    appearance: '',
    costume: '',
    props: '',
    negativePrompt: '',
    referenceStatus: 'idle',
    referenceError: '',
    referenceImages: [],
  };
}

function toCharacterProfilePayload(card: StoryboardCharacterCard): StoryboardCharacterProfile | null {
  const profile = {
    id: card.id,
    name: card.name.trim(),
    identity: card.identity.trim(),
    appearance: card.appearance.trim(),
    costume: card.costume.trim(),
    props: card.props.trim(),
    negativePrompt: card.negativePrompt.trim(),
  };

  if (!profile.name && !profile.identity && !profile.appearance && !profile.costume && !profile.props && !profile.negativePrompt) {
    return null;
  }

  return profile;
}

function buildCharacterReferenceCount(cards: StoryboardCharacterCard[]): number {
  return cards.reduce((count, card) => count + card.referenceImages.length, 0);
}

function countStoryLines(storyText: string): number {
  return storyText
    .split(/\n+/)
    .map((item) => item.trim())
    .filter(Boolean)
    .length;
}

function createStoryboardCards(segments: StoryboardSegment[]): StoryboardCard[] {
  return segments.map((segment) => ({
    ...segment,
    imageStatus: 'idle',
    imageError: '',
    videoStatus: 'idle',
    videoError: '',
    syncStatus: 'idle',
    syncError: '',
    syncedBoardId: '',
  }));
}

function resolveImageButtonLabel(card: StoryboardCard): string {
  if (card.imageStatus === 'generating') {
    return '图片生成中';
  }
  if (card.imageStatus === 'completed') {
    return '重新生成图片';
  }
  if (card.imageStatus === 'failed') {
    return '重试图片';
  }
  return '生成图片';
}

function resolveVideoButtonLabel(card: StoryboardCard): string {
  if (!card.imageResult?.mediaUrl) {
    return '先生成图片';
  }
  if (card.videoStatus === 'generating') {
    return '视频生成中';
  }
  if (card.videoStatus === 'completed') {
    return '重新生成视频';
  }
  if (card.videoStatus === 'failed') {
    return '重试视频';
  }
  return '生成视频';
}

function createStoryGroupId(): string {
  return `story_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export default function StoryboardPage() {
  const router = useRouter();
  const [storyText, setStoryText] = useState(DEFAULT_STORY_TEXT);
  const [segmentLimit, setSegmentLimit] = useState(6);
  const [styleSettings, setStyleSettings] = useState<StoryboardStyleSettings>(EMPTY_STYLE_SETTINGS);
  const [characterProfiles, setCharacterProfiles] = useState<StoryboardCharacterCard[]>([]);
  const [segments, setSegments] = useState<StoryboardCard[]>([]);
  const [loading, setLoading] = useState(false);
  const [batchGeneratingImages, setBatchGeneratingImages] = useState(false);
  const [batchGeneratingVideos, setBatchGeneratingVideos] = useState(false);
  const [boardOptions, setBoardOptions] = useState<BoardOption[]>([]);
  const [selectedBoardId, setSelectedBoardId] = useState('__new__');
  const [storyGroupId, setStoryGroupId] = useState(createStoryGroupId());
  const [syncingSegmentIndex, setSyncingSegmentIndex] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [providerModel, setProviderModel] = useState('');
  const [usedFallback, setUsedFallback] = useState(false);

  useEffect(() => {
    fetch('/api/boards')
      .then((res) => res.json())
      .then((data) => {
        if (!Array.isArray(data)) {
          return;
        }

        setBoardOptions(data.map((item: any) => ({
          id: item.id,
          name: item.name,
        })));
      })
      .catch(() => {});
  }, []);

  const activeCharacterProfiles = useMemo(() => (
    characterProfiles
      .map((card) => toCharacterProfilePayload(card))
      .filter((item): item is StoryboardCharacterProfile => Boolean(item))
  ), [characterProfiles]);

  const hasStyleAnchors = useMemo(
    () => hasStoryboardStyleOrCharacters(styleSettings, activeCharacterProfiles),
    [styleSettings, activeCharacterProfiles],
  );

  const referenceImageCount = useMemo(
    () => buildCharacterReferenceCount(characterProfiles),
    [characterProfiles],
  );

  const storyStats = useMemo(() => {
    const normalizedText = storyText.trim();
    const lineCount = countStoryLines(normalizedText);
    const charCount = normalizedText.length;

    return {
      lineCount,
      charCount,
    };
  }, [storyText]);

  const imageStats = useMemo(() => {
    return segments.reduce((acc, segment) => {
      acc[segment.imageStatus] += 1;
      return acc;
    }, {
      idle: 0,
      generating: 0,
      completed: 0,
      failed: 0,
    });
  }, [segments]);

  const videoStats = useMemo(() => {
    return segments.reduce((acc, segment) => {
      acc[segment.videoStatus] += 1;
      return acc;
    }, {
      idle: 0,
      generating: 0,
      completed: 0,
      failed: 0,
    });
  }, [segments]);

  const updateSegmentCard = (segmentIndex: number, updater: (segment: StoryboardCard) => StoryboardCard) => {
    setSegments((prev) => prev.map((segment) => (
      segment.index === segmentIndex ? updater(segment) : segment
    )));
  };

  const updateCharacterCard = (characterId: string, updater: (card: StoryboardCharacterCard) => StoryboardCharacterCard) => {
    setCharacterProfiles((prev) => prev.map((card) => (
      card.id === characterId ? updater(card) : card
    )));
  };

  const resolveSegmentImagePrompt = (segment: StoryboardSegment) => buildResolvedStoryboardPrompt({
    basePrompt: segment.imagePrompt,
    mode: 'image',
    styleSettings,
    characterProfiles: activeCharacterProfiles,
    segmentCharacters: segment.characters,
  });

  const resolveSegmentVideoPrompt = (segment: StoryboardSegment) => buildResolvedStoryboardPrompt({
    basePrompt: segment.videoPrompt,
    mode: 'video',
    styleSettings,
    characterProfiles: activeCharacterProfiles,
    segmentCharacters: segment.characters,
  });

  const resolveSegmentNegativePrompt = (segment: StoryboardSegment) => buildStoryboardNegativePrompt(
    styleSettings,
    activeCharacterProfiles,
    segment.characters,
  );

  const resolveSegmentCharacterAnchor = (segment: StoryboardSegment) => buildStoryboardCharacterAnchor(
    activeCharacterProfiles,
    segment.characters,
  );

  const collectSegmentReferenceImages = (segment: StoryboardSegment) => {
    const matchedProfiles = matchStoryboardCharactersToProfiles(segment.characters, characterProfiles);
    return matchedProfiles
      .flatMap((profile) => profile.referenceImages)
      .filter((item) => Boolean(item?.mediaUrl));
  };

  const collectSegmentReferenceImageUrls = (segment: StoryboardSegment) => (
    collectSegmentReferenceImages(segment)
      .map((item) => item.mediaUrl)
      .filter(Boolean)
      .slice(0, 4)
  );

  const hydrateSegmentCharacters = (items: StoryboardSegment[]): StoryboardSegment[] => {
    if (activeCharacterProfiles.length === 0) {
      return items;
    }

    return items.map((segment) => {
      if (segment.characters.length > 0) {
        return segment;
      }

      const searchableText = [
        segment.title,
        segment.sourceText,
        segment.imagePrompt,
        segment.videoPrompt,
      ].join('\n');
      const matchedCharacters = activeCharacterProfiles
        .filter((profile) => profile.name && searchableText.includes(profile.name))
        .map((profile) => profile.name);

      if (matchedCharacters.length === 0) {
        return segment;
      }

      return {
        ...segment,
        characters: matchedCharacters,
      };
    });
  };

  const handleAddCharacterProfile = () => {
    setCharacterProfiles((prev) => [...prev, createEmptyCharacterCard()]);
  };

  const handleRemoveCharacterProfile = (characterId: string) => {
    setCharacterProfiles((prev) => prev.filter((card) => card.id !== characterId));
  };

  const generateReferenceImageForCharacter = async (characterId: string) => {
    const targetCharacter = characterProfiles.find((card) => card.id === characterId);
    if (!targetCharacter) {
      return;
    }

    const characterPayload = toCharacterProfilePayload(targetCharacter);
    if (!characterPayload?.name) {
      updateCharacterCard(characterId, (card) => ({
        ...card,
        referenceStatus: 'failed',
        referenceError: '请先填写角色名，再生成角色参考图',
      }));
      return;
    }

    if (!characterPayload.identity && !characterPayload.appearance && !characterPayload.costume && !characterPayload.props) {
      updateCharacterCard(characterId, (card) => ({
        ...card,
        referenceStatus: 'failed',
        referenceError: '请至少补充外观、服装、身份或识别物中的一项，再生成角色参考图',
      }));
      return;
    }

    updateCharacterCard(characterId, (card) => ({
      ...card,
      referenceStatus: 'generating',
      referenceError: '',
    }));

    try {
      const prompt = buildStoryboardCharacterReferencePrompt(styleSettings, characterPayload);
      const negativePrompt = buildStoryboardNegativePrompt(styleSettings, [characterPayload], [], { fallbackToAll: true });
      const res = await fetch('/api/workflows/storyboard/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          negativePrompt,
          segmentTitle: `角色参考图 · ${characterPayload.name}`,
        }),
      });

      const data = await res.json() as ImageGenerationResponse;
      if (!res.ok || !data.success || !data.result?.mediaUrl || !data.taskId) {
        throw new Error(data.error || '角色参考图生成失败');
      }

      updateCharacterCard(characterId, (card) => ({
        ...card,
        referenceStatus: 'completed',
        referenceError: '',
        referenceImages: [
          ...card.referenceImages,
          {
            ...data.result,
            taskId: data.taskId!,
            durationMs: data.durationMs || 0,
            retryCount: data.retryCount || 0,
          },
        ].slice(-2),
      }));
    } catch (err: any) {
      updateCharacterCard(characterId, (card) => ({
        ...card,
        referenceStatus: 'failed',
        referenceError: err?.message || '角色参考图生成失败',
      }));
    }
  };

  const handlePlanStoryboard = async () => {
    if (!storyText.trim()) {
      setError('请先粘贴小说内容');
      return;
    }

    setLoading(true);
    setError('');
    setWarning('');

    try {
      const res = await fetch('/api/workflows/storyboard/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storyText,
          segmentLimit,
          styleSettings,
          characterProfiles: activeCharacterProfiles,
        }),
      });

      const data = await res.json() as PlannerResponse;
      if (!res.ok || !data.success) {
        setError(data.error || '拆行失败');
        setSegments([]);
        setUsedFallback(false);
        return;
      }

      setSegments(createStoryboardCards(hydrateSegmentCharacters(Array.isArray(data.segments) ? data.segments : [])));
      setStoryGroupId(createStoryGroupId());
      setWarning(data.warning || '');
      setProviderModel(data.model || '');
      setUsedFallback(Boolean(data.usedFallback));
    } catch (err: any) {
      setError(err?.message || '拆行失败');
      setSegments([]);
      setUsedFallback(false);
    } finally {
      setLoading(false);
    }
  };

  const generateImageForSegment = async (segmentIndex: number) => {
    const targetSegment = segments.find((segment) => segment.index === segmentIndex);
    if (!targetSegment || !targetSegment.imagePrompt.trim()) {
      return;
    }

    const prompt = resolveSegmentImagePrompt(targetSegment);
    const negativePrompt = resolveSegmentNegativePrompt(targetSegment);
    const referenceImageUrls = collectSegmentReferenceImageUrls(targetSegment);

    updateSegmentCard(segmentIndex, (segment) => ({
      ...segment,
      imageStatus: 'generating',
      imageError: '',
      videoStatus: 'idle',
      videoError: '',
      videoResult: undefined,
    }));

    try {
      const res = await fetch('/api/workflows/storyboard/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          negativePrompt,
          imageUrls: referenceImageUrls,
          segmentIndex: targetSegment.index,
          segmentTitle: targetSegment.title,
        }),
      });

      const data = await res.json() as ImageGenerationResponse;
      if (!res.ok || !data.success || !data.result?.mediaUrl || !data.taskId) {
        throw new Error(data.error || '图片生成失败');
      }

      updateSegmentCard(segmentIndex, (segment) => ({
        ...segment,
        imageStatus: 'completed',
        imageError: '',
        imageResult: {
          ...data.result,
          taskId: data.taskId!,
          durationMs: data.durationMs || 0,
          retryCount: data.retryCount || 0,
        },
      }));
    } catch (err: any) {
      updateSegmentCard(segmentIndex, (segment) => ({
        ...segment,
        imageStatus: 'failed',
        imageError: err?.message || '图片生成失败',
        videoStatus: 'idle',
        videoError: '',
        videoResult: undefined,
      }));
    }
  };

  const handleBatchGenerateImages = async () => {
    if (segments.length === 0 || batchGeneratingImages || batchGeneratingVideos) {
      return;
    }

    setBatchGeneratingImages(true);
    try {
      for (const segment of segments) {
        if (segment.imageStatus === 'completed' || segment.imageStatus === 'generating') {
          continue;
        }
        await generateImageForSegment(segment.index);
      }
    } finally {
      setBatchGeneratingImages(false);
    }
  };

  const handleBatchGenerateVideos = async () => {
    if (segments.length === 0 || batchGeneratingVideos || batchGeneratingImages) {
      return;
    }

    setBatchGeneratingVideos(true);
    try {
      for (const segment of segments) {
        if (!segment.imageResult?.mediaUrl) {
          continue;
        }
        if (segment.videoStatus === 'completed' || segment.videoStatus === 'generating') {
          continue;
        }
        await generateVideoForSegment(segment.index);
      }
    } finally {
      setBatchGeneratingVideos(false);
    }
  };

  const syncSegmentToBoard = async (segmentIndex: number) => {
    const targetSegment = segments.find((segment) => segment.index === segmentIndex);
    if (!targetSegment || syncingSegmentIndex !== null) {
      return;
    }

    setSyncingSegmentIndex(segmentIndex);
    updateSegmentCard(segmentIndex, (segment) => ({
      ...segment,
      syncStatus: 'generating',
      syncError: '',
    }));

    try {
      const res = await fetch('/api/workflows/storyboard/sync-to-board', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetBoardId: selectedBoardId === '__new__' ? '' : selectedBoardId,
          boardName: '小说分镜工作台',
          storyGroupId,
          styleSettings,
          characterProfiles: activeCharacterProfiles,
          segment: {
            ...targetSegment,
            resolvedVideoPrompt: resolveSegmentVideoPrompt(targetSegment),
            characterAnchorPrompt: resolveSegmentCharacterAnchor(targetSegment),
            referenceImageUrls: collectSegmentReferenceImageUrls(targetSegment),
          },
        }),
      });

      const data = await res.json() as SyncToBoardResponse;
      if (!res.ok || !data.success || !data.boardId) {
        throw new Error(data.error || '同步到工作台失败');
      }

      if (data.createdBoard) {
        setBoardOptions((prev) => [
          { id: data.boardId!, name: '小说分镜工作台' },
          ...prev.filter((item) => item.id !== data.boardId),
        ]);
      }
      setSelectedBoardId(data.boardId);

      updateSegmentCard(segmentIndex, (segment) => ({
        ...segment,
        syncStatus: 'completed',
        syncError: '',
        syncedBoardId: data.boardId!,
      }));

      router.push(`/board/${data.boardId}`);
    } catch (err: any) {
      updateSegmentCard(segmentIndex, (segment) => ({
        ...segment,
        syncStatus: 'failed',
        syncError: err?.message || '同步到工作台失败',
      }));
    } finally {
      setSyncingSegmentIndex(null);
    }
  };

  const generateVideoForSegment = async (segmentIndex: number) => {
    const targetSegment = segments.find((segment) => segment.index === segmentIndex);
    if (!targetSegment?.imageResult?.mediaUrl || !targetSegment.videoPrompt.trim()) {
      return;
    }

    const prompt = resolveSegmentVideoPrompt(targetSegment);

    updateSegmentCard(segmentIndex, (segment) => ({
      ...segment,
      videoStatus: 'generating',
      videoError: '',
    }));

    try {
      const res = await fetch('/api/workflows/storyboard/generate-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          imageUrl: targetSegment.imageResult.mediaUrl,
          segmentIndex: targetSegment.index,
          segmentTitle: targetSegment.title,
        }),
      });

      const data = await res.json() as VideoGenerationResponse;
      if (!res.ok || !data.success || !data.result?.mediaUrl || !data.taskId) {
        throw new Error(data.error || '视频生成失败');
      }

      updateSegmentCard(segmentIndex, (segment) => ({
        ...segment,
        videoStatus: 'completed',
        videoError: '',
        videoResult: {
          ...data.result,
          taskId: data.taskId!,
          durationMs: data.durationMs || 0,
          retryCount: data.retryCount || 0,
        },
      }));
    } catch (err: any) {
      updateSegmentCard(segmentIndex, (segment) => ({
        ...segment,
        videoStatus: 'failed',
        videoError: err?.message || '视频生成失败',
      }));
    }
  };

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top,_rgba(20,184,166,0.14),_transparent_30%),radial-gradient(circle_at_right,_rgba(245,158,11,0.14),_transparent_35%),#020617]">
      <div className="mx-auto flex min-h-screen max-w-7xl flex-col px-6 py-8">
        <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-full border border-slate-800 bg-slate-950/70 px-4 py-2 text-sm text-slate-300 transition-colors hover:border-teal-500/40 hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
              返回首页
            </Link>
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-teal-500/20 bg-teal-500/10 px-3 py-1 text-xs text-teal-200">
                <Sparkles className="h-3.5 w-3.5" />
                小说转分镜 · 第 1-4 步
              </div>
              <h1 className="text-3xl font-semibold tracking-tight text-white">
                粘贴小说，自动拆成可执行的分镜行
              </h1>
              <p className="max-w-3xl text-sm leading-6 text-slate-400">
                当前已经支持：统一本章风格、角色设定、角色参考图、开始拆行、批量生成图片、批量生成视频、单独每行同步到工作台。
                这一版的重点是先把同章时代、画风和人物外观稳定下来。
              </p>
            </div>
          </div>

          <div className="grid min-w-[260px] grid-cols-2 gap-3 rounded-3xl border border-slate-800 bg-slate-950/60 p-4 backdrop-blur">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
              <div className="text-xs text-slate-500">原文行数</div>
              <div className="mt-2 text-2xl font-semibold text-white">{storyStats.lineCount}</div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
              <div className="text-xs text-slate-500">原文字数</div>
              <div className="mt-2 text-2xl font-semibold text-white">{storyStats.charCount}</div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
              <div className="text-xs text-slate-500">目标拆行</div>
              <div className="mt-2 text-2xl font-semibold text-white">{segmentLimit}</div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
              <div className="text-xs text-slate-500">当前模型</div>
              <div className="mt-2 text-sm font-medium text-white">{providerModel || '等待拆行'}</div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
              <div className="text-xs text-slate-500">统一锚点</div>
              <div className="mt-2 text-sm font-medium text-white">{hasStyleAnchors ? '已启用' : '未设置'}</div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
              <div className="text-xs text-slate-500">角色参考图</div>
              <div className="mt-2 text-2xl font-semibold text-white">{referenceImageCount}</div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
              <div className="text-xs text-slate-500">已出图片</div>
              <div className="mt-2 text-2xl font-semibold text-white">{imageStats.completed}</div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
              <div className="text-xs text-slate-500">图片失败</div>
              <div className="mt-2 text-2xl font-semibold text-white">{imageStats.failed}</div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
              <div className="text-xs text-slate-500">已出视频</div>
              <div className="mt-2 text-2xl font-semibold text-white">{videoStats.completed}</div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
              <div className="text-xs text-slate-500">视频失败</div>
              <div className="mt-2 text-2xl font-semibold text-white">{videoStats.failed}</div>
            </div>
          </div>
        </div>

        <div className="grid flex-1 gap-6 xl:grid-cols-[420px,1fr]">
          <section className="flex min-h-[640px] flex-col rounded-[28px] border border-slate-800 bg-slate-950/65 p-5 backdrop-blur">
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-500 to-cyan-500 text-slate-950 shadow-lg shadow-teal-500/20">
                <ScrollText className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-white">输入小说</h2>
                <p className="text-xs text-slate-500">支持整段剧情、章节节选、小说片段</p>
              </div>
            </div>

            <div className="flex min-h-0 flex-1 flex-col">
              <label className="mb-2 text-xs font-medium uppercase tracking-[0.18em] text-slate-500">
                原文内容
              </label>
              <textarea
                value={storyText}
                onChange={(event) => setStoryText(event.target.value)}
                className="min-h-[280px] w-full flex-1 resize-none rounded-[24px] border border-slate-800 bg-slate-900/80 px-4 py-4 text-sm leading-7 text-slate-100 outline-none transition-colors placeholder:text-slate-600 focus:border-teal-500/50"
                placeholder="把一整段小说贴在这里，系统会自动拆成分镜卡片。"
              />

              <div className="mt-4 grid gap-4">
                <div className="rounded-[24px] border border-slate-800 bg-slate-900/60 p-4">
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-medium uppercase tracking-[0.16em] text-slate-500">
                        本章统一风格
                      </div>
                      <p className="mt-1 text-xs leading-5 text-slate-400">
                        这里不是备注，它会同时参与拆书、图片生成和图生视频。
                      </p>
                    </div>
                    <div className="rounded-full border border-slate-800 bg-slate-950/70 px-2.5 py-1 text-[11px] text-slate-400">
                      {hasStyleAnchors ? '已启用' : '可留空'}
                    </div>
                  </div>

                  <div className="grid gap-3">
                    <div>
                      <div className="mb-2 text-[11px] uppercase tracking-[0.16em] text-slate-500">时代背景</div>
                      <input
                        value={styleSettings.era}
                        onChange={(event) => setStyleSettings((prev) => ({ ...prev, era: event.target.value }))}
                        className="w-full rounded-2xl border border-slate-800 bg-slate-950/80 px-3 py-3 text-sm text-slate-100 outline-none transition-colors placeholder:text-slate-600 focus:border-teal-500/40"
                        placeholder="例如：晚唐、民国上海、近未来赛博都市"
                      />
                    </div>

                    <div>
                      <div className="mb-2 text-[11px] uppercase tracking-[0.16em] text-slate-500">画风基调</div>
                      <textarea
                        value={styleSettings.visualStyle}
                        onChange={(event) => setStyleSettings((prev) => ({ ...prev, visualStyle: event.target.value }))}
                        className="min-h-[88px] w-full resize-none rounded-2xl border border-slate-800 bg-slate-950/80 px-3 py-3 text-sm leading-6 text-slate-100 outline-none transition-colors placeholder:text-slate-600 focus:border-teal-500/40"
                        placeholder="例如：写实电影感，东亚面孔审美，暖金色调，细腻皮肤质感"
                      />
                    </div>

                    <div>
                      <div className="mb-2 text-[11px] uppercase tracking-[0.16em] text-slate-500">镜头语言</div>
                      <textarea
                        value={styleSettings.shotStyle}
                        onChange={(event) => setStyleSettings((prev) => ({ ...prev, shotStyle: event.target.value }))}
                        className="min-h-[72px] w-full resize-none rounded-2xl border border-slate-800 bg-slate-950/80 px-3 py-3 text-sm leading-6 text-slate-100 outline-none transition-colors placeholder:text-slate-600 focus:border-teal-500/40"
                        placeholder="例如：中近景为主，浅景深，电影布光，人物面部特写稳定"
                      />
                    </div>

                    <div>
                      <div className="mb-2 text-[11px] uppercase tracking-[0.16em] text-slate-500">服化道约束</div>
                      <textarea
                        value={styleSettings.costumeStyle}
                        onChange={(event) => setStyleSettings((prev) => ({ ...prev, costumeStyle: event.target.value }))}
                        className="min-h-[72px] w-full resize-none rounded-2xl border border-slate-800 bg-slate-950/80 px-3 py-3 text-sm leading-6 text-slate-100 outline-none transition-colors placeholder:text-slate-600 focus:border-teal-500/40"
                        placeholder="例如：汉服刺绣、金丝滚边、木制家具、烛光室内、禁止现代道具"
                      />
                    </div>

                    <div>
                      <div className="mb-2 text-[11px] uppercase tracking-[0.16em] text-slate-500">负面约束</div>
                      <textarea
                        value={styleSettings.negativePrompt}
                        onChange={(event) => setStyleSettings((prev) => ({ ...prev, negativePrompt: event.target.value }))}
                        className="min-h-[72px] w-full resize-none rounded-2xl border border-slate-800 bg-slate-950/80 px-3 py-3 text-sm leading-6 text-slate-100 outline-none transition-colors placeholder:text-slate-600 focus:border-teal-500/40"
                        placeholder="例如：禁止现代服装、禁止欧美脸、禁止卡通 Q 版、禁止塑料感"
                      />
                    </div>
                  </div>
                </div>

                <div className="rounded-[24px] border border-slate-800 bg-slate-900/60 p-4">
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-medium uppercase tracking-[0.16em] text-slate-500">
                        角色一致性设置
                      </div>
                      <p className="mt-1 text-xs leading-5 text-slate-400">
                        先描述角色，再生成角色参考图。后面分镜出图会自动把命中的角色参考图带进去。
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddCharacterProfile}
                      className="inline-flex items-center gap-1 rounded-full border border-teal-500/30 bg-teal-500/10 px-3 py-1.5 text-xs text-teal-100 transition-colors hover:bg-teal-500/20"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      新增角色
                    </button>
                  </div>

                  {characterProfiles.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-950/50 px-4 py-5 text-sm leading-6 text-slate-500">
                      还没有角色卡。你可以先加“林晚”“顾沉”这类角色设定，再生成角色参考图，后续整章会更稳。
                    </div>
                  ) : (
                    <div className="grid gap-3">
                      {characterProfiles.map((character, index) => (
                        <div
                          key={character.id}
                          className="rounded-[22px] border border-slate-800 bg-slate-950/60 p-3"
                        >
                          <div className="mb-3 flex items-center justify-between gap-3">
                            <div className="inline-flex items-center gap-2 text-sm font-medium text-white">
                              <UserRound className="h-4 w-4 text-teal-300" />
                              角色 {index + 1}
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveCharacterProfile(character.id)}
                              className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] text-rose-100 transition-colors hover:bg-rose-500/20"
                            >
                              <Trash2 className="h-3 w-3" />
                              删除
                            </button>
                          </div>

                          <div className="grid gap-3">
                            <div>
                              <div className="mb-2 text-[11px] uppercase tracking-[0.16em] text-slate-500">角色名</div>
                              <input
                                value={character.name}
                                onChange={(event) => updateCharacterCard(character.id, (card) => ({ ...card, name: event.target.value }))}
                                className="w-full rounded-2xl border border-slate-800 bg-slate-900/80 px-3 py-3 text-sm text-slate-100 outline-none transition-colors placeholder:text-slate-600 focus:border-teal-500/40"
                                placeholder="例如：林晚"
                              />
                            </div>

                            <div>
                              <div className="mb-2 text-[11px] uppercase tracking-[0.16em] text-slate-500">身份与年龄感</div>
                              <textarea
                                value={character.identity}
                                onChange={(event) => updateCharacterCard(character.id, (card) => ({ ...card, identity: event.target.value }))}
                                className="min-h-[72px] w-full resize-none rounded-2xl border border-slate-800 bg-slate-900/80 px-3 py-3 text-sm leading-6 text-slate-100 outline-none transition-colors placeholder:text-slate-600 focus:border-teal-500/40"
                                placeholder="例如：二十岁出头，清冷克制的世家小姐"
                              />
                            </div>

                            <div>
                              <div className="mb-2 text-[11px] uppercase tracking-[0.16em] text-slate-500">外观特征</div>
                              <textarea
                                value={character.appearance}
                                onChange={(event) => updateCharacterCard(character.id, (card) => ({ ...card, appearance: event.target.value }))}
                                className="min-h-[72px] w-full resize-none rounded-2xl border border-slate-800 bg-slate-900/80 px-3 py-3 text-sm leading-6 text-slate-100 outline-none transition-colors placeholder:text-slate-600 focus:border-teal-500/40"
                                placeholder="例如：黑长发微卷，冷白皮，细长眼，东亚女性面孔"
                              />
                            </div>

                            <div>
                              <div className="mb-2 text-[11px] uppercase tracking-[0.16em] text-slate-500">服装与造型</div>
                              <textarea
                                value={character.costume}
                                onChange={(event) => updateCharacterCard(character.id, (card) => ({ ...card, costume: event.target.value }))}
                                className="min-h-[72px] w-full resize-none rounded-2xl border border-slate-800 bg-slate-900/80 px-3 py-3 text-sm leading-6 text-slate-100 outline-none transition-colors placeholder:text-slate-600 focus:border-teal-500/40"
                                placeholder="例如：浅青色刺绣长裙，银色发簪，披帛轻薄"
                              />
                            </div>

                            <div>
                              <div className="mb-2 text-[11px] uppercase tracking-[0.16em] text-slate-500">识别物与气质</div>
                              <textarea
                                value={character.props}
                                onChange={(event) => updateCharacterCard(character.id, (card) => ({ ...card, props: event.target.value }))}
                                className="min-h-[72px] w-full resize-none rounded-2xl border border-slate-800 bg-slate-900/80 px-3 py-3 text-sm leading-6 text-slate-100 outline-none transition-colors placeholder:text-slate-600 focus:border-teal-500/40"
                                placeholder="例如：说话克制，银簪、玉佩是稳定识别物，情绪压抑"
                              />
                            </div>

                            <div>
                              <div className="mb-2 text-[11px] uppercase tracking-[0.16em] text-slate-500">角色禁止项</div>
                              <textarea
                                value={character.negativePrompt}
                                onChange={(event) => updateCharacterCard(character.id, (card) => ({ ...card, negativePrompt: event.target.value }))}
                                className="min-h-[72px] w-full resize-none rounded-2xl border border-slate-800 bg-slate-900/80 px-3 py-3 text-sm leading-6 text-slate-100 outline-none transition-colors placeholder:text-slate-600 focus:border-teal-500/40"
                                placeholder="例如：禁止欧美五官、禁止短发、禁止现代礼服"
                              />
                            </div>
                          </div>

                          <div className="mt-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-3">
                            <div className="mb-2 flex items-center justify-between gap-3">
                              <div className="text-[11px] uppercase tracking-[0.16em] text-slate-500">角色参考图</div>
                              <div className="text-[11px] text-slate-500">
                                {character.referenceImages.length}/2
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => generateReferenceImageForCharacter(character.id)}
                                disabled={character.referenceStatus === 'generating'}
                                className="inline-flex items-center gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-100 transition-colors hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {character.referenceStatus === 'generating' ? (
                                  <>
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    角色图生成中
                                  </>
                                ) : (
                                  <>
                                    <ImageIcon className="h-3.5 w-3.5" />
                                    {character.referenceImages.length > 0 ? '再生成一张参考图' : '生成角色参考图'}
                                  </>
                                )}
                              </button>
                              <div className="text-[11px] leading-5 text-slate-500">
                                后续分镜图片会按出场角色自动挂载这些参考图。
                              </div>
                            </div>

                            {character.referenceError && (
                              <div className="mt-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs leading-5 text-rose-200">
                                {character.referenceError}
                              </div>
                            )}

                            {character.referenceImages.length > 0 && (
                              <div className="mt-3 grid grid-cols-2 gap-2">
                                {character.referenceImages.map((image) => (
                                  <img
                                    key={image.taskId}
                                    src={image.mediaUrl}
                                    alt={character.name || '角色参考图'}
                                    className="h-28 w-full rounded-2xl object-cover"
                                    draggable={false}
                                  />
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4 shrink-0 border-t border-slate-800/80 pt-4">
                <div className="grid gap-4 md:grid-cols-[1fr,220px] md:items-end">
                  <div className="space-y-4">
                    <div>
                      <div className="mb-2 text-xs font-medium uppercase tracking-[0.18em] text-slate-500">
                        目标拆行数量
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {SEGMENT_LIMIT_OPTIONS.map((option) => (
                          <button
                            key={option}
                            type="button"
                            onClick={() => setSegmentLimit(option)}
                            className={`rounded-full px-3 py-2 text-sm transition-colors ${
                              segmentLimit === option
                                ? 'bg-teal-500 text-slate-950'
                                : 'border border-slate-800 bg-slate-900 text-slate-300 hover:border-teal-500/30 hover:text-white'
                            }`}
                          >
                            {option} 行
                          </button>
                        ))}
                      </div>
                    </div>

                    {error && (
                      <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                        {error}
                      </div>
                    )}

                    {warning && (
                      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
                        {warning}
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handlePlanStoryboard}
                      disabled={loading}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-[22px] border border-white/10 bg-gradient-to-r from-teal-300 via-cyan-300 to-amber-200 px-5 py-4 text-sm font-semibold text-slate-950 shadow-lg shadow-cyan-500/20 transition-all hover:-translate-y-0.5 hover:from-teal-200 hover:via-cyan-200 hover:to-amber-100 hover:shadow-cyan-400/30 md:w-[220px] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {loading ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          正在拆行分析
                        </>
                      ) : (
                        <>
                          <Wand2 className="h-4 w-4" />
                          开始拆行
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="min-h-[720px] rounded-[28px] border border-slate-800 bg-slate-950/65 p-5 backdrop-blur">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-white">分镜行卡片</h2>
                <p className="text-xs text-slate-500">
                  当前每行已经可以独立完成“看分镜 -> 出图片 -> 出视频 -> 跳工作台精修”。
                </p>
              </div>
              <div className="inline-flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs text-slate-400">
                {segments.length === 0
                  ? '等待拆行结果'
                  : usedFallback
                    ? '当前为本地兜底拆行结果'
                    : '当前为 AI 结构化拆行结果'}
              </div>
            </div>

            <div className="mb-5 flex flex-wrap items-center gap-3 rounded-[22px] border border-slate-800 bg-slate-900/40 p-3">
              <button
                type="button"
                onClick={handleBatchGenerateImages}
                disabled={segments.length === 0 || batchGeneratingImages || batchGeneratingVideos || loading}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-teal-400 px-4 py-3 text-sm font-semibold text-slate-950 transition-colors hover:bg-teal-300 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {batchGeneratingImages ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    正在批量生成图片
                  </>
                ) : (
                  <>
                    <ImageIcon className="h-4 w-4" />
                    批量生成图片
                  </>
                )}
              </button>
              <div className="text-xs text-slate-500">
                第一版采用串行逐行生成。系统会自动拼接本章统一风格、命中角色设定和角色参考图。
              </div>
            </div>

            <div className="mb-5 flex flex-wrap items-center gap-3 rounded-[22px] border border-slate-800 bg-slate-900/40 p-3">
              <button
                type="button"
                onClick={handleBatchGenerateVideos}
                disabled={segments.length === 0 || batchGeneratingVideos || batchGeneratingImages || loading}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-amber-300 px-4 py-3 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {batchGeneratingVideos ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    正在批量生成视频
                  </>
                ) : (
                  <>
                    <Video className="h-4 w-4" />
                    批量生成视频
                  </>
                )}
              </button>
              <div className="text-xs text-slate-500">
                只会处理已经有图片的行。某一行视频失败不会中断整批，方便你后续单独重试。
              </div>
            </div>

            <div className="mb-5 flex flex-wrap items-center gap-3 rounded-[22px] border border-slate-800 bg-slate-900/40 p-3">
              <div className="text-xs font-medium uppercase tracking-[0.16em] text-slate-500">
                工作台目标
              </div>
              <select
                value={selectedBoardId}
                onChange={(event) => setSelectedBoardId(event.target.value)}
                className="rounded-2xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-slate-200 outline-none"
              >
                <option value="__new__">新建工作台</option>
                {boardOptions.map((board) => (
                  <option key={board.id} value={board.id}>
                    {board.name}
                  </option>
                ))}
              </select>
              <div className="text-xs text-slate-500">
                同步某一行后会直接跳转到对应工作台，继续细调节点内容、图片和视频。
              </div>
            </div>

            {segments.length === 0 ? (
              <div className="flex h-[620px] flex-col items-center justify-center rounded-[24px] border border-dashed border-slate-800 bg-slate-900/30 px-6 text-center">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-slate-900 text-teal-300">
                  <Clapperboard className="h-8 w-8" />
                </div>
                <h3 className="text-lg font-semibold text-white">还没有分镜结果</h3>
                <p className="mt-2 max-w-md text-sm leading-6 text-slate-500">
                  在左侧粘贴一段小说，点击“开始拆行”，系统会把剧情拆成分镜卡片并准备后续生成所需的提示词。
                </p>
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
                {segments.map((segment) => (
                  <article
                    key={`${segment.index}-${segment.title}`}
                    className="flex h-full flex-col rounded-[24px] border border-slate-800 bg-[linear-gradient(180deg,rgba(15,23,42,0.95),rgba(10,15,28,0.98))] p-4 shadow-[0_20px_80px_rgba(2,6,23,0.45)]"
                  >
                    <div className="mb-4 flex items-start justify-between gap-3">
                      <div>
                        <div className="mb-2 inline-flex items-center rounded-full border border-teal-500/20 bg-teal-500/10 px-2.5 py-1 text-[11px] font-medium text-teal-200">
                          第 {segment.index} 行
                        </div>
                        <h3 className="text-base font-semibold text-white">{segment.title}</h3>
                      </div>
                      <div className="rounded-full border border-slate-800 px-2.5 py-1 text-[11px] text-slate-500">
                        {collectSegmentReferenceImageUrls(segment).length > 0
                          ? `已挂 ${collectSegmentReferenceImageUrls(segment).length} 张参考图`
                          : hasStyleAnchors
                            ? '已启用统一锚点'
                            : '待执行'}
                      </div>
                    </div>

                    <div className="space-y-4 text-sm text-slate-300">
                      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
                        <div className="mb-2 flex items-center justify-between gap-3">
                          <div className="text-[11px] uppercase tracking-[0.16em] text-slate-500">
                            图片结果
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {segment.imageStatus === 'idle' && '待生成'}
                            {segment.imageStatus === 'generating' && '生成中'}
                            {segment.imageStatus === 'completed' && '已完成'}
                            {segment.imageStatus === 'failed' && '失败'}
                          </div>
                        </div>

                        {segment.imageResult?.mediaUrl ? (
                          <div className="space-y-3">
                            <img
                              src={segment.imageResult.mediaUrl}
                              alt={segment.title}
                              className="h-52 w-full rounded-2xl object-cover"
                              draggable={false}
                            />
                            <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-400">
                              <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
                                模型：{segment.imageResult.model}
                              </div>
                              <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
                                耗时：{segment.imageResult.durationMs} ms
                              </div>
                              <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
                                任务：{segment.imageResult.taskId}
                              </div>
                              <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
                                拉取：{segment.imageResult.mediaFetchMode}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="flex h-44 items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-slate-950/60 text-xs text-slate-500">
                            这一行还没有生成图片
                          </div>
                        )}

                        {segment.imageError && (
                          <div className="mt-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs leading-5 text-rose-200">
                            {segment.imageError}
                          </div>
                        )}
                      </div>

                      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
                        <div className="mb-2 flex items-center justify-between gap-3">
                          <div className="text-[11px] uppercase tracking-[0.16em] text-slate-500">
                            视频结果
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {segment.videoStatus === 'idle' && '待生成'}
                            {segment.videoStatus === 'generating' && '生成中'}
                            {segment.videoStatus === 'completed' && '已完成'}
                            {segment.videoStatus === 'failed' && '失败'}
                          </div>
                        </div>

                        {segment.videoResult?.mediaUrl ? (
                          <div className="space-y-3">
                            <video
                              src={segment.videoResult.mediaUrl}
                              controls
                              className="h-52 w-full rounded-2xl bg-slate-950 object-cover"
                            />
                            <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-400">
                              <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
                                模型：{segment.videoResult.model}
                              </div>
                              <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
                                耗时：{segment.videoResult.durationMs} ms
                              </div>
                              <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
                                任务：{segment.videoResult.taskId}
                              </div>
                              <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
                                拉取：{segment.videoResult.mediaFetchMode}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="flex h-44 items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-slate-950/60 text-xs text-slate-500">
                            {segment.imageResult?.mediaUrl ? '这一行还没有生成视频' : '请先生成图片，再生成视频'}
                          </div>
                        )}

                        {segment.videoError && (
                          <div className="mt-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs leading-5 text-rose-200">
                            {segment.videoError}
                          </div>
                        )}
                      </div>

                      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
                        <div className="mb-2 flex items-center justify-between gap-3">
                          <div className="text-[11px] uppercase tracking-[0.16em] text-slate-500">
                            工作台同步
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {segment.syncStatus === 'idle' && '待同步'}
                            {segment.syncStatus === 'generating' && '同步中'}
                            {segment.syncStatus === 'completed' && '已同步'}
                            {segment.syncStatus === 'failed' && '失败'}
                          </div>
                        </div>
                        <p className="text-xs leading-5 text-slate-400">
                          同步后会把这一行转换成工作台里的文本/图片/视频节点链，并直接跳转到目标工作台。
                        </p>
                        {segment.syncError && (
                          <div className="mt-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs leading-5 text-rose-200">
                            {segment.syncError}
                          </div>
                        )}
                        {segment.syncedBoardId && (
                          <div className="mt-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs leading-5 text-emerald-200">
                            已同步到工作台：{segment.syncedBoardId}
                          </div>
                        )}
                      </div>

                      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
                        <div className="mb-2 text-[11px] uppercase tracking-[0.16em] text-slate-500">
                          原文段落
                        </div>
                        <p className="leading-6 text-slate-200">{segment.sourceText}</p>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
                          <div className="mb-2 text-[11px] uppercase tracking-[0.16em] text-slate-500">
                            角色
                          </div>
                          <div className="flex min-h-[44px] flex-wrap gap-2">
                            {segment.characters.length > 0 ? (
                              segment.characters.map((character) => (
                                <span
                                  key={character}
                                  className="inline-flex items-center rounded-full bg-slate-800 px-2.5 py-1 text-xs text-slate-200"
                                >
                                  {character}
                                </span>
                              ))
                            ) : (
                              <span className="text-xs text-slate-500">待 AI 进一步提取</span>
                            )}
                          </div>
                        </div>

                        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
                          <div className="mb-2 text-[11px] uppercase tracking-[0.16em] text-slate-500">
                            场景
                          </div>
                          <p className="min-h-[44px] text-xs leading-5 text-slate-300">
                            {segment.scene || '待 AI 进一步提取'}
                          </p>
                        </div>
                      </div>

                      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
                        <div className="mb-2 text-[11px] uppercase tracking-[0.16em] text-slate-500">
                          一致性锚点
                        </div>
                        <p className="text-xs leading-6 text-slate-300">
                          {resolveSegmentCharacterAnchor(segment) || (hasStyleAnchors ? '当前行没有命中角色卡，仅使用本章统一风格。' : '当前行还没有统一风格或角色锚点。')}
                        </p>

                        {collectSegmentReferenceImages(segment).length > 0 && (
                          <div className="mt-3 grid grid-cols-4 gap-2">
                            {collectSegmentReferenceImages(segment).map((image) => (
                              <img
                                key={image.taskId}
                                src={image.mediaUrl}
                                alt={`${segment.title} 角色参考图`}
                                className="h-16 w-full rounded-xl object-cover"
                                draggable={false}
                              />
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
                        <div className="mb-2 flex items-center gap-2 text-[11px] uppercase tracking-[0.16em] text-slate-500">
                          <ImageIcon className="h-3.5 w-3.5 text-teal-300" />
                          最终图片提示词
                        </div>
                        <p className="text-xs leading-6 text-slate-300">{resolveSegmentImagePrompt(segment)}</p>
                      </div>

                      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3">
                        <div className="mb-2 flex items-center gap-2 text-[11px] uppercase tracking-[0.16em] text-slate-500">
                          <Video className="h-3.5 w-3.5 text-amber-300" />
                          最终视频提示词
                        </div>
                        <p className="text-xs leading-6 text-slate-300">{resolveSegmentVideoPrompt(segment)}</p>
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-800 pt-4">
                      <button
                        type="button"
                        onClick={() => generateImageForSegment(segment.index)}
                        disabled={segment.imageStatus === 'generating' || batchGeneratingImages || batchGeneratingVideos}
                        className="rounded-2xl border border-teal-500/30 bg-teal-500/10 px-3 py-2 text-xs text-teal-100 transition-colors hover:bg-teal-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {resolveImageButtonLabel(segment)}
                      </button>
                      <button
                        type="button"
                        onClick={() => generateVideoForSegment(segment.index)}
                        disabled={!segment.imageResult?.mediaUrl || segment.videoStatus === 'generating' || batchGeneratingVideos || batchGeneratingImages}
                        className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-100 transition-colors hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {resolveVideoButtonLabel(segment)}
                      </button>
                      <button
                        type="button"
                        onClick={() => syncSegmentToBoard(segment.index)}
                        disabled={syncingSegmentIndex !== null}
                        className="rounded-2xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-100 transition-colors hover:bg-sky-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {syncingSegmentIndex === segment.index ? '同步中' : '同步到工作台'}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
