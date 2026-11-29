import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SupabaseDbClient } from "./types";
import { captureError } from "@/lib/observability/logger";

/**
 * Log interno de uso de IA (tokens Claude + tokens de transcrição OpenAI) —
 * ver migration `20261129120000_create_ai_usage_log.sql`. NUNCA recebe
 * texto de conversa, áudio em si, ou telefone — só contadores e
 * `company_id` (já existente). Uso 100% interno (decisão do Rafael,
 * 29/11/2026): cliente final não lê isso em lugar nenhum do produto.
 *
 * A gravação em si, porém, precisa funcionar tanto a partir do client
 * admin (webhook do WhatsApp, crons) quanto de uma sessão de usuário
 * autenticada (painel web e o chat do app do adicional, via /api/chat —
 * achado da revisão do PR original) — por isso esta função SEMPRE chama a
 * RPC `log_ai_usage` (security definer), nunca faz INSERT direto na
 * tabela. A tabela em si não tem nenhum grant pra `authenticated`; só a
 * function, que aceita exclusivamente os campos de uso, nunca
 * texto/telefone/áudio (não há parâmetro pra isso), e valida
 * `is_company_member` quando chamada por uma sessão de usuário real (ver
 * comentário da function na migration).
 *
 * `database.types.ts` ainda não conhece `log_ai_usage` nem `ai_usage_log`
 * (só são regerados depois da migration ser de fato aplicada a um banco
 * real) — por isso o cast para `SupabaseClient` puro, mesmo padrão já
 * usado em `appAddonService.ts:8` (`addonDb()`) pro mesmo problema. Trocar
 * por `SupabaseDbClient` normal assim que os tipos forem regerados.
 */

export type AiUsageSource =
  | "chat_assistente"
  | "dashboard_insight"
  | "extracao_oportunidade_frete"
  | "extracao_imagem_combustivel"
  | "resumo_noticias"
  | "observacao_grupo_whatsapp"
  | "transcricao_audio";

export type AiUsageProvider = "anthropic" | "openai";

/**
 * whatsapp = conversa 1:1 e grupo (radar de fretes, grupo de combustível,
 * observação operacional — todos chegam pelo mesmo webhook da Z-API);
 * app = chat do aplicativo do adicional (Individual); painel = widget do
 * Painel de Gestão (Essencial/Pro); cron = execução agendada sem canal de
 * cliente (ex. resumo_noticias).
 */
export type AiUsageChannel = "whatsapp" | "app" | "painel" | "cron";

export interface RegistrarUsoIAInput {
  /** Nullable: resumo_noticias/extracao_oportunidade_frete rodam sem empresa dona única — só via client admin (ver validação na RPC). */
  companyId: string | null;
  source: AiUsageSource;
  provider: AiUsageProvider;
  canal: AiUsageChannel;
  model: string;
  inputTokens?: number | null;
  outputTokens?: number | null;
  cacheCreationInputTokens?: number | null;
  cacheReadInputTokens?: number | null;
  /** Só preenchido quando provider="openai"/source="transcricao_audio". */
  audioTokens?: number | null;
  totalTokens?: number | null;
}

function asUntypedClient(client: SupabaseDbClient): SupabaseClient {
  return client as unknown as SupabaseClient;
}

/**
 * Grava 1 linha de uso de IA via RPC (nunca INSERT direto — ver comentário
 * do topo do arquivo). Fire-and-forget por design — o chamador NUNCA deve
 * `await` isso no caminho crítico da resposta ao cliente; sempre `void` +
 * deixar esta função absorver a falha. Esta função em si NUNCA lança:
 * falha de gravação (de rede, de permissão, ou de validação na RPC) vira
 * só `captureError`, nunca propaga — vale tanto pro caminho do webhook
 * (client admin) quanto do painel/app (client de sessão).
 */
export async function registrarUsoIA(client: SupabaseDbClient, input: RegistrarUsoIAInput): Promise<void> {
  try {
    const { error } = await asUntypedClient(client).rpc("log_ai_usage", {
      p_company_id: input.companyId,
      p_source: input.source,
      p_provider: input.provider,
      p_canal: input.canal,
      p_model: input.model,
      p_input_tokens: input.inputTokens ?? null,
      p_output_tokens: input.outputTokens ?? null,
      p_cache_creation_input_tokens: input.cacheCreationInputTokens ?? null,
      p_cache_read_input_tokens: input.cacheReadInputTokens ?? null,
      p_audio_tokens: input.audioTokens ?? null,
      p_total_tokens: input.totalTokens ?? null,
    });
    if (error) throw error;
  } catch (erro) {
    captureError({ event: "ai_usage_log_falhou", route: "ai_usage_log", source: input.source, provider: input.provider, canal: input.canal, error: erro });
  }
}
