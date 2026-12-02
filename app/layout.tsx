import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: '映物 · 商品图 Agent', description: '一张商品照，一场新的视觉表达。用对话创造商品场景大片。' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="zh-CN"><body>{children}</body></html>; }
