import type { Metadata } from 'next';
import { listGuideDocs } from '@/lib/docs/markdown-loader';
import { MarkdownArticlePage } from '@/components/docs/MarkdownArticlePage';

export const metadata: Metadata = {
  title: 'Hướng dẫn sử dụng — TM Document',
  description: 'Tài liệu hướng dẫn sử dụng chi tiết các phân hệ của TM Document.',
};

export default function GuideIndexPage() {
  const docs = listGuideDocs();
  const current = docs[0];
  if (!current) {
    return null;
  }

  return (
    <MarkdownArticlePage
      doc={current}
      activeSlug={current.slug}
      sectionLabel="Hướng dẫn sử dụng"
      sidebarItems={docs.map((d) => ({
        slug: d.slug,
        title: d.title,
        href: `/guide/${d.slug}`,
      }))}
    />
  );
}
