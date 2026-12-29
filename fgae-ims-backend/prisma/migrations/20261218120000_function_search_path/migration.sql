-- Pin the search_path of our trigger functions (Supabase Security Advisor warning).
-- Both functions only use OLD and NEW, so an empty search_path is safe.
ALTER FUNCTION public.fgae_block_review_changes() SET search_path = '';
ALTER FUNCTION public.fgae_check_allowance_status() SET search_path = '';