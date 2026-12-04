-- ===== organizations & team members =====
create table orgs (
  id serial primary key,
  name text not null,
  language text not null default 'de' check (language in ('de', 'en')),
  created_at timestamptz not null default now(),
  legacy_user_id integer
);

create table memberships (
  org_id integer not null references orgs(id) on delete cascade,
  user_id integer not null references users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'editor', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index memberships_user_idx on memberships(user_id);

create table invitations (
  id serial primary key,
  org_id integer not null references orgs(id) on delete cascade,
  email text not null,
  role text not null check (role in ('admin', 'editor', 'viewer')),
  token_hash text not null unique,
  invited_by integer references users(id) on delete set null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (org_id, email)
);

alter table users
  add column language text not null default 'de' check (language in ('de', 'en')),
  add column current_org_id integer references orgs(id) on delete set null;

-- every existing user gets their own organization, owning their existing data
insert into orgs (name, legacy_user_id) select split_part(email, '@', 1), id from users;
insert into memberships (org_id, user_id, role) select id, legacy_user_id, 'owner' from orgs;
update users u set current_org_id = o.id from orgs o where o.legacy_user_id = u.id;

alter table monitors add column org_id integer references orgs(id) on delete cascade;
update monitors m set org_id = o.id from orgs o where o.legacy_user_id = m.user_id;
alter table monitors alter column org_id set not null;
alter table monitors drop column user_id;
create index monitors_org_idx on monitors(org_id);

alter table alert_channels add column org_id integer references orgs(id) on delete cascade;
update alert_channels c set org_id = o.id from orgs o where o.legacy_user_id = c.user_id;
alter table alert_channels alter column org_id set not null;
alter table alert_channels drop column user_id;
create index alert_channels_org_idx on alert_channels(org_id);

alter table status_pages add column org_id integer references orgs(id) on delete cascade;
update status_pages p set org_id = o.id from orgs o where o.legacy_user_id = p.user_id;
alter table status_pages alter column org_id set not null;
alter table status_pages drop column user_id;
create index status_pages_org_idx on status_pages(org_id);

alter table orgs drop column legacy_user_id;

create table audit_log (
  id bigserial primary key,
  org_id integer not null references orgs(id) on delete cascade,
  user_id integer references users(id) on delete set null,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_org_idx on audit_log(org_id, created_at desc);

-- ===== monitors: maintenance status =====
alter table monitors drop constraint monitors_status_check;
alter table monitors add constraint monitors_status_check
  check (status in ('pending', 'up', 'down', 'paused', 'maintenance'));

-- ===== more alert channel types =====
alter table alert_channels drop constraint alert_channels_type_check;
alter table alert_channels add constraint alert_channels_type_check check (type in (
  'email', 'telegram', 'slack', 'discord', 'webhook', 'teams', 'googlechat', 'mattermost',
  'ntfy', 'pushover', 'gotify', 'matrix', 'pagerduty', 'opsgenie'));

-- ===== incident notes =====
alter table incidents add column root_cause text;
create table incident_comments (
  id serial primary key,
  incident_id integer not null references incidents(id) on delete cascade,
  user_id integer references users(id) on delete set null,
  body text not null,
  created_at timestamptz not null default now()
);
create index incident_comments_incident_idx on incident_comments(incident_id);

-- ===== status page features =====
alter table status_pages
  add column custom_domain text unique,
  add column language text not null default 'de' check (language in ('de', 'en')),
  add column hide_branding boolean not null default false,
  add column noindex boolean not null default false,
  add column accent_color text,
  add column logo bytea,
  add column logo_mime text,
  add column subscribers_enabled boolean not null default true,
  add column notify_on_downtime boolean not null default false;

create table status_page_subscribers (
  id serial primary key,
  status_page_id integer not null references status_pages(id) on delete cascade,
  email text not null,
  token text not null unique,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (status_page_id, email)
);

create table status_page_views (
  status_page_id integer not null references status_pages(id) on delete cascade,
  day date not null,
  views integer not null default 0,
  primary key (status_page_id, day)
);

-- incidents written by people and shown on status pages
create table status_incidents (
  id serial primary key,
  org_id integer not null references orgs(id) on delete cascade,
  title text not null,
  impact text not null default 'minor' check (impact in ('minor', 'major', 'critical')),
  status text not null default 'investigating'
    check (status in ('investigating', 'identified', 'monitoring', 'resolved')),
  created_by integer references users(id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index status_incidents_org_idx on status_incidents(org_id, created_at desc);

create table status_incident_updates (
  id serial primary key,
  incident_id integer not null references status_incidents(id) on delete cascade,
  status text not null check (status in ('investigating', 'identified', 'monitoring', 'resolved')),
  message text not null,
  created_by integer references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index status_incident_updates_idx on status_incident_updates(incident_id, created_at);

create table status_incident_pages (
  incident_id integer not null references status_incidents(id) on delete cascade,
  status_page_id integer not null references status_pages(id) on delete cascade,
  primary key (incident_id, status_page_id)
);

-- ===== maintenance windows =====
create table maintenance_windows (
  id serial primary key,
  org_id integer not null references orgs(id) on delete cascade,
  title text not null,
  description text,
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  recurrence text not null default 'none' check (recurrence in ('none', 'daily', 'weekly')),
  show_on_status_pages boolean not null default true,
  created_by integer references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index maintenance_windows_org_idx on maintenance_windows(org_id);

create table maintenance_monitors (
  window_id integer not null references maintenance_windows(id) on delete cascade,
  monitor_id integer not null references monitors(id) on delete cascade,
  primary key (window_id, monitor_id)
);

-- ===== outgoing email queue (subscriber mails, invitations) =====
create table email_outbox (
  id bigserial primary key,
  to_email text not null,
  subject text not null,
  body text not null,
  attempts integer not null default 0,
  last_error text,
  send_after timestamptz not null default now(),
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index email_outbox_pending_idx on email_outbox(send_after) where sent_at is null;
