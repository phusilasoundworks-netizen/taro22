# TARO22 — Realtime card selection

## What changed

- The customer selection page keeps the approved 22-card Mandala layout.
- Customer selections are saved through `POST /api/rooms/selection-state`.
- The server replaces a room's full selection atomically through the Supabase RPC `replace_room_selections`.
- After the database commit, the server broadcasts `selection:update` on the room topic.
- The mother's page subscribes to the same room topic and updates the Mandala highlights and ordered selection list.
- The existing `selection:begin` event moves the mother view from the shuffle stage to the selection stage.

## Required Supabase migration

Before testing this flow on the preview deployment, apply:

`supabase/migrations/202612040009_room_selections_realtime.sql`

This creates `public.room_selections` and the service-role-only RPC `public.replace_room_selections(uuid, uuid, jsonb)`. The selection API no longer assumes an undocumented schema for the legacy `reading_events` table.

## Preview test

1. Open a mother account and create a TARO22 room.
2. Open the customer's room link in a separate browser or device.
3. Complete the shuffle and enter the card-selection stage.
4. Confirm the mother's screen changes to the same 22-card Mandala selection page.
5. Tap cards on the customer screen. Verify the mother sees the same cards highlighted and numbered in the exact tap order without refreshing.
6. Untap a selected card. Verify the mother view removes it and renumbers the remaining selections.
7. Clear all selections. Verify the mother view becomes empty.
8. Select 10 cards and confirm the button becomes enabled.
9. Refresh the mother's page while the customer still has selections. Verify the initial state is restored from the database.

## Scope and limitations

- All changes remain on `feature/mother-account-backend`; do not merge or deploy to Production until preview testing passes.
- The code has been syntax-checked, but live browser-to-browser Realtime behavior still needs verification on the deployed preview.
- The SQL migration must be applied to the Supabase project used by the preview before selection saves can succeed.
