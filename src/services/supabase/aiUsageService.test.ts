import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { registrarUsoIA } from "./aiUsageService";
import type { SupabaseDbClient } from "./types";

function database(resultado: { error: unknown } = { error: null }) {
  const rpc = vi.fn(async () => resultado);
  return { rpc, client: { rpc } as unknown as SupabaseDbClient };
}

describe("registrarUsoIA", () => {
  it("grava via RPC log_ai_usage (nunca INSERT direto na tabela) com o shape real de resposta.usage, nunca texto/áudio/telefone", async () => {
    const { rpc, client } = database();
    await registrarUsoIA(client, {
      companyId: "empresa-1",
      source: "chat_assistente",
      provider: "anthropic",
      canal: "whatsapp",
      model: "claude-sonnet-5",
      inputTokens: 120,
      outputTokens: 40,
      cacheCreationInputTokens: 0,
      cacheReadInputTokens: 80,
    });
    expect(rpc).toHaveBeenCalledWith("log_ai_usage", {
      p_company_id: "empresa-1",
      p_source: "chat_assistente",
      p_provider: "anthropic",
      p_canal: "whatsapp",
      p_model: "claude-sonnet-5",
      p_input_tokens: 120,
      p_output_tokens: 40,
      p_cache_creation_input_tokens: 0,
      p_cache_read_input_tokens: 80,
      p_audio_tokens: null,
      p_total_tokens: null,
    });
  });

  it("company_id null é aceito (resumo_noticias/extracao de grupo, sem empresa dona única)", async () => {
    const { rpc, client } = database();
    await registrarUsoIA(client, { companyId: null, source: "resumo_noticias", provider: "anthropic", canal: "cron", model: "claude-sonnet-5" });
    expect(rpc).toHaveBeenCalledWith("log_ai_usage", expect.objectContaining({ p_company_id: null, p_canal: "cron" }));
  });

  it("transcrição grava audio_tokens e canal whatsapp (gpt-4o-mini-transcribe é faturado por token, não por segundo)", async () => {
    const { rpc, client } = database();
    await registrarUsoIA(client, { companyId: "empresa-1", source: "transcricao_audio", provider: "openai", canal: "whatsapp", model: "gpt-4o-mini-transcribe", audioTokens: 310, totalTokens: 340 });
    expect(rpc).toHaveBeenCalledWith("log_ai_usage", expect.objectContaining({ p_audio_tokens: 310, p_total_tokens: 340 }));
  });

  it("canal app/painel são aceitos (chat do adicional e widget do Painel de Gestão)", async () => {
    const { rpc, client } = database();
    await registrarUsoIA(client, { companyId: "empresa-1", source: "chat_assistente", provider: "anthropic", canal: "app", model: "claude-sonnet-5" });
    await registrarUsoIA(client, { companyId: "empresa-2", source: "chat_assistente", provider: "anthropic", canal: "painel", model: "claude-sonnet-5" });
    expect(rpc).toHaveBeenNthCalledWith(1, "log_ai_usage", expect.objectContaining({ p_canal: "app" }));
    expect(rpc).toHaveBeenNthCalledWith(2, "log_ai_usage", expect.objectContaining({ p_canal: "painel" }));
  });

  it("nunca lança — falha de gravação (ex.: RPC rejeitou por permissão) é só log, nunca derruba o caminho crítico (fire-and-forget)", async () => {
    const { client } = database({ error: { message: "Sem vínculo com esta empresa.", code: "42501" } });
    await expect(registrarUsoIA(client, { companyId: "empresa-1", source: "chat_assistente", provider: "anthropic", canal: "app", model: "claude-sonnet-5" })).resolves.toBeUndefined();
  });

  it("erro lançado pelo próprio client (ex.: rede) também nunca propaga", async () => {
    const client = { rpc: vi.fn(() => { throw new Error("rede indisponível"); }) } as unknown as SupabaseDbClient;
    await expect(registrarUsoIA(client, { companyId: "empresa-1", source: "chat_assistente", provider: "anthropic", canal: "whatsapp", model: "claude-sonnet-5" })).resolves.toBeUndefined();
  });
});
