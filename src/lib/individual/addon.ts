export const APP_ADDON_CENTS = 990;
export const APP_ADDON_REFERENCE = "APP_INDIVIDUAL_1M";
export const APP_ADDON_PATH = "/adicional-aplicativo";
export const APP_ONLY_TOOLS = new Set(["gerenciar_alerta", "gerenciar_google_calendar", "gerenciar_noticias_setor", "gerar_documento"]);

/**
 * Oferta única (12/2026): o Frota IA Individual passa a incluir o app na
 * mesma assinatura — o adicional de R$9,90 deixa de ser exigido para quem
 * contrata a partir desta data. Não migra, cancela nem cobra quem já
 * contratou antes: identifica "nova contratação" por `trial_iniciado_em`
 * (gravado 1x em `criarAssinaturaTeste`, nunca sobrescrito depois — não
 * usa `iniciado_em`, que é reescrito em toda renovação e marcaria
 * incorretamente assinantes antigos como "novos" no primeiro pagamento
 * após este deploy). Ajustar para a data real de lançamento antes do merge.
 */
export const INDIVIDUAL_APP_INCLUDED_SINCE = "2026-12-04T00:00:00.000Z";

export function isIndividualOferta(plan: string | null | undefined): boolean {
  return !!plan && plan.startsWith("INDIVIDUAL_");
}

/** true quando a empresa é elegível à oferta única (app incluso sem adicional separado). */
export function appIncludedByPlano(plan: string | null | undefined, trialIniciadoEm: string | null | undefined): boolean {
  return isIndividualOferta(plan) && !!trialIniciadoEm && Date.parse(trialIniciadoEm) >= Date.parse(INDIVIDUAL_APP_INCLUDED_SINCE);
}
/**
 * `incluidoPelaOfertaUnica` (opcional, default undefined/false nos literais
 * usados pra demo/admin — ver gerarRespostaAssistente.ts): true só quando o
 * acesso vem de appIncludedByPlano (oferta única 12/2026), nunca de
 * preserved/until — usado só pra escolher o texto certo no system prompt
 * (não anunciar o adicional pago pra quem já tem o app incluso de graça).
 */
export type AddonState = { allowed: boolean; baseActive: boolean; preserved: boolean; until: string | null; incluidoPelaOfertaUnica?: boolean };
export function addonAllowed(baseActive: boolean, preserved: boolean, until: string | null, now = Date.now()) {
  return baseActive && (preserved || (!!until && Date.parse(until) > now));
}
export function parseAddonReference(value: string | null): string | null {
  const parts = value?.split("|");
  return parts?.length === 2 && parts[1] === APP_ADDON_REFERENCE && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(parts[0]) ? parts[0] : null;
}
export function addonToolAllowed(tool: string, state: AddonState, whatsapp: boolean) {
  // This legacy tool subscribes to WhatsApp broadcasts, not app news.
  if(tool === "gerenciar_noticias_setor" && !state.preserved) return false;
  return !APP_ONLY_TOOLS.has(tool) || (state.allowed && (!whatsapp || state.preserved));
}
export function addonPaymentValid(amount: number, currency?: string | null) {
  return Number.isInteger(amount) && amount === APP_ADDON_CENTS && currency === "BRL";
}
export function addonSalesUrl() {
  return "https://wa.me/5541997295836?text=" + encodeURIComponent("Olá, Rafael! Quero contratar o adicional do aplicativo Frota IA por R$ 9,90 para um mês, sem renovação automática. Já preciso ter o plano WhatsApp ativo. Quero pagar por Pix manual. Meu número de uso é: ");
}
