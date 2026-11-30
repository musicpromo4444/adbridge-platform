-- Enable live campaign marketplace refreshes for creators.
alter publication supabase_realtime
  add table public.campaign_formats,
             public.campaign_platforms;
