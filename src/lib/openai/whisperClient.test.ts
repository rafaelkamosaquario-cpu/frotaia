import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("server-only", () => ({}));
vi.stubEnv("OPENAI_API_KEY", "chave-teste");

const registrarUsoIA = vi.hoisted(() => vi.fn());
vi.mock("@/services/supabase/aiUsageService", () => ({ registrarUsoIA: (...a: unknown[]) => registrarUsoIA(...a) }));

import { transcreverAudio } from "./whisperClient";
import type { SupabaseDbClient } from "@/services/supabase/types";

const client = { from: vi.fn() } as unknown as SupabaseDbClient;

beforeEach(() => vi.clearAllMocks());

describe("transcreverAudio — captura de uso (gpt-4o-mini-transcribe é faturado por token, não por duração)", () => {
  it("grava audio_tokens/input_tokens/output_tokens a partir de usage.input_token_details — nunca o texto transcrito", async () => {
    const respostaReal = {
      text: "abasteci 28 litros",
      usage: { type: "tokens", input_tokens: 50, output_tokens: 12, total_tokens: 62, input_token_details: { audio_tokens: 45, text_tokens: 5 } },
    };
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => respostaReal });

    const texto = await transcreverAudio(new Uint8Array([1, 2, 3]), "audio/ogg", { client, companyId: "empresa-1" });

    expect(texto).toBe("abasteci 28 litros");
    expect(registrarUsoIA).toHaveBeenCalledWith(client, {
      companyId: "empresa-1",
      source: "transcricao_audio",
      provider: "openai",
      canal: "whatsapp",
      model: "gpt-4o-mini-transcribe",
      inputTokens: 50,
      outputTokens: 12,
      audioTokens: 45,
      totalTokens: 62,
    });
    // Nunca passa o texto transcrito nem o áudio pro log de uso.
    expect(JSON.stringify(registrarUsoIA.mock.calls[0])).not.toContain("abasteci");
  });

  it("sem registro (parâmetro omitido), não grava nada — continua funcionando normalmente", async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ text: "ok" }) });
    const texto = await transcreverAudio(new Uint8Array([1]), "audio/ogg");
    expect(texto).toBe("ok");
    expect(registrarUsoIA).not.toHaveBeenCalled();
  });

  it("resposta sem usage (defensivo) não derruba a transcrição nem lança ao gravar", async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ text: "ok, sem usage" }) });
    const texto = await transcreverAudio(new Uint8Array([1]), "audio/ogg", { client, companyId: "empresa-1" });
    expect(texto).toBe("ok, sem usage");
    expect(registrarUsoIA).toHaveBeenCalledWith(client, expect.objectContaining({ inputTokens: null, outputTokens: null, audioTokens: null, totalTokens: null }));
  });
});
