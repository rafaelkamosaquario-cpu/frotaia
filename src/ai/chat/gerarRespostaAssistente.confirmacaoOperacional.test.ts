import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Cobre a trava de confirmação de gravação operacional (revisão "gestor
 * operacional", 12/2026) — escopo: conversa operacional do Individual no
 * WhatsApp. Arquivo SEPARADO de gerarRespostaAssistente.test.ts de
 * propósito: aquele arquivo mocka `@/ai/tools` com só
 * analisar_frete/consultar_rota; este precisa de gerenciar_abastecimento
 * com um `executar` controlável por teste, e teria que redefinir o mock
 * inteiro — mais simples e mais seguro manter isolado (zero risco de
 * interferir nos 16 testes já existentes naquele arquivo).
 */

vi.mock("server-only", () => ({}));

const messagesCreate = vi.fn();
vi.mock("@/lib/anthropic/client", () => ({
  createAnthropicClient: () => ({ messages: { create: (...a: unknown[]) => messagesCreate(...a) } }),
  CLAUDE_MODEL: "mock-model",
}));

vi.mock("@/lib/anthropic/tools", () => ({
  construirFerramentasAnthropic: () => [
    { name: "gerenciar_abastecimento", description: "d", input_schema: { type: "object", properties: {} } },
    { name: "gerenciar_manutencao", description: "d", input_schema: { type: "object", properties: {} } },
  ],
  construirFerramentaBuscaOficial: () => ({ type: "web_search_20260209", name: "web_search", allowed_domains: [] }),
  construirFerramentaLeituraOficial: () => ({ type: "web_fetch_20260209", name: "web_fetch", allowed_domains: [] }),
  construirFerramentaBuscaAmpla: () => ({ type: "web_search_20260209", name: "web_search" }),
  construirFerramentaLeituraAmpla: () => ({ type: "web_fetch_20260209", name: "web_fetch" }),
  CAMPOS_DE_CONTEXTO_RESERVADOS: new Set(["userId", "companyId", "conversationId", "sourceMessageId", "__somenteValidar"]),
}));

vi.mock("@/lib/anthropic/systemPrompt", () => ({ construirSystemPrompt: () => "system prompt fixo" }));

const appendMessage = vi.fn();
const listMessages = vi.fn();
vi.mock("@/services/supabase/conversationService", () => ({
  appendMessage: (...a: unknown[]) => appendMessage(...a),
  listMessages: (...a: unknown[]) => listMessages(...a),
}));

vi.mock("@/services/supabase/analysisHistoryService", () => ({
  startAnalysisRun: vi.fn().mockResolvedValue({ id: "run-1" }),
  completeAnalysisRun: vi.fn().mockResolvedValue(undefined),
  failAnalysisRun: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/ai/context/customerContext", () => ({
  saveToolExecution: async (_client: unknown, _companyId: unknown, _params: unknown, executar: () => unknown) => executar(),
}));

vi.mock("@/services/supabase/appAddonService", () => ({
  getAppAddonState: vi.fn().mockResolvedValue({ allowed: true, baseActive: true, preserved: true, until: null }),
}));

const executarAbastecimento = vi.fn();
const executarManutencao = vi.fn();
vi.mock("@/ai/tools", () => ({
  FERRAMENTAS_FROTA_IA: [
    { nome: "gerenciar_abastecimento", executar: (...a: unknown[]) => executarAbastecimento(...a) },
    { nome: "gerenciar_manutencao", executar: (...a: unknown[]) => executarManutencao(...a) },
  ],
}));

// Mantém a lógica REAL de exigeConfirmacaoOperacional/calcularHashDadosOperacionais
// (já cobertas em operationalConfirmationGate.test.ts) — só a chamada de rede
// (resolverConfirmacaoOperacional, que depende de RPC/Supabase) é mockada.
const resolverConfirmacaoOperacional = vi.fn();
vi.mock("@/services/supabase/operationalConfirmationGate", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/services/supabase/operationalConfirmationGate")>();
  return { ...real, resolverConfirmacaoOperacional: (...a: unknown[]) => resolverConfirmacaoOperacional(...a) };
});

function respostaTextoFinal(texto: string) {
  return { content: [{ type: "text", text: texto }], stop_reason: "end_turn" as const };
}

function respostaToolUse(nome: string, input: Record<string, unknown>) {
  return { content: [{ type: "tool_use", id: "tu-1", name: nome, input }], stop_reason: "tool_use" as const };
}

const CUSTOMER_CONTEXT = { company: null, memories: [], activeRadars: [], preferences: null, role: "owner" } as never;
const VEHICLE_CONTEXT = { vehicle: null, costProfile: null, tireProfiles: [] } as never;
const CONVERSATION = { id: "conv-1", title: "algo" } as never;

const DADOS_ABASTECIMENTO = { modo: "CRIAR", veiculoId: "v1", data: "2026-12-20", litros: 300, valorTotal: 2100 };

const BASE_PARAMS = {
  client: {} as never,
  userId: "user-1",
  companyId: "empresa-1",
  conversation: CONVERSATION,
  customerContext: CUSTOMER_CONTEXT,
  vehicleContext: VEHICLE_CONTEXT,
};

beforeEach(() => {
  vi.clearAllMocks();
  appendMessage.mockResolvedValue({ id: "msg-in", created_at: "2026-12-20T00:00:00Z" });
  listMessages.mockResolvedValue([]);
});

describe("gerarRespostaAssistente — escopo da trava (fora do ramo Individual/WhatsApp/operacional)", () => {
  it("fora do escopo (modoDemo=true), nunca chama o gate — grava direto como sempre", async () => {
    executarAbastecimento.mockResolvedValueOnce({ sucesso: true, modo: "CRIAR", mensagemResumo: "Abastecimento de 300L registrado." });
    messagesCreate.mockResolvedValueOnce(respostaToolUse("gerenciar_abastecimento", DADOS_ABASTECIMENTO));
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("Registrei o abastecimento."));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");

    await gerarRespostaAssistente({
      ...BASE_PARAMS, mensagemUsuario: "abasteci 300L por R$2100 hoje",
      experienciaWhatsappV1: true, modoDemo: true, operationalAccessAllowed: true, planoIndividual: true,
    });

    expect(resolverConfirmacaoOperacional).not.toHaveBeenCalled();
    expect(executarAbastecimento).toHaveBeenCalledTimes(1);
    expect(executarAbastecimento.mock.calls[0][0].__somenteValidar).toBeUndefined();
  });

  it("fora do escopo (planoIndividual=false, ex. Essencial/Pro), nunca chama o gate", async () => {
    executarAbastecimento.mockResolvedValueOnce({ sucesso: true, modo: "CRIAR", mensagemResumo: "Abastecimento de 300L registrado." });
    messagesCreate.mockResolvedValueOnce(respostaToolUse("gerenciar_abastecimento", DADOS_ABASTECIMENTO));
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("Registrei o abastecimento."));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");

    await gerarRespostaAssistente({
      ...BASE_PARAMS, mensagemUsuario: "abasteci 300L por R$2100 hoje",
      experienciaWhatsappV1: true, operationalAccessAllowed: true, planoIndividual: false,
    });

    expect(resolverConfirmacaoOperacional).not.toHaveBeenCalled();
    expect(executarAbastecimento).toHaveBeenCalledTimes(1);
  });

  it("fora do escopo (canal app, sem experienciaWhatsappV1), nunca chama o gate", async () => {
    executarAbastecimento.mockResolvedValueOnce({ sucesso: true, modo: "CRIAR", mensagemResumo: "Abastecimento de 300L registrado." });
    messagesCreate.mockResolvedValueOnce(respostaToolUse("gerenciar_abastecimento", DADOS_ABASTECIMENTO));
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("Registrei o abastecimento."));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");

    await gerarRespostaAssistente({
      ...BASE_PARAMS, mensagemUsuario: "abasteci 300L por R$2100 hoje",
      operationalAccessAllowed: true, planoIndividual: true,
    });

    expect(resolverConfirmacaoOperacional).not.toHaveBeenCalled();
  });

  it("sem acesso operacional válido (trial vencido), nunca chama o gate", async () => {
    executarAbastecimento.mockResolvedValueOnce({ sucesso: true, modo: "CRIAR", mensagemResumo: "Abastecimento de 300L registrado." });
    messagesCreate.mockResolvedValueOnce(respostaToolUse("gerenciar_abastecimento", DADOS_ABASTECIMENTO));
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("ok"));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");

    await gerarRespostaAssistente({
      ...BASE_PARAMS, mensagemUsuario: "abasteci 300L por R$2100 hoje",
      experienciaWhatsappV1: true, operationalAccessAllowed: false, planoIndividual: true,
    });

    expect(resolverConfirmacaoOperacional).not.toHaveBeenCalled();
  });
});

describe("gerarRespostaAssistente — trava de confirmação dentro do escopo (Individual, WhatsApp, operacional)", () => {
  const ESCOPO = { experienciaWhatsappV1: true, operationalAccessAllowed: true, planoIndividual: true } as const;

  it("dados incompletos (falta litros): nunca chama o gate, nunca grava — devolve o erro de validação de sempre", async () => {
    executarAbastecimento.mockResolvedValueOnce({
      sucesso: false, modo: "CRIAR", alertas: ["Faltam dados para registrar o abastecimento — nunca invento litros, valor ou data."],
      premissas: [], dadosFaltantes: ["litros"], mensagemResumo: "Faltam dados para registrar o abastecimento — nunca invento litros, valor ou data.",
    });
    messagesCreate.mockResolvedValueOnce(respostaToolUse("gerenciar_abastecimento", { modo: "CRIAR", veiculoId: "v1", data: "2026-12-20", valorTotal: 2100 }));
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("Quantos litros você abasteceu?"));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");

    await gerarRespostaAssistente({ ...BASE_PARAMS, mensagemUsuario: "abasteci hoje, paguei R$2100", ...ESCOPO });

    expect(resolverConfirmacaoOperacional).not.toHaveBeenCalled();
    expect(executarAbastecimento).toHaveBeenCalledTimes(1);
    expect(executarAbastecimento.mock.calls[0][0].__somenteValidar).toBe(true);
    const toolResult = messagesCreate.mock.calls[1][0].messages.at(-1).content[0];
    expect(toolResult.is_error).toBe(true);
    expect(toolResult.content).toContain("litros");
  });

  it("dados completos, primeira proposta (PENDING_NEW): valida mas NUNCA grava de verdade", async () => {
    executarAbastecimento.mockResolvedValueOnce({ sucesso: true, modo: "CRIAR", alertas: [], premissas: [], dadosFaltantes: [], mensagemResumo: "Dados válidos para registrar o abastecimento, aguardando confirmação." });
    resolverConfirmacaoOperacional.mockResolvedValueOnce({ decision: "PENDING_NEW", pendingId: "pend-1" });
    messagesCreate.mockResolvedValueOnce(respostaToolUse("gerenciar_abastecimento", DADOS_ABASTECIMENTO));
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("300 L de diesel por R$2.100, hoje. Posso registrar?"));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");

    await gerarRespostaAssistente({ ...BASE_PARAMS, mensagemUsuario: "abasteci 300L por R$2100 hoje", ...ESCOPO });

    expect(resolverConfirmacaoOperacional).toHaveBeenCalledTimes(1);
    expect(executarAbastecimento).toHaveBeenCalledTimes(1); // só a validação — nunca a gravação real
    const toolResult = messagesCreate.mock.calls[1][0].messages.at(-1).content[0];
    expect(toolResult.is_error).toBe(false);
    expect(toolResult.content).toContain("aguardando_confirmacao");
    expect(toolResult.content).toContain("Posso registrar");
    expect(toolResult.content).not.toContain("userId");
    expect(toolResult.content).not.toContain("companyId");
  });

  it("mesma mensagem tentando se autoconfirmar (PENDING_EXISTING): nunca grava, pede confirmação de novo", async () => {
    executarAbastecimento.mockResolvedValueOnce({ sucesso: true, modo: "CRIAR", alertas: [], premissas: [], dadosFaltantes: [], mensagemResumo: "ok" });
    resolverConfirmacaoOperacional.mockResolvedValueOnce({ decision: "PENDING_EXISTING", pendingId: "pend-1" });
    messagesCreate.mockResolvedValueOnce(respostaToolUse("gerenciar_abastecimento", DADOS_ABASTECIMENTO));
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("ainda aguardando"));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");

    await gerarRespostaAssistente({ ...BASE_PARAMS, mensagemUsuario: "abasteci 300L por R$2100 hoje", ...ESCOPO });

    expect(executarAbastecimento).toHaveBeenCalledTimes(1);
    const toolResult = messagesCreate.mock.calls[1][0].messages.at(-1).content[0];
    expect(toolResult.content).toContain("Ainda aguardando");
  });

  it("confirmação válida (EXECUTE): valida, confirma, e SÓ ENTÃO grava de verdade — exatamente 1 gravação real", async () => {
    executarAbastecimento
      .mockResolvedValueOnce({ sucesso: true, modo: "CRIAR", alertas: [], premissas: [], dadosFaltantes: [], mensagemResumo: "Dados válidos para registrar o abastecimento, aguardando confirmação." })
      .mockResolvedValueOnce({ sucesso: true, modo: "CRIAR", alertas: [], premissas: [], dadosFaltantes: [], mensagemResumo: "Abastecimento de 300L registrado." });
    resolverConfirmacaoOperacional.mockResolvedValueOnce({ decision: "EXECUTE", pendingId: "pend-1" });
    messagesCreate.mockResolvedValueOnce(respostaToolUse("gerenciar_abastecimento", DADOS_ABASTECIMENTO));
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("Registrei o abastecimento: 300 L de diesel por R$2.100."));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");

    const resposta = await gerarRespostaAssistente({ ...BASE_PARAMS, mensagemUsuario: "sim, pode registrar", ...ESCOPO });

    expect(executarAbastecimento).toHaveBeenCalledTimes(2);
    expect(executarAbastecimento.mock.calls[0][0].__somenteValidar).toBe(true); // validação
    expect(executarAbastecimento.mock.calls[1][0].__somenteValidar).toBeUndefined(); // gravação real
    expect(executarAbastecimento.mock.calls[1][0].confirmacao).toBe(true); // nunca pede a flag de novo ao modelo
    const toolResult = messagesCreate.mock.calls[1][0].messages.at(-1).content[0];
    expect(toolResult.is_error).toBe(false);
    expect(toolResult.content).toContain("registrado");
    expect(resposta.ferramentasExecutadas).toEqual(["gerenciar_abastecimento"]);
  });

  it("EXCLUIR sem autorização válida (PENDING_NEW): nunca chama a exclusão real, mesmo que o modelo não mande confirmacao nenhuma", async () => {
    executarAbastecimento.mockResolvedValueOnce({ sucesso: true, modo: "EXCLUIR", alertas: [], premissas: [], dadosFaltantes: [], mensagemResumo: "Abastecimento identificado, aguardando confirmação para excluir." });
    resolverConfirmacaoOperacional.mockResolvedValueOnce({ decision: "PENDING_NEW", pendingId: "pend-excluir-1" });
    messagesCreate.mockResolvedValueOnce(respostaToolUse("gerenciar_abastecimento", { modo: "EXCLUIR", fillupId: "fillup-1" }));
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("Esse abastecimento de 300L. Posso excluir?"));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");

    await gerarRespostaAssistente({ ...BASE_PARAMS, mensagemUsuario: "apaga aquele abastecimento errado", ...ESCOPO });

    expect(executarAbastecimento).toHaveBeenCalledTimes(1); // só a validação
    expect(executarAbastecimento.mock.calls[0][0].__somenteValidar).toBe(true);
    const toolResult = messagesCreate.mock.calls[1][0].messages.at(-1).content[0];
    expect(toolResult.content).toContain("aguardando_confirmacao");
  });

  it("EXCLUIR com autorização válida (EXECUTE): só agora chama a exclusão real, e o servidor força confirmacao:true — o modelo não precisa (nem pode) controlar essa flag", async () => {
    executarAbastecimento
      .mockResolvedValueOnce({ sucesso: true, modo: "EXCLUIR", alertas: [], premissas: [], dadosFaltantes: [], mensagemResumo: "ok" })
      .mockResolvedValueOnce({ sucesso: true, modo: "EXCLUIR", alertas: [], premissas: [], dadosFaltantes: [], mensagemResumo: "Abastecimento excluído." });
    resolverConfirmacaoOperacional.mockResolvedValueOnce({ decision: "EXECUTE", pendingId: "pend-excluir-1" });
    // O modelo chama de novo SEM nenhuma flag confirmacao — a autorização vem
    // inteiramente do gate, nunca de algo que o modelo precisou declarar.
    messagesCreate.mockResolvedValueOnce(respostaToolUse("gerenciar_abastecimento", { modo: "EXCLUIR", fillupId: "fillup-1" }));
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("Excluí o abastecimento."));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");

    await gerarRespostaAssistente({ ...BASE_PARAMS, mensagemUsuario: "sim, pode excluir", ...ESCOPO });

    expect(executarAbastecimento).toHaveBeenCalledTimes(2);
    expect(executarAbastecimento.mock.calls[1][0].__somenteValidar).toBeUndefined();
    expect(executarAbastecimento.mock.calls[1][0].confirmacao).toBe(true); // forçado pelo servidor, não pelo modelo
    const toolResult = messagesCreate.mock.calls[1][0].messages.at(-1).content[0];
    expect(toolResult.is_error).toBe(false);
    expect(toolResult.content).toContain("excluído");
  });

  it("falha ao verificar a confirmação (RPC indisponível): nunca grava, erro seguro — nunca trata como aprovado", async () => {
    executarAbastecimento.mockResolvedValueOnce({ sucesso: true, modo: "CRIAR", alertas: [], premissas: [], dadosFaltantes: [], mensagemResumo: "ok" });
    resolverConfirmacaoOperacional.mockRejectedValueOnce(new Error("conexão falhou"));
    messagesCreate.mockResolvedValueOnce(respostaToolUse("gerenciar_abastecimento", DADOS_ABASTECIMENTO));
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("não consegui confirmar"));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");

    await gerarRespostaAssistente({ ...BASE_PARAMS, mensagemUsuario: "sim, pode registrar", ...ESCOPO });

    expect(executarAbastecimento).toHaveBeenCalledTimes(1); // só a validação — nunca a gravação real
    const toolResult = messagesCreate.mock.calls[1][0].messages.at(-1).content[0];
    expect(toolResult.is_error).toBe(true);
  });

  it("extensão a gerenciar_manutencao (12/2026): primeira proposta (CONCLUIR) nunca grava de verdade", async () => {
    executarManutencao.mockResolvedValueOnce({ sucesso: true, modo: "CONCLUIR", alertas: [], premissas: [], dadosFaltantes: [], mensagemResumo: "Dados válidos para concluir a manutenção, aguardando confirmação." });
    resolverConfirmacaoOperacional.mockResolvedValueOnce({ decision: "PENDING_NEW", pendingId: "pend-m1" });
    messagesCreate.mockResolvedValueOnce(respostaToolUse("gerenciar_manutencao", { modo: "CONCLUIR", scheduleId: "sched-1", custo: 350 }));
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("Manutenção de R$350. Posso registrar?"));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");

    await gerarRespostaAssistente({ ...BASE_PARAMS, mensagemUsuario: "troquei o óleo, custou R$350", ...ESCOPO });

    expect(executarManutencao).toHaveBeenCalledTimes(1);
    expect(executarManutencao.mock.calls[0][0].__somenteValidar).toBe(true);
    const toolResult = messagesCreate.mock.calls[1][0].messages.at(-1).content[0];
    expect(toolResult.content).toContain("aguardando_confirmacao");
  });

  it("extensão a gerenciar_manutencao (12/2026): confirmação válida grava exatamente 1 vez", async () => {
    executarManutencao
      .mockResolvedValueOnce({ sucesso: true, modo: "CONCLUIR", alertas: [], premissas: [], dadosFaltantes: [], mensagemResumo: "ok" })
      .mockResolvedValueOnce({ sucesso: true, modo: "CONCLUIR", alertas: [], premissas: [], dadosFaltantes: [], mensagemResumo: "Manutenção concluída." });
    resolverConfirmacaoOperacional.mockResolvedValueOnce({ decision: "EXECUTE", pendingId: "pend-m1" });
    messagesCreate.mockResolvedValueOnce(respostaToolUse("gerenciar_manutencao", { modo: "CONCLUIR", scheduleId: "sched-1", custo: 350 }));
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("Registrei a manutenção."));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");

    await gerarRespostaAssistente({ ...BASE_PARAMS, mensagemUsuario: "sim, pode registrar", ...ESCOPO });

    expect(executarManutencao).toHaveBeenCalledTimes(2);
    expect(executarManutencao.mock.calls[1][0].__somenteValidar).toBeUndefined();
  });

  it("falha na gravação real mesmo após EXECUTE: nunca alega sucesso, tool_result reflete o erro", async () => {
    executarAbastecimento
      .mockResolvedValueOnce({ sucesso: true, modo: "CRIAR", alertas: [], premissas: [], dadosFaltantes: [], mensagemResumo: "ok" })
      .mockRejectedValueOnce(new Error("falha de banco"));
    resolverConfirmacaoOperacional.mockResolvedValueOnce({ decision: "EXECUTE", pendingId: "pend-1" });
    messagesCreate.mockResolvedValueOnce(respostaToolUse("gerenciar_abastecimento", DADOS_ABASTECIMENTO));
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("Não consegui confirmar o registro do abastecimento."));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");

    await gerarRespostaAssistente({ ...BASE_PARAMS, mensagemUsuario: "sim, pode registrar", ...ESCOPO });

    const toolResult = messagesCreate.mock.calls[1][0].messages.at(-1).content[0];
    expect(toolResult.is_error).toBe(true);
    expect(toolResult.content).toContain("falhou ao processar");
  });
});
