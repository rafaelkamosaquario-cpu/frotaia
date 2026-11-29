import { describe, it, expect, beforeEach, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { buildCheckoutLinkUrl, verifyCheckoutLinkToken } from "./checkoutLinkToken";

/**
 * `metodoPreSelecionado` é só pré-seleção de UI (ver comentário do módulo) —
 * cobertura central: links antigos (sem o campo) continuam decodificando
 * exatamente como antes, e o campo novo nunca aparece quando não foi pedido.
 */
describe("checkoutLinkToken — metodoPreSelecionado (novo, Pix mensal avulso)", () => {
  beforeEach(() => {
    vi.stubEnv("ZAPI_INSTANCE_ID", "instancia-teste");
    vi.stubEnv("ZAPI_INSTANCE_TOKEN", "token-teste");
    vi.stubEnv("ZAPI_CLIENT_TOKEN", "client-token-teste");
    vi.stubEnv("WHATSAPP_WEBHOOK_SECRET", "segredo-teste-bem-longo-para-hmac");
    vi.stubEnv("APP_URL", "https://example.test");
  });

  it("link antigo (sem metodoPreSelecionado) continua funcionando como antes — regressão", () => {
    const url = buildCheckoutLinkUrl("11111111-1111-1111-1111-111111111111", "INDIVIDUAL_MENSAL");
    const token = new URL(url).searchParams.get("token")!;
    const payload = verifyCheckoutLinkToken(token);
    expect(payload.companyId).toBe("11111111-1111-1111-1111-111111111111");
    expect(payload.planoPreSelecionado).toBe("INDIVIDUAL_MENSAL");
    expect(payload.metodoPreSelecionado).toBeUndefined();
  });

  it("com metodoPreSelecionado='pix', o token carrega o campo novo", () => {
    const url = buildCheckoutLinkUrl("22222222-2222-2222-2222-222222222222", "INDIVIDUAL_MENSAL", "pix");
    const token = new URL(url).searchParams.get("token")!;
    const payload = verifyCheckoutLinkToken(token);
    expect(payload.planoPreSelecionado).toBe("INDIVIDUAL_MENSAL");
    expect(payload.metodoPreSelecionado).toBe("pix");
  });

  it("plano com painel continua indo direto pro WhatsApp de implantação assistida, ignorando metodoPreSelecionado", () => {
    const url = buildCheckoutLinkUrl("33333333-3333-3333-3333-333333333333", "ESSENCIAL_MENSAL", "pix");
    expect(url).toContain("wa.me/5541997295836");
    expect(url).not.toContain("/assinar");
  });
});
