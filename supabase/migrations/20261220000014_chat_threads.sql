-- Place chat (docs/09 «Чат места»): one thread per place/measurement, messages keep thread_id; null = the main interview.
create table chat_threads (
  id text primary key,
  session_id text not null,
  place_id text not null,
  measurement_id text,
  title text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index chat_threads_session_ix on chat_threads (session_id, updated_at desc);

alter table chat_messages add column thread_id text references chat_threads (id) on delete cascade;
create index chat_messages_thread_ix on chat_messages (thread_id, created_at);

-- Service role only (server routes): no anon policies.
alter table chat_threads enable row level security;
