import {
  listAiProviders,
  listDocs,
  listProfiles,
  listStorageProviders,
  saveAiProvider,
  saveDoc,
  saveProfile,
  saveStorageProvider,
  type StoredDoc,
} from '@/lib/cache/offline-db';
import type { StyleProfile } from '@/shared/profiles/vn-profiles';
import type { UserAiProvider, UserStorageProvider } from '@/shared/providers/catalog';

export interface SupabaseSyncStatus {
  configured: boolean;
  bucket: string;
  counts?: {
    docs: number;
    profiles: number;
    aiProviders: number;
    storageProviders: number;
    libraryFiles: number;
  };
  error?: string;
}

export interface SupabaseSyncResult {
  ok: boolean;
  configured: boolean;
  pushed: {
    docs: number;
    profiles: number;
    aiProviders: number;
    storageProviders: number;
  };
  pulled: {
    docs: number;
    profiles: number;
  };
  syncedAt: string;
  error?: string;
}

export async function checkSupabaseStatus(): Promise<SupabaseSyncStatus> {
  try {
    const res = await fetch('/api/v1/supabase/sync?mode=status', { cache: 'no-store' });
    if (!res.ok) {
      return { configured: false, bucket: 'tm-documents', error: `HTTP ${res.status}` };
    }
    return (await res.json()) as SupabaseSyncStatus;
  } catch (err) {
    return {
      configured: false,
      bucket: 'tm-documents',
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function syncWorkspaceHybrid(workspaceId = 'default'): Promise<SupabaseSyncResult> {
  const syncedAt = new Date().toISOString();
  const [localDocs, localProfiles, localAi, localStorage] = await Promise.all([
    listDocs(),
    listProfiles(),
    listAiProviders(),
    listStorageProviders(),
  ]);

  const customProfiles = localProfiles.filter((p) => !p.isSystem);

  const pushRes = await fetch('/api/v1/supabase/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      workspaceId,
      docs: localDocs,
      profiles: customProfiles,
      aiProviders: localAi,
      storageProviders: localStorage,
    }),
  });

  const pushData = (await pushRes.json()) as {
    ok?: boolean;
    configured?: boolean;
    error?: string;
  };

  if (!pushData.configured) {
    return {
      ok: false,
      configured: false,
      pushed: { docs: 0, profiles: 0, aiProviders: 0, storageProviders: 0 },
      pulled: { docs: 0, profiles: 0 },
      syncedAt,
      error: pushData.error || 'Supabase not configured',
    };
  }

  if (!pushRes.ok || !pushData.ok) {
    throw new Error(pushData.error || `Sync failed (HTTP ${pushRes.status})`);
  }

  // Pull remote records to merge any newer docs/profiles from other devices
  let pulledDocs = 0;
  let pulledProfiles = 0;
  const pullRes = await fetch(
    `/api/v1/supabase/sync?mode=pull&workspaceId=${encodeURIComponent(workspaceId)}`,
    { cache: 'no-store' }
  );
  if (pullRes.ok) {
    const pullData = (await pullRes.json()) as {
      configured?: boolean;
      docs?: StoredDoc[];
      profiles?: StyleProfile[];
      aiProviders?: UserAiProvider[];
      storageProviders?: UserStorageProvider[];
    };

    const localDocMap = new Map(localDocs.map((d) => [d.id, d]));
    for (const remoteDoc of pullData.docs || []) {
      const existing = localDocMap.get(remoteDoc.id);
      if (!existing || remoteDoc.updatedAt > existing.updatedAt) {
        await saveDoc(remoteDoc);
        pulledDocs++;
      }
    }

    const localProfileMap = new Map(localProfiles.map((p) => [p.id, p]));
    for (const remoteProf of pullData.profiles || []) {
      if (!localProfileMap.has(remoteProf.id)) {
        await saveProfile(remoteProf);
        pulledProfiles++;
      }
    }

    const localAiMap = new Map(localAi.map((a) => [a.id, a]));
    for (const remoteAi of pullData.aiProviders || []) {
      const existing = localAiMap.get(remoteAi.id);
      if (!existing || remoteAi.updatedAt > existing.updatedAt) {
        await saveAiProvider(remoteAi);
      }
    }

    const localStorageMap = new Map(localStorage.map((s) => [s.id, s]));
    for (const remoteSt of pullData.storageProviders || []) {
      const existing = localStorageMap.get(remoteSt.id);
      if (!existing || remoteSt.updatedAt > existing.updatedAt) {
        await saveStorageProvider(remoteSt);
      }
    }
  }

  return {
    ok: true,
    configured: true,
    pushed: {
      docs: localDocs.length,
      profiles: customProfiles.length,
      aiProviders: localAi.length,
      storageProviders: localStorage.length,
    },
    pulled: {
      docs: pulledDocs,
      profiles: pulledProfiles,
    },
    syncedAt,
  };
}

export async function uploadFileToSupabaseStorage(params: {
  id: string;
  name: string;
  folder: string;
  root: 'input' | 'output';
  mime: string;
  format: string;
  blob: Blob;
  workspaceId?: string;
}): Promise<{ ok: boolean; storagePath?: string; error?: string }> {
  const form = new FormData();
  form.append('id', params.id);
  form.append('name', params.name);
  form.append('folder', params.folder);
  form.append('root', params.root);
  form.append('mime', params.mime);
  form.append('format', params.format);
  form.append('workspaceId', params.workspaceId || 'default');
  form.append('file', params.blob, params.name);

  const res = await fetch('/api/v1/supabase/sync', {
    method: 'POST',
    body: form,
  });
  return (await res.json()) as { ok: boolean; storagePath?: string; error?: string };
}
