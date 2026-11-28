import type { Metadata } from 'next';
import { loadMarkdownFile } from '@/lib/docs/markdown-loader';
import { MarkdownArticlePage } from '@/components/docs/MarkdownArticlePage';

export const metadata: Metadata = {
  title: 'Chính sách Bảo mật — TM Document',
  description: 'Chính sách bảo mật và quyền riêng tư của ứng dụng TM Document.',
};

export default function PrivacyPolicyPage() {
  const doc = loadMarkdownFile('legal', 'privacy.md');
  return <MarkdownArticlePage doc={doc} sectionLabel="Chính sách Bảo mật" />;
}
