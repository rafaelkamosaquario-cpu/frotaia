-- Pneu IA: cadastro próprio (cliente → empresa → veículos → pneus).
-- NÃO APLICADA. A prévia usa armazenamento local; falta decidir onde os dados
-- do Pneu IA vão morar (este banco ou um projeto separado) antes de aplicar.
-- REGRA (Scheffer, 2026-12-25): foto de documento do veículo e de CNH NÃO é guardada:
-- a IA lê, o cliente confirma e só os dados ficam. Foto de pneu fica registrada.
-- Lembrete de vencimento (documento/CNH) só é criado quando o cliente responde sim.
create table if not exists public.pneu_ia_clientes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  nome text not null check (char_length(nome) between 2 and 160),
  documento text not null default '',
  whatsapp text not null,
  email text not null default '',
  created_at timestamptz not null default now()
);
create table if not exists public.pneu_ia_empresas (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.pneu_ia_clientes(id) on delete cascade,
  razao_social text not null,
  cnpj text not null default '',
  endereco text not null default '',
  cidade text not null default '',
  uf text not null default '',
  telefone text not null default '',
  created_at timestamptz not null default now()
);
-- Veículos, pneus e movimentos seguem o mesmo formato do inventário da RodoCore
-- (src/lib/frota/tireInventory.ts), guardado como documento versionado por empresa.
create table if not exists public.pneu_ia_inventarios (
  empresa_id uuid primary key references public.pneu_ia_empresas(id) on delete cascade,
  version integer not null default 1,
  data jsonb not null,
  sulcos jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.pneu_ia_clientes enable row level security;
alter table public.pneu_ia_empresas enable row level security;
alter table public.pneu_ia_inventarios enable row level security;
create policy pneu_ia_clientes_owner on public.pneu_ia_clientes for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy pneu_ia_empresas_owner on public.pneu_ia_empresas for all using (exists (select 1 from public.pneu_ia_clientes c where c.id = cliente_id and c.owner_id = auth.uid())) with check (exists (select 1 from public.pneu_ia_clientes c where c.id = cliente_id and c.owner_id = auth.uid()));
create policy pneu_ia_inventarios_owner on public.pneu_ia_inventarios for all using (exists (select 1 from public.pneu_ia_empresas e join public.pneu_ia_clientes c on c.id = e.cliente_id where e.id = empresa_id and c.owner_id = auth.uid())) with check (exists (select 1 from public.pneu_ia_empresas e join public.pneu_ia_clientes c on c.id = e.cliente_id where e.id = empresa_id and c.owner_id = auth.uid()));
