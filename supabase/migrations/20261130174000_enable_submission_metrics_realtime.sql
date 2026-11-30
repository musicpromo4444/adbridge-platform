-- Realtime metric checks and manual verification updates.
alter publication supabase_realtime
  add table public.submission_metrics,
             public.metric_verifications;
