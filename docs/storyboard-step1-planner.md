# 小说转分镜 第 1-4 步

## 目标

先落地“规划层”，让用户可以在独立页面里完成：

1. 粘贴整段小说
2. 自动拆成多行分镜卡片
3. 看到每行对应的图片提示词和视频提示词

当前已经落地到第 2 步：

1. 粘贴整段小说
2. 自动拆成多行分镜卡片
3. 支持批量生成图片
4. 支持单独每行生成图片
5. 支持单独每行生成视频
6. 支持批量生成视频
7. 支持单独每行同步到工作台

批量生成视频仍然保留到后续步骤。

## 页面入口

- 首页新增入口：`/storyboard`
- 页面用途：专门处理“小说 -> 分镜拆行”

## 后端接口

- `POST /api/workflows/storyboard/plan`
- `POST /api/workflows/storyboard/generate-image`

请求体：

```json
{
  "storyText": "整段小说原文",
  "segmentLimit": 6
}
```

响应体核心字段：

```json
{
  "success": true,
  "segments": [
    {
      "index": 1,
      "title": "第 1 段 · 夜里十一点",
      "sourceText": "夜里十一点，暴雨压着整座城市。",
      "characters": ["林晚", "顾沉"],
      "scene": "雨夜旧公寓，压抑对峙",
      "imagePrompt": "适合文生图的中文提示词",
      "videoPrompt": "适合图生视频的中文提示词"
    }
  ],
  "usedFallback": false,
  "warning": "",
  "model": "当前文本模型"
}
```

## 处理策略

### 优先走文本 AI 规划

后端会复用当前 `text` provider，请求模型把小说拆成结构化 JSON。

### JSON 解析失败时本地兜底

如果出现以下情况：

- 文本 AI 未配置
- 接口调用失败
- 模型返回内容不是可解析 JSON

后端会自动退回本地拆行兜底，保证页面仍然能展示分镜卡片，只是结构化质量会低一些。

## 当前页面内容

每张卡片展示：

- 原文段落
- 角色摘要
- 场景摘要
- 图片提示词
- 视频提示词
- 图片生成状态
- 图片预览
- 图片任务信息
- 视频生成状态
- 视频预览
- 视频任务信息
- 工作台同步状态

页面顶部支持：

- 开始拆行
- 批量生成图片

每张卡片支持：

- 单独生成图片
- 重新生成图片
- 图片失败后重试
- 单独生成视频
- 重新生成视频
- 视频失败后重试
- 同步到工作台

页面顶部还支持：

- 批量生成视频

## 图片生成接口说明

`POST /api/workflows/storyboard/generate-image`

请求体：

```json
{
  "prompt": "该行图片提示词",
  "segmentIndex": 1,
  "segmentTitle": "第 1 段 · 夜里十一点"
}
```

返回结果核心字段：

```json
{
  "success": true,
  "taskId": "生成任务 ID",
  "durationMs": 12345,
  "retryCount": 0,
  "result": {
    "prompt": "该行图片提示词",
    "model": "当前图片模型",
    "mediaUrl": "/uploads/xxx.png",
    "originMediaUrl": "远端原始地址",
    "mediaFetchMode": "local"
  }
}
```

这样设计是为了兼容后续第 4 步“同步到工作台”：

- 后续同步时可以直接复用当前图片结果
- 不需要重新生成
- 也不需要回头补 taskId、模型名、原始媒体地址这类上下文

## 视频生成接口说明

`POST /api/workflows/storyboard/generate-video`

请求体：

```json
{
  "prompt": "该行视频提示词",
  "imageUrl": "/uploads/xxx.png",
  "segmentIndex": 1,
  "segmentTitle": "第 1 段 · 夜里十一点"
}
```

返回结果核心字段：

```json
{
  "success": true,
  "taskId": "视频任务 ID",
  "durationMs": 54321,
  "retryCount": 0,
  "result": {
    "prompt": "该行视频提示词",
    "model": "当前视频模型",
    "mediaUrl": "/uploads/xxx.mp4",
    "originMediaUrl": "远端原始地址",
    "mediaFetchMode": "local"
  }
}
```

### 当前视频成功判定规则

分镜页这次额外加了一条保护规则：

- 只有真正拿到 `mediaUrl` 才算视频成功
- 如果上游只返回“视频生成中 1%...100%”这类进度文本
- 会直接按失败处理

这样可以避免页面出现“看起来完成了，其实只是进度文本”的假成功状态。

### 当前批量视频规则

- 只处理已经有图片结果的行
- 按串行逐行执行
- 某一行失败不会中断整批
- 失败后可以继续单独重试这一行

## 同步到工作台接口说明

`POST /api/workflows/storyboard/sync-to-board`

请求体核心字段：

```json
{
  "targetBoardId": "可选，已有工作台 ID",
  "boardName": "当未选择工作台时，用于自动新建的工作台名称",
  "storyGroupId": "当前这次小说拆行会话 ID",
  "segment": {
    "index": 1,
    "title": "第 1 段 · 夜里十一点",
    "sourceText": "这一行原文",
    "characters": ["林晚", "顾沉"],
    "scene": "雨夜旧公寓",
    "imagePrompt": "这一行图片提示词",
    "videoPrompt": "这一行视频提示词",
    "imageResult": {},
    "videoResult": {}
  }
}
```

行为规则：

- 用户可以选择已有工作台，也可以直接新建工作台
- 同步的是“单行”而不是整批
- 同步后会生成工作台里的节点链：
  - 文本节点
  - 如果这行已有图片结果，则同步图片节点
  - 如果这行已有视频结果，则同步视频节点
- 同步完成后页面会直接跳转到目标工作台

### 和工作台兼容的关键规则

为了让同步过去后能继续用工作台原有的“生成图片 / 图生视频”按钮，这次做了两个兼容处理：

1. 文本节点 `content` 使用当前这行的 `imagePrompt`
- 这样用户跳到工作台后，点文本节点“生成图片”会更贴近当前分镜规划
- 原文段落、角色、场景、视频提示词等继续放进 `meta`

2. 图片节点 `meta.imageToVideoPrompt` 会写入当前这行的 `videoPrompt`
- 这样用户跳到工作台后，点图片节点“图生视频”可以延续分镜页里的视频规划

## 当前还没做的

## 下一步计划

### 后续可补

- 批量同步到工作台
