-- Prevent the same install/conversion receipt from being paid more than once.
-- Scope uniqueness to the Creator (legacy publisher_id), event type and receipt
-- across placements/campaigns. Trimming avoids whitespace-based duplicates.
create unique index if not exists ad_placement_events_creator_receipt_once
  on public.ad_placement_events (publisher_id, event_type, (btrim(metadata->>'receipt_id')))
  where publisher_id is not null
    and event_type in ('install', 'conversion')
    and nullif(btrim(metadata->>'receipt_id'), '') is not null;

comment on index public.ad_placement_events_creator_receipt_once is
  'Prevents the same Creator install/conversion receipt from being counted or paid more than once across placements and campaigns, ignoring surrounding whitespace.';