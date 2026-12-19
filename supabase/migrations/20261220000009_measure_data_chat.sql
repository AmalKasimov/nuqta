-- Wave 2: measurements keep language-neutral data (packages/measure MeasurementData) and render to ru/uz on read;
-- passports keep the address point (facts and format scores are computed from open data on read);
-- chat history moves from process memory to chat_messages.
alter table measurements add column data jsonb;
alter table passports
  add column lat double precision,
  add column lon double precision,
  add column measurement_id text references measurements (id),
  add column landlord_as_of text;

create table chat_messages (
  id text primary key,
  session_id text not null,
  role text not null check (role in ('user', 'bot')),
  text text not null default '',
  cards jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index chat_messages_session_ix on chat_messages (session_id, created_at);
-- Service role only (server routes): no anon policies.
alter table chat_messages enable row level security;
