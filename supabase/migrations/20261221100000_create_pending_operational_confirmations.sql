-- Trava de confirmação, garantida pelo backend, para gravação operacional no
-- WhatsApp Individual (revisão "gestor operacional", 12/2026). Antes desta
-- migration, a única proteção contra gravar sem confirmação era de PROMPT
-- (o texto pedia pro modelo mostrar um resumo e perguntar "Posso
-- registrar?") — nada no código impedia o próprio modelo de chamar a
-- ferramenta de escrita direto, ou de aceitar um "sim" que não correspondia
-- de fato ao registro mostrado. Esta tabela + a function abaixo movem essa
-- garantia pro backend: a gravação real só acontece quando existe uma
-- pendência com os MESMOS dados, criada numa mensagem anterior, e
-- confirmada por uma mensagem posterior do mesmo usuário/conversa.
--
-- Escopo desta migration é só a estrutura de dados — o código que chama
-- resolve_operational_confirmation() e decide quais (ferramenta, modo)
-- passam por aqui fica em src/services/supabase/operationalConfirmationGate.ts
-- e src/ai/chat/gerarRespostaAssistente.ts, condicionado a conversa
-- operacional do Individual no WhatsApp (nunca demo, nunca app/painel,
-- nunca outros planos) — ver comentário em gerarRespostaAssistente.ts.
begin;

create type public.operational_confirmation_status as enum (
  'pending',
  'confirmed',
  'superseded',
  'expired'
);

create type public.operational_confirmation_decision as enum (
  'EXECUTE',
  'PENDING_NEW',
  'PENDING_EXISTING'
);

create table public.pending_operational_confirmations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  -- Mesmo enum já usado por tool_executions.tool_name — nunca uma string solta.
  tool_name public.frota_ia_tool_name not null,
  -- Modo da ferramenta (ex. "CRIAR", "REGISTRAR") — cada ferramenta define o
  -- próprio enum de modo em TypeScript; aqui fica como texto porque é
  -- compartilhado por ferramentas com enums de modo diferentes entre si.
  modo text not null,
  -- Hash estável (sha256 hex) dos campos de negócio da chamada, calculado em
  -- TypeScript (operationalConfirmationGate.ts) — nunca inclui userId/
  -- companyId/conversationId/sourceMessageId (já são colunas próprias aqui)
  -- nem flags de confirmação que o próprio modelo possa enviar
  -- (confirmacao/confirmadoPeloUsuario), pra não quebrar o casamento entre a
  -- chamada que propôs e a chamada que confirma.
  input_hash text not null,
  -- Snapshot dos dados mostrados ao motorista no resumo de confirmação —
  -- guardado pra auditoria (nunca é o que decide o casamento; quem decide é
  -- input_hash).
  input_data jsonb not null,
  status public.operational_confirmation_status not null default 'pending',
  -- Mensagem (messages.id) que GEROU esta proposta de gravação — a
  -- confirmação real tem que vir de uma mensagem DIFERENTE desta (nunca a
  -- mesma rodada/mesma mensagem pode se autoconfirmar).
  created_by_message_id uuid references public.messages (id) on delete set null,
  -- Mensagem que efetivamente confirmou (status passou a 'confirmed').
  consumed_by_message_id uuid references public.messages (id) on delete set null,
  created_at timestamptz not null default now(),
  consumed_at timestamptz,
  -- Pendência não confirmada expira sozinha — evita um "sim" solto, dias
  -- depois, confirmar um registro antigo que o motorista já esqueceu.
  expires_at timestamptz not null default (now() + interval '24 hours')
);

comment on table public.pending_operational_confirmations is
  'Trava de confirmação para gravação operacional (escopo inicial: gerenciar_abastecimento, registrar_despesa, registrar_receita) na conversa operacional do Individual no WhatsApp. Só gravado/lido via resolve_operational_confirmation() (security definer) pelo client admin — nunca por INSERT/UPDATE direto do modelo ou de uma sessão de usuário.';

alter table public.pending_operational_confirmations enable row level security;
-- Mesmo padrão de ai_usage_log/payment_events: RLS habilitado, ZERO políticas
-- de select/insert/update pra anon/authenticated. Leitura e escrita só pelo
-- client admin (service_role, que sempre bypassa RLS) através da function
-- abaixo — nunca diretamente na tabela.

create index pending_operational_confirmations_lookup_idx
  on public.pending_operational_confirmations (conversation_id, tool_name, modo, status);

create index pending_operational_confirmations_company_idx
  on public.pending_operational_confirmations (company_id, created_at);

-- Resolve, de forma atômica, o que fazer com uma chamada de ferramenta de
-- escrita operacional:
--  - Sem pendência válida (nenhuma, ou expirada) pra este (conversa,
--    ferramenta, modo): cria uma pendência nova e devolve PENDING_NEW — o
--    chamador NÃO deve gravar nada ainda, só apresentar o resumo e perguntar.
--  - Pendência existe, dados batem (mesmo hash) e a chamada atual vem de uma
--    mensagem DIFERENTE da que criou a pendência: marca como confirmada
--    (atômico, "where status = 'pending'" garante que só 1 chamada consegue
--    confirmar mesmo sob corrida) e devolve EXECUTE — só agora o chamador
--    deve gravar de verdade.
--  - Pendência existe, dados batem, mas é a MESMA mensagem que criou a
--    pendência (ex.: o próprio modelo tentou confirmar sozinho, sem esperar
--    resposta do motorista): devolve PENDING_EXISTING, nunca executa.
--  - Pendência existe mas os dados mudaram (hash diferente): invalida a
--    pendência antiga (superseded) e cria uma nova — exige confirmação de
--    novo, nunca aproveita uma aprovação antiga pra dado diferente.
create function public.resolve_operational_confirmation(
  p_company_id uuid,
  p_user_id uuid,
  p_conversation_id uuid,
  p_tool_name public.frota_ia_tool_name,
  p_modo text,
  p_input_hash text,
  p_input_data jsonb,
  p_message_id uuid
) returns table (decision public.operational_confirmation_decision, pending_id uuid)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_existing public.pending_operational_confirmations%rowtype;
begin
  select * into v_existing
  from public.pending_operational_confirmations
  where conversation_id = p_conversation_id
    and tool_name = p_tool_name
    and modo = p_modo
    and status = 'pending'
  order by created_at desc
  limit 1
  for update;

  if v_existing.id is not null and v_existing.expires_at < now() then
    update public.pending_operational_confirmations
      set status = 'expired'
      where id = v_existing.id;
    v_existing := null;
  end if;

  if v_existing.id is null then
    insert into public.pending_operational_confirmations(
      company_id, user_id, conversation_id, tool_name, modo,
      input_hash, input_data, created_by_message_id
    ) values (
      p_company_id, p_user_id, p_conversation_id, p_tool_name, p_modo,
      p_input_hash, p_input_data, p_message_id
    )
    returning id into pending_id;
    decision := 'PENDING_NEW';
    return next;
    return;
  end if;

  if v_existing.input_hash <> p_input_hash then
    update public.pending_operational_confirmations
      set status = 'superseded'
      where id = v_existing.id;

    insert into public.pending_operational_confirmations(
      company_id, user_id, conversation_id, tool_name, modo,
      input_hash, input_data, created_by_message_id
    ) values (
      p_company_id, p_user_id, p_conversation_id, p_tool_name, p_modo,
      p_input_hash, p_input_data, p_message_id
    )
    returning id into pending_id;
    decision := 'PENDING_NEW';
    return next;
    return;
  end if;

  if v_existing.created_by_message_id is not distinct from p_message_id then
    decision := 'PENDING_EXISTING';
    pending_id := v_existing.id;
    return next;
    return;
  end if;

  if v_existing.user_id <> p_user_id or v_existing.company_id <> p_company_id then
    -- Defesa em profundidade: conversation_id já escopa isto, nunca deveria
    -- divergir, mas nunca confirma em nome de outro usuário/empresa.
    decision := 'PENDING_EXISTING';
    pending_id := v_existing.id;
    return next;
    return;
  end if;

  update public.pending_operational_confirmations
    set status = 'confirmed', consumed_at = now(), consumed_by_message_id = p_message_id
    where id = v_existing.id and status = 'pending';

  if found then
    decision := 'EXECUTE';
  else
    -- Corrida concorrente já consumiu esta pendência antes desta transação
    -- chegar aqui — nunca executa duas vezes, trata como pendência ainda
    -- não resolvida pro chamador.
    decision := 'PENDING_EXISTING';
  end if;
  pending_id := v_existing.id;
  return next;
  return;
end;
$$;

revoke all on function public.resolve_operational_confirmation(uuid, uuid, uuid, public.frota_ia_tool_name, text, text, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.resolve_operational_confirmation(uuid, uuid, uuid, public.frota_ia_tool_name, text, text, jsonb, uuid) to service_role;

commit;
