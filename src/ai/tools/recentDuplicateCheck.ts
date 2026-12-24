import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SupabaseDbClient } from "@/services/supabase/types";

/**
 * Aviso de possível duplicata (revisão "gestor operacional", 12/2026,
 * continuação pós-publicação) — cobre a lacuna documentada: se o motorista
 * recontar o mesmo fato como PEDIDO NOVO (não como confirmação da proposta
 * pendente — essa já é protegida por resolve_operational_confirmation) e
 * confirmar de novo, a trava de confirmação não tem como saber que é o
 * mesmo evento, porque cada pedido novo gera sua própria pendência válida.
 *
 * Isto é só um AVISO (nunca bloqueia, nunca decide pelo motorista) —
 * verifica se já existe uma linha real (não uma pendência) com os mesmos
 * dados de negócio criada numa janela recente, e devolve isso como um
 * `alertas` comum (ResultadoFerramentaBase) — o mesmo canal já usado pra
 * qualquer outro aviso da ferramenta. O prompt (`systemPrompt.ts`, bloco
 * GESTOR OPERACIONAL) instrui o modelo a perguntar ao motorista antes de
 * seguir quando esse alerta aparecer.
 *
 * Best-effort: qualquer erro na consulta (ex. Supabase fora do ar)
 * devolve `false` silenciosamente — nunca derruba a ferramenta nem impede
 * a operação normal por causa de uma checagem que é só um aviso.
 */

const JANELA_PADRAO_MINUTOS = 30;

function semTipos(client: SupabaseDbClient): SupabaseClient {
  return client as unknown as SupabaseClient;
}

export async function existeRegistroRecentePossivelmenteDuplicado(
  client: SupabaseDbClient,
  tabela: "fuel_fillups" | "expenses" | "revenues" | "maintenance_schedules" | "vehicle_tires",
  filtros: Record<string, string | number>,
  janelaMinutos: number = JANELA_PADRAO_MINUTOS
): Promise<boolean> {
  try {
    const cutoff = new Date(Date.now() - janelaMinutos * 60 * 1000).toISOString();
    const { count, error } = await semTipos(client)
      .from(tabela)
      .select("id", { count: "exact", head: true })
      .match(filtros)
      .gte("created_at", cutoff);
    if (error) return false;
    return (count ?? 0) > 0;
  } catch {
    return false;
  }
}

export const AVISO_POSSIVEL_DUPLICATA =
  "Atenção: encontrei um registro muito parecido (mesmos dados) criado nos últimos 30 minutos. Antes de seguir, confirme com o motorista se não é repetição do mesmo pedido — pergunte explicitamente antes de registrar de novo.";
