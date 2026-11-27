'use client';

import { useState } from 'react';
import { Copy, CheckCircle2, AlertTriangle, Save, Trash2, ShieldCheck } from 'lucide-react';
import type { StyleProfile } from '@/shared/profiles/vn-profiles';
import { deleteProfile, saveProfile } from '@/lib/cache/offline-db';
import { dispatchSmartNotification } from '@/lib/pwa/notifications';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { DropdownActions, Modal } from '@/components/ui/Overlays';

interface ProfilesViewProps {
  profiles: StyleProfile[];
  onDataChanged: () => Promise<void>;
}

export function ProfilesView({ profiles, onDataChanged }: ProfilesViewProps) {
  const { t, locale } = useI18n();
  const [selectedId, setSelectedId] = useState(profiles[0]?.id || 'vn-nd30-2020');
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
      title: locale === 'en' ? 'Style profile saved' : 'Đã lưu bộ quy chuẩn thể thức',
      body:
        locale === 'en'
          ? `Updated "${editing.name}" (v${editing.version + 1}) in IndexedDB.`
          : `Cập nhật "${editing.name}" (phiên bản ${editing.version + 1}) vào IndexedDB.`,
      category: 'style',
      targetView: 'profiles',
    });
  };

  const handleDuplicate = async (source: StyleProfile) => {
    const copy: StyleProfile = {
      ...structuredClone(source),
      id: `custom-${Date.now()}`,
      name:
        locale === 'en'
          ? `${source.shortName} — Custom Profile`
          : `${source.shortName} — Tùy biến nội bộ`,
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
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {t.profiles.title}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t.profiles.subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={() => handleDuplicate(editing)}
          className="glass-surface inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:border-blue-400/70 transition-colors whitespace-nowrap w-fit"
        >
          <Copy className="h-3.5 w-3.5" />
          <span>{t.profiles.duplicateBtn}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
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
              className={`w-full rounded-2xl border p-4 text-left transition-colors cursor-pointer ${
                editing.id === p.id
                  ? 'border-blue-500/80 bg-blue-50/60 dark:bg-blue-950/35'
                  : 'glass-surface hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {p.name}
                    </p>
                    {p.verified ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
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
        <div className="lg:col-span-8 glass-surface rounded-2xl p-6 space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-slate-200/80 dark:border-slate-800/80 pb-4">
            <div className="space-y-1 flex-1 min-w-0">
              <input
                type="text"
                value={editing.name}
                onChange={(e) => updateDraft((p) => ({ ...p, name: e.target.value }))}
                className="w-full text-base font-bold bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none focus:underline"
              />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.profiles.legalBasis}: {editing.legalBasis.join(' · ')}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {!editing.isSystem && (
                <button
                  type="button"
                  onClick={() => setDeleteTarget(editing)}
                  className="inline-flex items-center gap-1 rounded-xl border border-red-200 dark:border-red-900/70 px-3 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{t.common.delete}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{t.settings.saveChanges}</span>
              </button>
            </div>
          </div>

          {/* Margins & Typography */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {(['top', 'bottom', 'left', 'right'] as const).map((side) => (
              <div key={side}>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {marginLabels[side]}
                </label>
                <input
                  type="number"
                  value={editing.page.marginsMm[side]}
                  onChange={(e) =>
                    updateDraft((p) => {
                      p.page.marginsMm[side] = Number(e.target.value) || 0;
                      return p;
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/80 px-3 py-2 text-sm font-mono-tabular text-slate-900 dark:text-slate-100"
                />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t.profiles.fontFamily}
              </label>
              <input
                type="text"
                value={editing.font.family}
                onChange={(e) =>
                  updateDraft((p) => {
                    p.font.family = e.target.value;
                    p.page.fontFamily = e.target.value;
                    return p;
                  })
                }
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/80 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                {t.profiles.fontSize}
              </label>
              <input
                type="number"
                value={editing.page.defaultFontSizePt || 14}
                onChange={(e) =>
                  updateDraft((p) => {
                    p.page.defaultFontSizePt = Number(e.target.value) || 14;
                    return p;
                  })
                }
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/80 px-3 py-2 text-sm font-mono-tabular text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Legal Verification Checklist */}
          <div className="space-y-3 border-t border-slate-200/80 dark:border-slate-800/80 pt-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.profiles.checklistTitle}
                </h2>
              </div>
              <span
                className={`text-xs font-medium ${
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
                  className="flex items-start gap-3 rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-white/50 dark:bg-slate-950/40 p-3 cursor-pointer hover:bg-slate-100/70 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={() => handleToggleChecklist(item.id)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <div className="text-xs">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">{item.clause}</p>
                    <p className="text-slate-600 dark:text-slate-400 mt-0.5">{item.label}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Delete Custom Profile Confirmation Modal */}
      <Modal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title={t.profiles.deleteTitle}
        subtitle={deleteTarget?.name}
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              onClick={handleConfirmDelete}
              className="rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700"
            >
              {t.common.delete}
            </button>
          </>
        }
      >
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          {t.profiles.deleteBody}
        </p>
      </Modal>
    </div>
  );
}
