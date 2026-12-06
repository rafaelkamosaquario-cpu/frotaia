import { CATALOGO_OFERTAS, type OfertaPlano } from "./catalog";
import { directSalesUrl } from "./directSales";
import { mensagemConfirmacaoOferta } from "./landingIntent";

/** Payment choices only; never records a payment or grants access. */
export function mensagemOpcoesContratacao(plano: OfertaPlano, checkoutUrl: string): string {
  const intro = mensagemConfirmacaoOferta(plano);
  if (CATALOGO_OFERTAS[plano].painel) return `${intro}\n\n${checkoutUrl}`;
  const directPlan = plano.includes("ANUAL") ? "INDIVIDUAL_ANUAL_PIX" : "INDIVIDUAL_MENSAL";
  return `${intro}\n\nEscolha como contratar:\n\n1. Checkout pelo Mercado Pago\nConfira as formas de pagamento disponíveis:\n${checkoutUrl}\n\n2. Pix com atendimento do Rafael\nReceba o Pix pelo atendimento, sem passar pelo checkout do Mercado Pago:\n${directSalesUrl(directPlan)}\n\nNo Pix com atendimento, Rafael confere o recebimento e libera o plano manualmente. Sem renovação automática. Abrir o link ou enviar comprovante não libera o acesso.`;
}

/**
 * Atalho "Assinar o Frota IA" (12/2026, ajuste de UX pós-teste real): vai
 * direto pra oferta do Individual mensal, sem perguntar "qual plano" antes
 * (só esse atalho pula a pergunta — o fluxo normal de BOTOES_PLANO continua
 * perguntando). Mostra só o checkout do Mercado Pago primeiro; o Pix com
 * atendimento do Rafael só aparece se o cliente disser que não conseguiu
 * pagar (ver `pareceFalhaDeCheckout`/mensagemPixAssistidoFallback), nunca
 * como primeira opção nem como renovação automática.
 */
export function mensagemOfertaIndividualDireta(checkoutUrl: string): string {
  return `Frota IA Individual por R$ 89,90 por mês, para 1 veículo, com WhatsApp e aplicativo incluídos na mesma assinatura, sem cobrança adicional.\n\nCheckout do Mercado Pago:\n${checkoutUrl}\n\nSe não conseguir pagar por aqui, me avise que eu ofereço outra forma.`;
}

/** Fallback, só quando o cliente relata falha no checkout do Mercado Pago (nunca oferecido antes, nunca renovação automática). */
export function mensagemPixAssistidoFallback(plano: Extract<OfertaPlano, "INDIVIDUAL_MENSAL" | "INDIVIDUAL_ANUAL_PIX" | "INDIVIDUAL_ANUAL_PARCELADO">): string {
  const directPlan = plano.includes("ANUAL") ? "INDIVIDUAL_ANUAL_PIX" : "INDIVIDUAL_MENSAL";
  return `Sem problema! Pix com atendimento do Rafael:\n${directSalesUrl(directPlan)}\n\nRafael confere o recebimento e libera o plano manualmente. Sem renovação automática. Abrir o link ou enviar comprovante não libera o acesso.`;
}

/** Relato de falha no checkout — nunca confunde com "mudei de ideia"/cancelamento. */
export function pareceFalhaDeCheckout(texto: string | undefined | null): boolean {
  if (!texto) return false;
  return /n[ãa]o\s+(consegui|deu|funcionou|foi poss[íi]vel)\s*(pagar)?|deu erro|problema (no|com o) pagamento|n[ãa]o\s+t[oô]\s+conseguindo pagar/i.test(texto);
}
