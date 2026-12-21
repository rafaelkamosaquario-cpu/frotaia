import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Guia de Primeiros Passos V1 (08/2026) — cobertura de integração do
 * dispatch dentro do webhook do WhatsApp (a rota nunca teve teste
 * dedicado antes desta rodada; a lógica do onboarding em si, checklist,
 * grupo etc. já é coberta nos módulos que ela chama). Escopo aqui: só o
 * comportamento do GUIA (oferta, controles, comando permanente, nudge) —
 * não uma suíte completa de toda a rota.
 */

vi.mock("server-only", () => ({}));
const prepararEntradaDemo = vi.fn();
vi.mock("@/ai/whatsapp/demoMedia", () => ({ prepararEntradaDemo: (...args: unknown[]) => prepararEntradaDemo(...args) }));

vi.mock("@/lib/whatsapp/config", () => ({
  isWhatsappConfigured: () => true,
  getWhatsappConfig: () => ({ WHATSAPP_WEBHOOK_SECRET: "segredo", APP_URL: "https://frotaia.up.railway.app" }),
}));

const sendWhatsappText = vi.fn();
const sendWhatsappOptionList = vi.fn();
const sendWhatsappButtons = vi.fn();
vi.mock("@/lib/whatsapp/zapiClient", () => ({
  sendWhatsappText: (...a: unknown[]) => sendWhatsappText(...a),
  sendWhatsappOptionList: (...a: unknown[]) => sendWhatsappOptionList(...a),
  sendWhatsappButtons: (...a: unknown[]) => sendWhatsappButtons(...a),
}));

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

const resolveOrCreateUserByPhone = vi.fn();
vi.mock("@/services/supabase/userIdentityService", () => ({
  resolveOrCreateUserByPhone: (...a: unknown[]) => resolveOrCreateUserByPhone(...a),
}));

const getOnboardingSession = vi.fn();
const createOnboardingSession = vi.fn();
const updateOnboardingSession = vi.fn();
vi.mock("@/services/supabase/onboardingSessionService", () => ({
  getOnboardingSession: (...a: unknown[]) => getOnboardingSession(...a),
  createOnboardingSession: (...a: unknown[]) => createOnboardingSession(...a),
  updateOnboardingSession: (...a: unknown[]) => updateOnboardingSession(...a),
}));

const finalizeOnboarding = vi.fn();
const criarEmpresaMinima = vi.fn();
vi.mock("@/ai/whatsapp/finalizeOnboarding", () => ({
  finalizeOnboarding: (...a: unknown[]) => finalizeOnboarding(...a),
  criarEmpresaMinima: (...a: unknown[]) => criarEmpresaMinima(...a),
}));

const processOnboardingMessage = vi.fn();
vi.mock("@/ai/whatsapp/onboardingConversation", async () => {
  const actual = await vi.importActual<typeof import("@/ai/whatsapp/onboardingConversation")>("@/ai/whatsapp/onboardingConversation");
  return { ...actual, processOnboardingMessage: (...a: unknown[]) => processOnboardingMessage(...a) };
});

const loadCustomerContext = vi.fn();
const loadVehicleContext = vi.fn();
vi.mock("@/ai/context/customerContext", () => ({
  loadCustomerContext: (...a: unknown[]) => loadCustomerContext(...a),
  loadVehicleContext: (...a: unknown[]) => loadVehicleContext(...a),
}));

const getOrCreateOpenConversation = vi.fn();
const appendMessage = vi.fn();
vi.mock("@/services/supabase/conversationService", () => ({
  getOrCreateOpenConversation: (...a: unknown[]) => getOrCreateOpenConversation(...a),
  appendMessage: (...a: unknown[]) => appendMessage(...a),
}));

const gerarRespostaAssistente = vi.fn();
vi.mock("@/ai/chat/gerarRespostaAssistente", () => ({ gerarRespostaAssistente: (...a: unknown[]) => gerarRespostaAssistente(...a) }));

const getSubscription = vi.fn();
vi.mock("@/services/supabase/subscriptionService", async () => {
  const actual = await vi.importActual<typeof import("@/services/supabase/subscriptionService")>("@/services/supabase/subscriptionService");
  return { ...actual, getSubscription: (...a: unknown[]) => getSubscription(...a) };
});

const findPendingChecklistDispatchByPhone = vi.fn();
vi.mock("@/services/supabase/checklistDispatchService", () => ({
  findPendingChecklistDispatchByPhone: (...a: unknown[]) => findPendingChecklistDispatchByPhone(...a),
  recordChecklistResponse: vi.fn(),
}));

vi.mock("@/services/freight/groupMessageIntake", () => ({ processarMensagemDeGrupo: vi.fn().mockResolvedValue(undefined) }));
const observation=vi.hoisted(()=>vi.fn().mockResolvedValue(true));
const fuelGroup=vi.hoisted(()=>vi.fn());
vi.mock('@/services/whatsapp/groupObservationIntake',()=>({processOperationalObservation:observation}));
vi.mock('@/services/fuel/groupFuelIntake',()=>({processGroupFuel:fuelGroup}));

const getGuideState = vi.fn();
const saveGuideState = vi.fn();
const markGuideOffered = vi.fn();
vi.mock("@/services/supabase/companyPreferencesService", () => ({
  getGuideState: (...a: unknown[]) => getGuideState(...a),
  saveGuideState: (...a: unknown[]) => saveGuideState(...a),
  markGuideOffered: (...a: unknown[]) => markGuideOffered(...a),
}));

const logEvent = vi.fn();
const captureError = vi.fn();
vi.mock("@/lib/observability/logger", () => ({
  logEvent: (...a: unknown[]) => logEvent(...a),
  captureError: (...a: unknown[]) => captureError(...a),
}));

const EMPRESA = "empresa-1";
const USER_ID = "user-1";

function chamarWebhook(body: Record<string, unknown>) {
  return async () => {
    const { POST } = await import("./route");
    return POST(new Request("https://app.example.com/api/whatsapp/webhook?token=segredo", { method: "POST", body: JSON.stringify(body) }));
  };
}

function mensagemTexto(texto: string, overrides: Record<string, unknown> = {}) {
  return { phone: "+5541999998888", messageId: `msg-${Math.random()}`, text: { message: texto }, ...overrides };
}

function mensagemLista(selectedRowId: string) {
  return { phone: "+5541999998888", messageId: `msg-${Math.random()}`, listResponseMessage: { selectedRowId } };
}

describe("Guia de Primeiros Passos V1 — dispatch no webhook do WhatsApp (08/2026)", () => {
  it('silent groups never reach the replying pilot or onboarding',async()=>{
    vi.clearAllMocks();vi.stubEnv('FUEL_GROUP_ENABLED','true');observation.mockResolvedValueOnce(true);
    const response=await chamarWebhook({isGroup:true,phone:'123-group',messageId:'silent',text:{message:'dados'}})();
    expect(response.status).toBe(200);expect(fuelGroup).not.toHaveBeenCalled();expect(sendWhatsappText).not.toHaveBeenCalled();expect(resolveOrCreateUserByPhone).not.toHaveBeenCalled();vi.unstubAllEnvs();
  });
  it('observation errors never fall through to group replies',async()=>{
    vi.clearAllMocks();vi.stubEnv('FUEL_GROUP_ENABLED','true');observation.mockRejectedValueOnce(new Error('db'));
    const response=await chamarWebhook({isGroup:true,phone:'123-group',messageId:'silent'})();
    expect(response.status).toBe(503);expect(fuelGroup).not.toHaveBeenCalled();expect(sendWhatsappText).not.toHaveBeenCalled();vi.unstubAllEnvs();
  });
  beforeEach(() => {
    vi.clearAllMocks();
    prepararEntradaDemo.mockImplementation(async (body) => ({ ok: true, texto: body.text?.message ?? "dados da mídia", extra: { content_type: "text" } }));
    resolveOrCreateUserByPhone.mockResolvedValue({ userId: USER_ID, channelId: "canal-1", isNew: false });
    criarEmpresaMinima.mockResolvedValue({ id: EMPRESA });
    getOnboardingSession.mockResolvedValue({ state: "completed", collected_data: {} });
    loadCustomerContext.mockResolvedValue({ company: { id: EMPRESA }, memories: [], role: "owner", preferences: {}, activeRadars: [] });
    loadVehicleContext.mockResolvedValue({ vehicle: null, costProfile: null, tireProfiles: [], insuranceExpiryDate: null, licensingExpiryDate: null });
    getOrCreateOpenConversation.mockResolvedValue({ id: "conv-1" });
    appendMessage.mockResolvedValue(undefined);
    gerarRespostaAssistente.mockResolvedValue({ message: { id: "m-1", content: "resposta real da IA" } });
    getSubscription.mockResolvedValue({ status: "ATIVA", valido_ate: null, fleet_panel_included: false });
    findPendingChecklistDispatchByPhone.mockResolvedValue(null);
    saveGuideState.mockResolvedValue(undefined);
    markGuideOffered.mockResolvedValue(undefined);
    sendWhatsappText.mockResolvedValue(undefined);
    sendWhatsappOptionList.mockResolvedValue(undefined);
    sendWhatsappButtons.mockResolvedValue(undefined);
    processOnboardingMessage.mockReturnValue({
      nextState: "awaiting_name",
      collectedData: {},
      finalize: false,
      reply: { kind: "text", text: "ok" },
    });
  });

  it("1. cliente novo (sem acesso ainda) — guia NÃO aparece: nunca consulta guide state", async () => {
    resolveOrCreateUserByPhone.mockResolvedValue({ userId: USER_ID, channelId: "canal-1", isNew: true });
    await chamarWebhook(mensagemTexto("oi"))();
    expect(getGuideState).not.toHaveBeenCalled();
  });

  it("2. onboarding incompleto — guia NÃO aparece: retorna antes de chegar no dispatch do guia", async () => {
    getOnboardingSession.mockResolvedValue({ state: "awaiting_name", collected_data: {} });
    await chamarWebhook(mensagemTexto("Rafael"))();
    expect(getGuideState).not.toHaveBeenCalled();
  });

  it("3. onboarding concluído (trial/liberação válida) — guia É consultado no fluxo pós-onboarding", async () => {
    getGuideState.mockResolvedValue({ status: "not_started", step: null, offeredAt: "2026-08-01T00:00:00.000Z" });
    await chamarWebhook(mensagemTexto("quanto gasto de combustível?"))();
    expect(getGuideState).toHaveBeenCalledWith(expect.anything(), EMPRESA, "v1");
  });

  it("4. 'Fazer agora' inicia o guia no passo 1 (veículo) e persiste in_progress", async () => {
    getGuideState.mockResolvedValue({ status: "in_progress", step: null, offeredAt: "x" });
    const resposta = await chamarWebhook(mensagemLista("guide_v1_start"))();

    expect(resposta.status).toBe(200);
    expect(saveGuideState).toHaveBeenCalledWith(expect.anything(), EMPRESA, "v1", { status: "in_progress", step: "veiculo" });
    expect(sendWhatsappOptionList).toHaveBeenCalled();
    expect(gerarRespostaAssistente).not.toHaveBeenCalled(); // controle reconhecido nunca gasta chamada de IA
  });

  it("5. 'Depois' mantém not_started, sem dispensar de vez", async () => {
    getGuideState.mockResolvedValue({ status: "in_progress", step: null, offeredAt: "x" });
    await chamarWebhook(mensagemLista("guide_v1_later"))();
    expect(saveGuideState).toHaveBeenCalledWith(expect.anything(), EMPRESA, "v1", { status: "not_started", step: null });
  });

  it("6. 'Não preciso' dispensa (dismissed)", async () => {
    getGuideState.mockResolvedValue({ status: "in_progress", step: null, offeredAt: "x" });
    await chamarWebhook(mensagemLista("guide_v1_no_thanks"))();
    expect(saveGuideState).toHaveBeenCalledWith(expect.anything(), EMPRESA, "v1", { status: "dismissed", step: null });
  });

  it("7. avançar etapa: passo salvo 'frete' + Próximo → avança pra 'custos'", async () => {
    getGuideState.mockResolvedValue({ status: "in_progress", step: "frete", offeredAt: "x" });
    await chamarWebhook(mensagemLista("guide_v1_next"))();
    expect(saveGuideState).toHaveBeenCalledWith(expect.anything(), EMPRESA, "v1", { status: "in_progress", step: "custos" });
  });

  it("8. pular (sinônimo digitado de avançar) tem o mesmo efeito do botão Próximo", async () => {
    getGuideState.mockResolvedValue({ status: "in_progress", step: "veiculo", offeredAt: "x" });
    await chamarWebhook(mensagemTexto("pular"))();
    expect(saveGuideState).toHaveBeenCalledWith(expect.anything(), EMPRESA, "v1", { status: "in_progress", step: "frete" });
  });

  it("9. sair do guia: dismissed, mas preserva o passo salvo (permite retomar)", async () => {
    getGuideState.mockResolvedValue({ status: "in_progress", step: "custos", offeredAt: "x" });
    await chamarWebhook(mensagemLista("guide_v1_exit"))();
    expect(saveGuideState).toHaveBeenCalledWith(expect.anything(), EMPRESA, "v1", { status: "dismissed", step: "custos" });
  });

  it("10. retomar: comando manual depois de sair oferece continuar de onde parou", async () => {
    getGuideState.mockResolvedValue({ status: "dismissed", step: "custos", offeredAt: "x" });
    await chamarWebhook(mensagemTexto("primeiros passos"))();
    expect(sendWhatsappOptionList).toHaveBeenCalledWith(
      "+5541999998888",
      expect.stringContaining("passo 3"),
      expect.anything(),
      expect.anything(),
      expect.arrayContaining([expect.objectContaining({ id: "guide_v1_resume" })])
    );
    expect(saveGuideState).not.toHaveBeenCalled(); // só pergunta — a transição real só acontece na próxima resposta do cliente
  });

  it("10b. resposta 'continuar' à retomada volta pro passo salvo, não pro início", async () => {
    getGuideState.mockResolvedValue({ status: "in_progress", step: "radar", offeredAt: "x" });
    await chamarWebhook(mensagemLista("guide_v1_resume"))();
    expect(saveGuideState).toHaveBeenCalledWith(expect.anything(), EMPRESA, "v1", { status: "in_progress", step: "radar" });
  });

  it("11. concluir: avançar a partir do último passo de conteúdo (radar) marca completed", async () => {
    getGuideState.mockResolvedValue({ status: "in_progress", step: "radar", offeredAt: "x" });
    await chamarWebhook(mensagemLista("guide_v1_next"))();
    expect(saveGuideState).toHaveBeenCalledWith(expect.anything(), EMPRESA, "v1", { status: "completed", step: null });
    expect(sendWhatsappText).toHaveBeenCalledWith("+5541999998888", expect.stringContaining("essencial"));
  });

  it("12. reiniciar manualmente: comando depois de completed oferece 'fazer de novo'", async () => {
    getGuideState.mockResolvedValue({ status: "completed", step: null, offeredAt: "x" });
    await chamarWebhook(mensagemTexto("tutorial"))();
    expect(sendWhatsappOptionList).toHaveBeenCalledWith(
      "+5541999998888",
      expect.stringContaining("de novo"),
      expect.anything(),
      expect.anything(),
      expect.arrayContaining([expect.objectContaining({ id: "guide_v1_start" })])
    );
  });

  it("13/14. pergunta paralela à IA durante o guia: responde de verdade E lembra o passo, sem perder o progresso", async () => {
    getGuideState.mockResolvedValue({ status: "in_progress", step: "custos", offeredAt: "x" });
    gerarRespostaAssistente.mockResolvedValue({ message: { id: "m-2", content: "CPK é o custo por quilômetro rodado." } });

    await chamarWebhook(mensagemTexto("como funciona CPK?"))();

    expect(gerarRespostaAssistente).toHaveBeenCalledWith(expect.objectContaining({ mensagemUsuario: "como funciona CPK?" }));
    expect(sendWhatsappText).toHaveBeenCalledWith("+5541999998888", "CPK é o custo por quilômetro rodado.");
    expect(sendWhatsappOptionList).toHaveBeenCalledWith(
      "+5541999998888",
      expect.stringContaining("passo 3"),
      expect.anything(),
      expect.anything(),
      expect.anything()
    );
    expect(saveGuideState).not.toHaveBeenCalled(); // nunca perde/altera o passo por causa de uma pergunta paralela
  });

  it("15. análise de frete real durante o guia (passo 'frete'): a IA de verdade roda, não um exemplo fake", async () => {
    getGuideState.mockResolvedValue({ status: "in_progress", step: "frete", offeredAt: "x" });
    gerarRespostaAssistente.mockResolvedValue({ message: { id: "m-3", content: "Esse frete compensa: margem de 18%." } });

    await chamarWebhook(mensagemTexto("Curitiba para São Paulo por R$ 5.200, compensa?"))();

    expect(gerarRespostaAssistente).toHaveBeenCalledWith(expect.objectContaining({ mensagemUsuario: "Curitiba para São Paulo por R$ 5.200, compensa?" }));
  });

  it("16. registro real durante o guia (passo 'registro'): a ferramenta real roda pela IA", async () => {
    getGuideState.mockResolvedValue({ status: "in_progress", step: "registro", offeredAt: "x" });
    await chamarWebhook(mensagemTexto("Registre R$ 850 de manutenção no Scania."))();
    expect(gerarRespostaAssistente).toHaveBeenCalledWith(expect.objectContaining({ mensagemUsuario: "Registre R$ 850 de manutenção no Scania." }));
  });

  it("17. cliente existente não perde dados: nenhuma chamada de onboarding é feita fora do fluxo do guia", async () => {
    getGuideState.mockResolvedValue({ status: "in_progress", step: "veiculo", offeredAt: "x" });
    await chamarWebhook(mensagemLista("guide_v1_next"))();
    expect(finalizeOnboarding).not.toHaveBeenCalled();
    expect(updateOnboardingSession).not.toHaveBeenCalled();
  });

  it("18. nenhuma tool fica bloqueada pelo guia: assinatura vencida continua bloqueando pergunta real mesmo com guia em andamento", async () => {
    getGuideState.mockResolvedValue({ status: "in_progress", step: "custos", offeredAt: "x" });
    getSubscription.mockResolvedValue({ status: "EXPIRADA", valido_ate: "2020-01-01T00:00:00.000Z", fleet_panel_included: false });

    await chamarWebhook(mensagemTexto("quanto gasto de combustível esse mês?"))();

    expect(gerarRespostaAssistente).not.toHaveBeenCalled();
    expect(sendWhatsappText).toHaveBeenCalledWith("+5541999998888", expect.stringContaining("teste gratuito"));
  });

  it("19. guia em andamento não intercepta mensagens comuns não reconhecidas como controle — cai pro fluxo normal (help/funcionalidades continuam funcionando)", async () => {
    getGuideState.mockResolvedValue({ status: "in_progress", step: "veiculo", offeredAt: "x" });
    await chamarWebhook(mensagemTexto("ajuda"))();
    expect(sendWhatsappOptionList).toHaveBeenCalled(); // reabre o menu de sugestões, não o guia
  });

  it("20. comando de guia nunca dispara quando o guia já está em andamento (evita duplo aviso) — trata como controle normal se casar, senão cai no fluxo do passo atual", async () => {
    getGuideState.mockResolvedValue({ status: "in_progress", step: "veiculo", offeredAt: "x" });
    await chamarWebhook(mensagemTexto("tutorial"))();
    // "tutorial" não é um controle reconhecido (não é next/exit/etc) — vira pergunta livre pra IA, com lembrete depois
    expect(gerarRespostaAssistente).toHaveBeenCalled();
  });

  it("oferta do guia é enviada só 1x, no fechamento do onboarding — nunca reenviada se guide_v1_offered_at já existir", async () => {
    getOnboardingSession.mockResolvedValue({ state: "awaiting_consumption", collected_data: { name: "Rafael" } });
    processOnboardingMessage.mockReturnValue({
      nextState: "completed",
      collectedData: { name: "Rafael" },
      finalize: true,
      reply: { kind: "text", text: "ok" },
    });
    finalizeOnboarding.mockResolvedValue({ id: EMPRESA });
    getGuideState.mockResolvedValue({ status: "not_started", step: null, offeredAt: null });

    await chamarWebhook(mensagemTexto("2.8"))();

    expect(markGuideOffered).toHaveBeenCalledWith(expect.anything(), EMPRESA, "v1");
    expect(logEvent).toHaveBeenCalledWith(expect.objectContaining({ event: "guide_v1_offered" }));
  });

  it("oferta nunca é reenviada quando guide_v1_offered_at já está preenchido", async () => {
    getOnboardingSession.mockResolvedValue({ state: "awaiting_consumption", collected_data: { name: "Rafael" } });
    processOnboardingMessage.mockReturnValue({
      nextState: "completed",
      collectedData: { name: "Rafael" },
      finalize: true,
      reply: { kind: "text", text: "ok" },
    });
    finalizeOnboarding.mockResolvedValue({ id: EMPRESA });
    getGuideState.mockResolvedValue({ status: "not_started", step: null, offeredAt: "2026-08-01T00:00:00.000Z" });

    await chamarWebhook(mensagemTexto("2.8"))();

    expect(markGuideOffered).not.toHaveBeenCalled();
  });

  it("falha ao consultar/oferecer o guia nunca bloqueia a finalização do onboarding (best-effort)", async () => {
    getOnboardingSession.mockResolvedValue({ state: "awaiting_consumption", collected_data: { name: "Rafael" } });
    processOnboardingMessage.mockReturnValue({
      nextState: "completed",
      collectedData: { name: "Rafael" },
      finalize: true,
      reply: { kind: "text", text: "ok" },
    });
    finalizeOnboarding.mockResolvedValue({ id: EMPRESA });
    getGuideState.mockRejectedValue(new Error("Supabase fora do ar"));

    const resposta = await chamarWebhook(mensagemTexto("2.8"))();

    expect(resposta.status).toBe(200);
  });

  /**
   * `planoIndividual` (revisão "gestor operacional", 12/2026) — reaproveita
   * o mesmo par (company.fleet_panel_enabled OR
   * isFleetPanelAccessAllowed(subscription)) já usado em
   * appAddonService.ts/fleetPanelAccess.ts pra decidir "enterprise"
   * (Essencial/Pro). Individual é o oposto disso. Testado aqui (onboarding
   * já "completed") porque é o ramo de conversa operacional normal.
   */
  describe("planoIndividual repassado pra gerarRespostaAssistente (trava de confirmação operacional)", () => {
    beforeEach(() => {
      // `getGuideState` não é redefinido pelo beforeEach externo deste
      // describe (só limpo por vi.clearAllMocks, que NÃO reseta
      // mockResolvedValue/mockRejectedValue configurados por um teste
      // anterior) — fixa aqui um estado neutro pra estes 3 testes não
      // dependerem da ordem de execução dos demais testes do arquivo.
      getGuideState.mockResolvedValue({ status: "not_started", step: null, offeredAt: null });
    });

    it("empresa sem painel de gestão (Individual): planoIndividual=true", async () => {
      getSubscription.mockResolvedValue({ status: "ATIVA", valido_ate: null, fleet_panel_included: false });
      await chamarWebhook(mensagemTexto("abasteci 300 litros por R$2100 hoje"))();
      expect(gerarRespostaAssistente).toHaveBeenCalledWith(expect.objectContaining({ planoIndividual: true }));
    });

    it("empresa com company.fleet_panel_enabled=true (Essencial/Pro): planoIndividual=false", async () => {
      loadCustomerContext.mockResolvedValue({ company: { id: EMPRESA, fleet_panel_enabled: true }, memories: [], role: "owner", preferences: {}, activeRadars: [] });
      getSubscription.mockResolvedValue({ status: "ATIVA", valido_ate: null, fleet_panel_included: false });
      await chamarWebhook(mensagemTexto("abasteci 300 litros por R$2100 hoje"))();
      expect(gerarRespostaAssistente).toHaveBeenCalledWith(expect.objectContaining({ planoIndividual: false }));
    });

    it("empresa com fleet_panel_included na assinatura (Essencial/Pro via Mercado Pago): planoIndividual=false", async () => {
      getSubscription.mockResolvedValue({ status: "ATIVA", valido_ate: null, fleet_panel_included: true });
      await chamarWebhook(mensagemTexto("abasteci 300 litros por R$2100 hoje"))();
      expect(gerarRespostaAssistente).toHaveBeenCalledWith(expect.objectContaining({ planoIndividual: false }));
    });
  });
});

describe("Guia V1 — oferta automática exige isAccessAllowed (validação 08/2026)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prepararEntradaDemo.mockImplementation(async (body) => ({ ok: true, texto: body.text?.message ?? "dados da mídia", extra: { content_type: "text" } }));
    resolveOrCreateUserByPhone.mockResolvedValue({ userId: USER_ID, channelId: "canal-1", isNew: false });
    criarEmpresaMinima.mockResolvedValue({ id: EMPRESA });
    loadCustomerContext.mockResolvedValue({ company: { id: EMPRESA }, memories: [], role: "owner", preferences: {}, activeRadars: [] });
    loadVehicleContext.mockResolvedValue({ vehicle: null, costProfile: null, tireProfiles: [], insuranceExpiryDate: null, licensingExpiryDate: null });
    getOrCreateOpenConversation.mockResolvedValue({ id: "conv-1" });
    appendMessage.mockResolvedValue(undefined);
    sendWhatsappText.mockResolvedValue(undefined);
    sendWhatsappOptionList.mockResolvedValue(undefined);
    saveGuideState.mockResolvedValue(undefined);
    markGuideOffered.mockResolvedValue(undefined);
    getGuideState.mockResolvedValue({ status: "not_started", step: null, offeredAt: null });
    finalizeOnboarding.mockResolvedValue({ id: EMPRESA });
  });

  function finalizarOnboarding() {
    getOnboardingSession.mockResolvedValue({ state: "awaiting_consumption", collected_data: { name: "Rafael" } });
    processOnboardingMessage.mockReturnValue({
      nextState: "completed",
      collectedData: { name: "Rafael" },
      finalize: true,
      reply: { kind: "text", text: "ok" },
    });
    return chamarWebhook(mensagemTexto("2.8"))();
  }

  const FUTURO = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const PASSADO = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  it("1. cliente novo com trial válido — guia oferecido", async () => {
    getSubscription.mockResolvedValue({ status: "TRIAL", valido_ate: FUTURO, fleet_panel_included: false });
    await finalizarOnboarding();
    expect(markGuideOffered).toHaveBeenCalledWith(expect.anything(), EMPRESA, "v1");
  });

  it("2. cliente pago (assinatura ATIVA recorrente) — guia oferecido", async () => {
    getSubscription.mockResolvedValue({ status: "ATIVA", valido_ate: null, fleet_panel_included: false });
    await finalizarOnboarding();
    expect(markGuideOffered).toHaveBeenCalled();
  });

  it("4. cliente sem assinatura nenhuma (null) — guia NÃO oferecido", async () => {
    getSubscription.mockResolvedValue(null);
    await finalizarOnboarding();
    expect(markGuideOffered).not.toHaveBeenCalled();
    expect(sendWhatsappOptionList).not.toHaveBeenCalledWith("+5541999998888", expect.stringContaining("guia rápido"), expect.anything(), expect.anything(), expect.anything());
  });

  it("5. trial expirado (valido_ate no passado) — guia NÃO oferecido", async () => {
    getSubscription.mockResolvedValue({ status: "TRIAL", valido_ate: PASSADO, fleet_panel_included: false });
    await finalizarOnboarding();
    expect(markGuideOffered).not.toHaveBeenCalled();
  });

  it("6. telefone já usou trial antes (criarAssinaturaTeste grava EXPIRADA na hora) — guia NÃO oferecido", async () => {
    getSubscription.mockResolvedValue({ status: "EXPIRADA", valido_ate: PASSADO, fleet_panel_included: false });
    await finalizarOnboarding();
    expect(markGuideOffered).not.toHaveBeenCalled();
  });

  it("7. assinatura CANCELADA — guia NÃO oferecido", async () => {
    getSubscription.mockResolvedValue({ status: "CANCELADA", valido_ate: null, fleet_panel_included: false });
    await finalizarOnboarding();
    expect(markGuideOffered).not.toHaveBeenCalled();
  });

  it("8. assinatura EXPIRADA — guia NÃO oferecido", async () => {
    getSubscription.mockResolvedValue({ status: "EXPIRADA", valido_ate: null, fleet_panel_included: false });
    await finalizarOnboarding();
    expect(markGuideOffered).not.toHaveBeenCalled();
  });

  it("9. assinatura INADIMPLENTE — guia NÃO oferecido", async () => {
    getSubscription.mockResolvedValue({ status: "INADIMPLENTE", valido_ate: null, fleet_panel_included: false });
    await finalizarOnboarding();
    expect(markGuideOffered).not.toHaveBeenCalled();
  });

  it("10. guia já dispensado (offeredAt já preenchido) — nunca reoferece, mesmo com acesso válido", async () => {
    getSubscription.mockResolvedValue({ status: "ATIVA", valido_ate: null, fleet_panel_included: false });
    getGuideState.mockResolvedValue({ status: "dismissed", step: null, offeredAt: "2026-08-01T00:00:00.000Z" });
    await finalizarOnboarding();
    expect(markGuideOffered).not.toHaveBeenCalled();
  });

  it("sem acesso válido: cadastro conclui normalmente mesmo assim (o guia é o único bloqueado, nunca o onboarding)", async () => {
    getSubscription.mockResolvedValue(null);
    const resposta = await finalizarOnboarding();
    expect(resposta.status).toBe(200);
    expect(finalizeOnboarding).toHaveBeenCalled();
  });
});

describe("Guia V1 — interação manual/em andamento também exige isAccessAllowed (validação 08/2026)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prepararEntradaDemo.mockImplementation(async (body) => ({ ok: true, texto: body.text?.message ?? "dados da mídia", extra: { content_type: "text" } }));
    resolveOrCreateUserByPhone.mockResolvedValue({ userId: USER_ID, channelId: "canal-1", isNew: false });
    criarEmpresaMinima.mockResolvedValue({ id: EMPRESA });
    getOnboardingSession.mockResolvedValue({ state: "completed", collected_data: {} });
    loadCustomerContext.mockResolvedValue({ company: { id: EMPRESA }, memories: [], role: "owner", preferences: {}, activeRadars: [] });
    loadVehicleContext.mockResolvedValue({ vehicle: null, costProfile: null, tireProfiles: [], insuranceExpiryDate: null, licensingExpiryDate: null });
    getOrCreateOpenConversation.mockResolvedValue({ id: "conv-1" });
    appendMessage.mockResolvedValue(undefined);
    sendWhatsappText.mockResolvedValue(undefined);
    sendWhatsappOptionList.mockResolvedValue(undefined);
    saveGuideState.mockResolvedValue(undefined);
    findPendingChecklistDispatchByPhone.mockResolvedValue(null);
  });

  it("guia em andamento + assinatura vencida: 'Próximo' NÃO avança o passo (sem acesso, o toque não tem efeito nenhum no guia)", async () => {
    getGuideState.mockResolvedValue({ status: "in_progress", step: "veiculo", offeredAt: "x" });
    getSubscription.mockResolvedValue({ status: "EXPIRADA", valido_ate: null, fleet_panel_included: false });

    const resposta = await chamarWebhook(mensagemLista("guide_v1_next"))();

    expect(resposta.status).toBe(200);
    expect(saveGuideState).not.toHaveBeenCalled();
    expect(gerarRespostaAssistente).not.toHaveBeenCalled();
  });

  it("comando manual ('primeiros passos') + assinatura vencida: NÃO reabre o guia, cai no gate normal de assinatura", async () => {
    getGuideState.mockResolvedValue({ status: "dismissed", step: null, offeredAt: "x" });
    getSubscription.mockResolvedValue({ status: "CANCELADA", valido_ate: null, fleet_panel_included: false });

    await chamarWebhook(mensagemTexto("primeiros passos"))();

    expect(sendWhatsappOptionList).not.toHaveBeenCalledWith(
      "+5541999998888",
      expect.stringContaining("guia rápido"),
      expect.anything(),
      expect.anything(),
      expect.anything()
    );
    expect(sendWhatsappText).toHaveBeenCalledWith("+5541999998888", expect.stringContaining("teste gratuito"));
  });

  it("comando manual funciona normalmente quando o cliente TEM acesso válido (não regrediu)", async () => {
    getGuideState.mockResolvedValue({ status: "dismissed", step: null, offeredAt: "x" });
    getSubscription.mockResolvedValue({ status: "ATIVA", valido_ate: null, fleet_panel_included: false });

    await chamarWebhook(mensagemTexto("primeiros passos"))();

    expect(sendWhatsappOptionList).toHaveBeenCalled();
  });
});

function mensagemBotao(buttonId: string) {
  return { phone: "+5541999998888", messageId: `msg-${Math.random()}`, buttonsResponseMessage: { buttonId } };
}

describe("Inversão do funil (09/2026) — demo pré-cadastro antes das 11 perguntas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prepararEntradaDemo.mockImplementation(async (body) => ({ ok: true, texto: body.text?.message ?? "dados da mídia", extra: { content_type: "text" } }));
    criarEmpresaMinima.mockResolvedValue({ id: EMPRESA });
    loadCustomerContext.mockResolvedValue({ company: { id: EMPRESA }, memories: [], role: "owner", preferences: {}, activeRadars: [] });
    loadVehicleContext.mockResolvedValue({ vehicle: null, costProfile: null, tireProfiles: [], insuranceExpiryDate: null, licensingExpiryDate: null });
    getOrCreateOpenConversation.mockResolvedValue({ id: "conv-1" });
    appendMessage.mockResolvedValue(undefined);
    sendWhatsappText.mockResolvedValue(undefined);
    sendWhatsappOptionList.mockResolvedValue(undefined);
    sendWhatsappButtons.mockResolvedValue(undefined);
    getSubscription.mockResolvedValue({ status: "TRIAL", valido_ate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(), fleet_panel_included: false });
    gerarRespostaAssistente.mockResolvedValue({ message: { id: "m-1", content: "resposta da demo" }, ferramentasExecutadas: [] });
  });

  it("cliente novo (não Empresas): cria empresa mínima em silêncio e mostra o menu de demo, não as 11 perguntas", async () => {
    resolveOrCreateUserByPhone.mockResolvedValue({ userId: USER_ID, channelId: "canal-1", isNew: true });

    await chamarWebhook(mensagemTexto("Quero testar o Frota IA grátis"))();

    expect(criarEmpresaMinima).toHaveBeenCalledWith(expect.anything(), USER_ID, "+5541999998888");
    expect(updateOnboardingSession).toHaveBeenCalledWith(
      expect.anything(),
      USER_ID,
      expect.objectContaining({ state: "awaiting_demo_choice", collectedData: expect.objectContaining({ companyId: EMPRESA }) })
    );
    expect(sendWhatsappOptionList).toHaveBeenCalled();
    expect(sendWhatsappText).not.toHaveBeenCalledWith("+5541999998888", expect.stringContaining("Como posso chamar você"));
  });

  it("cliente novo vindo de um CTA de plano (landing): guarda ofertaPretendida junto da empresa mínima", async () => {
    resolveOrCreateUserByPhone.mockResolvedValue({ userId: USER_ID, channelId: "canal-1", isNew: true });

    await chamarWebhook(mensagemTexto("Quero assinar o Frota IA Individual por R$89,90/mês."))();

    expect(updateOnboardingSession).toHaveBeenCalledWith(
      expect.anything(),
      USER_ID,
      expect.objectContaining({ collectedData: expect.objectContaining({ companyId: EMPRESA, ofertaPretendida: "INDIVIDUAL_MENSAL" }) })
    );
  });

  it("lead 'Empresas': mantém o fluxo de sempre — sem demo, sem empresa mínima, direto pras 11 perguntas", async () => {
    resolveOrCreateUserByPhone.mockResolvedValue({ userId: USER_ID, channelId: "canal-1", isNew: true });

    await chamarWebhook(mensagemTexto("Quero conhecer o Frota IA Empresas para uma frota com mais de 10 veículos."))();

    expect(criarEmpresaMinima).not.toHaveBeenCalled();
    expect(sendWhatsappText).toHaveBeenCalledWith("+5541999998888", expect.stringContaining("atendimento comercial direto"));
    expect(sendWhatsappText).toHaveBeenCalledWith("+5541999998888", expect.stringContaining("Como posso te chamar?"));
  });

  it("awaiting_demo_choice: tocar 'Analisar um frete' transiciona pra awaiting_demo_input com o track salvo", async () => {
    resolveOrCreateUserByPhone.mockResolvedValue({ userId: USER_ID, channelId: "canal-1", isNew: false });
    getOnboardingSession.mockResolvedValue({ state: "awaiting_demo_choice", collected_data: { companyId: EMPRESA } });

    await chamarWebhook(mensagemLista("frete"))();

    expect(updateOnboardingSession).toHaveBeenCalledWith(
      expect.anything(),
      USER_ID,
      expect.objectContaining({ state: "awaiting_demo_input", collectedData: expect.objectContaining({ companyId: EMPRESA, demoTrack: "frete" }) })
    );
    expect(gerarRespostaAssistente).not.toHaveBeenCalled(); // ainda não é hora da IA rodar, só a transição determinística
  });

  it("awaiting_demo_choice: 'Conhecer funções' mostra o catálogo completo e repete o menu, sem sair do estado", async () => {
    resolveOrCreateUserByPhone.mockResolvedValue({ userId: USER_ID, channelId: "canal-1", isNew: false });
    getOnboardingSession.mockResolvedValue({ state: "awaiting_demo_choice", collected_data: { companyId: EMPRESA } });

    await chamarWebhook(mensagemLista("funcionalidades"))();

    expect(sendWhatsappText).toHaveBeenCalled();
    expect(sendWhatsappOptionList).toHaveBeenCalled();
    expect(updateOnboardingSession).not.toHaveBeenCalledWith(expect.anything(), USER_ID, expect.objectContaining({ state: "awaiting_demo_input" }));
  });

  it("awaiting_demo_input: mensagem de texto vai pra IA com ferramentasPermitidas do track e modoDemo:true", async () => {
    resolveOrCreateUserByPhone.mockResolvedValue({ userId: USER_ID, channelId: "canal-1", isNew: false });
    getOnboardingSession.mockResolvedValue({ state: "awaiting_demo_input", collected_data: { companyId: EMPRESA, demoTrack: "frete" } });

    await chamarWebhook(mensagemTexto("Curitiba pra São Paulo por R$4200, compensa?"))();

    expect(gerarRespostaAssistente).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: EMPRESA,
        mensagemUsuario: "Curitiba pra São Paulo por R$4200, compensa?",
        ferramentasPermitidas: expect.arrayContaining(["analisar_frete"]),
        modoDemo: true,
      })
    );
  });

  it("awaiting_demo_input: quando a ferramenta-alvo do track roda com sucesso, dispara o CTA pós-demo (botões)", async () => {
    resolveOrCreateUserByPhone.mockResolvedValue({ userId: USER_ID, channelId: "canal-1", isNew: false });
    getOnboardingSession.mockResolvedValue({ state: "awaiting_demo_input", collected_data: { companyId: EMPRESA, demoTrack: "frete" } });
    gerarRespostaAssistente.mockResolvedValue({ message: { id: "m-2", content: "esse frete compensa" }, ferramentasExecutadas: ["analisar_frete"] });

    await chamarWebhook(mensagemTexto("Curitiba pra São Paulo por R$4200, compensa?"))();

    expect(sendWhatsappButtons).toHaveBeenCalledWith(
      "+5541999998888",
      expect.stringContaining("Gostou"),
      expect.arrayContaining([expect.objectContaining({ id: "demo_ver_planos" })])
    );
  });

  it("awaiting_demo_input: SEM a ferramenta-alvo executada (ex.: IA só pediu mais dado), não dispara o CTA ainda", async () => {
    resolveOrCreateUserByPhone.mockResolvedValue({ userId: USER_ID, channelId: "canal-1", isNew: false });
    getOnboardingSession.mockResolvedValue({ state: "awaiting_demo_input", collected_data: { companyId: EMPRESA, demoTrack: "frete" } });
    gerarRespostaAssistente.mockResolvedValue({ message: { id: "m-2", content: "me conta o valor ofertado" }, ferramentasExecutadas: [] });

    await chamarWebhook(mensagemTexto("é um frete de Curitiba pra São Paulo"))();

    expect(sendWhatsappButtons).not.toHaveBeenCalled();
  });

  it("awaiting_demo_input: assinatura vencida bloqueia a demo com o mesmo aviso do fluxo pós-cadastro", async () => {
    resolveOrCreateUserByPhone.mockResolvedValue({ userId: USER_ID, channelId: "canal-1", isNew: false });
    getOnboardingSession.mockResolvedValue({ state: "awaiting_demo_input", collected_data: { companyId: EMPRESA, demoTrack: "frete" } });
    getSubscription.mockResolvedValue({ status: "EXPIRADA", valido_ate: null, fleet_panel_included: false });

    await chamarWebhook(mensagemTexto("Curitiba pra São Paulo por R$4200"))();

    expect(gerarRespostaAssistente).not.toHaveBeenCalled();
    expect(sendWhatsappText).toHaveBeenCalledWith("+5541999998888", expect.stringContaining("teste gratuito"));
  });

  it("CTA 'Assinar o Frota IA': vai direto pra oferta do Individual (sem perguntar qual plano) e marca checkoutMpOfertadoPlano", async () => {
    resolveOrCreateUserByPhone.mockResolvedValue({ userId: USER_ID, channelId: "canal-1", isNew: false });
    getOnboardingSession.mockResolvedValue({ state: "awaiting_demo_input", collected_data: { companyId: EMPRESA, demoTrack: "frete" } });

    await chamarWebhook(mensagemBotao("demo_ver_planos"))();

    expect(sendWhatsappButtons).not.toHaveBeenCalled();
    expect(sendWhatsappText).toHaveBeenCalledWith(
      "+5541999998888",
      expect.stringContaining("R$ 89,90")
    );
    expect(sendWhatsappText).toHaveBeenCalledWith(
      "+5541999998888",
      expect.stringContaining("sem cobrança adicional")
    );
    expect(updateOnboardingSession).toHaveBeenCalledWith(
      expect.anything(),
      USER_ID,
      expect.objectContaining({ collectedData: expect.objectContaining({ awaitingPlanChoice: false, checkoutMpOfertadoPlano: "INDIVIDUAL_MENSAL" }) })
    );
  });

  it("texto 'quero assinar' durante a demo também vai direto pra oferta do Individual, sem perguntar qual plano", async () => {
    resolveOrCreateUserByPhone.mockResolvedValue({ userId: USER_ID, channelId: "canal-1", isNew: false });
    getOnboardingSession.mockResolvedValue({ state: "awaiting_demo_input", collected_data: { companyId: EMPRESA, demoTrack: "frete" } });

    await chamarWebhook(mensagemTexto("quero assinar"))();

    expect(sendWhatsappButtons).not.toHaveBeenCalled();
    expect(sendWhatsappText).toHaveBeenCalledWith("+5541999998888", expect.stringContaining("R$ 89,90"));
    expect(gerarRespostaAssistente).not.toHaveBeenCalled();
  });

  it("relato de falha no checkout do Mercado Pago (depois de 'Assinar o Frota IA') oferece Pix com atendimento do Rafael, nunca antes", async () => {
    resolveOrCreateUserByPhone.mockResolvedValue({ userId: USER_ID, channelId: "canal-1", isNew: false });
    getOnboardingSession.mockResolvedValue({
      state: "awaiting_demo_input",
      collected_data: { companyId: EMPRESA, demoTrack: "frete", checkoutMpOfertadoPlano: "INDIVIDUAL_MENSAL" },
    });

    await chamarWebhook(mensagemTexto("não consegui pagar"))();

    expect(sendWhatsappText).toHaveBeenCalledWith("+5541999998888", expect.stringContaining("https://wa.me/5541997295836"));
    expect(updateOnboardingSession).toHaveBeenCalledWith(
      expect.anything(),
      USER_ID,
      expect.objectContaining({ collectedData: expect.objectContaining({ checkoutMpOfertadoPlano: null }) })
    );
  });

  it("sem checkoutMpOfertadoPlano salvo, 'não consegui pagar' não dispara o Pix assistido sozinho", async () => {
    resolveOrCreateUserByPhone.mockResolvedValue({ userId: USER_ID, channelId: "canal-1", isNew: false });
    getOnboardingSession.mockResolvedValue({ state: "awaiting_demo_input", collected_data: { companyId: EMPRESA, demoTrack: "frete" } });

    await chamarWebhook(mensagemTexto("não consegui pagar"))();

    expect(sendWhatsappText).not.toHaveBeenCalledWith(expect.anything(), expect.stringContaining("https://wa.me/5541997295836"));
  });

  it("escolher Essencial depois de 'Ver planos' encaminha para configuração", async () => {
    resolveOrCreateUserByPhone.mockResolvedValue({ userId: USER_ID, channelId: "canal-1", isNew: false });
    getOnboardingSession.mockResolvedValue({
      state: "awaiting_demo_input",
      collected_data: { companyId: EMPRESA, demoTrack: "frete", awaitingPlanChoice: true },
    });

    await chamarWebhook(mensagemBotao("demo_plano_essencial"))();

    expect(sendWhatsappText).toHaveBeenCalledWith("+5541999998888", expect.stringContaining("https://wa.me/5541997295836"));
    expect(updateOnboardingSession).toHaveBeenCalledWith(
      expect.anything(),
      USER_ID,
      expect.objectContaining({ collectedData: expect.objectContaining({ awaitingPlanChoice: false }) })
    );
  });

  it.each(["Individual", "quero assinar Individual", "Essencial", "Pro"])("aceita plano por texto com trial vencido: %s", async (texto) => {
    resolveOrCreateUserByPhone.mockResolvedValue({ userId: USER_ID, channelId: "canal-1", isNew: false });
    getOnboardingSession.mockResolvedValue({ state: "awaiting_demo_input", collected_data: { companyId: EMPRESA, demoTrack: "frete", awaitingPlanChoice: true } });
    getSubscription.mockResolvedValue({ status: "TRIAL", valido_ate: "2020-01-01" });
    const response = await chamarWebhook(mensagemTexto(texto))();
    expect(response.status).toBe(200);
    expect(sendWhatsappText).toHaveBeenCalledWith(expect.any(String), expect.stringContaining(/individual/i.test(texto) ? "/assinar?token=" : "https://wa.me/5541997295836"));
    expect(getSubscription).not.toHaveBeenCalled();
    expect(appendMessage).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ direction: "outbound" }));
  });

  it("aceita callback buttonReply da Z-API para plano", async () => {
    resolveOrCreateUserByPhone.mockResolvedValue({ userId: USER_ID, channelId: "canal-1", isNew: false });
    getOnboardingSession.mockResolvedValue({ state: "awaiting_demo_input", collected_data: { companyId: EMPRESA, demoTrack: "frete", awaitingPlanChoice: true } });
    await chamarWebhook({ phone: "5541999998888", buttonReply: { buttonId: "demo_plano_individual" } })();
    expect(sendWhatsappText).toHaveBeenCalledWith(expect.any(String), expect.stringContaining("/assinar?token="));
  });

  it("falha de envio não conclui escolha e informa nova tentativa", async () => {
    resolveOrCreateUserByPhone.mockResolvedValue({ userId: USER_ID, channelId: "canal-1", isNew: false });
    getOnboardingSession.mockResolvedValue({ state: "awaiting_demo_input", collected_data: { companyId: EMPRESA, demoTrack: "frete", awaitingPlanChoice: true } });
    sendWhatsappText.mockRejectedValueOnce(new Error("falha simulada"));
    const response = await chamarWebhook(mensagemTexto("Individual"))();
    expect(response.status).toBe(503);
    expect(updateOnboardingSession).not.toHaveBeenCalledWith(expect.anything(), USER_ID, expect.objectContaining({ collectedData: expect.objectContaining({ awaitingPlanChoice: false }) }));
    expect(sendWhatsappText).toHaveBeenLastCalledWith(expect.any(String), expect.stringContaining("tentar novamente"));
  });

  it("CTA 'Conhecer mais funções' volta pro menu de demo (awaiting_demo_choice)", async () => {
    resolveOrCreateUserByPhone.mockResolvedValue({ userId: USER_ID, channelId: "canal-1", isNew: false });
    getOnboardingSession.mockResolvedValue({ state: "awaiting_demo_input", collected_data: { companyId: EMPRESA, demoTrack: "frete" } });

    await chamarWebhook(mensagemBotao("demo_conhecer_funcoes"))();

    expect(updateOnboardingSession).toHaveBeenCalledWith(expect.anything(), USER_ID, expect.objectContaining({ state: "awaiting_demo_choice" }));
    expect(sendWhatsappOptionList).toHaveBeenCalled();
  });

  it("CTA 'Agora não' só confirma e deixa continuar testando, sem mudar de estado", async () => {
    resolveOrCreateUserByPhone.mockResolvedValue({ userId: USER_ID, channelId: "canal-1", isNew: false });
    getOnboardingSession.mockResolvedValue({ state: "awaiting_demo_input", collected_data: { companyId: EMPRESA, demoTrack: "frete" } });

    await chamarWebhook(mensagemBotao("demo_agora_nao"))();

    expect(updateOnboardingSession).not.toHaveBeenCalled();
    expect(sendWhatsappText).toHaveBeenCalledWith("+5541999998888", expect.stringContaining("continuar testando"));
  });
});
describe("V1 conversacional — demonstração, mídia e checkout preservado", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resolveOrCreateUserByPhone.mockResolvedValue({ userId: USER_ID, channelId: "canal-1", isNew: false });
    getOnboardingSession.mockResolvedValue({ state: "awaiting_demo_choice", collected_data: { companyId: EMPRESA } });
    getSubscription.mockResolvedValue({ status: "ATIVA", valido_ate: null });
    findPendingChecklistDispatchByPhone.mockResolvedValue(null);
    loadCustomerContext.mockResolvedValue({ company: { id: EMPRESA }, memories: [], role: "owner", preferences: {}, activeRadars: [] });
    loadVehicleContext.mockResolvedValue({ vehicle: null });
    getOrCreateOpenConversation.mockResolvedValue({ id: "conv-1" });
    updateOnboardingSession.mockResolvedValue(undefined);
    appendMessage.mockResolvedValue(undefined);
    sendWhatsappText.mockResolvedValue(undefined); sendWhatsappOptionList.mockResolvedValue(undefined);
    gerarRespostaAssistente.mockResolvedValue({ message: { id: "m1", content: "resultado" }, ferramentasExecutadas: [] });
    prepararEntradaDemo.mockResolvedValue({ ok: true, texto: "600 km, 3 km/l", extra: { content_type: "audio" } });
  });
  it("pedido natural completo segue direto sem pedir reenvio", async () => {
    await chamarWebhook(mensagemTexto("Quanto gasto de diesel em 600 km?"))();
    expect(gerarRespostaAssistente).toHaveBeenCalledWith(expect.objectContaining({ modoDemo: true, experienciaWhatsappV1: true, ferramentasPermitidas: ["consultar_rota", "calcular_combustivel", "calcular_custo_viagem"] }));
  });
  it("Olá após pagamento abre boas-vindas, sem gravar Olá como nome",async()=>{
    getOnboardingSession.mockResolvedValue({state:"awaiting_name",collected_data:{companyId:EMPRESA}});
    await chamarWebhook(mensagemTexto("Olá"))();
    expect(sendWhatsappText).toHaveBeenCalledWith(expect.anything(),expect.stringContaining("Parabéns pela assinatura"));
    expect(processOnboardingMessage).not.toHaveBeenCalled();
  });
  it.each([{buttonReply:{id:"rigido",displayText:"Rígido (truck)"}},{quickReplyButton:{id:"rigido",displayText:"Rígido (truck)"}}])("callback de rígido chega ao cadastro: %j",async reply=>{
    const data={companyId:EMPRESA,individualBase:{version:2,step:"kind"}};
    getOnboardingSession.mockResolvedValue({state:"awaiting_primary_vehicle",collected_data:data});
    processOnboardingMessage.mockReturnValue({nextState:"awaiting_primary_vehicle",collectedData:{...data,individualBase:{version:2,step:"formula"}},finalize:false,reply:{kind:"text",text:"Qual é a configuração do seu caminhão?"}});
    await chamarWebhook({phone:"5541999998888",messageId:"rigido-reply",...reply})();
    expect(processOnboardingMessage).toHaveBeenCalledWith("awaiting_primary_vehicle",data,"rigido");
    expect(sendWhatsappText).toHaveBeenCalledWith(expect.anything(),"Qual é a configuração do seu caminhão?");
  });
  it("atalho de documentos solicita foto sem chamar análise vazia", async()=>{
    await chamarWebhook(mensagemTexto("documentos"))();
    expect(updateOnboardingSession).toHaveBeenCalledWith(expect.anything(),USER_ID,expect.objectContaining({collectedData:expect.objectContaining({demoTrack:"documentos"})}));
    expect(sendWhatsappText).toHaveBeenCalledWith(expect.anything(),expect.stringContaining("foto legível"));
    expect(gerarRespostaAssistente).not.toHaveBeenCalled();
  });
  it("botão depois da rota permite calcular combustível sem bloqueio por track", async()=>{
    getOnboardingSession.mockResolvedValue({state:"awaiting_demo_input",collected_data:{companyId:EMPRESA,demoTrack:"rota"}});
    await chamarWebhook({phone:"5541999998888",buttonsResponseMessage:{buttonId:"demo_rota_combustivel"}})();
    expect(prepararEntradaDemo).toHaveBeenCalledWith({text:{message:expect.stringContaining("rota de ida consultada")}});
    expect(gerarRespostaAssistente).toHaveBeenCalledWith(expect.objectContaining({ferramentasPermitidas:expect.arrayContaining(["calcular_combustivel"])}));
  });
  it("escolher informação pede objetivo sem analisar nem registrar",async()=>{
    getOnboardingSession.mockResolvedValue({state:"awaiting_demo_input",collected_data:{companyId:EMPRESA,demoTrack:"documentos"}});
    await chamarWebhook({phone:"5541999998888",buttonsResponseMessage:{buttonId:"demo_doc_escolher"}})();
    expect(sendWhatsappText).toHaveBeenCalledWith(expect.anything(),expect.stringContaining("Qual informação"));
    expect(gerarRespostaAssistente).not.toHaveBeenCalled();
  });
  it.each(["image", "audio", "document"])("mídia %s já no menu segue para análise restrita", async (tipo) => {
    prepararEntradaDemo.mockResolvedValue({ ok: true, texto: "arquivo", conteudoMultimodal: [{ type: "image" }], extra: { content_type: tipo } });
    await chamarWebhook({ phone: "5541999998888", messageId: "media-1", [tipo]: {} })();
    expect(gerarRespostaAssistente).toHaveBeenCalledWith(expect.objectContaining({ mensagemUsuario: "arquivo", modoDemo: true, conteudoMultimodal: [{ type: "image" }], inboundMessageExtra: expect.objectContaining({ external_message_id: "media-1" }) }));
    const params = gerarRespostaAssistente.mock.calls[0][0];
    expect(params.ferramentasPermitidas.every((n: string) => !/^(registrar_|gerenciar_)/.test(n))).toBe(true);
  });
  it("trial vencido bloqueia antes de baixar/transcrever mídia", async () => {
    getSubscription.mockResolvedValue({ status: "TRIAL", valido_ate: "2020-01-01T00:00:00Z" });
    await chamarWebhook({ phone: "5541999998888", audio: {} })();
    expect(prepararEntradaDemo).not.toHaveBeenCalled(); expect(gerarRespostaAssistente).not.toHaveBeenCalled();
  });
  it("falha de leitura pede somente reenvio, não inventa resultado nem CTA", async () => {
    prepararEntradaDemo.mockResolvedValue({ ok: false, mensagem: "Pode reenviar a foto?" });
    await chamarWebhook({ phone: "5541999998888", image: {} })();
    expect(sendWhatsappText).toHaveBeenCalledWith(expect.anything(), "Pode reenviar a foto?");
    expect(gerarRespostaAssistente).not.toHaveBeenCalled(); expect(sendWhatsappButtons).not.toHaveBeenCalled();
  });
  it("áudio no cadastro usa o mesmo parser determinístico", async () => {
    getOnboardingSession.mockResolvedValue({ state: "awaiting_name", collected_data: {} });
    prepararEntradaDemo.mockResolvedValue({ ok: true, texto: "João", extra: { content_type: "audio" } });
    processOnboardingMessage.mockReturnValue({ nextState: "awaiting_profile", collectedData: { name: "João" }, reply: { kind: "text", text: "Qual seu perfil?" }, finalize: false });
    await chamarWebhook({ phone: "5541999998888", audio: {} })();
    expect(processOnboardingMessage).toHaveBeenCalledWith("awaiting_name", {}, "João");
  });
  it("ferramenta de combustível entregue libera CTA; pergunta isolada não", async () => {
    getOnboardingSession.mockResolvedValue({ state: "awaiting_demo_input", collected_data: { companyId: EMPRESA, demoTrack: "combustivel" } });
    gerarRespostaAssistente.mockResolvedValue({ message: { content: "200 litros" }, ferramentasExecutadas: ["calcular_combustivel"] });
    await chamarWebhook(mensagemTexto("600 km, 3 km/l"))();
    expect(sendWhatsappButtons).toHaveBeenCalled();
  });
  it("primeira foto do novo cliente não é descartada depois da apresentação", async () => {
    resolveOrCreateUserByPhone.mockResolvedValue({ userId: USER_ID, channelId: "canal-1", isNew: true });
    criarEmpresaMinima.mockResolvedValue({ id: EMPRESA });
    updateOnboardingSession.mockResolvedValue({ state: "awaiting_demo_choice", collected_data: { companyId: EMPRESA } });
    await chamarWebhook({ phone: "5541999998888", image: {} })();
    expect(sendWhatsappOptionList).toHaveBeenCalled(); expect(gerarRespostaAssistente).toHaveBeenCalled();
  });
});

