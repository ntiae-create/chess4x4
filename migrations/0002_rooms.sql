create table if not exists rooms (
  code text primary key,
  state jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists rooms_updated_at_idx on rooms (updated_at);
