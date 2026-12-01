'use client';

import { useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Dices, FilePenLine, KeyRound, Shapes, SpellCheck2, Type } from 'lucide-react';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { BasePage, PageHeader } from '@/components/ui/BasePage';
import type { UserAiProvider } from '@/shared/providers/catalog';
import { UtilitiesTextPanel } from './UtilitiesTextPanel';
import { UtilitiesEncodePanel } from './UtilitiesEncodePanel';
import { UtilitiesRandomPanel } from './UtilitiesRandomPanel';
import { UtilitiesIconsPanel } from './UtilitiesIconsPanel';
import { UtilitiesEditorPanel } from './UtilitiesEditorPanel';
import { VisualSpellcheckPanel } from '@/components/studio/spellcheck/VisualSpellcheckPanel';

export type UtilityTabId = 'text' | 'spellcheck' | 'encode' | 'random' | 'icons' | 'editor';

export function UtilitiesStudioView({
  activeTab,
  onChangeTab,
  aiProviders = [],
  selectedProviderId,
  selectedModel,
  isOnline = true,
  onDataChanged,
}: {
  activeTab: UtilityTabId;
  onChangeTab: (tab: UtilityTabId) => void;
  aiProviders?: UserAiProvider[];
  selectedProviderId?: string;
  selectedModel?: string;
  isOnline?: boolean;
  onDataChanged?: () => Promise<void>;
}) {
  const { t, locale } = useI18n();
  const isEn = locale === 'en';

  const tabs: Array<{ id: UtilityTabId; label: string; icon: typeof Type }> = useMemo(
    () => [
      { id: 'text', label: t.utilities.tabText, icon: Type },
      { id: 'spellcheck', label: isEn ? 'Spellcheck (VI/EN)' : 'Soát chính tả', icon: SpellCheck2 },
      { id: 'encode', label: t.utilities.tabEncode, icon: KeyRound },
      { id: 'random', label: t.utilities.tabRandom, icon: Dices },
      { id: 'icons', label: t.utilities.tabIcons, icon: Shapes },
      { id: 'editor', label: t.utilities.tabEditor, icon: FilePenLine },
    ],
    [t, isEn]
  );

  return (
    <BasePage>
      <PageHeader
        title={t.utilities.title}
        subtitle={t.utilities.subtitle}
        bottomSlot={
          <div className="flex items-center gap-1 overflow-x-auto rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-white/60 dark:bg-slate-900/50 p-1 w-fit max-w-full">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onChangeTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 h-7 px-3 rounded-md text-xs font-normal whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-blue-600/12 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 border border-blue-500/25'
                      : 'text-slate-600 dark:text-slate-400 border border-transparent hover:bg-slate-200/50 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        }
      />

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
          className="min-h-0 flex-1"
        >
          {activeTab === 'text' && (
            <UtilitiesTextPanel
              aiProviders={aiProviders}
              selectedProviderId={selectedProviderId}
              selectedModel={selectedModel}
              isOnline={isOnline}
              onDataChanged={onDataChanged}
            />
          )}
          {activeTab === 'spellcheck' && (
            <VisualSpellcheckPanel
              mode="standalone"
              aiProviders={aiProviders}
              selectedProviderId={selectedProviderId}
              selectedModel={selectedModel}
              isOnline={isOnline}
              onDataChanged={onDataChanged}
            />
          )}
          {activeTab === 'encode' && <UtilitiesEncodePanel />}
          {activeTab === 'random' && <UtilitiesRandomPanel />}
          {activeTab === 'icons' && <UtilitiesIconsPanel />}
          {activeTab === 'editor' && (
            <UtilitiesEditorPanel
              aiProviders={aiProviders}
              selectedProviderId={selectedProviderId}
              selectedModel={selectedModel}
              isOnline={isOnline}
              onDataChanged={onDataChanged}
            />
          )}
        </motion.div>
      </AnimatePresence>
    </BasePage>
  );
}
