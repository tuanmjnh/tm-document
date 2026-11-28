import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseBucketName, getSupabaseServerClient } from '@/lib/supabase/client';
import type { StoredDoc } from '@/lib/cache/offline-db';
import type { StyleProfile } from '@/shared/profiles/vn-profiles';
import type { UserAiProvider, UserStorageProvider } from '@/shared/providers/catalog';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  const bucket = getSupabaseBucketName();
  const supabase = getSupabaseServerClient();

  if (!supabase) {
    return NextResponse.json({
      ok: true,
      configured: false,
      bucket,
    });
  }

  const mode = req.nextUrl.searchParams.get('mode') || 'status';
  const workspaceId = req.nextUrl.searchParams.get('workspaceId') || 'default';

  try {
    if (mode === 'pull') {
      const [docsRes, profilesRes, aiRes, storageRes] = await Promise.all([
        supabase
          .from('tm_documents')
          .select('id, title, profile_id, model, version, updated_at')
          .eq('workspace_id', workspaceId)
          .order('updated_at', { ascending: false })
          .limit(100),
        supabase
          .from('tm_style_profiles')
          .select('payload')
          .eq('workspace_id', workspaceId)
          .limit(50),
        supabase
          .from('tm_ai_providers')
          .select('*')
          .eq('workspace_id', workspaceId)
          .limit(50),
        supabase
          .from('tm_storage_providers')
          .select('*')
          .eq('workspace_id', workspaceId)
          .limit(50),
      ]);

      const docs: StoredDoc[] = (docsRes.data || []).map((row) => ({
        id: String(row.id),
        title: String(row.title),
        profileId: String(row.profile_id),
        model: row.model,
        version: Number(row.version || 1),
        updatedAt: String(row.updated_at),
      }));

      const profiles: StyleProfile[] = (profilesRes.data || [])
        .map((row) => row.payload as StyleProfile)
        .filter(Boolean);

      const aiProviders: UserAiProvider[] = (aiRes.data || []).map((row) => ({
        id: String(row.id),
        definitionKey: String(row.definition_key),
        name: String(row.name),
        adapterType: row.adapter_type,
        baseUrl: String(row.base_url),
        mode: row.mode === 'browser_local' ? 'browser_local' : 'server',
        isActive: Boolean(row.is_active),
        isDefault: Boolean(row.is_default),
        hasKeyConfigured: false,
        models: Array.isArray(row.models) ? row.models : [],
        selectedModel: String(row.selected_model || ''),
        capabilities: Array.isArray(row.capabilities) ? row.capabilities : ['chat'],
        health: { status: 'idle' },
        createdAt: String(row.updated_at),
        updatedAt: String(row.updated_at),
      }));

      const storageProviders: UserStorageProvider[] = (storageRes.data || []).map((row) => ({
        id: String(row.id),
        driver: row.driver,
        name: String(row.name),
        bucket: String(row.bucket),
        endpoint: String(row.endpoint || ''),
        region: String(row.region || 'auto'),
        publicUrl: row.public_url ? String(row.public_url) : '',
        maxQuotaMb: Number(row.max_quota_mb || 512),
        isActive: Boolean(row.is_active),
        isDefault: Boolean(row.is_default),
        hasCredentials: false,
        health: { status: 'idle' },
        createdAt: String(row.updated_at),
        updatedAt: String(row.updated_at),
      }));

      return NextResponse.json({
        ok: true,
        configured: true,
        bucket,
        docs,
        profiles,
        aiProviders,
        storageProviders,
      });
    }

    const [docsCount, profilesCount, aiCount, storageCount, filesCount] = await Promise.all([
      supabase.from('tm_documents').select('id', { count: 'exact', head: true }).eq('workspace_id', workspaceId),
      supabase.from('tm_style_profiles').select('id', { count: 'exact', head: true }).eq('workspace_id', workspaceId),
      supabase.from('tm_ai_providers').select('id', { count: 'exact', head: true }).eq('workspace_id', workspaceId),
      supabase.from('tm_storage_providers').select('id', { count: 'exact', head: true }).eq('workspace_id', workspaceId),
      supabase.from('tm_library_files').select('id', { count: 'exact', head: true }).eq('workspace_id', workspaceId),
    ]);

    const firstError =
      docsCount.error ||
      profilesCount.error ||
      aiCount.error ||
      storageCount.error ||
      filesCount.error;

    return NextResponse.json({
      ok: !firstError,
      configured: true,
      bucket,
      counts: {
        docs: docsCount.count || 0,
        profiles: profilesCount.count || 0,
        aiProviders: aiCount.count || 0,
        storageProviders: storageCount.count || 0,
        libraryFiles: filesCount.count || 0,
      },
      ...(firstError ? { error: firstError.message } : {}),
    });
  } catch (err) {
    return NextResponse.json({
      ok: false,
      configured: true,
      bucket,
      error: err instanceof Error ? err.message : 'Supabase query error',
    });
  }
}

export async function POST(req: NextRequest) {
  const bucket = getSupabaseBucketName();
  const supabase = getSupabaseServerClient();

  if (!supabase) {
    return NextResponse.json({
      ok: false,
      configured: false,
      bucket,
      error: 'Supabase environment variables are not configured.',
    });
  }

  const contentType = req.headers.get('content-type') || '';

  try {
    // Handle binary file upload into Supabase Storage + metadata table
    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      const file = form.get('file');
      if (!(file instanceof File)) {
        return NextResponse.json({ ok: false, configured: true, error: 'Missing file payload' }, { status: 400 });
      }
      const id = String(form.get('id') || crypto.randomUUID());
      const workspaceId = String(form.get('workspaceId') || 'default');
      const root = String(form.get('root') || 'output');
      const folder = String(form.get('folder') || 'general');
      const name = String(form.get('name') || file.name || 'document');
      const mime = String(form.get('mime') || file.type || 'application/octet-stream');
      const format = String(form.get('format') || 'bin');
      const safeName = name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const storagePath = `${workspaceId}/${root}/${folder}/${id}-${safeName}`;

      const buffer = new Uint8Array(await file.arrayBuffer());
      const { error: uploadError } = await supabase.storage
        .from(bucket)
        .upload(storagePath, buffer, { contentType: mime, upsert: true });

      if (uploadError) {
        return NextResponse.json({ ok: false, configured: true, error: uploadError.message }, { status: 500 });
      }

      const { error: metaError } = await supabase.from('tm_library_files').upsert(
        {
          id,
          workspace_id: workspaceId,
          root,
          folder,
          name,
          mime,
          size: buffer.byteLength,
          format,
          storage_path: storagePath,
        },
        { onConflict: 'id' }
      );

      if (metaError) {
        return NextResponse.json({ ok: false, configured: true, error: metaError.message }, { status: 500 });
      }

      return NextResponse.json({ ok: true, configured: true, storagePath });
    }

    // Handle JSON workspace snapshot sync
    const body = (await req.json()) as {
      workspaceId?: string;
      docs?: StoredDoc[];
      profiles?: StyleProfile[];
      aiProviders?: UserAiProvider[];
      storageProviders?: UserStorageProvider[];
    };

    const workspaceId = body.workspaceId || 'default';

    if (body.docs && body.docs.length > 0) {
      const rows = body.docs.map((doc) => ({
        id: doc.id,
        workspace_id: workspaceId,
        title: doc.title,
        profile_id: doc.profileId,
        model: doc.model,
        version: doc.version || 1,
        updated_at: doc.updatedAt || new Date().toISOString(),
      }));
      const { error } = await supabase.from('tm_documents').upsert(rows, { onConflict: 'id' });
      if (error) throw new Error(error.message);
    }

    if (body.profiles && body.profiles.length > 0) {
      const rows = body.profiles.map((prof) => ({
        id: prof.id,
        workspace_id: workspaceId,
        name: prof.name,
        short_name: prof.shortName,
        is_system: Boolean(prof.isSystem),
        verified: Boolean(prof.verified),
        version: prof.version || 1,
        payload: prof,
        updated_at: new Date().toISOString(),
      }));
      const { error } = await supabase.from('tm_style_profiles').upsert(rows, { onConflict: 'id' });
      if (error) throw new Error(error.message);
    }

    if (body.aiProviders && body.aiProviders.length > 0) {
      const rows = body.aiProviders.map((ai) => ({
        id: ai.id,
        workspace_id: workspaceId,
        definition_key: ai.definitionKey,
        name: ai.name,
        adapter_type: ai.adapterType,
        base_url: ai.baseUrl,
        mode: ai.mode,
        is_active: ai.isActive,
        is_default: ai.isDefault,
        models: ai.models,
        selected_model: ai.selectedModel,
        capabilities: ai.capabilities,
        updated_at: ai.updatedAt || new Date().toISOString(),
      }));
      const { error } = await supabase.from('tm_ai_providers').upsert(rows, { onConflict: 'id' });
      if (error) throw new Error(error.message);
    }

    if (body.storageProviders && body.storageProviders.length > 0) {
      const rows = body.storageProviders.map((st) => ({
        id: st.id,
        workspace_id: workspaceId,
        driver: st.driver,
        name: st.name,
        bucket: st.bucket,
        endpoint: st.endpoint,
        region: st.region,
        public_url: st.publicUrl || null,
        max_quota_mb: st.maxQuotaMb || 512,
        is_active: st.isActive,
        is_default: st.isDefault,
        updated_at: st.updatedAt || new Date().toISOString(),
      }));
      const { error } = await supabase.from('tm_storage_providers').upsert(rows, { onConflict: 'id' });
      if (error) throw new Error(error.message);
    }

    return NextResponse.json({
      ok: true,
      configured: true,
      bucket,
      syncedAt: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        configured: true,
        bucket,
        error: err instanceof Error ? err.message : 'Supabase sync failed',
      },
      { status: 500 }
    );
  }
}
