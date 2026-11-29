'use client';

import { useState } from 'react';
import { Copy, CheckCircle2, AlertTriangle, Save, Trash2, ShieldCheck } from 'lucide-react';
import type { StyleProfile } from '@/shared/profiles/vn-profiles';
import { deleteProfile, saveProfile } from '@/lib/cache/offline-db';
import { dispatchSmartNotification } from '@/lib/pwa/notifications';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { usePageOptions } from '@/lib/storage/page-options';
import { ConfirmModal, DropdownActions } from '@/components/ui/Overlays';
import { TextInput } from '@/components/ui/FormControls';
import { BasePage, BentoCard, CompactButton, PageHeader } from '@/components/ui/BasePage';

interface ProfilesViewProps {
  profiles: StyleProfile[];
  onDataChanged: () => Promise<void>;
}

export function ProfilesView({ profiles, onDataChanged }: ProfilesViewProps) {
  const { t } = useI18n();
  const { options: profileOpts, setOption: setProfileOpt } = usePageOptions<{
    selectedId: string;
  }>('profiles', { selectedId: profiles[0]?.id || 'vn-nd30-2020' });
  const selectedId = profileOpts.selectedId;
  const setSelectedId = (next: string) => setProfileOpt('selectedId', next);
  const current = profiles.find((p) => p.id === selectedId) || profiles[0];
  const [draft, setDraft] = useState<StyleProfile | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StyleProfile | null>(null);

  const editing = draft && draft.id === current?.id ? draft : current;

  const updateDraft = (updater: (p: StyleProfile) => StyleProfile) => {
    if (!editing) return;
    setDraft(updater(structuredClone(editing)));
  };

  const handleSave = async () => {
    if (!editing) return;
    await saveProfile({ ...editing, version: editing.version + 1 });
    setDraft(null);
    await onDataChanged();
    await dispatchSmartNotification({
      title: t.profiles.savedNotifTitle,
      body: t.profiles.savedNotifBody
        .replace('{name}', editing.name)
        .replace('{version}', String(editing.version + 1)),
      category: 'style',
      targetView: 'profiles',
    });
  };

  const handleDuplicate = async (source: StyleProfile) => {
    const copy: StyleProfile = {
      ...structuredClone(source),
      id: `custom-${Date.now()}`,
      name: `${source.shortName} — ${t.profiles.customSuffix}`,
      shortName: `${source.shortName} (Custom)`,
      isSystem: false,
      verified: false,
      version: 1,
    };
    await saveProfile(copy);
    await onDataChanged();
    setSelectedId(copy.id);
    setDraft(copy);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const removedId = deleteTarget.id;
    setDeleteTarget(null);
    await deleteProfile(removedId);
    await onDataChanged();
    setDraft(null);
    setSelectedId(profiles.find((p) => p.id !== removedId)?.id || 'vn-nd30-2020');
  };

  const handleToggleChecklist = (itemId: string) => {
    updateDraft((p) => {
      p.checklist = p.checklist.map((c) => (c.id === itemId ? { ...c, checked: !c.checked } : c));
      p.verified = p.checklist.length > 0 && p.checklist.every((c) => c.checked);
      return p;
    });
  };

  if (!editing) return null;

  const marginLabels = {
    top: t.profiles.marginTop,
    bottom: t.profiles.marginBottom,
    left: t.profiles.marginLeft,
    right: t.profiles.marginRight,
  };

  return (
    <BasePage className="gap-4">
      <PageHeader
        title={t.profiles.title}
        subtitle={t.profiles.subtitle}
        actions={
          <CompactButton
            type="button"
            variant="secondary"
            size="md"
            onClick={() => handleDuplicate(editing)}
          >
            <Copy className="h-3.5 w-3.5" />
            <span>{t.profiles.duplicateBtn}</span>
          </CompactButton>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Profile list */}
        <div className="lg:col-span-4 space-y-2.5">
          {profiles.map((p) => (
            <div
              key={p.id}
              onClick={() => {
                setSelectedId(p.id);
                setDraft(null);
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedId(p.id);
                  setDraft(null);
                }
              }}
              className={`w-full rounded-lg border p-3.5 text-left transition-colors cursor-pointer ${
                editing.id === p.id
                  ? 'border-blue-500/70 bg-blue-50/60 dark:bg-blue-950/35'
                  : 'glass-surface hover:border-slate-300 dark:hover:border-white/[0.14]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {p.name}
                    </p>
                    {p.verified ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {p.verified ? t.profiles.verifiedText : t.profiles.seedText} · v{p.version}
                  </p>
                </div>
                <DropdownActions
                  items={[
                    {
                      id: 'duplicate',
                      label: t.profiles.duplicateBtn,
                      icon: Copy,
                      onClick: () => handleDuplicate(p),
                    },
                    ...(!p.isSystem
                      ? [
                          {
                            id: 'delete',
                            label: t.common.delete,
                            icon: Trash2,
                            danger: true,
                            onClick: () => setDeleteTarget(p),
                          },
                        ]
                      : []),
                  ]}
                />
              </div>
            </div>
          ))}
        </div>

        {/* Profile Editor */}
        <BentoCard className="lg:col-span-8 p-4 sm:p-5" bodyClassName="gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-slate-200/80 dark:border-white/[0.06] pb-3.5">
            <div className="space-y-1.5 flex-1 min-w-0">
              <TextInput
                type="text"
                maxLength={100}
                value={editing.name}
                onChange={(e) => updateDraft((p) => ({ ...p, name: e.target.value }))}
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {t.profiles.legalBasis}: {editing.legalBasis.join(' · ')}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 sm:pt-4">
              {!editing.isSystem && (
                <CompactButton
                  type="button"
                  variant="danger"
                  size="md"
                  onClick={() => setDeleteTarget(editing)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{t.common.delete}</span>
                </CompactButton>
              )}
              <CompactButton
                type="button"
                variant="primary"
                size="md"
                onClick={handleSave}
              >
                <Save className="h-3.5 w-3.5" />
                <span>{t.settings.saveChanges}</span>
              </CompactButton>
            </div>
          </div>

          {/* Margins & Typography */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(['top', 'bottom', 'left', 'right'] as const).map((side) => (
              <TextInput
                key={side}
                label={marginLabels[side]}
                type="number"
                showCount={false}
                value={editing.page.marginsMm[side]}
                onChange={(e) =>
                  updateDraft((p) => {
                    p.page.marginsMm[side] = Number(e.target.value) || 0;
                    return p;
                  })
                }
                className="font-mono-tabular"
              />
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextInput
              label={t.profiles.fontFamily}
              type="text"
              maxLength={80}
              value={editing.font.family}
              onChange={(e) =>
                updateDraft((p) => {
                  p.font.family = e.target.value;
                  p.page.fontFamily = e.target.value;
                  return p;
                })
              }
            />
            <TextInput
              label={t.profiles.fontSize}
              type="number"
              showCount={false}
              value={editing.page.defaultFontSizePt || 14}
              onChange={(e) =>
                updateDraft((p) => {
                  p.page.defaultFontSizePt = Number(e.target.value) || 14;
                  return p;
                })
              }
              className="font-mono-tabular"
            />
          </div>

          {/* Legal Verification Checklist */}
          <div className="space-y-2.5 border-t border-slate-200/80 dark:border-white/[0.06] pt-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <h2 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100">
                  {t.profiles.checklistTitle}
                </h2>
              </div>
              <span
                className={`text-[11px] font-mono-tabular ${
                  editing.verified
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {editing.verified ? 'verified: true' : 'verified: false'}
              </span>
            </div>

            <div className="space-y-2">
              {editing.checklist.map((item) => (
                <label
                  key={item.id}
                  className="flex items-start gap-2.5 rounded-md border border-slate-200/80 dark:border-white/[0.06] bg-white/50 dark:bg-slate-950/40 p-3 cursor-pointer hover:bg-slate-100/70 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={() => handleToggleChecklist(item.id)}
                    className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                  />
                  <div className="text-xs">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{item.clause}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{item.label}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>
        </BentoCard>
      </div>

      {/* Delete Custom Profile Confirmation Modal */}
      <ConfirmModal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        variant="danger"
        title={t.profiles.deleteTitle}
        subtitle={deleteTarget?.name}
        description={t.profiles.deleteBody}
        confirmLabel={t.common.delete}
        onConfirm={handleConfirmDelete}
      />
    </BasePage>
  );
}
