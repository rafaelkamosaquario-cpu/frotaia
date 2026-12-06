import { describe, it, expect, vi, beforeEach } from "vitest";

const m = vi.hoisted(() => ({
  createClient: vi.fn(),
  loadCustomerContext: vi.fn(),
  sameOrigin: vi.fn(),
  getAppAddonState: vi.fn(),
  criarPagamentoAdicional: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: m.createClient }));
vi.mock("@/ai/context/customerContext", () => ({ loadCustomerContext: m.loadCustomerContext }));
vi.mock("@/lib/frota/consultancy", () => ({ sameOrigin: m.sameOrigin }));
vi.mock("@/services/supabase/appAddonService", () => ({ getAppAddonState: m.getAppAddonState }));
vi.mock("@/lib/mercadopago/client", () => ({ criarPagamentoAdicional: m.criarPagamentoAdicional }));

import { POST } from "./route";

const run = (body: unknown = { method: "pix" }) =>
  POST(new Request("https://test/api/individual/addon", { method: "POST", body: JSON.stringify(body) }));

/**
 * Regressão (auditoria 12/2026): esta rota cria uma cobrança REAL do
 * adicional de R$9,90 no Mercado Pago. Antes do fix, só checava
 * state.preserved — uma empresa incluída pela oferta única
 * (incluidoPelaOfertaUnica=true, preserved=false) conseguia gerar um link
 * de pagamento real pra algo que já tinha de graça.
 */
describe("POST /api/individual/addon — bloqueio de cobrança duplicada", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.sameOrigin.mockReturnValue(true);
    m.createClient.mockResolvedValue({ auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } } }) } });
    m.loadCustomerContext.mockResolvedValue({ company: { id: "empresa-1" }, role: "owner" });
    m.criarPagamentoAdicional.mockResolvedValue({ id: "pref-1", initPoint: "https://mercadopago.com.br/checkout/pref-1" });
  });

  it("empresa incluída pela oferta única: nunca cria cobrança, devolve 409", async () => {
    m.getAppAddonState.mockResolvedValue({ allowed: true, baseActive: true, preserved: false, until: null, incluidoPelaOfertaUnica: true });
    const r = await run();
    expect(r.status).toBe(409);
    const body = await r.json();
    expect(body.error).toMatch(/já está incluído/i);
    expect(m.criarPagamentoAdicional).not.toHaveBeenCalled();
  });

  it("empresa preservada (legado/ADM): nunca cria cobrança, devolve 409 (regressão)", async () => {
    m.getAppAddonState.mockResolvedValue({ allowed: true, baseActive: true, preserved: true, until: null });
    const r = await run();
    expect(r.status).toBe(409);
    expect(m.criarPagamentoAdicional).not.toHaveBeenCalled();
  });

  it("empresa legada SEM inclusão: cobrança continua funcionando normalmente", async () => {
    m.getAppAddonState.mockResolvedValue({ allowed: false, baseActive: true, preserved: false, until: null, incluidoPelaOfertaUnica: false });
    const r = await run();
    expect(r.status).toBe(200);
    expect(m.criarPagamentoAdicional).toHaveBeenCalledWith("empresa-1", "pix");
  });
});
