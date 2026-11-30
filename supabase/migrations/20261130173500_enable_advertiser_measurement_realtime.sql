-- Enable realtime refreshes for campaign measurement, fraud, conversion, and publisher event data.
alter publication supabase_realtime
  add table public.tracking_events,
             public.conversions,
             public.fraud_flags,
             public.ad_placement_events;
