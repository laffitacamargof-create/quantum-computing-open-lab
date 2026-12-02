revoke all on function public.repo_create_founder_session(text) from public, anon, authenticated;
revoke all on function public.repo_revoke_founder_session(text) from public, anon, authenticated;
grant execute on function public.repo_create_founder_session(text) to service_role;
grant execute on function public.repo_revoke_founder_session(text) to service_role;