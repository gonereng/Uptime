-- Business plan
alter table orgs drop constraint orgs_plan_check;
alter table orgs add constraint orgs_plan_check check (plan in ('free', 'solo', 'team', 'business'));
alter table orgs drop constraint orgs_effective_plan_check;
alter table orgs add constraint orgs_effective_plan_check check (effective_plan in ('free', 'solo', 'team', 'business'));
-- running trials get the new top plan
update orgs set effective_plan = 'business' where effective_plan = 'team' and trial_ends_at > now()
  and coalesce(subscription_status, '') not in ('active', 'trialing', 'past_due');

-- security settings
alter table orgs
  add column require_2fa boolean not null default false,
  add column audit_retention_days integer not null default 365; -- 0 = keep forever

-- external alert sources (Alertmanager, Grafana, generic events) are monitors without checks
alter table monitors drop constraint monitors_type_check;
alter table monitors add constraint monitors_type_check
  check (type in ('http', 'keyword', 'ping', 'port', 'ssl', 'heartbeat', 'external'));

-- on-call schedules
create table oncall_schedules (
  id serial primary key,
  org_id integer not null references orgs(id) on delete cascade,
  name text not null,
  rotation text not null default 'weekly' check (rotation in ('daily', 'weekly')),
  handoff_time time not null default '09:00',
  handoff_weekday integer not null default 1 check (handoff_weekday between 1 and 7), -- ISO, 1 = Monday
  starts_on date not null default current_date,
  created_at timestamptz not null default now()
);
create index oncall_schedules_org_idx on oncall_schedules(org_id);

create table oncall_participants (
  schedule_id integer not null references oncall_schedules(id) on delete cascade,
  user_id integer not null references users(id) on delete cascade,
  position integer not null,
  primary key (schedule_id, user_id)
);

create table oncall_overrides (
  id serial primary key,
  schedule_id integer not null references oncall_schedules(id) on delete cascade,
  user_id integer not null references users(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  created_by integer references users(id) on delete set null
);
create index oncall_overrides_idx on oncall_overrides(schedule_id, ends_at);

-- escalation policies
create table escalation_policies (
  id serial primary key,
  org_id integer not null references orgs(id) on delete cascade,
  name text not null,
  repeat_count integer not null default 0 check (repeat_count between 0 and 5),
  created_at timestamptz not null default now()
);
create table escalation_levels (
  id serial primary key,
  policy_id integer not null references escalation_policies(id) on delete cascade,
  position integer not null,
  delay_min integer not null default 0 check (delay_min between 0 and 1440), -- wait this long before the next level (or the next round)
  user_ids integer[] not null default '{}',
  schedule_ids integer[] not null default '{}',
  channel_ids integer[] not null default '{}'
);
create index escalation_levels_policy_idx on escalation_levels(policy_id, position);
alter table monitors add column escalation_policy_id integer references escalation_policies(id) on delete set null;

-- channels a member wants to be paged on personally (besides their email)
create table member_notify_channels (
  user_id integer not null references users(id) on delete cascade,
  channel_id integer not null references alert_channels(id) on delete cascade,
  primary key (user_id, channel_id)
);

-- incident response
alter table incidents
  add column severity text not null default 'major' check (severity in ('critical', 'major', 'minor')),
  add column ack_token text,
  add column acknowledged_at timestamptz,
  add column acknowledged_by integer references users(id) on delete set null,
  add column assignee_id integer references users(id) on delete set null,
  add column escalation_level integer,
  add column escalation_round integer not null default 0,
  add column next_escalation_at timestamptz,
  add column summary text,
  add column impact text,
  add column resolution text,
  add column lessons text;
create unique index incidents_ack_token_idx on incidents(ack_token) where ack_token is not null;
create index incidents_escalation_idx on incidents(next_escalation_at) where next_escalation_at is not null;

create table incident_events (
  id bigserial primary key,
  incident_id integer not null references incidents(id) on delete cascade,
  kind text not null,
  user_id integer references users(id) on delete set null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index incident_events_idx on incident_events(incident_id, created_at);

create table action_items (
  id serial primary key,
  incident_id integer not null references incidents(id) on delete cascade,
  title text not null,
  owner_id integer references users(id) on delete set null,
  due_on date,
  done_at timestamptz,
  created_at timestamptz not null default now()
);

-- API keys
create table api_keys (
  id serial primary key,
  org_id integer not null references orgs(id) on delete cascade,
  name text not null,
  token_hash text not null unique,
  prefix text not null,
  role text not null check (role in ('viewer', 'editor')),
  created_by integer references users(id) on delete set null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
