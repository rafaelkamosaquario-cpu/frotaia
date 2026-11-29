import "server-only";
import { createSignedToken, verifySignedToken } from "@/lib/security/signedToken";
import { getWhatsappConfig } from "@/lib/whatsapp/config";
import type { OfertaPlano } from "@/lib/mercadopago/catalog";
import type { MetodoCheckout } from "@/lib/mercadopago/paymentOptions";
import { requiresPanelSetup, panelSetupUrl } from "@/lib/mercadopago/panelSetup";

/**
 * Link seguro de contratação (`/assinar`) — gerado pela tool
 * `gerenciar_assinatura` quando o cliente pede pra assinar. Mesmo padrão de
 * `accountLinkToken.ts` (HMAC-SHA256, curta duração, reaproveita o segredo
 * do WhatsApp — mesmo domínio de confiança: só quem recebeu a mensagem
 * daquele número consegue abrir o link).
 *
 * O token carrega só `companyId` + o plano que o cliente PEDIU na conversa
 * (`planoPreSelecionado`) — isso é só um valor inicial de UI (qual tela o
 * gate abre primeiro). O preço/entitlement de verdade NUNCA vem daqui:
 * a página sempre revalida o plano escolhido contra `CATALOGO_OFERTAS`
 * (src/lib/mercadopago/catalog.ts) antes de gerar o checkout real do
 * Mercado Pago — o token não é uma autorização de compra, só identifica a
 * empresa e evita pedir de novo o que o cliente já disse no WhatsApp.
 *
 * `metodoPreSelecionado` (opcional) segue o mesmo princípio: só pré-marca o
 * método de pagamento na UI do `/assinar` (ex.: cliente pediu explicitamente
 * "pagar por Pix" na landing) — nunca é usado para decidir preço,
 * entitlement ou pular a validação de `criarCheckoutAction`
 * (src/app/assinar/actions.ts), que sempre revalida `metodo` contra o
 * catálogo de novo, independente do que veio no token.
 */

const LINK_TTL_SECONDS = 30 * 60;

export interface CheckoutLinkPayload extends Record<string, unknown> {
  companyId: string;
  planoPreSelecionado: OfertaPlano;
  metodoPreSelecionado?: MetodoCheckout;
}

export function buildCheckoutLinkUrl(companyId: string, planoPreSelecionado: OfertaPlano, metodoPreSelecionado?: MetodoCheckout): string {
  if (requiresPanelSetup(planoPreSelecionado)) return panelSetupUrl(planoPreSelecionado);
  const { WHATSAPP_WEBHOOK_SECRET, APP_URL } = getWhatsappConfig();
  const payload: CheckoutLinkPayload = metodoPreSelecionado
    ? { companyId, planoPreSelecionado, metodoPreSelecionado }
    : { companyId, planoPreSelecionado };
  const token = createSignedToken(payload, LINK_TTL_SECONDS, WHATSAPP_WEBHOOK_SECRET);
  return `${APP_URL}/assinar?token=${encodeURIComponent(token)}`;
}

export function verifyCheckoutLinkToken(token: string): CheckoutLinkPayload {
  const { WHATSAPP_WEBHOOK_SECRET } = getWhatsappConfig();
  return verifySignedToken<CheckoutLinkPayload>(token, WHATSAPP_WEBHOOK_SECRET);
}
