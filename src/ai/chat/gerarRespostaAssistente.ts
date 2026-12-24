import {isRegistrationSummaryRequest,registrationReply} from '@/ai/whatsapp/registrationSummary';
import {getAppAddonState} from "@/services/supabase/appAddonService";
import {addonToolAllowed} from "@/lib/individual/addon";
import { runtimeAccessPrompt } from "./runtimeAccess";
import "server-only";
import { construirTextoAjudaCompleto, ehPedidoExatoDeApresentacao } from "@/lib/helpMenu";
import { canExecuteFinancialTool } from "./financialAuthorization";
import type Anthropic from "@anthropic-ai/sdk";
import { createAnthropicClient, CLAUDE_MODEL } from "@/lib/anthropic/client";
import {
  construirFerramentasAnthropic,
  construirFerramentaBuscaOficial,
  construirFerramentaLeituraOficial,
  construirFerramentaBuscaAmpla,
  construirFerramentaLeituraAmpla,
  CAMPOS_DE_CONTEXTO_RESERVADOS,
} from "@/lib/anthropic/tools";
import { construirSystemPrompt } from "@/lib/anthropic/systemPrompt";
import { saveToolExecution, type CustomerContext, type VehicleContext } from "@/ai/context/customerContext";
import { resolverConfirmacaoOperacional, exigeConfirmacaoOperacional } from "@/services/supabase/operationalConfirmationGate";
import { registrarUsoIA, type AiUsageChannel } from "@/services/supabase/aiUsageService";
import { appendMessage, listMessages } from "@/services/supabase/conversationService";
import { startAnalysisRun, completeAnalysisRun, failAnalysisRun } from "@/services/supabase/analysisHistoryService";
import { FERRAMENTAS_FROTA_IA } from "@/ai/tools";
import { truncate } from "@/lib/utils";
import type { SupabaseDbClient } from "@/services/supabase/types";
import type { ConversationRow, FrotaIaToolName, MessageInsert, MessageRow } from "@/lib/supabase/tables";
import type { ResultadoFerramentaBase } from "@/ai/tools/types";

/**
 * As 11 ferramentas de cálculo puro viram um registro em analysis_runs
 * (Camada 3) — as ferramentas de integração (Agenda, alertas, histórico)
 * não são "análises", não geram linha aqui. Sem isso, consultar_historico
 * (Camada 6, Fase E) nunca encontraria nada: nada escrevia em
 * analysis_runs antes desta correção.
 */
const FERRAMENTAS_DE_ANALISE = new Set<string>([
  "analisar_frete",
  "calcular_combustivel",
  "calcular_cpk",
  "comparar_pneus",
  "calcular_custo_viagem",
  "calcular_margem",
  "calcular_valor_minimo_frete",
  "calcular_receita_km",
  "calcular_custo_dia",
  "calcular_custo_veiculo_parado",
  "calcular_jornada",
  "verificar_piso_minimo_antt",
]);

/**
 * Motor de resposta do Frota IA (Fase 2): monta o histórico, chama a Claude
 * API com as ferramentas, executa o loop de tool use e persiste as
 * mensagens. Extraído de src/app/api/chat/route.ts para ser reaproveitado
 * também pelo webhook do WhatsApp (Camada 5) — o "roteador de ferramentas"
 * continua sendo a própria Claude, não importa o canal de origem.
 *
 * Quem chama decide o client (RLS via sessão do navegador, ou admin via
 * webhook sem sessão) e como tratar os erros (AnthropicConfigError etc.) —
 * esta função não sabe se está sendo chamada pela web ou pelo WhatsApp.
 */

const MAX_TOOL_ROUNDS = 4;
const MAX_TOKENS = 1536;

function paraMensagemAnthropic(row: MessageRow): Anthropic.MessageParam | null {
  if (row.role !== "user" && row.role !== "assistant") return null;
  if (!row.content) return null;
  return { role: row.role, content: row.content };
}

export interface GerarRespostaAssistenteParams {
  client: SupabaseDbClient;
  userId: string;
  companyId: string;
  conversation: ConversationRow;
  customerContext: CustomerContext;
  vehicleContext: VehicleContext;
  mensagemUsuario: string;
  /**
   * Blocos extras (imagem/documento em base64) só para ESTA rodada — nunca
   * persistidos no histórico como conteúdo binário (o texto de
   * `mensagemUsuario` é o que fica salvo). Usado pelo webhook do WhatsApp
   * (Camada 6, Fase F) quando o usuário manda uma foto ou PDF.
   */
  conteudoMultimodal?: Anthropic.ContentBlockParam[];
  /** Campos extras para a mensagem de entrada (ex.: external_message_id, para deduplicar reentregas de webhook). */
  inboundMessageExtra?: Partial<MessageInsert>;
  /**
   * Inversão do funil (09/2026): quando presente, restringe as ferramentas
   * disponíveis pra IA nesta rodada a esta lista, em vez das 39 completas
   * (`FERRAMENTAS_FROTA_IA`) — usado no modo demo pré-cadastro (ver
   * `demoConversation.ts`/webhook do WhatsApp), onde o cliente só pode
   * acessar o cálculo do track que escolheu no menu pequeno. Busca oficial
   * (web_search/web_fetch) nunca é restringida por aqui.
   */
  ferramentasPermitidas?: FrotaIaToolName[];
  /** Acrescenta o bloco de instrução de modo demo ao system prompt (ver systemPrompt.ts) — sempre usado junto de `ferramentasPermitidas`. */
  modoDemo?: boolean;
  /** Result of the authenticated server access gate for this request. */
  operationalAccessAllowed?: boolean;
  /** Experiência de conversa aplicada apenas ao canal WhatsApp, sem mudar o painel. */
  experienciaWhatsappV1?: boolean;
  /**
   * Revisão "gestor operacional" (12/2026) — true quando a empresa NÃO tem
   * direito ao Painel de Gestão (nem `company.fleet_panel_enabled` nem
   * `isFleetPanelAccessAllowed(subscription)`, mesmo par usado em
   * `appAddonService.ts`/`fleetPanelAccess.ts` pra decidir "enterprise").
   * Junto com `experienciaWhatsappV1 && !modoDemo && operationalAccessAllowed`,
   * define o ramo "conversa operacional do Individual no WhatsApp" — único
   * escopo em que o bloco de prompt operacional (systemPrompt.ts) e a trava
   * de confirmação de gravação (operationalConfirmationGate.ts) entram em
   * ação. Ausente/false preserva 100% o comportamento anterior a esta
   * revisão (app, painel, demo, Essencial/Pro).
   */
  planoIndividual?: boolean;
  /**
   * Só usado pro log de uso de IA (ai_usage_log), pra distinguir "app" de
   * "painel" quando `experienciaWhatsappV1` é falso — nunca afeta
   * comportamento de produto. true = chamada veio com o COMPANY_HEADER
   * (widget do Painel de Gestão, Essencial/Pro — ver route.ts:71); ausente
   * ou false num request sem experienciaWhatsappV1 = chat do app do
   * adicional (Individual).
   */
  origemPainelDeGestao?: boolean;
  /**
   * Client ADMIN (service_role) dedicado só pro registro de uso de IA —
   * obrigatório pra quem chama com um `client` de sessão (ex. /api/chat,
   * painel/app), porque `log_ai_usage` revogou EXECUTE de `authenticated`
   * (validado em branch de teste do Supabase, 29/11/2026: uma sessão
   * comum conseguia gravar contador — correção explícita do Rafael, nunca
   * mais permitir isso, mesmo pra empresa própria). Ausente = usa
   * `client` (caso do webhook do WhatsApp, que já É o client admin).
   */
  clientAdminUsoIA?: SupabaseDbClient;
}

export interface RespostaAssistente {
  conversationId: string;
  message: { id: string; content: string; createdAt: string };
  /** Nomes das ferramentas executadas COM SUCESSO nesta rodada (qualquer rodada do loop) — usado pelo webhook do WhatsApp em modo demo pra saber se já pode disparar o CTA "quer continuar?" sem depender de heurística de texto. */
  ferramentasExecutadas: string[];
}

export async function gerarRespostaAssistente(params: GerarRespostaAssistenteParams): Promise<RespostaAssistente> {
  const { client, userId, companyId, conversation, customerContext, vehicleContext, mensagemUsuario } = params;
  const canalUsoIA: AiUsageChannel = params.experienciaWhatsappV1 ? "whatsapp" : params.origemPainelDeGestao ? "painel" : "app";
  /**
   * Condição única do ramo "conversa operacional do Individual no WhatsApp"
   * (revisão "gestor operacional", 12/2026) — nunca demo, nunca sem acesso
   * operacional válido, nunca fora do canal WhatsApp, nunca Essencial/Pro.
   * Usada tanto pro bloco de prompt operacional (construirSystemPrompt)
   * quanto pra trava de confirmação de gravação (abaixo, no loop de
   * ferramentas) — um único ponto de verdade pra este escopo.
   */
  const conversaOperacionalIndividualWhatsapp =
    !!params.experienciaWhatsappV1 && !params.modoDemo && params.operationalAccessAllowed === true && !!params.planoIndividual;
  // log_ai_usage revogou EXECUTE de authenticated (validado em branch de teste,
  // 29/11/2026) — gravação sempre pelo client admin, nunca pelo client de sessão.
  const clientUsoIA = params.clientAdminUsoIA ?? client;

  if (!conversation.title) {
    await client.from("conversations").update({ title: truncate(mensagemUsuario, 48) }).eq("id", conversation.id);
  }

  const appState = params.modoDemo ? {allowed:false,baseActive:false,preserved:false,until:null} : customerContext.profile?.is_admin ? {allowed:true,baseActive:true,preserved:true,until:null} : await getAppAddonState(companyId);
  const appInstruction = appState.preserved
    ? ""
    : appState.incluidoPelaOfertaUnica
      ? "\nOFERTA VERIFICADA: este plano Individual já inclui o aplicativo sem custo adicional (oferta única, sem adicional de R$9,90 separado). Avisos, Agenda Google, notícias e relatórios são funções do aplicativo — no WhatsApp, explique isso e use vincular_painel para o link oficial de acesso se o cliente ainda não vinculou a conta; se já vinculou, oriente abrir o aplicativo normalmente. Peça autorização da Agenda Google só quando o recurso pedido realmente depender dela, nunca de forma genérica/antecipada. Não prometa agendamento nem PDF sem ferramenta autorizada, e nunca diga que um lembrete ou outra ação do aplicativo foi concluído sem confirmação real da ferramenta."
      : "\nOFERTA VERIFICADA: WhatsApp registra receitas/despesas e analisa fretes/custos. Aplicativo adicional R$9,90/mês em https://frotaia.up.railway.app/adicional-aplicativo, requer plano-base ativo. Avisos, Agenda Google, notícias e relatórios são funções do aplicativo — no WhatsApp use vincular_painel para o link oficial de acesso se o cliente ainda não vinculou a conta, e oriente contratar o adicional se não estiver ativo. Não prometa agendamento nem PDF sem ferramenta autorizada. Instalação não ativa acesso. Situação do adicional: "+(appState.allowed?"ativo":"não ativo")+".";
  const historico = await listMessages(client, conversation.id, 0, 30);
  const mensagensAnthropic: Anthropic.MessageParam[] = historico
    .slice()
    .reverse()
    .map(paraMensagemAnthropic)
    .filter((m): m is Anthropic.MessageParam => m !== null);

  const mensagemEntradaSalva = await appendMessage(client, {
    conversation_id: conversation.id,
    company_id: companyId,
    user_id: userId,
    role: "user",
    direction: "inbound",
    content: mensagemUsuario,
    ...params.inboundMessageExtra,
  });

  // Use current scoped data for standalone registration reads, including transcribed audio.
  if (params.experienciaWhatsappV1 && !params.modoDemo && params.operationalAccessAllowed === true && vehicleContext.vehicle && !params.conteudoMultimodal?.length && isRegistrationSummaryRequest(mensagemUsuario)) {
    const content = registrationReply(customerContext, vehicleContext);
    const saved = await appendMessage(client, {
      conversation_id: conversation.id, company_id: companyId, user_id: userId,
      role: 'assistant', direction: 'outbound', content,
    });
    return {conversationId: conversation.id, message: {id: saved.id, content, createdAt: saved.created_at}, ferramentasExecutadas: []};
  }

  // A apresentação aprovada é conteúdo fixo, não uma resposta livre do modelo.
  // Mantém a persistência normal e não intercepta imagens ou pedidos compostos.
  if (!params.modoDemo && !params.conteudoMultimodal?.length && ehPedidoExatoDeApresentacao(mensagemUsuario)) {
    const content = construirTextoAjudaCompleto(appState.allowed);
    const saved = await appendMessage(client, {
      conversation_id: conversation.id, company_id: companyId, user_id: userId,
      role: "assistant", direction: "outbound", content,
    });
    return { conversationId: conversation.id, message: { id: saved.id, content, createdAt: saved.created_at }, ferramentasExecutadas: [] };
  }

  mensagensAnthropic.push({
    role: "user",
    content: params.conteudoMultimodal
      ? [...params.conteudoMultimodal, { type: "text", text: mensagemUsuario }]
      : mensagemUsuario,
  });

  const anthropic = createAnthropicClient();
  const system = construirSystemPrompt(customerContext, vehicleContext, new Date(), params.modoDemo, params.experienciaWhatsappV1, appState.allowed, conversaOperacionalIndividualWhatsapp) + "\n\n" + runtimeAccessPrompt(!!params.modoDemo, params.operationalAccessAllowed) + appInstruction;
  const todasFerramentas = construirFerramentasAnthropic().filter(f=>addonToolAllowed(f.name,appState,!!params.experienciaWhatsappV1));
  const ferramentasProprias = params.ferramentasPermitidas
    ? todasFerramentas.filter((f) => params.ferramentasPermitidas!.includes(f.name as FrotaIaToolName))
    : todasFerramentas;
  let tools = [...ferramentasProprias, construirFerramentaBuscaOficial(), construirFerramentaLeituraOficial()];

  let textoFinal = "";
  let buscaAmplaOferecida = false;
  const ferramentasExecutadas: string[] = [];

  for (let rodada = 0; rodada <= MAX_TOOL_ROUNDS; rodada++) {
    const resposta = await anthropic.messages.create({
      model: CLAUDE_MODEL,
      max_tokens: MAX_TOKENS,
      system,
      tools,
      messages: mensagensAnthropic,
    });

    // Fire-and-forget: nunca aguardar nem deixar falha de log derrubar a resposta ao cliente.
    void registrarUsoIA(clientUsoIA, {
      companyId,
      source: "chat_assistente",
      provider: "anthropic",
      canal: canalUsoIA,
      model: resposta.model,
      inputTokens: resposta.usage?.input_tokens ?? null,
      outputTokens: resposta.usage?.output_tokens ?? null,
      cacheCreationInputTokens: resposta.usage?.cache_creation_input_tokens ?? null,
      cacheReadInputTokens: resposta.usage?.cache_read_input_tokens ?? null,
    });

    const blocosTexto = resposta.content.filter((b): b is Anthropic.TextBlock => b.type === "text");
    const blocosFerramenta = resposta.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");

    textoFinal = blocosTexto.map((b) => b.text).join("\n").trim();

    // pause_turn: a busca web (server-side) bateu no limite interno de
    // iterações da própria Anthropic — não é um tool_use nosso, não exige
    // tool_result. Só reenviar a conversa (com o turno pausado incluído)
    // pra ela continuar de onde parou, sem mensagem extra tipo "continue".
    if (resposta.stop_reason === "pause_turn" && rodada < MAX_TOOL_ROUNDS) {
      mensagensAnthropic.push({ role: "assistant", content: resposta.content });
      continue;
    }

    // Nível 8 do catálogo de fontes ("internet geral, só como complemento"):
    // se TODA busca restrita (níveis 2-7) tentada nesta rodada voltou zero
    // resultado, libera busca/leitura sem allowed_domains por 1 rodada
    // extra desta mesma troca — nunca a primeira tentativa, só fallback.
    // `buscaAmplaOferecida` garante que isso só escala uma vez por troca
    // (evita custo/loop desnecessário se a busca ampla também não achar
    // nada — nesse caso a resposta final já reflete isso pro usuário).
    const blocosBusca = resposta.content.filter((b): b is Anthropic.WebSearchToolResultBlock => b.type === "web_search_tool_result");
    const buscaRestritaSemResultado = blocosBusca.length > 0 && blocosBusca.every((b) => Array.isArray(b.content) && b.content.length === 0);

    if (buscaRestritaSemResultado && !buscaAmplaOferecida && rodada < MAX_TOOL_ROUNDS) {
      buscaAmplaOferecida = true;
      // Log deliberado — este é o único jeito de confirmar de fora (ex.:
      // Railway logs) que o fallback do nível 8 realmente disparou, já que
      // web_search é server-side e não deixa rastro em tool_executions.
      console.log(`[busca-ampla] Nível 8 liberado (busca restrita sem resultado) — conversationId=${conversation.id}`);
      tools = [...ferramentasProprias, construirFerramentaBuscaAmpla(), construirFerramentaLeituraAmpla()];
      mensagensAnthropic.push({ role: "assistant", content: resposta.content });
      mensagensAnthropic.push({
        role: "user",
        content:
          "A busca restrita aos domínios oficiais/fabricante/entidade/imprensa não encontrou nada sobre isso. Você agora pode tentar UMA busca mais ampla, sem restrição de domínio — só como último recurso. Se usar um resultado dela, deixe explícito pro cliente que essa fonte NÃO é oficial/verificada e que o dado deve ser confirmado antes de qualquer decisão importante.",
      });
      continue;
    }

    if (resposta.stop_reason !== "tool_use" || blocosFerramenta.length === 0 || rodada === MAX_TOOL_ROUNDS) {
      break;
    }

    mensagensAnthropic.push({ role: "assistant", content: resposta.content });

    const resultadosFerramentas: Anthropic.ToolResultBlockParam[] = [];

    for (const bloco of blocosFerramenta) {
      if (!addonToolAllowed(bloco.name,appState,!!params.experienciaWhatsappV1) || (params.ferramentasPermitidas && !params.ferramentasPermitidas.includes(bloco.name as FrotaIaToolName))) {
        resultadosFerramentas.push({ type: "tool_result", tool_use_id: bloco.id,
          content: "Esta ferramenta não está disponível neste canal ou acesso. Não foi executada. " + (appState.incluidoPelaOfertaUnica
            ? "Este recurso é do aplicativo, já incluso nesta assinatura sem custo adicional — use vincular_painel para o link oficial de acesso."
            : "Este recurso é do aplicativo. Consulte as condições do adicional em https://frotaia.up.railway.app/adicional-aplicativo."),
          is_error: true });
        continue;
      }
      const ferramenta = FERRAMENTAS_FROTA_IA.find((f) => f.nome === bloco.name);

      if (!ferramenta) {
        resultadosFerramentas.push({
          type: "tool_result",
          tool_use_id: bloco.id,
          content: `Ferramenta desconhecida: ${bloco.name}.`,
          is_error: true,
        });
        continue;
      }

      const inputDoModelo = (bloco.input ?? {}) as Record<string, unknown>;
      if (!canExecuteFinancialTool(bloco.name, inputDoModelo.modo, customerContext.role)) {
        resultadosFerramentas.push({ type: "tool_result", tool_use_id: bloco.id,
          content: "Seu perfil não tem permissão para esta operação financeira.", is_error: true });
        continue;
      }
      for (const campo of CAMPOS_DE_CONTEXTO_RESERVADOS) delete inputDoModelo[campo];

      const entradaFinal = {
        ...inputDoModelo,
        userId,
        companyId,
        conversationId: conversation.id,
        sourceMessageId: mensagemEntradaSalva.id,
      };

      /**
       * Trava de confirmação de gravação operacional (revisão "gestor
       * operacional", 12/2026) — só neste ramo (conversa operacional do
       * Individual no WhatsApp) e só pras ferramentas/modos listados em
       * FERRAMENTAS_COM_CONFIRMACAO_OPERACIONAL (hoje: gerenciar_abastecimento,
       * registrar_despesa, registrar_receita). Fora deste ramo, ou para
       * qualquer outra ferramenta, nada muda — segue direto pro
       * saveToolExecution de sempre, abaixo.
       *
       * Passo 1 (validação sem gravar): chama a própria ferramenta com
       * `__somenteValidar: true` — reaproveita 100% da validação que ela já
       * faz (campos obrigatórios, formato, existência de veículo/motorista/
       * fornecedor na empresa) sem duplicar essas regras aqui, e sem
       * nenhuma escrita real. Se a validação falhar (ex.: falta a
       * litragem), devolve o erro de sempre — nunca cria pendência de
       * confirmação pra um pedido incompleto.
       *
       * Passo 2 (só se a validação passou): resolve a confirmação via
       * resolve_operational_confirmation() (atômico, backend). EXECUTE =
       * autorizado a gravar de verdade agora (segue o fluxo normal abaixo);
       * qualquer outra decisão = devolve ao modelo um resultado "aguardando
       * confirmação" com os dados que precisam ser confirmados, e NUNCA
       * chama a gravação real.
       */
      if (conversaOperacionalIndividualWhatsapp && exigeConfirmacaoOperacional(bloco.name, inputDoModelo.modo)) {
        const modoFerramenta = inputDoModelo.modo as string;
        const dadosVisiveis: Record<string, unknown> = { ...entradaFinal };
        delete dadosVisiveis.userId;
        delete dadosVisiveis.companyId;
        delete dadosVisiveis.conversationId;
        delete dadosVisiveis.sourceMessageId;

        let validacao: ResultadoFerramentaBase;
        try {
          validacao = (await ferramenta.executar({ ...entradaFinal, __somenteValidar: true } as never)) as ResultadoFerramentaBase;
        } catch {
          resultadosFerramentas.push({
            type: "tool_result", tool_use_id: bloco.id,
            content: "Não foi possível validar os dados agora. Tente novamente em instantes.", is_error: true,
          });
          continue;
        }

        if (!validacao.sucesso) {
          resultadosFerramentas.push({
            type: "tool_result", tool_use_id: bloco.id,
            content: JSON.stringify(validacao),
            is_error: true,
          });
          continue;
        }

        let decisaoConfirmacao: Awaited<ReturnType<typeof resolverConfirmacaoOperacional>>["decision"];
        try {
          const resolvido = await resolverConfirmacaoOperacional(client, {
            companyId, userId, conversationId: conversation.id,
            toolName: bloco.name as FrotaIaToolName, modo: modoFerramenta,
            inputData: entradaFinal, messageId: mensagemEntradaSalva.id,
          });
          decisaoConfirmacao = resolvido.decision;
        } catch {
          resultadosFerramentas.push({
            type: "tool_result", tool_use_id: bloco.id,
            content: "Não foi possível verificar a confirmação de registro agora. Tente novamente em instantes.",
            is_error: true,
          });
          continue;
        }

        if (decisaoConfirmacao !== "EXECUTE") {
          const mensagemResumo = decisaoConfirmacao === "PENDING_EXISTING"
            ? "Ainda aguardando a confirmação explícita do motorista nesta conversa. Apresente de novo o resumo do que será registrado e pergunte \"Posso registrar?\" — não chame esta ferramenta de novo até ele responder claramente nesta conversa."
            : "Antes de gravar, apresente ao motorista um resumo curto exatamente com estes dados e pergunte \"Posso registrar?\". Só chame esta mesma ferramenta de novo, com os mesmos dados, depois que ele confirmar explicitamente nesta conversa. Se ele corrigir algum dado, chame de novo já com o dado corrigido.";
          // `validacao.alertas` carrega avisos que a própria ferramenta já
          // detectou na validação (ex.: possível duplicata recente, ver
          // existeRegistroRecentePossivelmenteDuplicado em cada ferramenta)
          // — repassados aqui pra o modelo ver ANTES de perguntar "Posso
          // registrar?", nunca só depois de já ter gravado.
          resultadosFerramentas.push({
            type: "tool_result",
            tool_use_id: bloco.id,
            content: JSON.stringify({ sucesso: false, status: "aguardando_confirmacao", dadosParaConfirmar: dadosVisiveis, alertas: validacao.alertas, mensagemResumo }),
            is_error: false,
          });
          continue;
        }

        // EXECUTE: confirmado por uma mensagem posterior do próprio motorista,
        // com os mesmos dados mostrados — autorizado a gravar de verdade.
        // Ferramentas que ainda checam `confirmacao`/`confirmadoPeloUsuario`
        // internamente (ex. EXCLUIR) recebem a confirmação já concedida pelo
        // backend, pra não pedir de novo uma flag que o modelo não precisa
        // mais controlar.
        (entradaFinal as Record<string, unknown>).confirmacao = true;
        (entradaFinal as Record<string, unknown>).confirmadoPeloUsuario = true;
      }

      const ehAnalise = FERRAMENTAS_DE_ANALISE.has(bloco.name);
      const analysisRunId = ehAnalise
        ? await startAnalysisRun(client, companyId, {
            userId,
            vehicleId: vehicleContext.vehicle?.id,
            conversationId: conversation.id,
            analysisType: bloco.name,
            userRequest: mensagemUsuario,
            inputSnapshot: entradaFinal,
          })
            .then((run) => run.id)
            .catch(() => undefined)
        : undefined;

      try {
        const resultado = await saveToolExecution(
          client,
          companyId,
          { userId, toolName: bloco.name as FrotaIaToolName, inputData: entradaFinal, conversationId: conversation.id, analysisRunId },
          () => ferramenta.executar(entradaFinal as never)
        );

        if (analysisRunId) {
          const resultadoBase = resultado as ResultadoFerramentaBase;
          if (resultadoBase.sucesso) {
            await completeAnalysisRun(client, analysisRunId, resultadoBase.mensagemResumo, { ...resultadoBase }).catch(() => {});
          } else {
            await failAnalysisRun(client, analysisRunId, "TOOL_FAILURE", resultadoBase.mensagemResumo).catch(() => {});
          }
        }

        if (resultado.sucesso) {
          ferramentasExecutadas.push(bloco.name);
        }

        resultadosFerramentas.push({
          type: "tool_result",
          tool_use_id: bloco.id,
          content: JSON.stringify(analysisRunId ? { ...resultado, analysisRunId } : resultado),
          is_error: !resultado.sucesso,
        });
      } catch {
        if (analysisRunId) {
          await failAnalysisRun(client, analysisRunId, "EXECUTION_ERROR", "A ferramenta falhou ao processar os dados recebidos.").catch(() => {});
        }
        resultadosFerramentas.push({
          type: "tool_result",
          tool_use_id: bloco.id,
          content: "A ferramenta falhou ao processar os dados recebidos.",
          is_error: true,
        });
      }
    }

    mensagensAnthropic.push({ role: "user", content: resultadosFerramentas });
  }

  if (!textoFinal) {
    textoFinal = "Não consegui concluir essa resposta agora. Pode reformular o pedido?";
  }

  const mensagemSalva = await appendMessage(client, {
    conversation_id: conversation.id,
    company_id: companyId,
    user_id: userId,
    role: "assistant",
    direction: "outbound",
    content: textoFinal,
  });

  return {
    conversationId: conversation.id,
    message: { id: mensagemSalva.id, content: textoFinal, createdAt: mensagemSalva.created_at },
    ferramentasExecutadas,
  };
}

