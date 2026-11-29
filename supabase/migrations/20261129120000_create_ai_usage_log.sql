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
-- ZERO políticas: nenhum acesso para anon/authenticated, só o client admin
-- (service_role, que sempre bypassa RLS) grava e lê. Consulta feita via
-- Supabase MCP/painel admin, nunca pelo app do cliente.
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

create table public.ai_usage_log (
  id uuid primary key default gen_random_uuid(),
  -- Nullable: resumo_noticias é gerado 1x por execução e reaproveitado por
  -- todas as empresas elegíveis (ver newsDigestService.ts) — não tem uma
  -- única empresa dona da chamada.
  company_id uuid references public.companies (id) on delete set null,
  occurred_at timestamptz not null default now(),
  source public.ai_usage_source not null,
  provider public.ai_usage_provider not null,
  model text not null,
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
  created_at timestamptz not null default now()
);

comment on table public.ai_usage_log is
  'Log interno de uso de IA (tokens Claude + tokens de transcrição OpenAI) por chamada, pra reconciliar com fatura e compor custo por cliente. Nunca guarda texto/áudio/telefone. Uso 100% interno — sem policy de select/insert pra authenticated, só o client admin acessa.';

alter table public.ai_usage_log enable row level security;

create index ai_usage_log_company_occurred_idx on public.ai_usage_log (company_id, occurred_at);
create index ai_usage_log_occurred_source_idx on public.ai_usage_log (occurred_at, source, provider);

commit;
