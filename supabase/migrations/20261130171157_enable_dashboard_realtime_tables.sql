-- Enable Postgres Changes for advertiser and creator dashboard refreshes.
alter publication supabase_realtime
  add table public.campaigns,
             public.submissions,
             public.creator_campaigns,
             public.publisher_properties,
             public.publisher_campaigns,
             public.campaign_payments;
