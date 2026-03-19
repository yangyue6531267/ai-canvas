# AI Canvas

AI Canvas 是一个面向内容创作场景的可视化 AI 工作流画布，支持画布式创作、小说转分镜、AI 文生图、图生视频，以及把分镜结果同步回创作工作台。

关键词：AI Canvas、AI 工作流画布、小说转分镜、Storyboard、文生图、图生视频、Next.js、React Flow、Prisma。

## 项目定位

这个项目不是单一的 AI 调用面板，而是一个把文案、图片、视频和分镜规划串起来的创作工作台。

适合这些场景：

- 小说段落拆分成分镜卡片
- 为每一段自动生成图片提示词和视频提示词
- 批量生成分镜图
- 基于图片继续生成视频
- 把分镜结果同步回可编辑画布，继续做内容组织和创作流转

## 核心功能

- 可视化画布工作台：支持创建画布、管理节点、维护节点关系
- AI 配置中心：分别配置文字、图片、视频模型的 Base URL、API Key、模型名和接口模式
- 小说转分镜页面：把整段小说拆成多张分镜卡片
- 分镜批量生成：支持分镜图片批量生成、视频生成和失败重试
- 分镜同步回画布：把单条分镜同步到工作台，继续编辑和串联后续流程
- 多媒体结果落地：图片和视频可保存到本地 `public/uploads/`
- Docker 部署：支持通过 Docker 方式部署

## 页面入口

- `/`：画布列表首页
- `/board/[id]`：创作工作台
- `/storyboard`：小说转分镜页面
- `/settings`：AI 配置页面

## 技术栈

- Next.js 14
- React 18
- TypeScript
- React Flow
- Zustand
- Prisma
- SQLite
- Tailwind CSS

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 准备环境变量

参考根目录 `.env.example` 创建你自己的 `.env`。

需要关注的配置包括：

- `DATABASE_URL`
- `AI_CANVAS_TEXT_API_KEY`
- `AI_CANVAS_IMAGE_API_KEY`
- `AI_CANVAS_VIDEO_API_KEY`

注意：真实 `.env` 不应该提交到 Git 仓库。

### 3. 初始化数据库结构

```bash
npm run db:push
```

### 4. 启动开发环境

```bash
npm run dev
```

## Docker 部署

项目已经提供 Docker 部署相关文件，可以直接参考：

- `Dockerfile`
- `docker-compose.yml`
- `docs/docker-deploy.md`

## 数据与文件说明

- `prisma/dev.db` 是本地数据库文件
- `public/uploads/` 是上传和生成结果目录
- 这两类文件默认都不应该直接提交到 Git

## 仓库搜索描述

如果你正在搜索这些方向，这个仓库就是对应项目：

- AI 创作工作流
- AI 画布编辑器
- 小说转分镜工具
- 文生图工作流
- 图生视频工作流
- Storyboard planner with AI generation

## 仓库地址

`https://github.com/yangyue6531267/ai-canvas`
