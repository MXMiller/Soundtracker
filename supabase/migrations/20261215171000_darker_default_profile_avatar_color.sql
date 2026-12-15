alter table public.profiles
  alter column avatar_color set default '#c7c7c7';

update public.profiles as profile
set avatar_color = '#c7c7c7'
from auth.users as account
where account.id = profile.id
  and lower(account.email) in ('spectrainventa@gmail.com', 'mxmrarchive@gmail.com');
