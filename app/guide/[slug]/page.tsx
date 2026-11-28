import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { listGuideDocs, loadGuideDocBySlug } from '@/lib/docs/markdown-loader';
import { MarkdownArticlePage } from '@/components/docs/MarkdownArticlePage';

export function generateStaticParams() {
  return listGuideDocs().map((d) => ({ slug: d.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const doc = loadGuideDocBySlug(slug);
  return {
    title: doc ? `${doc.title} — TM Document` : 'Hướng dẫn sử dụng — TM Document',
  };
}

export default async function GuideChapterPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const doc = loadGuideDocBySlug(slug);
  if (!doc) {
    notFound();
  }
  const docs = listGuideDocs();

  return (
    <MarkdownArticlePage
      doc={doc}
      activeSlug={doc.slug}
      sectionLabel="Hướng dẫn sử dụng"
      sidebarItems={docs.map((d) => ({
        slug: d.slug,
        title: d.title,
        href: `/guide/${d.slug}`,
      }))}
    />
  );
}
