import { I18nProvider } from '@/lib/i18n/I18nProvider';
import { TmDocumentShell } from '@/components/TmDocumentShell';

export default function HomePage() {
  return (
    <I18nProvider>
      <TmDocumentShell />
    </I18nProvider>
  );
}
