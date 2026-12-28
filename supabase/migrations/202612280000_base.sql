-- Clean installs. Existing installations retain their original definitions.
create table if not exists public.lobbies (
  id uuid primary key default gen_random_uuid(),
  creator uuid, title text not null, code text unique, closed_at timestamptz,
  status text not null default 'open' check (status in ('open','closed')), created_at timestamptz not null default now()
);
create table if not exists public.lobby_members (
  lobby_id uuid references public.lobbies on delete cascade, user_id uuid,
  role text not null default 'guest' check (role in ('host','guest')), nickname text,
  joined_at timestamptz not null default now(), primary key (lobby_id,user_id)
);
create table if not exists public.candidates (
  id uuid primary key default gen_random_uuid(),
  lobby_id uuid not null references public.lobbies on delete cascade,
  title text not null, metadata jsonb not null default '{}'::jsonb, added_by uuid, created_at timestamptz not null default now()
);
create table if not exists public.rankings (
  lobby_id uuid references public.lobbies on delete cascade, user_id uuid,
  candidate_id uuid references public.candidates on delete cascade, position integer not null check (position > 0),
  primary key (lobby_id,user_id,candidate_id)
);
create table if not exists public.results (
  lobby_id uuid primary key references public.lobbies on delete cascade,
  method text not null, tie_breaker text, winner_candidate_id uuid references public.candidates,
  created_at timestamptz not null default now(),
  scores jsonb not null, rationale text
);
create index if not exists rankings_lobby_user_pos on public.rankings(lobby_id,user_id,position);
create index if not exists candidates_lobby_created on public.candidates(lobby_id,created_at);
