import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'AI Canvas - 创作工作流画布',
  description: '一个支持文本/图片/视频节点、拖拽连线、在画布内直接发起 AI 生成并沉淀过程的无限画布',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN" className="dark">
      <body className="antialiased">{children}</body>
    </html>
  );
}
