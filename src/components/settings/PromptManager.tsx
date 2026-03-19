'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Plus, Trash2, Save, Loader2, CheckCircle2, ChevronDown, ChevronUp,
  ToggleLeft, ToggleRight, Copy, Wand2, LayoutGrid, User, Mountain,
  Palette, FileText, Edit3, X, Info, Sparkles, RotateCcw,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { PROMPT_CATEGORIES, type PromptCategory } from '@/lib/prompt-templates';

interface PromptTemplate {
  id: string;
  name: string;
  category: PromptCategory;
  description: string;
  systemPrompt: string;
  promptTemplate: string;
  negativePrompt: string;
  stylePrefix: string;
  enabled: boolean;
  isBuiltIn: boolean;
  sortOrder: number;
}

const CATEGORY_ICONS: Record<string, typeof Wand2> = {
  text_enhance: Wand2,
  storyboard: LayoutGrid,
  character: User,
  scene: Mountain,
  image_style: Palette,
  general: FileText,
};

const CATEGORY_FILTERS: { id: PromptCategory | 'all'; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'text_enhance', label: '文案优化' },
  { id: 'storyboard', label: '分镜脚本' },
  { id: 'character', label: '角色设计' },
  { id: 'scene', label: '场景构建' },
  { id: 'image_style', label: '画风风格' },
  { id: 'general', label: '通用' },
];

function EmptyEditor() {
  return (
    <div className="flex-1 flex items-center justify-center text-gray-500">
      <div className="text-center">
        <Sparkles className="w-12 h-12 mx-auto mb-3 opacity-30" />
        <p className="text-sm">选择左侧模板进行编辑</p>
        <p className="text-xs mt-1 text-gray-600">或点击「新建模板」创建自定义提示词</p>
      </div>
    </div>
  );
}

export function PromptManager() {
  const [templates, setTemplates] = useState<PromptTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const [filterCategory, setFilterCategory] = useState<PromptCategory | 'all'>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<PromptTemplate>>({});
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    system: true, template: true, style: false,
  });

  const fetchTemplates = useCallback(async () => {
    try {
      const res = await fetch('/api/prompts');
      const data = await res.json();
      if (Array.isArray(data)) setTemplates(data);
    } catch (err) {
      console.error('Fetch templates error:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchTemplates(); }, [fetchTemplates]);

  const filtered = filterCategory === 'all'
    ? templates
    : templates.filter((t) => t.category === filterCategory);

  const startEdit = (t: PromptTemplate) => {
    setEditingId(t.id);
    setEditForm({ ...t });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditForm({});
  };

  const handleSave = async () => {
    if (!editingId || !editForm) return;
    setSaving(true);
    setSaved(false);
    try {
      const res = await fetch('/api/prompts', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: editingId, ...editForm }),
      });
      if (res.ok) {
        const updated = await res.json();
        setTemplates((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
      }
    } catch (err) {
      console.error('Save error:', err);
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (t: PromptTemplate) => {
    try {
      const res = await fetch('/api/prompts', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: t.id, enabled: !t.enabled }),
      });
      if (res.ok) {
        setTemplates((prev) => prev.map((item) =>
          item.id === t.id ? { ...item, enabled: !item.enabled } : item
        ));
        if (editingId === t.id) {
          setEditForm((prev) => ({ ...prev, enabled: !t.enabled }));
        }
      }
    } catch (err) {
      console.error('Toggle error:', err);
    }
  };

  const handleCreate = async () => {
    try {
      const res = await fetch('/api/prompts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: '新建自定义模板',
          category: filterCategory === 'all' ? 'general' : filterCategory,
        }),
      });
      if (res.ok) {
        const created = await res.json();
        setTemplates((prev) => [...prev, created]);
        startEdit(created);
      }
    } catch (err) {
      console.error('Create error:', err);
    }
  };

  const handleDuplicate = async (t: PromptTemplate) => {
    try {
      const res = await fetch('/api/prompts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...t,
          id: undefined,
          name: `${t.name}（副本）`,
          isBuiltIn: false,
        }),
      });
      if (res.ok) {
        const created = await res.json();
        setTemplates((prev) => [...prev, created]);
        startEdit(created);
      }
    } catch (err) {
      console.error('Duplicate error:', err);
    }
  };

  const handleDelete = async (t: PromptTemplate) => {
    if (t.isBuiltIn) {
      await handleToggle(t);
      return;
    }
    try {
      const res = await fetch(`/api/prompts?id=${t.id}`, { method: 'DELETE' });
      if (res.ok) {
        setTemplates((prev) => prev.filter((item) => item.id !== t.id));
        if (editingId === t.id) cancelEdit();
      }
    } catch (err) {
      console.error('Delete error:', err);
    }
  };

  const handleResetBuiltIn = async () => {
    try {
      const builtInIds = templates.filter((t) => t.isBuiltIn).map((t) => t.id);
      for (const id of builtInIds) {
        await fetch(`/api/prompts?id=${id}`, { method: 'DELETE' }).catch(() => {});
      }
      await prismaDeleteBuiltIn();
      await fetchTemplates();
    } catch (err) {
      console.error('Reset error:', err);
    }
  };

  const toggleSection = (key: string) => {
    setExpandedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const editingTemplate = editingId ? templates.find((t) => t.id === editingId) : null;
  const isImageStyle = editForm.category === 'image_style';

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-8 h-8 border-2 border-indigo-500/30 border-t-indigo-500 rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex gap-5 min-h-[600px]">
      {/* ── Left: Template List ── */}
      <div className="w-[340px] flex-shrink-0 space-y-4">
        {/* Category Filter */}
        <div className="flex flex-wrap gap-1.5">
          {CATEGORY_FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilterCategory(f.id)}
              className={cn(
                'px-2.5 py-1 rounded-lg text-xs transition-all',
                filterCategory === f.id
                  ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                  : 'bg-gray-800 text-gray-400 border border-gray-700 hover:border-gray-600'
              )}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Actions */}
        <div className="flex gap-2">
          <button
            onClick={handleCreate}
            className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 text-sm text-white font-medium hover:bg-indigo-500 transition-colors"
          >
            <Plus className="w-4 h-4" /> 新建模板
          </button>
        </div>

        {/* Template Cards */}
        <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
          {filtered.length === 0 && (
            <div className="text-center py-8 text-gray-500 text-sm">
              该分类暂无模板
            </div>
          )}
          {filtered.map((t) => {
            const catConfig = PROMPT_CATEGORIES[t.category as PromptCategory];
            const CatIcon = CATEGORY_ICONS[t.category] || FileText;
            const isActive = editingId === t.id;

            return (
              <div
                key={t.id}
                onClick={() => startEdit(t)}
                className={cn(
                  'relative group p-3 rounded-xl border cursor-pointer transition-all',
                  isActive
                    ? 'border-indigo-500 bg-indigo-500/10'
                    : 'border-gray-800 bg-gray-900/50 hover:border-gray-700',
                  !t.enabled && 'opacity-50'
                )}
              >
                <div className="flex items-start gap-2.5">
                  <div
                    className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5"
                    style={{ backgroundColor: `${catConfig?.color || '#6b7280'}15` }}
                  >
                    <CatIcon className="w-4 h-4" style={{ color: catConfig?.color || '#6b7280' }} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-gray-200 truncate">{t.name}</span>
                      {t.isBuiltIn && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] bg-gray-700 text-gray-400 flex-shrink-0">
                          内置
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-gray-500 mt-0.5 line-clamp-2">{t.description}</p>
                    <div className="flex items-center gap-2 mt-1.5">
                      <span
                        className="px-1.5 py-0.5 rounded text-[10px] border"
                        style={{
                          backgroundColor: `${catConfig?.color || '#6b7280'}10`,
                          borderColor: `${catConfig?.color || '#6b7280'}30`,
                          color: catConfig?.color || '#6b7280',
                        }}
                      >
                        {catConfig?.label || t.category}
                      </span>
                      <span className={cn('text-[10px]', t.enabled ? 'text-green-400' : 'text-gray-600')}>
                        {t.enabled ? '已启用' : '已禁用'}
                      </span>
                    </div>
                  </div>
                  {/* Quick actions */}
                  <div className="flex flex-col gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={(e) => { e.stopPropagation(); handleToggle(t); }}
                      className="p-1 rounded hover:bg-gray-700 text-gray-500"
                      title={t.enabled ? '禁用' : '启用'}
                    >
                      {t.enabled ? <ToggleRight className="w-3.5 h-3.5 text-green-400" /> : <ToggleLeft className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); handleDuplicate(t); }}
                      className="p-1 rounded hover:bg-gray-700 text-gray-500"
                      title="复制"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); handleDelete(t); }}
                      className="p-1 rounded hover:bg-gray-700 text-gray-500 hover:text-red-400"
                      title={t.isBuiltIn ? '禁用' : '删除'}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Right: Editor ── */}
      <div className="flex-1 min-w-0">
        {!editingId ? (
          <EmptyEditor />
        ) : (
          <div className="space-y-4">
            {/* Editor Header */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-indigo-400" />
                <h3 className="text-sm font-semibold text-gray-200">编辑模板</h3>
                {editingTemplate?.isBuiltIn && (
                  <span className="px-1.5 py-0.5 rounded text-[10px] bg-amber-500/15 text-amber-400 border border-amber-500/20">
                    内置模板可编辑
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className={cn(
                    'flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-all',
                    saved ? 'bg-green-600 text-white' : 'bg-indigo-600 text-white hover:bg-indigo-500'
                  )}
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : saved ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                  {saving ? '保存中' : saved ? '已保存' : '保存'}
                </button>
                <button onClick={cancelEdit} className="p-2 rounded-lg hover:bg-gray-800 text-gray-400">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Basic Info */}
            <section className="rounded-xl border border-gray-800 bg-gray-900/50 p-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-gray-400 mb-1 block">模板名称</label>
                  <input
                    type="text"
                    value={editForm.name || ''}
                    onChange={(e) => setEditForm((p) => ({ ...p, name: e.target.value }))}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-200 outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-400 mb-1 block">分类</label>
                  <select
                    value={editForm.category || 'general'}
                    onChange={(e) => setEditForm((p) => ({ ...p, category: e.target.value as PromptCategory }))}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-200 outline-none focus:border-indigo-500"
                  >
                    {Object.entries(PROMPT_CATEGORIES).map(([k, v]) => (
                      <option key={k} value={k}>{v.label}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-gray-400 mb-1 block">描述</label>
                <input
                  type="text"
                  value={editForm.description || ''}
                  onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))}
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-200 outline-none focus:border-indigo-500"
                  placeholder="简要描述这个模板的用途..."
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setEditForm((p) => ({ ...p, enabled: !p.enabled }))}
                  className="flex items-center gap-1.5 text-sm"
                >
                  {editForm.enabled
                    ? <ToggleRight className="w-5 h-5 text-green-400" />
                    : <ToggleLeft className="w-5 h-5 text-gray-600" />}
                  <span className={editForm.enabled ? 'text-green-400 text-xs' : 'text-gray-500 text-xs'}>
                    {editForm.enabled ? '已启用' : '已禁用'}
                  </span>
                </button>
              </div>
            </section>

            {/* System Prompt Section */}
            {!isImageStyle && (
              <section className="rounded-xl border border-gray-800 bg-gray-900/50 overflow-hidden">
                <button
                  onClick={() => toggleSection('system')}
                  className="w-full px-4 py-3 flex items-center gap-2 text-left hover:bg-gray-800/50 transition-colors"
                >
                  <Wand2 className="w-4 h-4 text-blue-400" />
                  <span className="text-sm font-semibold text-gray-200 flex-1">系统提示词（System Prompt）</span>
                  {expandedSections.system ? <ChevronUp className="w-4 h-4 text-gray-500" /> : <ChevronDown className="w-4 h-4 text-gray-500" />}
                </button>
                {expandedSections.system && (
                  <div className="px-4 pb-4">
                    <p className="text-[11px] text-gray-500 mb-2">
                      定义AI的角色和行为规则，在每次生成时作为系统消息发送
                    </p>
                    <textarea
                      value={editForm.systemPrompt || ''}
                      onChange={(e) => setEditForm((p) => ({ ...p, systemPrompt: e.target.value }))}
                      rows={8}
                      className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-sm text-gray-200 outline-none focus:border-indigo-500 resize-y font-mono leading-relaxed"
                      placeholder="例如：你是一位专业的AI漫剧文案优化师..."
                    />
                  </div>
                )}
              </section>
            )}

            {/* Prompt Template Section */}
            {!isImageStyle && (
              <section className="rounded-xl border border-gray-800 bg-gray-900/50 overflow-hidden">
                <button
                  onClick={() => toggleSection('template')}
                  className="w-full px-4 py-3 flex items-center gap-2 text-left hover:bg-gray-800/50 transition-colors"
                >
                  <FileText className="w-4 h-4 text-purple-400" />
                  <span className="text-sm font-semibold text-gray-200 flex-1">用户提示词模板</span>
                  {expandedSections.template ? <ChevronUp className="w-4 h-4 text-gray-500" /> : <ChevronDown className="w-4 h-4 text-gray-500" />}
                </button>
                {expandedSections.template && (
                  <div className="px-4 pb-4">
                    <p className="text-[11px] text-gray-500 mb-2">
                      用户输入的文字会替换模板中的 <code className="bg-gray-700 px-1 rounded text-indigo-300">{'{{input}}'}</code>
                    </p>
                    <textarea
                      value={editForm.promptTemplate || ''}
                      onChange={(e) => setEditForm((p) => ({ ...p, promptTemplate: e.target.value }))}
                      rows={5}
                      className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-sm text-gray-200 outline-none focus:border-indigo-500 resize-y font-mono leading-relaxed"
                      placeholder={'例如：请优化以下文字：\\n\\n{{input}}'}
                    />
                  </div>
                )}
              </section>
            )}

            {/* Style Section (for image_style) */}
            {isImageStyle && (
              <section className="rounded-xl border border-gray-800 bg-gray-900/50 overflow-hidden">
                <button
                  onClick={() => toggleSection('style')}
                  className="w-full px-4 py-3 flex items-center gap-2 text-left hover:bg-gray-800/50 transition-colors"
                >
                  <Palette className="w-4 h-4 text-amber-400" />
                  <span className="text-sm font-semibold text-gray-200 flex-1">画风配置</span>
                  {expandedSections.style ? <ChevronUp className="w-4 h-4 text-gray-500" /> : <ChevronDown className="w-4 h-4 text-gray-500" />}
                </button>
                <div className="px-4 pb-4 space-y-4">
                  <div>
                    <label className="text-xs font-medium text-gray-400 mb-1 block">
                      风格前缀（Style Prefix）
                    </label>
                    <p className="text-[11px] text-gray-500 mb-2">
                      自动添加在用户提示词前面，定义整体画风
                    </p>
                    <textarea
                      value={editForm.stylePrefix || ''}
                      onChange={(e) => setEditForm((p) => ({ ...p, stylePrefix: e.target.value }))}
                      rows={4}
                      className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-sm text-gray-200 outline-none focus:border-indigo-500 resize-y font-mono leading-relaxed"
                      placeholder="anime style, high quality, detailed..."
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-gray-400 mb-1 block">
                      负向提示词（Negative Prompt）
                    </label>
                    <p className="text-[11px] text-gray-500 mb-2">
                      告诉AI不要生成的内容，提升画面质量
                    </p>
                    <textarea
                      value={editForm.negativePrompt || ''}
                      onChange={(e) => setEditForm((p) => ({ ...p, negativePrompt: e.target.value }))}
                      rows={3}
                      className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-sm text-gray-200 outline-none focus:border-indigo-500 resize-y font-mono leading-relaxed"
                      placeholder="low quality, blurry, distorted..."
                    />
                  </div>
                </div>
              </section>
            )}

            {/* Also allow system prompt + template for image_style if needed */}
            {isImageStyle && (
              <section className="rounded-xl border border-gray-800/50 bg-gray-900/30 overflow-hidden">
                <button
                  onClick={() => toggleSection('system')}
                  className="w-full px-4 py-3 flex items-center gap-2 text-left hover:bg-gray-800/50 transition-colors"
                >
                  <Info className="w-4 h-4 text-gray-500" />
                  <span className="text-sm text-gray-400 flex-1">高级：系统提示词（可选，用于 Chat 模式图片生成）</span>
                  {expandedSections.system ? <ChevronUp className="w-4 h-4 text-gray-500" /> : <ChevronDown className="w-4 h-4 text-gray-500" />}
                </button>
                {expandedSections.system && (
                  <div className="px-4 pb-4">
                    <textarea
                      value={editForm.systemPrompt || ''}
                      onChange={(e) => setEditForm((p) => ({ ...p, systemPrompt: e.target.value }))}
                      rows={4}
                      className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2.5 text-sm text-gray-200 outline-none focus:border-indigo-500 resize-y font-mono leading-relaxed"
                      placeholder="可选：当使用 Chat API 生成图片时的系统提示词"
                    />
                  </div>
                )}
              </section>
            )}

            {/* Preview */}
            <section className="rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-4">
              <div className="flex items-center gap-2 mb-3">
                <Sparkles className="w-4 h-4 text-indigo-400" />
                <span className="text-sm font-semibold text-indigo-300">效果预览</span>
              </div>
              <div className="space-y-2 text-xs">
                {editForm.systemPrompt && (
                  <div>
                    <span className="text-gray-500">System：</span>
                    <span className="text-gray-300">{(editForm.systemPrompt || '').slice(0, 100)}...</span>
                  </div>
                )}
                {editForm.stylePrefix && (
                  <div>
                    <span className="text-gray-500">风格前缀：</span>
                    <span className="text-amber-300 font-mono">{editForm.stylePrefix}</span>
                  </div>
                )}
                {editForm.promptTemplate && (
                  <div>
                    <span className="text-gray-500">用户输入 → </span>
                    <span className="text-gray-300">
                      {(editForm.promptTemplate || '').replace('{{input}}', '<用户输入的文字>').slice(0, 120)}...
                    </span>
                  </div>
                )}
                {editForm.negativePrompt && (
                  <div>
                    <span className="text-gray-500">负向提示词：</span>
                    <span className="text-red-300 font-mono">{editForm.negativePrompt}</span>
                  </div>
                )}
                {!editForm.systemPrompt && !editForm.stylePrefix && !editForm.promptTemplate && !editForm.negativePrompt && (
                  <div className="text-gray-500">暂无内容，请在上方填写提示词</div>
                )}
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

async function prismaDeleteBuiltIn() {
  // handled server-side, this is a placeholder
}
