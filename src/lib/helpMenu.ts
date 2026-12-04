/**
 * Conteúdo de referência sobre as 22 ferramentas do Frota IA, organizado
 * por categoria com exemplos reais de mensagem.
 *
 * Desde a reformulação das sugestões iniciais (11 itens em
 * src/lib/frotaSuggestions.ts), este arquivo NÃO é mais usado pra montar
 * a lista nativa do WhatsApp — isso agora é `frotaSuggestions.ts`. O que
 * sobra aqui, ainda em uso:
 * 1. `ehPedidoDeAjuda` — detecta a frase-gatilho ("ajuda"/"menu"/
 *    "opções"/"sugestões" etc.) que reabre a lista de sugestões (10 na
 *    lista nativa, 11 no fallback em texto — webhook chama
 *    `frotaSuggestions.ts` diretamente, não este arquivo);
 * 2. `construirTextoAjudaCompleto` — referência completa embutida no
 *    system prompt, pra painel web e qualquer pergunta tipo "o que você
 *    faz" que peça mais detalhe que as sugestões cobrem.
 *
 * Não importa nada de "server-only" — precisa ser seguro de importar tanto
 * no webhook (servidor) quanto em componentes client do painel web.
 */

export type PersonaId = "pistao" | "frete" | "piso" | "frota";

export interface Persona {
  id: PersonaId;
  emoji: string;
  titulo: string;
  /** Frase curta de posicionamento (igual à usada na assinatura do system prompt e no onboarding). */
  tagline: string;
}

/**
 * Apresentação em "equipe de especialistas" (proposta 11/2026, documento
 * 02-Frota-IA-Proposta-Personas) — camada de rótulo sobre as mesmas
 * CATEGORIAS_AJUDA de sempre, nenhuma categoria/id/exemplo foi removido
 * ou fundido (ver decisão abaixo). Ordem fixa de apresentação, independente
 * da ordem de CATEGORIAS_AJUDA.
 */
export const PERSONAS: Persona[] = [
  { id: "pistao", emoji: "⛽", titulo: "Pistão", tagline: "combustível e pneus" },
  { id: "frete", emoji: "💰", titulo: "Frete", tagline: "ganhos e custos" },
  { id: "piso", emoji: "🛡️", titulo: "Piso", tagline: "proteção contra multa da ANTT" },
  { id: "frota", emoji: "🔧", titulo: "Frota", tagline: "seu caminhão e sua operação" },
];

export interface CategoriaAjuda {
  id: string;
  emoji: string;
  titulo: string;
  /** Parágrafo curto (1-2 frases) explicando o que essa categoria cobre — usado na resposta completa e na transição da pergunta de intenção do onboarding. */
  descricao: string;
  /** 2-4 frases de exemplo, sempre mensagens reais que o cliente mandaria. */
  exemplos: string[];
  /**
   * Persona (acima) sob a qual esta categoria aparece agrupada na
   * apresentação em equipe — rótulo editorial por TEMA predominante do
   * ponto de vista do cliente, não um espelho 1:1 da ferramenta interna
   * que acaba sendo chamada (ex.: "pneus_manutencao" agrupa em Pistão pelo
   * tema "pneu", mesmo citando manutenção preventiva, que tecnicamente é
   * outra ferramenta). Decisão deliberada 11/2026: manter id/titulo/
   * descricao/exemplos desta categoria intocados (não fundir as 9 em 4) —
   * ver regressão de 07/08/2026 registrada em helpMenu.test.ts, onde
   * resumir/fundir categoria já fez a IA esquecer uma área inteira.
   */
  persona: PersonaId;
}

export const CATEGORIAS_AJUDA: CategoriaAjuda[] = [
  {
    id: "fretes",
    emoji: "🚛",
    titulo: "Fretes e oportunidades",
    descricao: "Analiso se o frete compensa, comparo propostas lado a lado, calculo margem e valor mínimo, leio CT-e enviado por foto e busco oportunidades de carga compatíveis com o Radar de Fretes, nas fontes disponíveis.",
    exemplos: [
      "Esse frete de R$ 4.200 pra Santos compensa?",
      "Analise este CT-e (manda a foto)",
      "Tenho duas propostas de frete, compare pra mim",
      "Quero encontrar carga voltando pra Curitiba",
    ],
    persona: "frete",
  },
  {
    id: "combustivel_custos",
    emoji: "💰",
    titulo: "Custos e despesas",
    descricao: "Registro receitas, despesas e abastecimentos quando confirmados. Calculo consumo, custo por quilômetro rodado e margem estimada com os dados informados. No aplicativo individual vinculado, consulte os registros salvos em Minha operação e toque em Atualizar.",
    exemplos: [
      "Meu caminhão faz 2,5 km/l, quanto vou gastar até Curitiba?",
      "Calcula meu CPK",
      "Quanto custa meu caminhão parado por 3 dias?",
      "Qual minha margem nesse frete?",
    ],
    persona: "frete",
  },
  {
    id: "pneus_manutencao",
    emoji: "🔧",
    titulo: "Manutenção e pneus",
    descricao: "Comparo pneu novo com pneu recapado, calculo o custo por quilômetro rodado e ajudo a organizar sua manutenção preventiva.",
    exemplos: ["Vale mais a pena recapar ou comprar pneu novo?", "De quanto em quanto tempo faço manutenção preventiva?"],
    persona: "pistao",
  },
  {
    id: "documentos",
    emoji: "📄",
    titulo: "Documentos e vencimentos",
    descricao: "Leio fotos, PDFs e planilhas compatíveis enviados pelo WhatsApp. A geração e consulta de relatórios são funções do aplicativo. No aplicativo, converse por texto; arquivos são enviados pelo WhatsApp.",
    exemplos: ["Manda foto de nota fiscal, CRLV, CT-e ou comprovante de seguro", "Gera o relatório dessa análise em PDF", "Quais documentos eu já gerei?"],
    persona: "frota",
  },
  {
    id: "alertas_agenda",
    emoji: "📅",
    titulo: "Agenda e lembretes",
    descricao: "No adicional do aplicativo, crio lembretes de vencimento, cobrança e manutenção por data e horário, com confirmação do agendamento. A conexão da Agenda Google depende da sua autorização.",
    exemplos: ["Me avise 15 dias antes de vencer o seguro", "Me lembra de cobrar esse frete daqui a 30 dias", "Marca a revisão do caminhão pra semana que vem"],
    persona: "frota",
  },
  {
    id: "jornada",
    emoji: "🕐",
    titulo: "Jornada",
    descricao: "Ajudo a planejar sua jornada de viagem, considerando horário de saída, tempo de direção, pausas e períodos de descanso.",
    exemplos: ["Vou sair amanhã às 5h de Curitiba pra São Paulo, organize minha jornada", "Dá tempo de fazer essa viagem sozinho, sem parar?"],
    persona: "frota",
  },
  {
    id: "rotas",
    emoji: "🗺️",
    titulo: "Rotas e viagens",
    descricao: "Calculo a distância e a duração estimada dos trajetos e guardo as rotas que você roda com frequência.",
    exemplos: ["Salva essa rota", "Quais rotas eu tenho salvas?"],
    persona: "frota",
  },
  {
    id: "historico_legislacao",
    emoji: "📊",
    titulo: "Análises e histórico",
    descricao: "Guardo suas análises pra você consultar depois, e busco informação atualizada sobre piso mínimo, preço de combustível e legislação de trânsito.",
    exemplos: ["Traga a análise que eu fiz semana passada", "Esse valor está acima do piso mínimo da ANTT?", "Qual o preço do diesel essa semana?"],
    persona: "piso",
  },
  {
    id: "noticias",
    emoji: "📰",
    titulo: "Notícias do transporte",
    descricao: "No adicional do aplicativo, consulte notícias e informações do setor em fontes como ANTT, ANP, PRF e imprensa especializada. O resumo disponível informa a data; você também pode pedir uma busca atualizada.",
    exemplos: ["Quero receber notícias do setor todo dia", "Pode desativar as notícias diárias"],
    persona: "frota",
  },
];

const PALAVRAS_GATILHO_AJUDA = ["ajuda", "menu", "opções", "opcoes", "sugestões", "sugestoes", "help"];

/** Tolerante: casa por inclusão, não exige frase exata (mesmo padrão do parser de onboarding). */
export function ehPedidoDeAjuda(texto: string | undefined | null): boolean {
  if (!texto) return false;
  const normalizado = texto.trim().toLowerCase();
  if (normalizado.length > 60) return false; // frase de ajuda é curta — evita falso positivo em mensagem longa que só cita a palavra "ajuda" de passagem
  return PALAVRAS_GATILHO_AJUDA.some((gatilho) => normalizado === gatilho || normalizado.includes(gatilho));
}

/**
 * Separado de PALAVRAS_GATILHO_AJUDA em 07/08/2026 — achado real testando:
 * "quais suas funções" caiu na IA (que resumiu e derrubou uma categoria,
 * inclusive "Notícias do setor") em vez de bater no gatilho determinístico.
 * Pergunta tipo "o que você faz" é justamente o momento mais sensível pra
 * um prospect decidir se vale a pena continuar — não pode depender do
 * julgamento da IA. Intercepta ANTES da IA e manda construirTextoAjudaCompleto()
 * literal, nunca resumido, nunca gasta chamada de modelo.
 */
const PALAVRAS_GATILHO_FUNCOES = [
  "funções",
  "funcoes",
  "funcionalidades",
  "o que você pode fazer",
  "o que voce pode fazer",
  "o que você faz",
  "o que voce faz",
  "o que você oferece",
  "o que voce oferece",
  "mostrar funções",
  "mostrar funcoes",
  "quais são as funções",
  "quais sao as funcoes",
  "quais suas funções",
  "quais suas funcoes",
];

export function ehPedidoDeFuncionalidades(texto: string | undefined | null): boolean {
  if (!texto) return false;
  const normalizado = texto.trim().toLowerCase();
  if (normalizado.length > 80) return false;
  return PALAVRAS_GATILHO_FUNCOES.some((gatilho) => normalizado === gatilho || normalizado.includes(gatilho));
}

/** Somente pedidos puros de apresentação, sem capturar uma pergunta operacional. */
export function ehPedidoExatoDeApresentacao(texto: string): boolean {
  const normalizado = texto.trim().toLowerCase().replace(/[?!.,]+$/g, "").trim();
  return [...PALAVRAS_GATILHO_FUNCOES, "conheça todas as áreas do frota ia", "ver tudo que o frota ia faz"].includes(normalizado);
}

/**
 * Guia de Primeiros Passos V1 (08/2026) — comando permanente pra
 * (re)abrir o guia manualmente a qualquer momento, mesmo depois de
 * dispensado. Deliberadamente SEM "o que você faz"/variações — essa frase
 * já tem dono (PALAVRAS_GATILHO_FUNCOES acima) e não deve virar ambíguo
 * entre o catálogo completo e o guia passo a passo.
 */
const PALAVRAS_GATILHO_GUIA = [
  "primeiros passos",
  "guia rápido",
  "guia rapido",
  "guia de primeiros passos",
  "tutorial",
  "como usar o frota ia",
  "como usar o frotaia",
  "me ensina a usar",
  "quero um guia",
];

export function ehPedidoDeGuia(texto: string | undefined | null): boolean {
  if (!texto) return false;
  const normalizado = texto.trim().toLowerCase();
  if (normalizado.length > 60) return false;
  return PALAVRAS_GATILHO_GUIA.some((gatilho) => normalizado === gatilho || normalizado.includes(gatilho));
}

/**
 * Versão em texto corrido (painel web / WhatsApp determinístico via
 * ehPedidoDeFuncionalidades / referência no system prompt) — sem sintaxe
 * de lista nativa do WhatsApp. Apresentação por área, sem ícones,
 * numeração ou exemplos, para leitura natural no aplicativo e WhatsApp.
 * Os exemplos permanecem nos dados de referência, não nesta apresentação.
 *
 * Agrupada por persona (11/2026) — o cabeçalho de cada persona usa só
 * `*negrito*` e o nome (sem emoji): os emojis de PERSONAS coincidem com
 * emojis já usados por CATEGORIAS_AJUDA (ex.: 💰 e 🔧), e o teste de
 * leitura por voz (speechText.test.ts) exige que nenhum desses emojis
 * apareça neste texto — por isso o asterisco (removido na preparação
 * pra voz), nunca o emoji, carrega a ênfase aqui.
 */
/**
 * `appJaIncluido` reflete o acesso real da empresa ao app (mesmo cálculo de
 * `getAppAddonState(...).allowed`) — nunca hardcoda por plano aqui, porque
 * cobre tanto quem contratou a oferta única (12/2026) quanto quem manteve
 * acesso por uma condição anterior (preserved/adicional ainda vigente).
 */
export function construirTextoAjudaCompleto(appJaIncluido = false): string {
  const intro = "Sou o Frota IA, seu assistente na estrada. Você tem 4 especialistas aqui dentro:";
  const grupos = PERSONAS.map((persona) => {
    const categoriasDaPersona = CATEGORIAS_AJUDA.filter((categoria) => categoria.persona === persona.id);
    const corpo = categoriasDaPersona.map((categoria) => `${categoria.titulo}\n${categoria.descricao}`).join("\n\n");
    return `*${persona.titulo} — ${persona.tagline}*\n${corpo}`;
  }).join("\n\n");
  const rodape = appJaIncluido
    ? "O aplicativo já está incluído na sua assinatura, sem custo adicional."
    : "O plano WhatsApp e o adicional do aplicativo são contratados separadamente. Adicional: R$ 9,90 por um mês, sem renovação automática; requer plano WhatsApp ativo. Instalar o aplicativo não ativa as funções pagas. Conheça: https://frotaia.up.railway.app/adicional-aplicativo";
  return `${intro}\n\n${grupos}\n\n${rodape}`;
}

