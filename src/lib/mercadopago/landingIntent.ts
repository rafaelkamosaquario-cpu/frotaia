import { CATALOGO_OFERTAS, formatarReais, type OfertaPlano } from "./catalog";

/**
 * Reconhecimento determinístico das mensagens que os CTAs da landing page
 * abrem no WhatsApp (09/2026, estrutura Individual/Essencial/Pro) — mesmo
 * princípio de `ehPedidoDeAjuda`/`ehPedidoDeFuncionalidades` (helpMenu.ts):
 * interceptado ANTES da IA, pra nunca depender do julgamento dela decidir
 * "qual plano o cliente quis dizer" numa mensagem que já veio 100%
 * determinada pela landing.
 *
 * NUNCA extrai preço do texto — o texto só decide QUAL CHAVE do catálogo
 * usar; o valor cobrado sempre vem de CATALOGO_OFERTAS depois. Mesmo que
 * alguém adultere a mensagem pra "Individual por R$1", isso não muda nada:
 * a função só reconhece as palavras "individual"/"essencial"/"pro" (+
 * "anual" opcional) e devolve a chave correspondente — o preço nunca é
 * lido daqui.
 */

export type IntencaoComercialLanding = OfertaPlano | "EMPRESAS";

const LIMITE_TAMANHO = 160; // mensagem de CTA é curta; evita falso positivo em texto longo que só cita a palavra de passagem

type Tier = "INDIVIDUAL" | "ESSENCIAL" | "PRO";

const NOME_TIER: Record<Tier, string> = { INDIVIDUAL: "Individual", ESSENCIAL: "Essencial", PRO: "Pro" };

export function resolverIntencaoComercialLanding(texto: string | undefined | null): IntencaoComercialLanding | null {
  if (!texto) return null;
  const t = texto.trim().toLowerCase();
  if (!t || t.length > LIMITE_TAMANHO) return null;

  if (t.includes("frota ia empresas") || (t.includes("empresas") && (t.includes("mais de 10") || t.includes("frota grande")))) {
    return "EMPRESAS";
  }

  let tier: Tier | null = null;
  if (t.includes("individual")) tier = "INDIVIDUAL";
  else if (t.includes("essencial")) tier = "ESSENCIAL";
  else if (/\bpro\b/.test(t)) tier = "PRO";
  if (!tier) return null;

  // "anual" sem especificar cartão/Pix — a escolha entre as duas formas de
  // pagamento continua acontecendo só dentro do gate /assinar, nunca aqui.
  // ANUAL_PARCELADO é só o valor inicial de UI: o gate mostra as duas
  // opções sempre juntas quando a frequência é anual (ver CheckoutGate.tsx).
  const anual = t.includes("anual");
  return `${tier}_${anual ? "ANUAL_PARCELADO" : "MENSAL"}` as OfertaPlano;
}

/**
 * Reconhecimento isolado do CTA novo "Pagar um mês no Pix" (landing,
 * card Individual) — deliberadamente SEPARADO de
 * `resolverIntencaoComercialLanding` acima, em vez de estender o tipo de
 * retorno dela: aquela função já é usada em 3 pontos de
 * `src/app/api/whatsapp/webhook/route.ts` e tem cobertura de teste própria
 * (`landingIntent.test.ts`) — mudar o shape do retorno dela pra acomodar
 * "plano + método" teria raio de impacto maior que o necessário só pra
 * este botão. Mesma mensagem fixa e checagem ANTES da IA (mesmo princípio
 * de `ehPedidoDeAjuda`/`ehPedidoDeFuncionalidades`, ver comentário de topo
 * do arquivo). NUNCA lê preço do texto — só decide que o plano é
 * INDIVIDUAL_MENSAL com método Pix; o preço sempre vem de
 * CATALOGO_OFERTAS depois, como em todo o resto do fluxo.
 */
export function ehPedidoPixMensalAvulso(texto: string | undefined | null): boolean {
  if (!texto) return false;
  const t = texto.trim().toLowerCase();
  if (!t || t.length > LIMITE_TAMANHO) return false;
  return t.includes("individual") && t.includes("pix") && !t.includes("anual");
}

export interface IntencaoLandingDetalhada {
  plano: OfertaPlano;
  /** Só "pix" por enquanto (único CTA novo) — ausente preserva 100% o comportamento anterior (toggle recorrente/anual decidido só dentro do `/assinar`). */
  metodo?: "pix";
}

/**
 * Combina `ehPedidoPixMensalAvulso` (novo) com `resolverIntencaoComercialLanding`
 * (existente, inalterada) num único resultado que os 3 pontos de
 * `src/app/api/whatsapp/webhook/route.ts` podem consumir — evita duplicar a
 * ordem de checagem (Pix mensal avulso primeiro, senão o reconhecimento de
 * sempre) em cada um dos 3 lugares.
 */
export function resolverIntencaoComercialLandingDetalhada(texto: string | undefined | null): IntencaoLandingDetalhada | "EMPRESAS" | null {
  if (ehPedidoPixMensalAvulso(texto)) return { plano: "INDIVIDUAL_MENSAL", metodo: "pix" };
  const base = resolverIntencaoComercialLanding(texto);
  if (base === null) return null;
  if (base === "EMPRESAS") return "EMPRESAS";
  return { plano: base };
}

export const MENSAGEM_INTERESSE_EMPRESAS =
  "Legal que você tem uma frota maior! O Frota IA Empresas é atendimento comercial direto, sem automação — me conta quantos veículos você tem e o volume de uso esperado que já te encaminho com o time.";

function tierDoPlano(plano: OfertaPlano): Tier {
  if (plano.startsWith("ESSENCIAL")) return "ESSENCIAL";
  if (plano.startsWith("PRO")) return "PRO";
  return "INDIVIDUAL";
}

/**
 * Confirmação curta antes de gerar o link — mesmo texto usado tanto pra quem
 * já tinha conta quanto pra quem acabou de concluir o onboarding vindo da
 * landing. `metodo` é opcional e só existe pro caso novo (Pix mensal avulso,
 * `plano==="INDIVIDUAL_MENSAL"` + `metodo==="pix"`) — sem ele, nada muda em
 * relação ao comportamento anterior.
 */
export function mensagemConfirmacaoOferta(plano: OfertaPlano, metodo?: "pix"): string {
  const oferta = CATALOGO_OFERTAS[plano];
  const tier = tierDoPlano(plano);
  const nome = NOME_TIER[tier];
  if (oferta.painel) return `Você escolheu o Frota IA ${nome}. Rafael prepara sua empresa, configura os módulos e combina o pagamento e a entrega do acesso. Fale com ele pelo link abaixo. O painel não é liberado só por abrir o link.`;

  if (metodo === "pix" && oferta.cobranca === "recorrente") {
    return `Você escolheu o Frota IA ${nome} por ${formatarReais(oferta.precoCentavos)}, pagando só este mês por Pix (sem renovação automática). No próximo passo você também pode trocar pro cartão recorrente ou pro plano anual, se preferir.`;
  }

  if (oferta.cobranca === "recorrente") {
    return `Você escolheu o Frota IA ${nome} por ${formatarReais(oferta.precoCentavos)}/mês. No próximo passo você também pode optar pelo pagamento anual, se preferir.`;
  }

  const cartao = CATALOGO_OFERTAS[`${tier}_ANUAL_PARCELADO` as OfertaPlano];
  const pix = CATALOGO_OFERTAS[`${tier}_ANUAL_PIX` as OfertaPlano];
  return `Você escolheu o Frota IA ${nome} anual. No próximo passo você pode pagar no cartão em até ${cartao.parcelas}x de ${formatarReais(cartao.precoCentavos / (cartao.parcelas ?? 1))} ou no Pix por ${formatarReais(pix.precoCentavos)}.`;
}
