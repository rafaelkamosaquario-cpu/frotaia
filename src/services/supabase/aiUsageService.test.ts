import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { registrarUsoIA } from "./aiUsageService";
import type { SupabaseDbClient } from "./types";

function database(resultado: { error: unknown } = { error: null }) {
  const q = { insert: vi.fn(async () => resultado) };
  return { q, client: { from: vi.fn(() => q) } as unknown as SupabaseDbClient };
}

describe("registrarUsoIA", () => {
  it("grava os contadores do Claude com o shape real de resposta.usage, nunca texto/áudio/telefone", async () => {
    const { q, client } = database();
    await registrarUsoIA(client, {
      companyId: "empresa-1",
      source: "chat_assistente",
      provider: "anthropic",
      model: "claude-sonnet-5",
      inputTokens: 120,
      outputTokens: 40,
      cacheCreationInputTokens: 0,
      cacheReadInputTokens: 80,
    });
    expect(client.from).toHaveBeenCalledWith("ai_usage_log");
    expect(q.insert).toHaveBeenCalledWith({
      company_id: "empresa-1",
      source: "chat_assistente",
      provider: "anthropic",
      model: "claude-sonnet-5",
      input_tokens: 120,
      output_tokens: 40,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: 80,
      audio_tokens: null,
      total_tokens: null,
    });
  });

  it("company_id null é aceito (resumo_noticias/extracao de grupo, sem empresa dona única)", async () => {
    const { q, client } = database();
    await registrarUsoIA(client, { companyId: null, source: "resumo_noticias", provider: "anthropic", model: "claude-sonnet-5" });
    expect(q.insert).toHaveBeenCalledWith(expect.objectContaining({ company_id: null }));
  });

  it("transcrição grava audio_tokens (gpt-4o-mini-transcribe é faturado por token, não por segundo)", async () => {
    const { q, client } = database();
    await registrarUsoIA(client, { companyId: "empresa-1", source: "transcricao_audio", provider: "openai", model: "gpt-4o-mini-transcribe", audioTokens: 310, totalTokens: 340 });
    expect(q.insert).toHaveBeenCalledWith(expect.objectContaining({ audio_tokens: 310, total_tokens: 340 }));
  });

  it("nunca lança — falha de gravação é só log, nunca derruba o caminho crítico (fire-and-forget)", async () => {
    const { client } = database({ error: { message: "RLS negou" } });
    await expect(registrarUsoIA(client, { companyId: "empresa-1", source: "chat_assistente", provider: "anthropic", model: "claude-sonnet-5" })).resolves.toBeUndefined();
  });

  it("erro lançado pelo próprio client (ex.: rede) também nunca propaga", async () => {
    const client = { from: vi.fn(() => { throw new Error("rede indisponível"); }) } as unknown as SupabaseDbClient;
    await expect(registrarUsoIA(client, { companyId: "empresa-1", source: "chat_assistente", provider: "anthropic", model: "claude-sonnet-5" })).resolves.toBeUndefined();
  });
});
