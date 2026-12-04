create table users (
  id serial primary key,
  email text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create table sessions (
  id text primary key, -- sha256 of the cookie token
  user_id integer not null references users(id) on delete cascade,
  expires_at timestamptz not null
);
create index sessions_user_idx on sessions(user_id);

create table monitors (
  id serial primary key,
  user_id integer not null references users(id) on delete cascade,
  name text not null,
  type text not null check (type in ('http', 'keyword', 'ping', 'port', 'ssl', 'heartbeat')),
  -- target
  url text,                -- http / keyword
  hostname text,           -- ping / port / ssl
  port integer,            -- port / ssl
  -- http options
  method text not null default 'GET',
  expected_status text not null default '200-399',
  keyword text,
  keyword_mode text not null default 'present' check (keyword_mode in ('present', 'absent')),
  headers jsonb not null default '{}'::jsonb,
  body text,
  follow_redirects boolean not null default true,
  ignore_tls_errors boolean not null default false,
  timeout_ms integer not null default 10000,
  interval_sec integer not null default 60,
  -- heartbeat
  heartbeat_token text unique,
  heartbeat_grace_sec integer not null default 60,
  last_heartbeat_at timestamptz,
  -- ssl
  ssl_expires_at timestamptz,
  ssl_last_alert_days integer,
  -- state
  active boolean not null default true,
  activated_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'up', 'down', 'paused')),
  consecutive_failures integer not null default 0,
  last_checked_at timestamptz,
  next_check_at timestamptz not null default now(),
  last_error text,
  last_response_ms integer,
  created_at timestamptz not null default now()
);
create index monitors_user_idx on monitors(user_id);
create index monitors_due_idx on monitors(next_check_at) where active and type <> 'heartbeat';

create table check_results (
  monitor_id integer not null references monitors(id) on delete cascade,
  checked_at timestamptz not null default now(),
  ok boolean not null,
  response_ms integer,
  status_code integer,
  error text
);
create index check_results_monitor_time_idx on check_results(monitor_id, checked_at desc);
create index check_results_time_idx on check_results(checked_at);

create table incidents (
  id serial primary key,
  monitor_id integer not null references monitors(id) on delete cascade,
  started_at timestamptz not null default now(),
  resolved_at timestamptz,
  cause text
);
create index incidents_monitor_idx on incidents(monitor_id, started_at desc);
create unique index incidents_one_open_idx on incidents(monitor_id) where resolved_at is null;

create table daily_stats (
  monitor_id integer not null references monitors(id) on delete cascade,
  day date not null,
  checks integer not null,
  ok_checks integer not null,
  avg_ms integer,
  p95_ms integer,
  primary key (monitor_id, day)
);

create table alert_channels (
  id serial primary key,
  user_id integer not null references users(id) on delete cascade,
  type text not null check (type in ('email', 'telegram', 'slack', 'discord', 'webhook')),
  name text not null,
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index alert_channels_user_idx on alert_channels(user_id);

create table monitor_channels (
  monitor_id integer not null references monitors(id) on delete cascade,
  channel_id integer not null references alert_channels(id) on delete cascade,
  primary key (monitor_id, channel_id)
);

create table status_pages (
  id serial primary key,
  user_id integer not null references users(id) on delete cascade,
  slug text not null unique,
  title text not null,
  description text,
  created_at timestamptz not null default now()
);

create table status_page_monitors (
  status_page_id integer not null references status_pages(id) on delete cascade,
  monitor_id integer not null references monitors(id) on delete cascade,
  position integer not null default 0,
  primary key (status_page_id, monitor_id)
);

-- small key/value store for worker state (worker liveness, network health)
create table system_state (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
