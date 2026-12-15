alter table public.profiles
  alter column avatar_color set default '#d3d3d3';

update public.profiles as profile
set avatar_color = '#d3d3d3'
from auth.users as account
where account.id = profile.id
  and lower(account.email) in ('spectrainventa@gmail.com', 'mxmrarchive@gmail.com');
