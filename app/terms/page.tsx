import type { Metadata } from 'next';
import { loadMarkdownFile } from '@/lib/docs/markdown-loader';
import { MarkdownArticlePage } from '@/components/docs/MarkdownArticlePage';

export const metadata: Metadata = {
  title: 'Điều khoản Dịch vụ — TM Document',
  description: 'Điều khoản sử dụng ứng dụng TM Document.',
};

export default function TermsOfServicePage() {
  const doc = loadMarkdownFile('legal', 'terms.md');
  return <MarkdownArticlePage doc={doc} sectionLabel="Điều khoản Dịch vụ" />;
}
