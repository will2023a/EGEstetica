-- O Supabase cria esta função em projetos novos. Ela roda sozinha por gatilho
-- e ninguém precisa chamá-la pela API.
revoke execute on function public.rls_auto_enable from public, anon, authenticated;
