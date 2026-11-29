import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Checagem estática — a validação AO VIVO (RLS/EXECUTE com role e JWT reais)
 * já foi feita numa branch de teste isolada do Supabase, com dados
 * fictícios, em 29/11/2026 (ver relatório). Resultado real medido: a versão
 * anterior desta migration liberava EXECUTE de log_ai_usage pra
 * `authenticated` + checava is_company_member — e uma sessão comum de
 * membro conseguia gravar contador pra sua própria empresa, o que foi
 * considerado uma falha (requisito é nenhum usuário comum gravar, ponto
 * final). Corrigido revogando EXECUTE de authenticated por completo, e
 * reconfirmado na mesma branch que o acesso passou a ser negado
 * (42501/permission denied), sem regredir o caminho do service_role.
 *
 * Este arquivo trava, em texto, que a migration não volta pro estado
 * errado: a tabela nunca recebe grant direto, e a única porta de entrada
 * pra gravar é a function security definer, liberada só pro service_role.
 */
const migrationPath = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "supabase", "migrations", "20261129120000_create_ai_usage_log.sql");
const sql = readFileSync(migrationPath, "utf-8");

describe("migration ai_usage_log — formato de segurança (checagem estática)", () => {
  it("nunca dá grant de select/insert direto na tabela pra anon/authenticated", () => {
    expect(sql).not.toMatch(/grant\s+(select|insert|all)[^;]*on\s+(function\s+)?(public\.)?ai_usage_log\s+to\s+(anon|authenticated)/i);
  });

  it("a tabela tem RLS habilitado e nenhuma policy pra anon/authenticated (mesmo padrão de payment_events/trial_usage)", () => {
    expect(sql).toMatch(/alter table public\.ai_usage_log enable row level security/i);
    expect(sql).not.toMatch(/create policy[^;]*on public\.ai_usage_log/i);
  });

  it("log_ai_usage é security definer e EXECUTE é liberado só pro service_role — nunca authenticated/anon/public (validado ao vivo: liberar pra authenticated permitia usuário comum gravar)", () => {
    expect(sql).toMatch(/create function public\.log_ai_usage[\s\S]*?security definer/i);
    expect(sql).toMatch(/grant execute on function public\.log_ai_usage[^;]*to service_role/i);
    expect(sql).not.toMatch(/grant execute on function public\.log_ai_usage[^;]*to[^;]*authenticated/i);
    expect(sql).toMatch(/revoke all on function public\.log_ai_usage[^;]*from public,\s*anon,\s*authenticated/i);
  });

  it("log_ai_usage valida is_company_member quando há sessão de usuário (auth.uid() presente) — nunca aceita gravar em empresa alheia", () => {
    expect(sql).toMatch(/auth\.uid\(\)\s+is\s+not\s+null[\s\S]*?is_company_member/i);
  });

  it("a function não tem nenhum parâmetro de texto livre, telefone, foto ou áudio — só os campos de uso", () => {
    const assinatura = sql.match(/create function public\.log_ai_usage\(([\s\S]*?)\) returns/i)?.[1] ?? "";
    expect(assinatura.toLowerCase()).not.toMatch(/telefone|phone|mensagem|texto_conversa|audio_bytes|foto|imagem/);
  });

  it("medido é coluna gerada a partir dos contadores — null simultâneo em todos = \"não medido\", nunca confundido com 0", () => {
    expect(sql).toMatch(/medido boolean generated always as/i);
  });
});
