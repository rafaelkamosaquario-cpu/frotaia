-- Log interno de uso de IA (tokens Claude + tokens de transcrição OpenAI), por
-- chamada, pra permitir reconciliar com a fatura real da Anthropic/OpenAI e
-- compor custo por cliente sem depender de metadata que a API não recebe
-- hoje (confirmado em auditoria: nenhuma chamada a anthropic.messages.create
-- passa `metadata`/`user_id`). NUNCA guarda texto de conversa, áudio em si,
-- ou telefone — só contadores e o vínculo que já existe (company_id).
--
-- Uso 100% interno (decisão do Rafael, 29/11/2026): cliente final não vê
-- seu próprio uso de IA por enquanto. Mesmo padrão de payment_events/
-- trial_usage (20260806140000_create_subscriptions.sql) — RLS habilitado,
-- ZERO políticas de select/insert diretas pra anon/authenticated: a leitura
-- continua só pelo client admin (service_role, que sempre bypassa RLS).
--
-- A GRAVAÇÃO só acontece pela function log_ai_usage() abaixo (security
-- definer), nunca por INSERT direto — mesmo princípio de confirm_direct_pix
-- (20261012120000). Mas log_ai_usage() é **só pro client admin
-- (service_role)** — EXECUTE nunca foi concedido a `authenticated`.
--
-- Isso já foi tentado diferente numa rodada anterior desta mesma migration
-- (liberar EXECUTE pra authenticated, com a function validando
-- is_company_member) e foi VALIDADO COMO ERRADO numa branch de teste do
-- Supabase (29/11/2026, dados fictícios): uma sessão comum de usuário
-- conseguia gravar contador de uso através da RPC, mesmo só pra própria
-- empresa — exigência explícita do Rafael é que usuário comum NUNCA grave
-- isso, ponto final. Por isso quem precisa gravar a partir de uma rota com
-- client de sessão (ex. /api/chat, painel web e chat do app do adicional)
-- usa um client admin dedicado só pra esta chamada específica (ver
-- `clientAdminUsoIA` em gerarRespostaAssistente.ts e
-- src/app/api/chat/route.ts) — nunca a RPC diretamente com a sessão do
-- usuário.
begin;

create type public.ai_usage_source as enum (
  'chat_assistente',
  'dashboard_insight',
  'extracao_oportunidade_frete',
  'extracao_imagem_combustivel',
  'resumo_noticias',
  'observacao_grupo_whatsapp',
  'transcricao_audio'
);

create type public.ai_usage_provider as enum ('anthropic', 'openai');

-- 'cron' cobre chamadas de fundo sem canal de cliente nenhum (ex.
-- resumo_noticias, gerado 1x por execução agendada) — nunca aparece junto
-- de um company_id real de Individual/Essencial/Pro.
create type public.ai_usage_channel as enum ('whatsapp', 'app', 'painel', 'cron');

create table public.ai_usage_log (
  id uuid primary key default gen_random_uuid(),
  -- Nullable: resumo_noticias é gerado 1x por execução e reaproveitado por
  -- todas as empresas elegíveis (ver newsDigestService.ts) — não tem uma
  -- única empresa dona da chamada. extracao_oportunidade_frete roda sobre
  -- mensagem de GRUPO, antes do casamento com o radar de uma empresa
  -- específica — também sem empresa dona única (ver comentário da tabela
  -- freight_opportunities).
  company_id uuid references public.companies (id) on delete set null,
  occurred_at timestamptz not null default now(),
  source public.ai_usage_source not null,
  provider public.ai_usage_provider not null,
  -- "whatsapp" cobre tanto a conversa 1:1 quanto grupo (radar de fretes,
  -- grupo de combustível, observação operacional) — todos chegam pelo
  -- mesmo webhook da Z-API. "app" = chat do aplicativo do adicional
  -- (Individual); "painel" = widget do Painel de Gestão (Essencial/Pro) —
  -- distinguidos em /api/chat pela presença do COMPANY_HEADER (o mesmo
  -- sinal que a rota já usa pra decidir isAccessAllowed vs.
  -- isFleetPanelAccessAllowed, ver route.ts:71).
  canal public.ai_usage_channel not null,
  model text not null,
  -- Unidade de cada contador depende do provedor — nunca assumir que é
  -- sempre "token": Claude e a transcrição OpenAI (gpt-4o-mini-transcribe)
  -- são as duas faturadas por token hoje, mas um provedor futuro que cobre
  -- por outra unidade (ex. caracteres, chamada fixa) usaria outra coluna,
  -- não estas.
  input_tokens integer,
  output_tokens integer,
  cache_creation_input_tokens integer,
  cache_read_input_tokens integer,
  -- Só preenchido quando source = 'transcricao_audio' (tokens de áudio da
  -- resposta da OpenAI, campo usage.input_token_details.audio_tokens).
  audio_tokens integer,
  total_tokens integer,
  -- Reservado pra um futuro modelo faturado por duração (ex. whisper-1) ou
  -- cálculo local a partir do arquivo — gpt-4o-mini-transcribe (modelo em
  -- uso hoje) NUNCA preenche isso: é faturado por token, não por segundo
  -- (confirmado na referência oficial da API, não assumido).
  audio_duration_seconds numeric,
  created_at timestamptz not null default now(),
  -- NULL em input_tokens/output_tokens/audio_tokens/total_tokens
  -- simultaneamente = "o provedor não devolveu usage nesta resposta" (não
  -- medido). Diferente de 0, que é uma medição real de valor zero. medido
  -- é uma coluna gerada só pra deixar essa distinção fácil de filtrar sem
  -- repetir a condição em toda consulta (ver reconciliação).
  medido boolean generated always as (
    input_tokens is not null or output_tokens is not null or audio_tokens is not null or total_tokens is not null
  ) stored
);

comment on table public.ai_usage_log is
  'Log interno de uso de IA (tokens Claude + tokens de transcrição OpenAI) por chamada, pra reconciliar com fatura e compor custo por cliente/canal. Nunca guarda texto/áudio/telefone. Leitura só pelo client admin; gravação também liberada por sessão autenticada, mas só através da function log_ai_usage() (security definer) — nunca por INSERT direto na tabela.';

alter table public.ai_usage_log enable row level security;

create index ai_usage_log_company_occurred_idx on public.ai_usage_log (company_id, occurred_at);
create index ai_usage_log_occurred_source_idx on public.ai_usage_log (occurred_at, source, provider);
create index ai_usage_log_canal_idx on public.ai_usage_log (canal, occurred_at);

-- Porta de entrada ESTREITA pra gravar uso de IA — SÓ pelo client admin
-- (service_role). Aceita só os campos de uso — nunca texto, telefone, foto
-- ou áudio (não há nem parâmetro pra isso). Mesma function/código de
-- gravação pros 7 pontos instrumentados (ver aiUsageService.ts),
-- independente do canal (webhook do WhatsApp já usa client admin
-- diretamente; /api/chat usa um client admin dedicado só pra esta chamada
-- — ver `clientAdminUsoIA` em gerarRespostaAssistente.ts/route.ts — nunca
-- a sessão do usuário comum).
--
-- EXECUTE NUNCA é concedido a `authenticated` (ver grant abaixo) — exigência
-- explícita do Rafael, reconfirmada depois de uma tentativa anterior
-- (liberar EXECUTE pra authenticated + checar is_company_member aqui dentro)
-- ter sido testada numa branch do Supabase com dados fictícios e comprovada
-- como falha real: uma sessão comum de membro conseguia gravar contador
-- pra sua própria empresa, o que não é aceitável pro requisito atual.
--
-- A checagem de auth.uid()/is_company_member abaixo foi MANTIDA mesmo após
-- revogar o EXECUTE — é defesa em profundidade (se o grant for reconcedido
-- por engano no futuro, ainda barra gravar em nome de outra empresa),
-- nunca o único controle de acesso real.
create function public.log_ai_usage(
  p_company_id uuid,
  p_source public.ai_usage_source,
  p_provider public.ai_usage_provider,
  p_canal public.ai_usage_channel,
  p_model text,
  p_input_tokens integer default null,
  p_output_tokens integer default null,
  p_cache_creation_input_tokens integer default null,
  p_cache_read_input_tokens integer default null,
  p_audio_tokens integer default null,
  p_total_tokens integer default null
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null and (p_company_id is null or not public.is_company_member(p_company_id)) then
    raise exception 'Sem vínculo com esta empresa.' using errcode = '42501';
  end if;

  insert into public.ai_usage_log(
    company_id, source, provider, canal, model,
    input_tokens, output_tokens, cache_creation_input_tokens, cache_read_input_tokens,
    audio_tokens, total_tokens
  ) values (
    p_company_id, p_source, p_provider, p_canal, p_model,
    p_input_tokens, p_output_tokens, p_cache_creation_input_tokens, p_cache_read_input_tokens,
    p_audio_tokens, p_total_tokens
  );
end;
$$;

revoke all on function public.log_ai_usage(uuid, public.ai_usage_source, public.ai_usage_provider, public.ai_usage_channel, text, integer, integer, integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.log_ai_usage(uuid, public.ai_usage_source, public.ai_usage_provider, public.ai_usage_channel, text, integer, integer, integer, integer, integer, integer) to service_role;

commit;
