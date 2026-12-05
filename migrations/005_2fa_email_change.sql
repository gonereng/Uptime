-- Two-factor authentication (TOTP) and changing the account email
alter table users
  add column totp_secret text,          -- encrypted when APP_SECRET is set
  add column totp_pending_secret text,  -- during setup, until the first code is confirmed
  add column totp_enabled_at timestamptz,
  add column totp_last_step bigint;     -- last accepted time step, so a code can't be used twice

create table recovery_codes (
  id serial primary key,
  user_id integer not null references users(id) on delete cascade,
  code_hash text not null,
  used_at timestamptz
);
create index recovery_codes_user_idx on recovery_codes(user_id);

-- after the password, before the session: waiting for the second factor
create table login_challenges (
  id text primary key, -- sha256 of the cookie token
  user_id integer not null references users(id) on delete cascade,
  attempts integer not null default 0,
  expires_at timestamptz not null
);

alter table user_tokens drop constraint user_tokens_kind_check;
alter table user_tokens add constraint user_tokens_kind_check check (kind in ('verify', 'reset', 'email_change'));
