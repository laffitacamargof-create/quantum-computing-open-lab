-- Keep user-facing secret writes strictly user-scoped; service role is read-only for provider execution.
revoke execute on function public.nexus_store_connector_secret(uuid, text) from service_role;
revoke execute on function public.nexus_delete_connector_secret(uuid) from service_role;
