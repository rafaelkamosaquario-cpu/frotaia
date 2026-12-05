import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));

// ---- Anthropic client ----
const messagesCreate = vi.fn();
vi.mock("@/lib/anthropic/client", () => ({
  createAnthropicClient: () => ({ messages: { create: (...a: unknown[]) => messagesCreate(...a) } }),
  CLAUDE_MODEL: "mock-model",
}));

// ---- Tool schemas (o que vira `tools` na chamada da Anthropic) ----
vi.mock("@/lib/anthropic/tools", () => ({
  construirFerramentasAnthropic: () => [
    { name: "analisar_frete", description: "d", input_schema: { type: "object", properties: {} } },
    { name: "consultar_rota", description: "d", input_schema: { type: "object", properties: {} } },
  ],
  construirFerramentaBuscaOficial: () => ({ type: "web_search_20260209", name: "web_search", allowed_domains: [] }),
  construirFerramentaLeituraOficial: () => ({ type: "web_fetch_20260209", name: "web_fetch", allowed_domains: [] }),
  construirFerramentaBuscaAmpla: () => ({ type: "web_search_20260209", name: "web_search" }),
  construirFerramentaLeituraAmpla: () => ({ type: "web_fetch_20260209", name: "web_fetch" }),
  CAMPOS_DE_CONTEXTO_RESERVADOS: new Set(["userId", "companyId", "conversationId", "sourceMessageId"]),
}));

vi.mock("@/lib/anthropic/systemPrompt", () => ({ construirSystemPrompt: () => "system prompt fixo" }));

// ---- Persistência (mockada como passthrough — não é o que este teste cobre) ----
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
  // Passthrough: só executa a ferramenta, ignora a gravação em tool_executions (fora do escopo deste teste).
  saveToolExecution: async (_client: unknown, _companyId: unknown, _params: unknown, executar: () => unknown) => executar(),
}));

const executarAnalisarFrete = vi.fn().mockResolvedValue({ sucesso: true, mensagemResumo: "frete ok" });
const executarConsultarRota = vi.fn().mockResolvedValue({ sucesso: true, mensagemResumo: "rota ok" });
vi.mock("@/ai/tools", () => ({
  FERRAMENTAS_FROTA_IA: [
    { nome: "analisar_frete", executar: (...a: unknown[]) => executarAnalisarFrete(...a) },
    { nome: "consultar_rota", executar: (...a: unknown[]) => executarConsultarRota(...a) },
  ],
}));

function respostaTextoFinal(texto: string) {
  return { content: [{ type: "text", text: texto }], stop_reason: "end_turn" as const };
}

function respostaToolUse(nome: string) {
  return {
    content: [{ type: "tool_use", id: "tu-1", name: nome, input: {} }],
    stop_reason: "tool_use" as const,
  };
}

const CUSTOMER_CONTEXT = { company: null, memories: [], activeRadars: [], preferences: null } as never;
const VEHICLE_CONTEXT = { vehicle: null, costProfile: null, tireProfiles: [] } as never;
const CONVERSATION = { id: "conv-1", title: "algo" } as never;

beforeEach(() => {
  vi.clearAllMocks();
  appendMessage.mockResolvedValue({ id: "msg-in", created_at: "2026-09-11T00:00:00Z" });
  listMessages.mockResolvedValue([]);
});

describe("gerarRespostaAssistente — ferramentasPermitidas (inversão do funil, 09/2026)", () => {
  it("envia estado atual validado mesmo quando histórico afirma demonstração", async () => {
    listMessages.mockResolvedValue([{ role: "assistant", content: "Ainda está na demonstração; não posso registrar." }]);
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("Acesso verificado"));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");
    await gerarRespostaAssistente({ client: {} as never, userId: "user-1", companyId: "empresa-1",
      conversation: CONVERSATION, customerContext: CUSTOMER_CONTEXT, vehicleContext: VEHICLE_CONTEXT,
      mensagemUsuario: "Registre a despesa autorizada", operationalAccessAllowed: true });
    expect(messagesCreate.mock.calls[0][0].system).toContain("TRIAL válido permite uso operacional");
    expect(messagesCreate.mock.calls[0][0].system).toContain("não descrevem o estado atual");
  });
  it("bloqueia execução fora da permissão mesmo quando o modelo solicita a ferramenta", async () => {
    messagesCreate.mockResolvedValueOnce(respostaToolUse("consultar_rota"));
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("vamos continuar com a análise"));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");
    const resposta = await gerarRespostaAssistente({
      client: {} as never, userId: "user-1", companyId: "empresa-1",
      conversation: CONVERSATION, customerContext: CUSTOMER_CONTEXT, vehicleContext: VEHICLE_CONTEXT,
      mensagemUsuario: "consulte a rota", ferramentasPermitidas: ["analisar_frete"], modoDemo: true,
    });
    expect(executarConsultarRota).not.toHaveBeenCalled();
    expect(resposta.ferramentasExecutadas).toEqual([]);
  });
  it("sem ferramentasPermitidas, manda as 2 ferramentas completas pra Anthropic (comportamento de sempre)", async () => {
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("oi"));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");

    await gerarRespostaAssistente({
      client: {} as never,
      userId: "user-1",
      companyId: "empresa-1",
      conversation: CONVERSATION,
      customerContext: CUSTOMER_CONTEXT,
      vehicleContext: VEHICLE_CONTEXT,
      mensagemUsuario: "oi",
    });

    const toolsEnviadas = messagesCreate.mock.calls[0][0].tools.map((t: { name: string }) => t.name);
    expect(toolsEnviadas).toEqual(expect.arrayContaining(["analisar_frete", "consultar_rota"]));
  });

  it("com ferramentasPermitidas, filtra as ferramentas próprias — só a(s) liberada(s) chega(m) na Anthropic", async () => {
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("oi"));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");

    await gerarRespostaAssistente({
      client: {} as never,
      userId: "user-1",
      companyId: "empresa-1",
      conversation: CONVERSATION,
      customerContext: CUSTOMER_CONTEXT,
      vehicleContext: VEHICLE_CONTEXT,
      mensagemUsuario: "quero calcular um frete",
      ferramentasPermitidas: ["analisar_frete"],
    });

    const toolsEnviadas = messagesCreate.mock.calls[0][0].tools.map((t: { name: string }) => t.name);
    expect(toolsEnviadas).toContain("analisar_frete");
    expect(toolsEnviadas).not.toContain("consultar_rota");
  });

  it("ferramenta restrita continua fora da lista mesmo se o histórico/prompt tentar mencioná-la (busca oficial nunca é restringida)", async () => {
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("oi"));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");

    await gerarRespostaAssistente({
      client: {} as never,
      userId: "user-1",
      companyId: "empresa-1",
      conversation: CONVERSATION,
      customerContext: CUSTOMER_CONTEXT,
      vehicleContext: VEHICLE_CONTEXT,
      mensagemUsuario: "oi",
      ferramentasPermitidas: ["consultar_rota"],
    });

    const nomesFerramentas = messagesCreate.mock.calls[0][0].tools.map((t: { name: string }) => t.name);
    expect(nomesFerramentas).toContain("web_search");
    expect(nomesFerramentas).toContain("web_fetch");
  });
});

describe("gerarRespostaAssistente — ferramentasExecutadas no retorno", () => {
  it("devolve o nome de cada ferramenta executada com sucesso na rodada", async () => {
    messagesCreate.mockResolvedValueOnce(respostaToolUse("analisar_frete"));
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("esse frete compensa"));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");

    const resposta = await gerarRespostaAssistente({
      client: {} as never,
      userId: "user-1",
      companyId: "empresa-1",
      conversation: CONVERSATION,
      customerContext: CUSTOMER_CONTEXT,
      vehicleContext: VEHICLE_CONTEXT,
      mensagemUsuario: "Curitiba pra São Paulo por R$4200, compensa?",
      ferramentasPermitidas: ["analisar_frete"],
      modoDemo: true,
    });

    expect(resposta.ferramentasExecutadas).toEqual(["analisar_frete"]);
    expect(resposta.message.content).toBe("esse frete compensa");
  });

  it("sem nenhuma ferramenta chamada na rodada, devolve array vazio", async () => {
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("me conta mais sobre o frete"));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");

    const resposta = await gerarRespostaAssistente({
      client: {} as never,
      userId: "user-1",
      companyId: "empresa-1",
      conversation: CONVERSATION,
      customerContext: CUSTOMER_CONTEXT,
      vehicleContext: VEHICLE_CONTEXT,
      mensagemUsuario: "quero analisar um frete",
      ferramentasPermitidas: ["analisar_frete"],
      modoDemo: true,
    });

    expect(resposta.ferramentasExecutadas).toEqual([]);
  });

  it("ferramenta que falha (sucesso: false) NÃO entra em ferramentasExecutadas", async () => {
    executarConsultarRota.mockResolvedValueOnce({ sucesso: false, mensagemResumo: "endereço não encontrado" });
    messagesCreate.mockResolvedValueOnce(respostaToolUse("consultar_rota"));
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("não consegui achar o endereço"));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");

    const resposta = await gerarRespostaAssistente({
      client: {} as never,
      userId: "user-1",
      companyId: "empresa-1",
      conversation: CONVERSATION,
      customerContext: CUSTOMER_CONTEXT,
      vehicleContext: VEHICLE_CONTEXT,
      mensagemUsuario: "rota de X pra Y",
      ferramentasPermitidas: ["consultar_rota"],
      modoDemo: true,
    });

    expect(resposta.ferramentasExecutadas).toEqual([]);
  });
});
const getAppAddonState = vi.fn().mockResolvedValue({ allowed: true, baseActive: true, preserved: true, until: null });
vi.mock("@/services/supabase/appAddonService", () => ({ getAppAddonState: (...a: unknown[]) => getAppAddonState(...a) }));

describe("gerarRespostaAssistente — oferta única (12/2026): roteamento de recurso do app no WhatsApp", () => {
  it("cliente incluído pela oferta única: system prompt explica inclusão (não menciona o adicional pago)", async () => {
    getAppAddonState.mockResolvedValueOnce({ allowed: true, baseActive: true, preserved: false, until: null, incluidoPelaOfertaUnica: true });
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("oi"));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");

    await gerarRespostaAssistente({
      client: {} as never, userId: "user-1", companyId: "empresa-1",
      conversation: CONVERSATION, customerContext: CUSTOMER_CONTEXT, vehicleContext: VEHICLE_CONTEXT,
      mensagemUsuario: "oi", experienciaWhatsappV1: true,
    });

    const system = messagesCreate.mock.calls[0][0].system as string;
    expect(system).toContain("já inclui o aplicativo sem custo adicional");
    expect(system).toContain("vincular_painel");
    expect(system).not.toContain("Aplicativo adicional R$9,90/mês");
  });

  it("recurso do app (gerenciar_google_calendar) chamado no WhatsApp por cliente incluído: tool_result orienta vincular_painel, sem mencionar o adicional pago", async () => {
    getAppAddonState.mockResolvedValueOnce({ allowed: true, baseActive: true, preserved: false, until: null, incluidoPelaOfertaUnica: true });
    messagesCreate.mockResolvedValueOnce(respostaToolUse("gerenciar_google_calendar"));
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("esse recurso é do aplicativo"));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");

    await gerarRespostaAssistente({
      client: {} as never, userId: "user-1", companyId: "empresa-1",
      conversation: CONVERSATION, customerContext: CUSTOMER_CONTEXT, vehicleContext: VEHICLE_CONTEXT,
      mensagemUsuario: "quero configurar um lembrete", experienciaWhatsappV1: true,
    });

    const mensagensSegundaRodada = messagesCreate.mock.calls[1][0].messages;
    const toolResult = mensagensSegundaRodada[mensagensSegundaRodada.length - 1].content[0].content as string;
    expect(toolResult).toContain("já incluso nesta assinatura sem custo adicional");
    expect(toolResult).toContain("vincular_painel");
    expect(toolResult).not.toContain("Consulte as condições do adicional");
  });

  it("mesmo recurso do app, cliente NÃO incluído (legado): tool_result continua orientando o adicional pago", async () => {
    getAppAddonState.mockResolvedValueOnce({ allowed: false, baseActive: true, preserved: false, until: null, incluidoPelaOfertaUnica: false });
    messagesCreate.mockResolvedValueOnce(respostaToolUse("gerenciar_google_calendar"));
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("esse recurso é do aplicativo"));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");

    await gerarRespostaAssistente({
      client: {} as never, userId: "user-1", companyId: "empresa-1",
      conversation: CONVERSATION, customerContext: CUSTOMER_CONTEXT, vehicleContext: VEHICLE_CONTEXT,
      mensagemUsuario: "quero configurar um lembrete", experienciaWhatsappV1: true,
    });

    const mensagensSegundaRodada = messagesCreate.mock.calls[1][0].messages;
    const toolResult = mensagensSegundaRodada[mensagensSegundaRodada.length - 1].content[0].content as string;
    expect(toolResult).toContain("Consulte as condições do adicional");
  });
});

describe("gerarRespostaAssistente — log interno de uso de IA (ai_usage_log)", () => {
  it("grava 1 linha por rodada via RPC log_ai_usage, com canal derivado (sem experienciaWhatsappV1/origemPainelDeGestao = app) e nunca texto da conversa", async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null });
    const from = vi.fn(() => ({ update: vi.fn().mockReturnValue({ eq: vi.fn() }) }));
    messagesCreate.mockResolvedValueOnce({
      model: "claude-sonnet-5-mock",
      usage: { input_tokens: 200, output_tokens: 55, cache_creation_input_tokens: null, cache_read_input_tokens: 10 },
      ...respostaTextoFinal("resposta qualquer"),
    });
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");
    await gerarRespostaAssistente({
      client: { from, rpc } as never, userId: "user-1", companyId: "empresa-1",
      conversation: CONVERSATION, customerContext: CUSTOMER_CONTEXT, vehicleContext: VEHICLE_CONTEXT,
      mensagemUsuario: "qualquer coisa",
    });
    expect(rpc).toHaveBeenCalledWith("log_ai_usage", expect.objectContaining({
      p_company_id: "empresa-1", p_source: "chat_assistente", p_provider: "anthropic", p_canal: "app", p_model: "claude-sonnet-5-mock",
      p_input_tokens: 200, p_output_tokens: 55, p_cache_creation_input_tokens: null, p_cache_read_input_tokens: 10,
    }));
    expect(JSON.stringify(rpc.mock.calls[0])).not.toContain("qualquer coisa");
  });

  it("canal whatsapp quando experienciaWhatsappV1=true; canal painel quando origemPainelDeGestao=true", async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null });
    const from = vi.fn(() => ({ update: vi.fn().mockReturnValue({ eq: vi.fn() }) }));
    messagesCreate.mockResolvedValue(respostaTextoFinal("ok"));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");
    await gerarRespostaAssistente({
      client: { from, rpc } as never, userId: "user-1", companyId: "empresa-1",
      conversation: CONVERSATION, customerContext: CUSTOMER_CONTEXT, vehicleContext: VEHICLE_CONTEXT,
      mensagemUsuario: "oi", experienciaWhatsappV1: true,
    });
    await gerarRespostaAssistente({
      client: { from, rpc } as never, userId: "user-1", companyId: "empresa-1",
      conversation: CONVERSATION, customerContext: CUSTOMER_CONTEXT, vehicleContext: VEHICLE_CONTEXT,
      mensagemUsuario: "oi", origemPainelDeGestao: true,
    });
    expect(rpc).toHaveBeenNthCalledWith(1, "log_ai_usage", expect.objectContaining({ p_canal: "whatsapp" }));
    expect(rpc).toHaveBeenNthCalledWith(2, "log_ai_usage", expect.objectContaining({ p_canal: "painel" }));
  });

  it("resposta sem usage (mock antigo) não derruba a conversa — defensivo", async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null });
    const from = vi.fn(() => ({ update: vi.fn().mockReturnValue({ eq: vi.fn() }) }));
    messagesCreate.mockResolvedValueOnce(respostaTextoFinal("sem usage no mock"));
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");
    const resposta = await gerarRespostaAssistente({
      client: { from, rpc } as never, userId: "user-1", companyId: "empresa-1",
      conversation: CONVERSATION, customerContext: CUSTOMER_CONTEXT, vehicleContext: VEHICLE_CONTEXT,
      mensagemUsuario: "oi",
    });
    expect(resposta.message.content).toBe("sem usage no mock");
    expect(rpc).toHaveBeenCalledWith("log_ai_usage", expect.objectContaining({ p_input_tokens: null, p_output_tokens: null }));
  });

  it("sem dupla contagem: 1 chamada real à Anthropic = 1 registro, mesmo com 2 rodadas (tool_use + resposta final)", async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null });
    const from = vi.fn(() => ({ update: vi.fn().mockReturnValue({ eq: vi.fn() }) }));
    messagesCreate.mockResolvedValueOnce({ model: "m", usage: { input_tokens: 10, output_tokens: 1 }, ...respostaToolUse("analisar_frete") });
    messagesCreate.mockResolvedValueOnce({ model: "m", usage: { input_tokens: 20, output_tokens: 2 }, ...respostaTextoFinal("concluído") });
    const { gerarRespostaAssistente } = await import("./gerarRespostaAssistente");
    await gerarRespostaAssistente({
      client: { from, rpc } as never, userId: "user-1", companyId: "empresa-1",
      conversation: CONVERSATION, customerContext: CUSTOMER_CONTEXT, vehicleContext: VEHICLE_CONTEXT,
      mensagemUsuario: "analise esse frete",
    });
    // 2 rodadas reais de API = exatamente 2 registros (1 por rodada), nunca mais (nenhum caller externo duplica a gravação).
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(messagesCreate).toHaveBeenCalledTimes(2);
  });

  it("confirma que nenhum caller (webhook do WhatsApp, /api/chat) grava ai_usage_log por conta própria — só a função compartilhada", async () => {
    const fs = await import("node:fs");
    const webhook = fs.readFileSync(new URL("../../app/api/whatsapp/webhook/route.ts", import.meta.url), "utf-8");
    const chatRoute = fs.readFileSync(new URL("../../app/api/chat/route.ts", import.meta.url), "utf-8");
    expect(webhook).not.toContain("registrarUsoIA");
    expect(webhook).not.toContain("aiUsageService");
    expect(chatRoute).not.toContain("registrarUsoIA");
    expect(chatRoute).not.toContain("aiUsageService");
  });
});
