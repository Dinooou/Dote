// =============================================================================
// Supabase Edge Function: delete-account (Fase 9 — RNF06 Privacidade)
// =============================================================================
// Exclui permanentemente os arquivos privados do usuário no bucket "images" e
// remove o registro em auth.users (disparando ON DELETE CASCADE em profiles,
// folders, images e annotations).
//
// Segurança:
// - As variáveis SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY são
//   injetadas AUTOMATICAMENTE pelo runtime de Edge Functions do Supabase;
//   nenhuma chave secreta fica no código, no repositório ou no aplicativo.
// - A identidade do usuário nunca é lida do corpo da requisição: ela é obtida
//   exclusivamente pela validação criptográfica do JWT enviado no cabeçalho
//   Authorization.
// =============================================================================

import { createClient } from 'npm:@supabase/supabase-js@2';

const IMAGES_BUCKET_ID = 'images';
const CONFIRMATION_WORD = 'EXCLUIR';
const STORAGE_BATCH_LIMIT = 100;
const MAX_STORAGE_SWEEP_BATCHES = 50;

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(
  status: number,
  payload: Record<string, unknown>,
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse(405, {
      error: 'Método HTTP não permitido. Utilize POST.',
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceRoleKey) {
    return jsonResponse(500, {
      error: 'Configuração interna do ambiente de Edge Function incompleta.',
    });
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
    return jsonResponse(401, {
      error: 'Cabeçalho de autenticação ausente ou inválido.',
    });
  }

  // 1. Verifica criptograficamente o JWT do próprio usuário chamador
  const callerClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: {
        Authorization: authHeader,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const {
    data: { user },
    error: authError,
  } = await callerClient.auth.getUser();

  if (authError || !user) {
    return jsonResponse(401, {
      error: 'Sessão inválida ou expirada. Faça login novamente.',
    });
  }

  // 2. Exige palavra de confirmação explícita no corpo JSON
  let rawConfirmation = '';
  try {
    const body = (await req.json()) as { confirmation?: unknown } | null;
    if (typeof body?.confirmation === 'string') {
      rawConfirmation = body.confirmation.trim().toUpperCase();
    }
  } catch {
    return jsonResponse(400, {
      error: 'Corpo da requisição JSON inválido.',
    });
  }

  if (rawConfirmation !== CONFIRMATION_WORD) {
    return jsonResponse(400, {
      error: `Confirmação inválida. Digite "${CONFIRMATION_WORD}" para prosseguir.`,
    });
  }

  const userId = user.id;
  const ownerPrefix = `${userId}/`;

  // 3. Cliente administrativo exclusivo do servidor (nunca exposto ao cliente)
  const adminClient = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  // 3a. Remove caminhos conhecidos da tabela public.images (ativos e excluídos logicamente)
  const { data: dbImages, error: dbImagesError } = await adminClient
    .from('images')
    .select('storage_path, thumb_path')
    .eq('owner_id', userId);

  if (dbImagesError) {
    return jsonResponse(500, {
      error: 'Não foi possível listar os registros de imagens para exclusão.',
    });
  }

  const knownPaths = new Set<string>();
  for (const row of dbImages ?? []) {
    if (
      typeof row.storage_path === 'string' &&
      row.storage_path.startsWith(ownerPrefix)
    ) {
      knownPaths.add(row.storage_path);
    }
    if (
      typeof row.thumb_path === 'string' &&
      row.thumb_path.startsWith(ownerPrefix)
    ) {
      knownPaths.add(row.thumb_path);
    }
  }

  const knownList = Array.from(knownPaths);
  for (let i = 0; i < knownList.length; i += STORAGE_BATCH_LIMIT) {
    const chunk = knownList.slice(i, i + STORAGE_BATCH_LIMIT);
    if (chunk.length > 0) {
      const { error: removeKnownErr } = await adminClient.storage
        .from(IMAGES_BUCKET_ID)
        .remove(chunk);
      if (removeKnownErr) {
        return jsonResponse(500, {
          error: 'Falha ao remover arquivos de imagem do armazenamento.',
        });
      }
    }
  }

  // 3b. Varredura residual na pasta {userId}/ do bucket para eliminar eventuais órfãos
  for (let sweep = 0; sweep < MAX_STORAGE_SWEEP_BATCHES; sweep += 1) {
    const { data: listedFiles, error: listErr } = await adminClient.storage
      .from(IMAGES_BUCKET_ID)
      .list(userId, {
        limit: STORAGE_BATCH_LIMIT,
        offset: 0,
      });

    if (listErr) {
      return jsonResponse(500, {
        error: 'Falha ao verificar pasta privada do usuário no Storage.',
      });
    }

    const remainingPaths = (listedFiles ?? [])
      .filter((entry) => Boolean(entry.name))
      .map((entry) => `${userId}/${entry.name}`);

    if (remainingPaths.length === 0) {
      break;
    }

    const { error: removeSweepErr } = await adminClient.storage
      .from(IMAGES_BUCKET_ID)
      .remove(remainingPaths);

    if (removeSweepErr) {
      return jsonResponse(500, {
        error: 'Falha ao limpar arquivos residuais do Storage.',
      });
    }

    if (remainingPaths.length < STORAGE_BATCH_LIMIT) {
      break;
    }
  }

  // 4. Exclui o usuário de auth.users -> dispara ON DELETE CASCADE em
  //    public.profiles, public.folders, public.images e public.annotations
  const { error: deleteUserError } =
    await adminClient.auth.admin.deleteUser(userId);

  if (deleteUserError) {
    return jsonResponse(500, {
      error: 'Não foi possível concluir a remoção da conta no servidor.',
    });
  }

  return jsonResponse(200, {
    deleted: true,
  });
});
