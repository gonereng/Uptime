-- Monitors currently inside a maintenance window. Recurring windows are evaluated in local time
-- (the connection's TimeZone, set from APP_TIMEZONE), so "every day 02:00-03:00" survives DST changes.
create view active_maintenance as
select w.id as window_id, w.org_id, mm.monitor_id
from maintenance_windows w
join maintenance_monitors mm on mm.window_id = w.id
where w.starts_at <= now()
  and (
    (w.recurrence = 'none' and now() < w.ends_at)
    or (w.recurrence <> 'none'
        and mod(extract(epoch from (localtimestamp - w.starts_at::timestamp))::numeric,
                case w.recurrence when 'daily' then 86400 else 604800 end)
            < extract(epoch from (w.ends_at - w.starts_at))::numeric)
  );
