'use client';

import type { DocModel } from '@/shared/docmodel/schema';
import type { TemplateCategory } from '@/shared/templates/template-engine';
import { getKvValue, setKvValue } from '@/lib/cache/offline-db';

export const AUTOSAVE_INTERVAL_MS = 30_000;

export const EDITOR_AUTOSAVE_KV_KEY = 'autosave_editor_draft_v1';
export const TEMPLATE_AUTOSAVE_KV_KEY = 'autosave_template_draft_v1';

export interface EditorAutoSaveDraft {
  docId: string;
  title: string;
  profileId: string;
  model: DocModel;
  savedAt: string;
}

export interface TemplateAutoSaveDraft {
  templateId: string;
  templateName: string;
  tab: 'fill' | 'edit' | 'batch';
  fieldValues: Record<string, string>;
  outputFileName: string;
  batchRawText: string;
  editState?: {
    name: string;
    category: TemplateCategory;
    description: string;
    wordSource: string;
    excelSheetName: string;
    excelTsv: string;
  };
  savedAt: string;
}

export interface AutoSaveDraftBundle {
  editorDraft: EditorAutoSaveDraft | null;
  templateDraft: TemplateAutoSaveDraft | null;
}

export async function saveEditorAutoDraft(
  draft: Omit<EditorAutoSaveDraft, 'savedAt'>
): Promise<EditorAutoSaveDraft> {
  const payload: EditorAutoSaveDraft = {
    ...draft,
    model: structuredClone(draft.model),
    savedAt: new Date().toISOString(),
  };
  await setKvValue(EDITOR_AUTOSAVE_KV_KEY, payload);
  return payload;
}

export async function getEditorAutoDraft(): Promise<EditorAutoSaveDraft | null> {
  const raw = await getKvValue<EditorAutoSaveDraft | null>(EDITOR_AUTOSAVE_KV_KEY, null);
  if (!raw || typeof raw !== 'object' || typeof raw.docId !== 'string' || !raw.model) {
    return null;
  }
  return raw;
}

export async function clearEditorAutoDraft(): Promise<void> {
  await setKvValue(EDITOR_AUTOSAVE_KV_KEY, null);
}

export async function saveTemplateAutoDraft(
  draft: Omit<TemplateAutoSaveDraft, 'savedAt'>
): Promise<TemplateAutoSaveDraft> {
  const payload: TemplateAutoSaveDraft = {
    ...draft,
    fieldValues: { ...draft.fieldValues },
    editState: draft.editState ? { ...draft.editState } : undefined,
    savedAt: new Date().toISOString(),
  };
  await setKvValue(TEMPLATE_AUTOSAVE_KV_KEY, payload);
  return payload;
}

export async function getTemplateAutoDraft(): Promise<TemplateAutoSaveDraft | null> {
  const raw = await getKvValue<TemplateAutoSaveDraft | null>(TEMPLATE_AUTOSAVE_KV_KEY, null);
  if (!raw || typeof raw !== 'object' || typeof raw.templateId !== 'string') {
    return null;
  }
  return raw;
}

export async function clearTemplateAutoDraft(): Promise<void> {
  await setKvValue(TEMPLATE_AUTOSAVE_KV_KEY, null);
}

export async function getAllAutoSaveDrafts(): Promise<AutoSaveDraftBundle> {
  const [editorDraft, templateDraft] = await Promise.all([
    getEditorAutoDraft(),
    getTemplateAutoDraft(),
  ]);
  return { editorDraft, templateDraft };
}

export async function restoreAutoSaveDrafts(bundle: AutoSaveDraftBundle): Promise<number> {
  let count = 0;
  if (bundle.editorDraft && typeof bundle.editorDraft.docId === 'string' && bundle.editorDraft.model) {
    await setKvValue(EDITOR_AUTOSAVE_KV_KEY, bundle.editorDraft);
    count++;
  }
  if (bundle.templateDraft && typeof bundle.templateDraft.templateId === 'string') {
    await setKvValue(TEMPLATE_AUTOSAVE_KV_KEY, bundle.templateDraft);
    count++;
  }
  return count;
}
