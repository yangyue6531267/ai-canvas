'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  ArrowLeft, Save, Loader2, CheckCircle2, XCircle, Zap,
  Eye, EyeOff, Server, Key, Cpu, Maximize2, Star,
  MessageSquare, Image as ImageIcon, RefreshCw, Info,
  Sparkles, Type, Video, ToggleLeft, ToggleRight,
  ChevronDown, ChevronUp, ExternalLink, Wand2,
  ScrollText,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { shouldWarnMissingV1 } from '@/lib/ai/provider-base-url';
import { PromptManager } from '@/components/settings/PromptManager';

type PageSection = 'providers' | 'prompts';

interface ProviderConfig {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
  apiMode: string;
  extra: Record<string, any>;
}

interface TestResult {
  success: boolean;
  message: string;
  models?: string[];
  details?: string[];
}

type TabId = 'text' | 'image' | 'video';

const TABS: { id: TabId; label: string; icon: typeof Type; color: string; desc: string }[] = [
  { id: 'text', label: '文字生成', icon: Type, color: 'blue', desc: '用于 prompt 增强、文案生成' },
  { id: 'image', label: '图片生成', icon: ImageIcon, color: 'purple', desc: '用于文生图、图生图、变体' },
  { id: 'video', label: '视频生成', icon: Video, color: 'orange', desc: '用于文生视频、图生视频' },
];

const API_MODES = [
  { value: 'chat', label: 'Chat Completions', desc: '/v1/chat/completions' },
  { value: 'images', label: 'Images API', desc: '/v1/images/generations' },
  { value: 'custom', label: '自定义端点', desc: '自行填写完整 URL' },
];

const IMAGE_SIZES = ['256x256', '512x512', '1024x1024', '1024x1792', '1792x1024'];

// ── Recommended presets ────────────────────────────
interface Preset {
  name: string;
  tier: 'free' | 'cheap' | 'pro';
  price: string;
  site: string;
  config: Partial<ProviderConfig>;
  note: string;
}

const PRESETS: Record<TabId, Preset[]> = {
  image: [
    {
      name: '智谱 CogView-4',
      tier: 'cheap', price: '¥0.06/张', site: 'https://open.bigmodel.cn',
      note: '智谱 AI，国内直连，支持中文 prompt，性价比高',
      config: { baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'cogView-4-250304', apiMode: 'images', extra: { imageSize: '1024x1024', quality: 'standard' } },
    },
    {
      name: '智谱 GLM-Image',
      tier: 'cheap', price: '¥0.10/张', site: 'https://open.bigmodel.cn',
      note: '智谱旗舰图片模型，擅长海报/文字排版/科普图',
      config: { baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-image', apiMode: 'images', extra: { imageSize: '1024x1024', quality: 'standard' } },
    },
    {
      name: 'SiliconFlow FLUX.1-schnell',
      tier: 'free', price: '免费额度', site: 'https://siliconflow.cn',
      note: '硅基流动，注册送额度，国内直连，速度快',
      config: { baseUrl: 'https://api.siliconflow.cn/v1', model: 'black-forest-labs/FLUX.1-schnell', apiMode: 'images', extra: { imageSize: '1024x1024', quality: 'standard' } },
    },
    {
      name: 'SiliconFlow Stable Diffusion 3',
      tier: 'cheap', price: '~¥0.02/张', site: 'https://siliconflow.cn',
      note: '硅基流动 SD3，高质量，性价比高',
      config: { baseUrl: 'https://api.siliconflow.cn/v1', model: 'stabilityai/stable-diffusion-3-medium', apiMode: 'images', extra: { imageSize: '1024x1024', quality: 'standard' } },
    },
    {
      name: 'OpenAI GPT-Image-1',
      tier: 'pro', price: '$0.04/张 (1024)', site: 'https://platform.openai.com',
      note: '官方图片模型，效果顶级，需要 OpenAI Key',
      config: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-image-1', apiMode: 'images', extra: { imageSize: '1024x1024', quality: 'standard' } },
    },
    {
      name: 'OpenAI DALL-E 3',
      tier: 'pro', price: '$0.04/张 (1024)', site: 'https://platform.openai.com',
      note: '经典图片模型，效果稳定',
      config: { baseUrl: 'https://api.openai.com/v1', model: 'dall-e-3', apiMode: 'images', extra: { imageSize: '1024x1024', quality: 'standard' } },
    },
    {
      name: 'Fal.ai FLUX.2 Pro',
      tier: 'pro', price: '$0.05/张', site: 'https://fal.ai',
      note: '顶级质量，与 GPT-Image 并列第一',
      config: { baseUrl: 'https://fal.run/fal-ai', model: 'flux-pro/v1.1-ultra', apiMode: 'custom', extra: { imageSize: '1024x1024' } },
    },
    {
      name: 'Google Imagen 4 (via Vertex)',
      tier: 'pro', price: '$0.02~0.06/张', site: 'https://cloud.google.com/vertex-ai',
      note: 'Google 最新图片模型，质量优秀',
      config: { baseUrl: '', model: 'imagen-4.0-generate-001', apiMode: 'custom', extra: { imageSize: '1024x1024' } },
    },
  ],
  video: [
    {
      name: 'Kling 可灵 3.0 (via FAL)',
      tier: 'cheap', price: '$0.07/秒', site: 'https://fal.ai',
      note: '性价比最高，支持 5 分钟长视频，4K 输出',
      config: { baseUrl: 'https://fal.run/fal-ai', model: 'kling-video/v2/standard/text-to-video', apiMode: 'custom', extra: { duration: 5, resolution: '1024x576' } },
    },
    {
      name: 'MiniMax 海螺视频',
      tier: 'cheap', price: '¥0.3/秒', site: 'https://www.minimaxi.com',
      note: '国产最强之一，速度快，动漫风格优秀',
      config: { baseUrl: 'https://api.minimax.chat/v1', model: 'video-01', apiMode: 'custom', extra: { duration: 5, resolution: '1024x576' } },
    },
    {
      name: 'Runway Gen-4',
      tier: 'pro', price: '$0.10/秒', site: 'https://app.runwayml.com',
      note: '行业标杆，专业级质量，镜头控制精准',
      config: { baseUrl: 'https://api.dev.runwayml.com/v1', model: 'gen4_turbo', apiMode: 'custom', extra: { duration: 10, resolution: '1024x576' } },
    },
    {
      name: 'Pika 2.2',
      tier: 'cheap', price: '$0.07/秒', site: 'https://pika.art',
      note: '入门级价格，适合短片段',
      config: { baseUrl: 'https://api.pika.art/v1', model: 'pika-2.2', apiMode: 'custom', extra: { duration: 4, resolution: '1024x576' } },
    },
    {
      name: 'Google Veo 3.1',
      tier: 'pro', price: '$0.40/秒', site: 'https://cloud.google.com/vertex-ai',
      note: '最强画质，物理模拟，原生音频同步',
      config: { baseUrl: '', model: 'veo-3.1', apiMode: 'custom', extra: { duration: 8, resolution: '1024x576' } },
    },
    {
      name: 'Wan 2.6（开源自部署）',
      tier: 'free', price: '免费（需 GPU）', site: 'https://github.com/Wan-Video/Wan2.6',
      note: '开源模型，可本地部署，A100 推荐',
      config: { baseUrl: 'http://localhost:8000/v1', model: 'wan-2.6', apiMode: 'custom', extra: { duration: 5, resolution: '1024x576' } },
    },
  ],
  text: [
    {
      name: '当前本地 GPT-5.4',
      tier: 'free', price: '本地', site: '',
      note: '使用你已有的本地 API',
      config: { baseUrl: 'http://127.0.0.1:8317/v1', model: 'gpt-5.4', apiMode: 'chat', extra: { maxTokens: 4096 } },
    },
    {
      name: 'SiliconFlow Qwen3 (免费)',
      tier: 'free', price: '免费', site: 'https://siliconflow.cn',
      note: '硅基流动免费模型，国内直连',
      config: { baseUrl: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen3-8B', apiMode: 'chat', extra: { maxTokens: 4096 } },
    },
    {
      name: 'OpenAI GPT-4o',
      tier: 'pro', price: '$2.5/M tokens', site: 'https://platform.openai.com',
      note: '多模态旗舰，综合能力最强',
      config: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o', apiMode: 'chat', extra: { maxTokens: 4096 } },
    },
  ],
};

function makeDefault(): Record<TabId, ProviderConfig> {
  return {
    text: { enabled: true, baseUrl: 'http://127.0.0.1:8317/v1', apiKey: '', model: 'gpt-5.4', apiMode: 'chat', extra: { maxTokens: 4096 } },
    image: { enabled: true, baseUrl: 'http://127.0.0.1:8317/v1', apiKey: '', model: 'gpt-5.4', apiMode: 'chat', extra: { imageSize: '1024x1024', quality: 'standard' } },
    video: { enabled: false, baseUrl: '', apiKey: '', model: '', apiMode: 'chat', extra: {} },
  };
}

export default function SettingsPage() {
  const [pageSection, setPageSection] = useState<PageSection>('providers');
  const [configs, setConfigs] = useState<Record<TabId, ProviderConfig>>(makeDefault());
  const [activeTab, setActiveTab] = useState<TabId>('image');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [showKeys, setShowKeys] = useState<Record<TabId, boolean>>({ text: false, image: false, video: false });
  const [showBackupKeys, setShowBackupKeys] = useState<Record<TabId, boolean>>({ text: false, image: false, video: false });
  const [testingTab, setTestingTab] = useState<TabId | null>(null);
  const [testResults, setTestResults] = useState<Record<string, TestResult>>({});
  const [showPresets, setShowPresets] = useState(true);

  useEffect(() => {
    fetch('/api/settings')
      .then((r) => r.json())
      .then((data) => {
        if (data && !data.error) {
          const next = makeDefault();
          for (const tid of ['text', 'image', 'video'] as TabId[]) {
            if (data[tid]) {
              next[tid] = {
                enabled: data[tid].enabled ?? next[tid].enabled,
                baseUrl: data[tid].baseUrl || next[tid].baseUrl,
                apiKey: data[tid].apiKey ?? next[tid].apiKey,
                model: data[tid].model || next[tid].model,
                apiMode: data[tid].apiMode || next[tid].apiMode,
                extra: data[tid].extra || next[tid].extra,
              };
            }
          }
          setConfigs(next);
        }
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const current = configs[activeTab];

  const updateField = (field: keyof ProviderConfig, value: any) => {
    setConfigs((prev) => ({ ...prev, [activeTab]: { ...prev[activeTab], [field]: value } }));
    setSaved(false);
  };

  const updateExtra = (key: string, value: any) => {
    setConfigs((prev) => ({
      ...prev,
      [activeTab]: { ...prev[activeTab], extra: { ...prev[activeTab].extra, [key]: value } },
    }));
    setSaved(false);
  };

  const handleSave = useCallback(async () => {
    setSaving(true);
    setSaved(false);
    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(configs),
      });
      if (res.ok) { setSaved(true); setTimeout(() => setSaved(false), 3000); }
    } catch (err) { console.error('Save error:', err); }
    finally { setSaving(false); }
  }, [configs]);

  const handleTest = useCallback(async (tab: TabId) => {
    const cfg = configs[tab];
    if (!cfg.baseUrl) return;
    setTestingTab(tab);
    setTestResults((prev) => { const n = { ...prev }; delete n[tab]; return n; });
    try {
      const res = await fetch('/api/settings/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          baseUrl: cfg.baseUrl,
          apiKey: cfg.apiKey,
          apiMode: cfg.apiMode,
          model: cfg.model,
          extra: cfg.extra,
        }),
      });
      const data = await res.json();
      setTestResults((prev) => ({ ...prev, [tab]: data }));
    } catch {
      setTestResults((prev) => ({ ...prev, [tab]: { success: false, message: '网络请求失败' } }));
    } finally { setTestingTab(null); }
  }, [configs]);

  const applyPreset = (preset: Preset) => {
    const cfg = preset.config;
    setConfigs((prev) => ({
      ...prev,
      [activeTab]: {
        ...prev[activeTab],
        enabled: true,
        baseUrl: cfg.baseUrl ?? prev[activeTab].baseUrl,
        apiKey: cfg.apiKey ?? prev[activeTab].apiKey,
        model: cfg.model ?? prev[activeTab].model,
        apiMode: cfg.apiMode ?? prev[activeTab].apiMode,
        extra: { ...prev[activeTab].extra, ...cfg.extra },
      },
    }));
    setSaved(false);
    setTestResults((prev) => { const n = { ...prev }; delete n[activeTab]; return n; });
  };

  const handleCopyFrom = (from: TabId) => {
    const src = configs[from];
    setConfigs((prev) => ({
      ...prev,
      [activeTab]: { ...prev[activeTab], baseUrl: src.baseUrl, apiKey: src.apiKey, model: src.model, apiMode: src.apiMode },
    }));
    setSaved(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-indigo-500/30 border-t-indigo-500 rounded-full animate-spin" />
      </div>
    );
  }

  const testResult = testResults[activeTab];
  const tabMeta = TABS.find((t) => t.id === activeTab)!;
  const shouldShowBaseUrlHint = shouldWarnMissingV1(current.baseUrl, current.apiMode);
  const shouldShowBackupBaseUrlHint = shouldWarnMissingV1(current.extra.backupBaseUrl || '', current.apiMode);

  return (
    <div className="min-h-screen bg-gray-950">
      <div className="max-w-5xl mx-auto px-6 py-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <Link href="/" className="p-2 rounded-lg hover:bg-gray-800 text-gray-400 transition-colors">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center">
                <Sparkles className="w-4 h-4 text-white" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-white">
                  {pageSection === 'providers' ? 'AI 服务配置' : '漫剧提示词'}
                </h1>
                <p className="text-xs text-gray-500">
                  {pageSection === 'providers' ? '为文字、图片、视频分别配置 API' : '管理AI漫剧专用提示词模板，优化生成效果'}
                </p>
              </div>
            </div>
          </div>
          {pageSection === 'providers' && (
            <button
              onClick={handleSave}
              disabled={saving}
              className={cn(
                'flex items-center gap-1.5 px-5 py-2.5 rounded-lg text-sm font-medium transition-all',
                saved ? 'bg-green-600 text-white' : 'bg-indigo-600 text-white hover:bg-indigo-500'
              )}
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : saved ? <CheckCircle2 className="w-4 h-4" /> : <Save className="w-4 h-4" />}
              {saving ? '保存中...' : saved ? '已保存' : '保存全部'}
            </button>
          )}
        </div>

        {/* Top-level Section Navigation */}
        <div className="flex gap-2 mb-6">
          <button
            onClick={() => setPageSection('providers')}
            className={cn(
              'flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium transition-all border',
              pageSection === 'providers'
                ? 'border-indigo-500 bg-indigo-500/10 text-indigo-300'
                : 'border-gray-800 bg-gray-900/50 text-gray-400 hover:border-gray-700 hover:text-gray-300'
            )}
          >
            <Server className="w-4 h-4" />
            AI 服务配置
          </button>
          <button
            onClick={() => setPageSection('prompts')}
            className={cn(
              'flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium transition-all border',
              pageSection === 'prompts'
                ? 'border-purple-500 bg-purple-500/10 text-purple-300'
                : 'border-gray-800 bg-gray-900/50 text-gray-400 hover:border-gray-700 hover:text-gray-300'
            )}
          >
            <ScrollText className="w-4 h-4" />
            漫剧提示词
          </button>
        </div>

        {/* Prompt Manager Section */}
        {pageSection === 'prompts' && <PromptManager />}

        {/* Provider Config Section */}
        {pageSection === 'providers' && <>

        {/* Provider Tabs */}
        <div className="flex gap-2 mb-6">
          {TABS.map((tab) => {
            const cfg = configs[tab.id];
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'flex-1 relative flex items-center gap-2.5 px-4 py-3 rounded-xl border transition-all text-left',
                  activeTab === tab.id
                    ? `border-${tab.color}-500 bg-${tab.color}-500/10`
                    : 'border-gray-800 bg-gray-900/50 hover:border-gray-700'
                )}
                style={activeTab === tab.id ? {
                  borderColor: tab.color === 'blue' ? '#3b82f6' : tab.color === 'purple' ? '#a855f7' : '#f97316',
                  backgroundColor: tab.color === 'blue' ? 'rgba(59,130,246,0.08)' : tab.color === 'purple' ? 'rgba(168,85,247,0.08)' : 'rgba(249,115,22,0.08)',
                } : {}}
              >
                <tab.icon className="w-4 h-4" style={{ color: tab.color === 'blue' ? '#60a5fa' : tab.color === 'purple' ? '#c084fc' : '#fb923c' }} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-gray-200">{tab.label}</div>
                  <div className="text-[10px] text-gray-500 truncate">{cfg.model || '未配置'}</div>
                </div>
                <div className={cn('w-2 h-2 rounded-full flex-shrink-0', cfg.enabled ? 'bg-green-400' : 'bg-gray-600')} />
              </button>
            );
          })}
        </div>

        {/* Active Tab Content */}
        <div className="space-y-5">
          {/* Enable Toggle + Copy */}
          <div className="flex items-center justify-between">
            <button
              onClick={() => updateField('enabled', !current.enabled)}
              className="flex items-center gap-2 text-sm"
            >
              {current.enabled
                ? <ToggleRight className="w-6 h-6 text-green-400" />
                : <ToggleLeft className="w-6 h-6 text-gray-600" />}
              <span className={current.enabled ? 'text-green-400' : 'text-gray-500'}>
                {current.enabled ? '已启用' : '已禁用'}
              </span>
            </button>
            <div className="flex items-center gap-2">
              {TABS.filter((t) => t.id !== activeTab).map((t) => (
                <button
                  key={t.id}
                  onClick={() => handleCopyFrom(t.id)}
                  className="text-xs text-gray-500 hover:text-gray-300 px-2 py-1 rounded hover:bg-gray-800 transition-colors"
                >
                  复制自「{t.label}」
                </button>
              ))}
            </div>
          </div>

          {/* Recommended Presets */}
          {PRESETS[activeTab] && PRESETS[activeTab].length > 0 && (
            <section className="rounded-xl border border-indigo-500/20 bg-indigo-500/5 overflow-hidden">
              <button
                onClick={() => setShowPresets(!showPresets)}
                className="w-full px-5 py-3 flex items-center gap-2 text-left"
              >
                <Wand2 className="w-4 h-4 text-indigo-400" />
                <h2 className="text-sm font-semibold text-indigo-300 flex-1">推荐配置（点击一键填入）</h2>
                {showPresets ? <ChevronUp className="w-4 h-4 text-gray-500" /> : <ChevronDown className="w-4 h-4 text-gray-500" />}
              </button>
              {showPresets && (
                <div className="px-4 pb-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {PRESETS[activeTab].map((preset) => (
                    <button
                      key={preset.name}
                      onClick={() => applyPreset(preset)}
                      className="relative text-left p-3 rounded-lg border border-gray-800 bg-gray-900/80 hover:border-indigo-500/40 hover:bg-indigo-500/5 transition-all group"
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-sm font-medium text-gray-200 truncate flex-1">{preset.name}</span>
                        <span className={cn(
                          'px-1.5 py-0.5 rounded text-[10px] font-medium flex-shrink-0',
                          preset.tier === 'free' ? 'bg-green-500/15 text-green-400 border border-green-500/20' :
                          preset.tier === 'cheap' ? 'bg-yellow-500/15 text-yellow-400 border border-yellow-500/20' :
                          'bg-purple-500/15 text-purple-400 border border-purple-500/20'
                        )}>
                          {preset.tier === 'free' ? '免费' : preset.tier === 'cheap' ? '低价' : '专业'}
                        </span>
                      </div>
                      <div className="text-[11px] text-gray-500 mb-1.5">{preset.note}</div>
                      <div className="flex items-center gap-3 text-[10px] text-gray-600">
                        <span className="font-mono">{preset.price}</span>
                        <span className="font-mono">{preset.config.apiMode}</span>
                        {preset.site && (
                          <a
                            href={preset.site}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="flex items-center gap-0.5 text-indigo-500 hover:text-indigo-400"
                          >
                            官网 <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
                      </div>
                      <div className="absolute inset-0 rounded-lg border-2 border-indigo-500 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none" />
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Connection */}
          <section className="rounded-xl border border-gray-800 bg-gray-900/50 overflow-hidden">
            <div className="px-5 py-3 border-b border-gray-800 flex items-center gap-2">
              <Server className="w-4 h-4 text-indigo-400" />
              <h2 className="text-sm font-semibold text-gray-200">连接配置</h2>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-gray-400 mb-1.5">
                  <Server className="w-3 h-3" /> API Base URL
                </label>
                <input
                  type="text"
                  value={current.baseUrl}
                  onChange={(e) => updateField('baseUrl', e.target.value)}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-sm text-gray-200 outline-none focus:border-indigo-500 transition-all font-mono"
                  placeholder="http://127.0.0.1:8317/v1"
                />
                {shouldShowBaseUrlHint && (
                  <p className="mt-2 text-xs text-amber-300">
                    这个 67.si 网关在当前模式下应填写到
                    <code className="bg-gray-800 px-1 rounded ml-1">https://api.67.si/v1</code>，
                    保存时会自动补上 <code className="bg-gray-800 px-1 rounded">/v1</code>。
                  </p>
                )}
              </div>
              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-gray-400 mb-1.5">
                  <Key className="w-3 h-3" /> API Key
                </label>
                <div className="relative">
                  <input
                    type={showKeys[activeTab] ? 'text' : 'password'}
                    value={current.apiKey}
                    onChange={(e) => updateField('apiKey', e.target.value)}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 pr-10 text-sm text-gray-200 outline-none focus:border-indigo-500 transition-all font-mono"
                    placeholder="sk-..."
                  />
                  <button
                    type="button"
                    onClick={() => setShowKeys((p) => ({ ...p, [activeTab]: !p[activeTab] }))}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300"
                  >
                    {showKeys[activeTab] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-gray-400 mb-1.5">
                  <Server className="w-3 h-3" /> 备用 API Base URL（可选）
                </label>
                <input
                  type="text"
                  value={current.extra.backupBaseUrl || ''}
                  onChange={(e) => updateExtra('backupBaseUrl', e.target.value)}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-sm text-gray-200 outline-none focus:border-indigo-500 transition-all font-mono"
                  placeholder="主地址失败时自动切到这个地址"
                />
                {shouldShowBackupBaseUrlHint && (
                  <p className="mt-2 text-xs text-amber-300">
                    这个备用 67.si 网关在当前模式下应填写到
                    <code className="bg-gray-800 px-1 rounded ml-1">https://api.67.si/v1</code>，
                    保存时会自动补上 <code className="bg-gray-800 px-1 rounded">/v1</code>。
                  </p>
                )}
              </div>
              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-gray-400 mb-1.5">
                  <Key className="w-3 h-3" /> 备用 API Key（可选）
                </label>
                <div className="relative">
                  <input
                    type={showBackupKeys[activeTab] ? 'text' : 'password'}
                    value={current.extra.backupApiKey || ''}
                    onChange={(e) => updateExtra('backupApiKey', e.target.value)}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 pr-10 text-sm text-gray-200 outline-none focus:border-indigo-500 transition-all font-mono"
                    placeholder="不填则沿用主 API Key"
                  />
                  <button
                    type="button"
                    onClick={() => setShowBackupKeys((p) => ({ ...p, [activeTab]: !p[activeTab] }))}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300"
                  >
                    {showBackupKeys[activeTab] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="mt-2 text-xs text-gray-500">只有主地址失败时才会自动切到备用地址。</p>
              </div>
              {/* Test */}
              <div className="pt-1">
                <button
                  onClick={() => handleTest(activeTab)}
                  disabled={testingTab === activeTab || !current.baseUrl}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-gray-800 border border-gray-700 text-sm text-gray-300 hover:border-gray-600 transition-all disabled:opacity-50"
                >
                  {testingTab === activeTab ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4 text-yellow-400" />}
                  {testingTab === activeTab ? '测试中...' : '测试连接'}
                </button>
                {testResult && (
                  <div className={cn('mt-3 rounded-lg border p-3', testResult.success ? 'bg-green-500/5 border-green-500/20' : 'bg-red-500/5 border-red-500/20')}>
                    <div className="flex items-start gap-2">
                      {testResult.success ? <CheckCircle2 className="w-4 h-4 text-green-400 mt-0.5" /> : <XCircle className="w-4 h-4 text-red-400 mt-0.5" />}
                      <div className="flex-1 min-w-0">
                        <p className={cn('text-sm', testResult.success ? 'text-green-300' : 'text-red-300')}>{testResult.message}</p>
                        {testResult.details && testResult.details.length > 0 && (
                          <div className="mt-2 space-y-1">
                            {testResult.details.map((detail, index) => (
                              <p key={`${detail}-${index}`} className="text-xs text-gray-400 break-all">{detail}</p>
                            ))}
                          </div>
                        )}
                        {testResult.models && testResult.models.length > 0 && (
                          <div className="mt-2">
                            <p className="text-xs text-gray-500 mb-1">可用模型（点击选用）：</p>
                            <div className="flex flex-wrap gap-1.5">
                              {testResult.models.map((m) => (
                                <button
                                  key={m}
                                  onClick={() => updateField('model', m)}
                                  className={cn(
                                    'px-2 py-0.5 rounded text-xs font-mono transition-colors',
                                    m === current.model
                                      ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                                      : 'bg-gray-800 text-gray-400 border border-gray-700 hover:border-gray-500'
                                  )}
                                >
                                  {m}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Model */}
          <section className="rounded-xl border border-gray-800 bg-gray-900/50 overflow-hidden">
            <div className="px-5 py-3 border-b border-gray-800 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-purple-400" />
              <h2 className="text-sm font-semibold text-gray-200">模型配置</h2>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="text-xs font-medium text-gray-400 mb-1.5 block">模型名称</label>
                <input
                  type="text"
                  value={current.model}
                  onChange={(e) => updateField('model', e.target.value)}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-sm text-gray-200 outline-none focus:border-indigo-500 transition-all font-mono"
                  placeholder="gpt-5.4"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-gray-400 mb-1.5 block">API 调用模式</label>
                <div className="grid grid-cols-3 gap-2">
                  {API_MODES.map((mode) => (
                    <button
                      key={mode.value}
                      onClick={() => updateField('apiMode', mode.value)}
                      className={cn(
                        'relative p-3 rounded-lg border text-left transition-all',
                        current.apiMode === mode.value
                          ? 'border-indigo-500 bg-indigo-500/10'
                          : 'border-gray-700 bg-gray-800 hover:border-gray-600'
                      )}
                    >
                      <div className="text-xs font-medium text-gray-200 mb-0.5">{mode.label}</div>
                      <div className="text-[10px] text-gray-500 font-mono">{mode.desc}</div>
                      {current.apiMode === mode.value && <div className="absolute top-2 right-2 w-1.5 h-1.5 rounded-full bg-indigo-400" />}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Extra params per type */}
          {activeTab === 'text' && (
            <section className="rounded-xl border border-gray-800 bg-gray-900/50 overflow-hidden">
              <div className="px-5 py-3 border-b border-gray-800 flex items-center gap-2">
                <Type className="w-4 h-4 text-blue-400" />
                <h2 className="text-sm font-semibold text-gray-200">文字生成参数</h2>
              </div>
              <div className="p-5 space-y-4">
                <div>
                  <label className="text-xs font-medium text-gray-400 mb-1.5 block">Max Tokens</label>
                  <input
                    type="number"
                    value={current.extra.maxTokens || 4096}
                    onChange={(e) => updateExtra('maxTokens', parseInt(e.target.value) || 4096)}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-sm text-gray-200 outline-none focus:border-indigo-500 transition-all font-mono"
                    min={256} max={32768} step={256}
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-400 mb-1.5 block">系统提示词（可选）</label>
                  <textarea
                    value={current.extra.systemPrompt || ''}
                    onChange={(e) => updateExtra('systemPrompt', e.target.value)}
                    rows={3}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-sm text-gray-200 outline-none focus:border-indigo-500 transition-all resize-none"
                    placeholder="例如：你是一个创意写作助手..."
                  />
                </div>
              </div>
            </section>
          )}

          {activeTab === 'image' && (
            <section className="rounded-xl border border-gray-800 bg-gray-900/50 overflow-hidden">
              <div className="px-5 py-3 border-b border-gray-800 flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-purple-400" />
                <h2 className="text-sm font-semibold text-gray-200">图片生成参数</h2>
              </div>
              <div className="p-5 space-y-4">
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-medium text-gray-400 mb-1.5">
                    <Maximize2 className="w-3 h-3" /> 图片尺寸
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {IMAGE_SIZES.map((size) => (
                      <button
                        key={size}
                        onClick={() => updateExtra('imageSize', size)}
                        className={cn(
                          'px-3 py-1.5 rounded-lg text-xs font-mono transition-all',
                          (current.extra.imageSize || '1024x1024') === size
                            ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                            : 'bg-gray-800 text-gray-400 border border-gray-700 hover:border-gray-600'
                        )}
                      >
                        {size}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-medium text-gray-400 mb-1.5">
                    <Star className="w-3 h-3" /> 生成质量
                  </label>
                  <div className="flex gap-2">
                    {['standard', 'hd'].map((q) => (
                      <button
                        key={q}
                        onClick={() => updateExtra('quality', q)}
                        className={cn(
                          'px-4 py-2 rounded-lg text-sm transition-all',
                          (current.extra.quality || 'standard') === q
                            ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                            : 'bg-gray-800 text-gray-400 border border-gray-700 hover:border-gray-600'
                        )}
                      >
                        {q === 'standard' ? '标准' : '高清'}
                      </button>
                    ))}
                  </div>
                </div>
                {current.apiMode === 'chat' && (
                  <div>
                    <label className="text-xs font-medium text-gray-400 mb-1.5 block">图片生成提示词前缀（可选）</label>
                    <textarea
                      value={current.extra.promptPrefix || ''}
                      onChange={(e) => updateExtra('promptPrefix', e.target.value)}
                      rows={2}
                      className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-sm text-gray-200 outline-none focus:border-indigo-500 transition-all resize-none"
                      placeholder="例如：Generate an image: "
                    />
                  </div>
                )}
              </div>
            </section>
          )}

          {activeTab === 'video' && (
            <section className="rounded-xl border border-gray-800 bg-gray-900/50 overflow-hidden">
              <div className="px-5 py-3 border-b border-gray-800 flex items-center gap-2">
                <Video className="w-4 h-4 text-orange-400" />
                <h2 className="text-sm font-semibold text-gray-200">视频生成参数</h2>
              </div>
              <div className="p-5 space-y-4">
                <div>
                  <label className="text-xs font-medium text-gray-400 mb-1.5 block">视频时长（秒）</label>
                  <input
                    type="number"
                    value={current.extra.duration || 5}
                    onChange={(e) => updateExtra('duration', parseInt(e.target.value) || 5)}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-2.5 text-sm text-gray-200 outline-none focus:border-indigo-500 transition-all font-mono"
                    min={1} max={60}
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-400 mb-1.5 block">分辨率</label>
                  <div className="flex flex-wrap gap-2">
                    {['512x512', '768x768', '1024x576', '576x1024'].map((r) => (
                      <button
                        key={r}
                        onClick={() => updateExtra('resolution', r)}
                        className={cn(
                          'px-3 py-1.5 rounded-lg text-xs font-mono transition-all',
                          (current.extra.resolution || '512x512') === r
                            ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                            : 'bg-gray-800 text-gray-400 border border-gray-700 hover:border-gray-600'
                        )}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Hint */}
          <section className="rounded-xl border border-gray-800/50 bg-gray-900/30 p-4">
            <div className="flex items-start gap-3">
              <Info className="w-4 h-4 text-gray-500 mt-0.5 flex-shrink-0" />
              <div className="text-xs text-gray-500 space-y-1.5">
                <p><strong className="text-gray-400">快速上手</strong>：点击上方推荐卡片一键填入配置，只需补上 API Key 即可使用。</p>
                <p><strong className="text-gray-400">图片推荐</strong>：SiliconFlow 注册送额度，国内直连；OpenAI gpt-image-1 / DALL-E 3 效果最好。</p>
                <p><strong className="text-gray-400">视频推荐</strong>：可灵 Kling 性价比最高（$0.07/秒），Runway 专业级，Google Veo 画质最强。</p>
                <p><strong className="text-gray-400">API 模式</strong>：<code className="bg-gray-800 px-1 rounded">Images API</code> 用于 DALL-E/SD 类模型；<code className="bg-gray-800 px-1 rounded">Chat</code> 用于多模态模型；<code className="bg-gray-800 px-1 rounded">自定义</code> 用于非 OpenAI 格式的服务。</p>
              </div>
            </div>
          </section>
        </div>

        </>}
      </div>
    </div>
  );
}
