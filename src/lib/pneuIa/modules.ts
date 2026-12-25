/**
 * Mapa dos módulos do Pneu IA (v1). Só descreve o que existe e o que falta:
 * nenhum módulo aqui envia mensagem, grava dado ou chama integração externa.
 */
export type PneuIaStatus = "pronto" | "parcial" | "planejado";
export type PneuIaModule = {
  id: string;
  title: string;
  summary: string;
  status: PneuIaStatus;
  ready: string[];
  missing: string[];
  integrations: string[];
};

export const pneuIaModules: PneuIaModule[] = [
  {
    id: "pneus",
    title: "Cadastro e mapeamento",
    summary: "Cliente, empresa, veículos com mapa por eixo e pneus com DOT, série e sulco.",
    status: "pronto",
    ready: ["Cadastro de cliente e empresa", "Veículos com mapa por eixo", "Pneus com fogo, DOT, série e sulco", "Montagem do pneu na posição"],
    missing: ["Gravar no banco (hoje fica no navegador)", "Login próprio do cliente", "Inspeção, fotos e PDF no Pneu IA"],
    integrations: [],
  },
  {
    id: "alertas",
    title: "Rotinas (calibragem e preventivas)",
    summary: "Lembrete ao motorista e confirmação com foto da nota e km.",
    status: "parcial",
    ready: ["Plano por caminhão (calibragem, rodízio, prazo de resposta)", "Textos prontos para motorista e proprietário", "Registro manual de envio e resposta"],
    missing: ["Disparo automático no WhatsApp", "Leitura da foto da nota e do km pela IA", "Aviso ao gestor quando o motorista não responde"],
    integrations: ["Z-API", "n8n"],
  },
  {
    id: "ocorrencias",
    title: "Ocorrências com foto",
    summary: "Preventiva ou corretiva registrada pelo motorista com foto.",
    status: "parcial",
    ready: ["Eventos com fotos e observações no histórico do veículo"],
    missing: ["Tipo preventiva/corretiva", "Envio da ocorrência pelo WhatsApp", "Custo da ocorrência no CPK"],
    integrations: ["Z-API", "n8n"],
  },
  {
    id: "sucata",
    title: "Análise de sucata",
    summary: "Causa provável, precaução e quanto em R$ foi perdido no pneu.",
    status: "planejado",
    ready: ["Calculadora de R$ perdido (prévia nesta tela)"],
    missing: ["Tabela de causas validada por você", "Leitura da foto do pneu pela IA", "Relatório de perdas por cliente"],
    integrations: ["IA (fotos)"],
  },
  {
    id: "estoque",
    title: "Estoque de pneus",
    summary: "Entrada de pneu novo e recapado a partir da foto da nota.",
    status: "planejado",
    ready: ["Inventário de pneus por cliente (mapeamento)"],
    missing: ["Leitura da nota de compra/recapagem", "Movimento de estoque (entrada, montagem, sucata)"],
    integrations: ["IA (fotos)", "n8n"],
  },
  {
    id: "troca",
    title: "Troca de pneu",
    summary: "Troca registrada com foto da série e do DOT.",
    status: "parcial",
    ready: ["Série e DOT na ficha do pneu", "Foto por posição"],
    missing: ["Fluxo de troca guiado (sai/entra)", "Leitura de série/DOT pela foto"],
    integrations: ["Z-API", "IA (fotos)"],
  },
];

export const statusLabel: Record<PneuIaStatus, string> = {
  pronto: "Pronto",
  parcial: "Parte pronta",
  planejado: "A construir",
};

/**
 * Valor ainda não aproveitado de um pneu retirado. Prévia: a regra final
 * (sulco mínimo, recapagem, vidas) será validada com o consultor.
 */
export function scrapLoss(input: { cost: number; originalDepth: number; removedDepth: number; minDepth: number }) {
  const { cost, originalDepth, removedDepth, minDepth } = input;
  const usable = originalDepth - minDepth;
  if (!(cost > 0) || !(usable > 0) || removedDepth < 0) return null;
  const left = Math.min(Math.max(removedDepth - minDepth, 0), usable);
  const lostFraction = left / usable;
  return { lost: Math.round(cost * lostFraction * 100) / 100, lostPercent: Math.round(lostFraction * 1000) / 10 };
}
