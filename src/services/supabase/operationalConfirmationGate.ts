import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import type { SupabaseDbClient } from "./types";
import type { FrotaIaToolName } from "@/lib/supabase/tables";

/**
 * Trava de confirmação para gravação operacional (revisão "gestor
 * operacional", 12/2026, escopo: conversa operacional do Individual no
 * WhatsApp — ver condição de uso em gerarRespostaAssistente.ts). Antes
 * desta trava, a única proteção contra gravar sem confirmação era de
 * PROMPT ("mostre o resumo e pergunte Posso registrar?") — nada impedia o
 * modelo de chamar a ferramenta de escrita direto, nem garantia que um
 * "sim" qualquer correspondia de fato ao registro mostrado. Esta trava
 * move a garantia pro backend: ver resolve_operational_confirmation() na
 * migration `20261221100000_create_pending_operational_confirmations.sql`.
 *
 * `database.types.ts` ainda não conhece a function/tabela novas (só são
 * regeradas depois da migration ser aplicada a um banco real) — mesmo
 * padrão já usado em aiUsageService.ts/appAddonService.ts pro mesmo
 * problema: cast pontual pra `SupabaseClient` sem tipos, só pra esta
 * chamada de RPC.
 */

export type DecisaoConfirmacaoOperacional = "EXECUTE" | "PENDING_NEW" | "PENDING_EXISTING";

export interface ResolverConfirmacaoOperacionalInput {
  companyId: string;
  userId: string;
  conversationId: string;
  toolName: FrotaIaToolName;
  /** Modo da ferramenta (ex. "CRIAR", "REGISTRAR") — string solta porque cada ferramenta tem seu próprio enum de modo em TypeScript. */
  modo: string;
  /** Dados que serão mostrados ao motorista e, se confirmados, gravados de verdade. */
  inputData: Record<string, unknown>;
  /**
   * Mensagem inbound desta rodada (sourceMessageId) — sempre injetada pelo
   * backend (ver CAMPOS_DE_CONTEXTO_RESERVADOS em lib/anthropic/tools.ts),
   * nunca escolhida pelo modelo. É o que garante que confirmar exige uma
   * mensagem POSTERIOR à que propôs o registro.
   */
  messageId: string;
}

export interface ResolverConfirmacaoOperacionalResultado {
  decision: DecisaoConfirmacaoOperacional;
  pendingId: string;
}

function asUntypedClient(client: SupabaseDbClient): SupabaseClient {
  return client as unknown as SupabaseClient;
}

/**
 * Campos nunca incluídos no hash de comparação:
 * - contexto de identidade (userId/companyId/conversationId/
 *   sourceMessageId) — já são colunas próprias da pendência, incluí-los no
 *   hash seria redundante;
 * - flags de confirmação que o PRÓPRIO modelo pode enviar
 *   (confirmacao/confirmadoPeloUsuario) — se entrassem no hash, a chamada
 *   que PROPÕE o registro (sem a flag) nunca bateria com a chamada que
 *   tenta "confirmar" (com a flag setada), quebrando o casamento do qual
 *   esta trava depende. Quem decide se houve confirmação de verdade é
 *   sempre resolve_operational_confirmation(), nunca uma flag que o
 *   próprio modelo controla.
 */
const CAMPOS_EXCLUIDOS_DO_HASH = new Set(["userId", "companyId", "conversationId", "sourceMessageId", "confirmacao", "confirmadoPeloUsuario", "__somenteValidar"]);

function ordenarChavesRecursivo(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(ordenarChavesRecursivo);
  if (valor !== null && typeof valor === "object") {
    return Object.fromEntries(
      Object.entries(valor as Record<string, unknown>)
        .filter(([chave]) => !CAMPOS_EXCLUIDOS_DO_HASH.has(chave))
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([chave, v]) => [chave, ordenarChavesRecursivo(v)])
    );
  }
  return valor;
}

/**
 * Hash estável (sha256 hex) dos campos de negócio relevantes de uma
 * chamada de ferramenta — mesmo valor pra entradas logicamente iguais,
 * independente da ordem das chaves no objeto original.
 */
export function calcularHashDadosOperacionais(inputData: Record<string, unknown>): string {
  const serializado = JSON.stringify(ordenarChavesRecursivo(inputData));
  return createHash("sha256").update(serializado).digest("hex");
}

/**
 * Resolve, de forma atômica (via RPC security definer), o que fazer com
 * uma chamada de ferramenta de escrita operacional. Ver os 4 cenários
 * documentados na function `resolve_operational_confirmation` (migration
 * `20261221100000_create_pending_operational_confirmations.sql`):
 * PENDING_NEW (primeira proposta ou dados mudaram), PENDING_EXISTING
 * (mesma mensagem tentando se autoconfirmar, ou corrida perdida) ou
 * EXECUTE (confirmado de verdade por mensagem posterior, com os mesmos
 * dados) — só neste último caso o chamador deve gravar de verdade.
 */
export async function resolverConfirmacaoOperacional(client: SupabaseDbClient, input: ResolverConfirmacaoOperacionalInput): Promise<ResolverConfirmacaoOperacionalResultado> {
  const inputHash = calcularHashDadosOperacionais(input.inputData);

  const { data, error } = await asUntypedClient(client).rpc("resolve_operational_confirmation", {
    p_company_id: input.companyId,
    p_user_id: input.userId,
    p_conversation_id: input.conversationId,
    p_tool_name: input.toolName,
    p_modo: input.modo,
    p_input_hash: inputHash,
    p_input_data: input.inputData,
    p_message_id: input.messageId,
  });
  if (error) throw error;

  const linha = (Array.isArray(data) ? data[0] : data) as { decision: DecisaoConfirmacaoOperacional; pending_id: string };
  return { decision: linha.decision, pendingId: linha.pending_id };
}

/**
 * Catálogo de (ferramenta, modo) que exigem a trava de confirmação —
 * cobre todo modo de ESCRITA das 5 ferramentas de fato operacional
 * (financeiro/quantidade da frota): abastecimento, despesa, receita,
 * manutenção e pneu. Modos de LEITURA (LISTAR, CONSULTAR,
 * CONSULTAR_CONSUMO_MEDIO) nunca entram aqui. Outras ferramentas de
 * escrita mais administrativas/cadastrais (gerenciar_veiculo,
 * gerenciar_motorista, gerenciar_fornecedor, gerenciar_rota_salva,
 * gerenciar_jornada_salva, gerenciar_documento_frota, gerenciar_empresa,
 * gerenciar_radar_frete, consultar_oportunidades_frete, gerenciar_memoria,
 * definir_estilo_resposta, gerenciar_noticias_setor) continuam com a
 * régua de hoje (prompt + o `confirmacao`/`confirmadoPeloUsuario` que
 * algumas já usam) — documentado como pendência em aberto, não incluído
 * nesta entrega.
 */
const FERRAMENTAS_COM_CONFIRMACAO_OPERACIONAL: Partial<Record<FrotaIaToolName, ReadonlySet<string>>> = {
  gerenciar_abastecimento: new Set(["CRIAR", "ATUALIZAR", "EXCLUIR"]),
  registrar_despesa: new Set(["REGISTRAR", "ATUALIZAR", "EXCLUIR"]),
  registrar_receita: new Set(["REGISTRAR", "ATUALIZAR", "EXCLUIR"]),
  gerenciar_manutencao: new Set(["CRIAR", "ATUALIZAR", "CONCLUIR", "CANCELAR"]),
  gerenciar_pneu_veiculo: new Set(["CRIAR", "ATUALIZAR_KM", "DESMONTAR"]),
};

export function exigeConfirmacaoOperacional(toolName: string, modo: unknown): boolean {
  const modos = FERRAMENTAS_COM_CONFIRMACAO_OPERACIONAL[toolName as FrotaIaToolName];
  return !!modos && typeof modo === "string" && modos.has(modo);
}
