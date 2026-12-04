-- Email verification and password reset
alter table users add column email_verified_at timestamptz;
update users set email_verified_at = created_at; -- existing accounts count as verified

create table user_tokens (
  token_hash text primary key, -- sha256 of the token in the link
  user_id integer not null references users(id) on delete cascade,
  kind text not null check (kind in ('verify', 'reset')),
  email text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index user_tokens_user_idx on user_tokens(user_id, kind);

-- Billing (Stripe). `plan` is what the subscription pays for; `effective_plan` is what the org gets right now
-- (subscription, trial or free), kept up to date by refreshPlan().
alter table orgs
  add column plan text not null default 'free' check (plan in ('free', 'solo', 'team')),
  add column effective_plan text not null default 'free' check (effective_plan in ('free', 'solo', 'team')),
  add column trial_ends_at timestamptz,
  add column stripe_customer_id text unique,
  add column stripe_subscription_id text unique,
  add column subscription_status text,
  add column billing_interval text check (billing_interval in ('month', 'year')),
  add column current_period_end timestamptz,
  add column cancel_at_period_end boolean not null default false;

-- existing organizations get a trial of the biggest plan
update orgs set trial_ends_at = now() + interval '14 days', effective_plan = 'team';

-- monitors paused because the plan allows fewer; resumed automatically after an upgrade
alter table monitors add column paused_by_plan boolean not null default false;

create table stripe_events (
  id text primary key,
  type text not null,
  received_at timestamptz not null default now()
);
