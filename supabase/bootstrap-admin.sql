-- Run only after creating the intended administrator account in /login.
-- Replace the placeholder with the exact email used for that account.
-- New accounts are civilians by default; this is the only initial promotion step.
update public.profiles p
set role = 'admin'
from auth.users u
where p.id = u.id
  and lower(u.email) = lower('REPLACE_WITH_ADMIN_EMAIL');
