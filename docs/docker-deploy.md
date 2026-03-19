# Docker 部署说明

## 目标

当前方案用于把项目按现有技术栈直接放进 Docker 里部署，不改业务逻辑，不切数据库类型。

## 持久化目录

- `./prisma`
- `./public/uploads`

这两个目录必须保留挂载：

- `prisma` 里有 SQLite 数据库文件
- `public/uploads` 里有上传文件和生成结果

## 首次启动

```bash
docker compose up -d --build
```

容器启动时会先自动执行一次 Prisma 表结构同步，再启动 Next.js。

默认访问端口是 `17810`。

## 常用命令

```bash
docker compose logs -f app
docker compose down
docker compose up -d
```

## 环境变量

本地开发可参考根目录 `.env.example`：

```env
DATABASE_URL="file:./dev.db"
```

Docker 容器内已经固定使用：

```env
DATABASE_URL=file:/app/prisma/dev.db
```

这样数据库文件会稳定落在挂载出来的 `prisma` 目录中。
