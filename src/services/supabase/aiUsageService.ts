import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SupabaseDbClient } from "./types";
import { captureError } from "@/lib/observability/logger";

/**
 * Log interno de uso de IA (tokens Claude + tokens de transcrição OpenAI) —
 * ver migration `20261129120000_create_ai_usage_log.sql`. NUNCA recebe
 * texto de conversa, áudio em si, ou telefone — só contadores e
 * `company_id` (já existente). Uso 100% interno (decisão do Rafael,
 * 29/11/2026): tabela sem policy de select/insert pra `authenticated`,
 * só o client admin (service_role) acessa — mesmo padrão de
 * `payment_events`/`trial_usage`.
 *
 * `database.types.ts` ainda não conhece esta tabela (só é regerado depois
 * da migration ser de fato aplicada a um banco real) — por isso o cast
 * para `SupabaseClient` puro, mesmo padrão já usado em
 * `appAddonService.ts:8` (`addonDb()`) pro mesmo problema. Trocar por
 * `SupabaseDbClient` normal assim que os tipos forem regerados.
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

export interface RegistrarUsoIAInput {
  /** Nullable: resumo_noticias é gerado 1x e reaproveitado por várias empresas, sem dona única. */
  companyId: string | null;
  source: AiUsageSource;
  provider: AiUsageProvider;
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
 * Grava 1 linha de uso de IA. Fire-and-forget por design — o chamador NUNCA
 * deve `await` isso no caminho crítico da resposta ao cliente; sempre
 * `.catch()` isolado. Esta função em si não lança: falha de gravação vira
 * só `captureError`, nunca propaga (ver nota de resiliência no comentário
 * do topo do arquivo).
 */
export async function registrarUsoIA(client: SupabaseDbClient, input: RegistrarUsoIAInput): Promise<void> {
  try {
    const { error } = await asUntypedClient(client)
      .from("ai_usage_log")
      .insert({
        company_id: input.companyId,
        source: input.source,
        provider: input.provider,
        model: input.model,
        input_tokens: input.inputTokens ?? null,
        output_tokens: input.outputTokens ?? null,
        cache_creation_input_tokens: input.cacheCreationInputTokens ?? null,
        cache_read_input_tokens: input.cacheReadInputTokens ?? null,
        audio_tokens: input.audioTokens ?? null,
        total_tokens: input.totalTokens ?? null,
      });
    if (error) throw error;
  } catch (erro) {
    captureError({ event: "ai_usage_log_falhou", route: "ai_usage_log", source: input.source, provider: input.provider, error: erro });
  }
}
