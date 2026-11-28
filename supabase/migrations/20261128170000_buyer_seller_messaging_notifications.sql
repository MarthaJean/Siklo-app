-- Buyer/Seller private messaging and persistent in-app notifications.
-- Forward-only. Existing conversations/messages, orders, payments, and inventory
-- are preserved; historical events are intentionally not backfilled.
BEGIN;

DO $preflight$
BEGIN
  IF to_regclass('public.messages') IS NULL THEN
    RAISE EXCEPTION 'Existing legacy messages table is required';
  END IF;
  IF to_regclass('public.listings') IS NULL
     OR to_regclass('public.fulfillment_orders') IS NULL
     OR to_regclass('public.fulfillment_order_items') IS NULL
     OR to_regclass('public.fulfillment_order_events') IS NULL THEN
    RAISE EXCEPTION 'Current marketplace and fulfillment tables are required';
  END IF;
END;
$preflight$;

-- Create the participant-scoped thread model when absent (production stored
-- legacy threads in "transactions"), then extend it. Prefixing the legacy
-- message relationship avoids relying on the older transaction mismatch.
CREATE TABLE IF NOT EXISTS public.conversations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY
);

ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS participant_buyer_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS participant_seller_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS listing_context_id bigint REFERENCES public.listings(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS order_context_id uuid REFERENCES public.fulfillment_orders(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS context_key text,
  ADD COLUMN IF NOT EXISTS last_message_at timestamptz,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS siklo_conversation_id bigint,
  ADD COLUMN IF NOT EXISTS sender_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS body text,
  ADD COLUMN IF NOT EXISTS message text,
  ADD COLUMN IF NOT EXISTS client_message_id uuid,
  ADD COLUMN IF NOT EXISTS read_at timestamptz,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

-- Old schemas used transaction_id/conversation_id/message(s) variants. These
-- legacy columns remain readable, but cannot block normalized RPC-only inserts.
-- Direct authenticated writes are revoked below.
DO $legacy_compatibility$
DECLARE v_column text;
BEGIN
  FOREACH v_column IN ARRAY ARRAY['transaction_id','conversation_id','messages'] LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'messages'
        AND column_name = v_column AND is_nullable = 'NO'
    ) THEN
      EXECUTE format('ALTER TABLE public.messages ALTER COLUMN %I DROP NOT NULL', v_column);
    END IF;
  END LOOP;
END;
$legacy_compatibility$;

ALTER TABLE public.messages
  DROP CONSTRAINT IF EXISTS messages_siklo_body_check;
ALTER TABLE public.messages
  ADD CONSTRAINT messages_siklo_body_check CHECK (
    body IS NULL OR (length(btrim(body)) BETWEEN 1 AND 2000)
  );

CREATE UNIQUE INDEX IF NOT EXISTS conversations_siklo_context_unique
  ON public.conversations (participant_buyer_id, participant_seller_id, context_key)
  WHERE context_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS conversations_siklo_buyer_activity
  ON public.conversations (participant_buyer_id, last_message_at DESC, updated_at DESC)
  WHERE context_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS conversations_siklo_seller_activity
  ON public.conversations (participant_seller_id, last_message_at DESC, updated_at DESC)
  WHERE context_key IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS messages_siklo_client_unique
  ON public.messages (siklo_conversation_id, sender_id, client_message_id)
  WHERE siklo_conversation_id IS NOT NULL AND client_message_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS messages_siklo_thread_activity
  ON public.messages (siklo_conversation_id, created_at, id)
  WHERE siklo_conversation_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS messages_siklo_unread
  ON public.messages (siklo_conversation_id, sender_id, read_at)
  WHERE siklo_conversation_id IS NOT NULL AND read_at IS NULL;

CREATE TABLE public.in_app_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  notification_type text NOT NULL,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 120),
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 500),
  conversation_id bigint,
  fulfillment_order_id uuid REFERENCES public.fulfillment_orders(id) ON DELETE SET NULL,
  dedupe_key text NOT NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, dedupe_key)
);

CREATE INDEX in_app_notifications_user_activity
  ON public.in_app_notifications (user_id, created_at DESC);
CREATE INDEX in_app_notifications_user_unread
  ON public.in_app_notifications (user_id, read_at, created_at DESC);

ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.in_app_notifications ENABLE ROW LEVEL SECURITY;

-- At most one context is allowed at creation. ON DELETE SET NULL clears
-- contexts and participants after a listing/order/account deletion, so those
-- columns may become null afterwards; rows are retained but become unreachable
-- by row-level security. A still-populated pair may never be the same person.
ALTER TABLE public.conversations
  DROP CONSTRAINT IF EXISTS conversations_siklo_context_check;
ALTER TABLE public.conversations
  ADD CONSTRAINT conversations_siklo_context_check CHECK (
    context_key IS NULL OR (
      (participant_buyer_id IS NULL
       OR participant_seller_id IS NULL
       OR participant_buyer_id IS DISTINCT FROM participant_seller_id)
      AND ((listing_context_id IS NOT NULL)::integer + (order_context_id IS NOT NULL)::integer) <= 1
    )
  );

-- Replace legacy permissive/admin policies. Private conversations are visible
-- only to their Buyer and Seller; Admin receives no implicit chat access.
DO $replace_chat_policies$
DECLARE v_policy record;
BEGIN
  FOR v_policy IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public' AND tablename IN ('conversations','messages')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I',
      v_policy.policyname, v_policy.schemaname, v_policy.tablename);
  END LOOP;
END;
$replace_chat_policies$;

CREATE POLICY conversations_participants_read
  ON public.conversations FOR SELECT TO authenticated
  USING (
    ((auth.jwt() -> 'app_metadata' ->> 'role') = '3' AND participant_buyer_id = auth.uid())
    OR ((auth.jwt() -> 'app_metadata' ->> 'role') = '2' AND participant_seller_id = auth.uid())
  );

-- Legacy rows still reference transactions via messages.conversation_id and
-- carry no verifiable sender, so they are never rewritten or attributed. They
-- remain readable only to the Buyer/Seller of the linked legacy transaction.
-- Admin is deliberately excluded from both branches.
DO $messages_read_policy$
BEGIN
  IF to_regclass('public.transactions') IS NULL THEN
    CREATE POLICY messages_participants_read
      ON public.messages FOR SELECT TO authenticated
      USING (EXISTS (
        SELECT 1 FROM public.conversations c
        WHERE c.id = messages.siklo_conversation_id
          AND (
            ((auth.jwt() -> 'app_metadata' ->> 'role') = '3' AND c.participant_buyer_id = auth.uid())
            OR ((auth.jwt() -> 'app_metadata' ->> 'role') = '2' AND c.participant_seller_id = auth.uid())
          )
      ));
  ELSE
    CREATE POLICY messages_participants_read
      ON public.messages FOR SELECT TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.conversations c
          WHERE c.id = messages.siklo_conversation_id
            AND (
              ((auth.jwt() -> 'app_metadata' ->> 'role') = '3' AND c.participant_buyer_id = auth.uid())
              OR ((auth.jwt() -> 'app_metadata' ->> 'role') = '2' AND c.participant_seller_id = auth.uid())
            )
        )
        OR (
          messages.siklo_conversation_id IS NULL
          AND EXISTS (
            SELECT 1 FROM public.transactions t
            -- Production types: transactions.id bigint, buyer_id/seller_id uuid,
            -- messages.conversation_id bigint.
            WHERE t.id = messages.conversation_id
              AND (
                ((auth.jwt() -> 'app_metadata' ->> 'role') = '3' AND t.buyer_id = auth.uid())
                OR ((auth.jwt() -> 'app_metadata' ->> 'role') = '2' AND t.seller_id = auth.uid())
              )
          )
        )
      );
  END IF;
END;
$messages_read_policy$;

CREATE POLICY notifications_owner_read
  ON public.in_app_notifications FOR SELECT TO authenticated
  USING (user_id = auth.uid());

REVOKE ALL ON TABLE public.conversations, public.messages, public.in_app_notifications
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.conversations, public.messages, public.in_app_notifications
  TO authenticated;

CREATE OR REPLACE FUNCTION public.siklo_messaging_display_name(p_user uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
  SELECT coalesce(
    nullif(btrim(u.raw_user_meta_data->>'business_name'), ''),
    nullif(btrim(u.raw_user_meta_data->>'username'), ''),
    nullif(btrim(u.raw_user_meta_data->>'full_name'), ''),
    CASE u.raw_app_meta_data->>'role' WHEN '2' THEN 'Seller' WHEN '3' THEN 'Buyer' ELSE 'Siklo user' END
  )
  FROM auth.users u
  WHERE u.id = p_user;
$fn$;
REVOKE ALL ON FUNCTION public.siklo_messaging_display_name(uuid)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_or_create_conversation(
  p_listing_id bigint DEFAULT NULL,
  p_order_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_uid uuid := auth.uid();
  v_role text := auth.jwt() -> 'app_metadata' ->> 'role';
  v_buyer uuid;
  v_seller uuid;
  v_listing bigint;
  v_context text;
  v_id bigint;
BEGIN
  -- Fail closed: a missing or unexpected role (including Admin) is rejected.
  IF v_uid IS NULL OR v_role IS NULL OR v_role NOT IN ('2','3') THEN
    RAISE EXCEPTION 'Buyer or Seller authentication is required';
  END IF;
  IF (p_listing_id IS NULL) = (p_order_id IS NULL) THEN
    RAISE EXCEPTION 'Choose exactly one product or order context';
  END IF;

  IF p_listing_id IS NOT NULL THEN
    IF v_role IS DISTINCT FROM '3' THEN
      RAISE EXCEPTION 'Only a Buyer can start a product inquiry';
    END IF;
    SELECT l.id, l.seller_id
      INTO v_listing, v_seller
    FROM public.listings l
    JOIN auth.users seller ON seller.id = l.seller_id
    WHERE l.id = p_listing_id
      AND lower(coalesce(l.status, 'active')) = 'active'
      AND seller.raw_app_meta_data->>'role' = '2';
    IF NOT FOUND OR v_seller IS NULL OR v_seller = v_uid THEN
      RAISE EXCEPTION 'This product is not available for Seller contact';
    END IF;
    v_buyer := v_uid;
    v_context := 'listing:' || p_listing_id::text;
  ELSE
    -- Order threads are scoped by the order only; deliberately do not copy a
    -- listing id into listing_context_id (the context check allows one only).
    SELECT o.buyer_id, o.seller_id
      INTO v_buyer, v_seller
    FROM public.fulfillment_orders o
    WHERE o.id = p_order_id
      AND (o.buyer_id = v_uid OR o.seller_id = v_uid);
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Order not found for this account';
    END IF;
    IF (v_role = '3' AND v_buyer IS DISTINCT FROM v_uid)
       OR (v_role = '2' AND v_seller IS DISTINCT FROM v_uid) THEN
      RAISE EXCEPTION 'Order conversation access denied';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM auth.users ub
      WHERE ub.id = v_buyer AND ub.raw_app_meta_data->>'role' = '3'
    ) OR NOT EXISTS (
      SELECT 1 FROM auth.users us
      WHERE us.id = v_seller AND us.raw_app_meta_data->>'role' = '2'
    ) THEN
      RAISE EXCEPTION 'Order participants must be a Buyer and a Seller';
    END IF;
    v_listing := NULL;
    v_context := 'order:' || p_order_id::text;
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_buyer::text || ':' || v_seller::text || ':' || v_context, 0)
  );

  SELECT c.id::bigint INTO v_id
  FROM public.conversations c
  WHERE c.participant_buyer_id = v_buyer
    AND c.participant_seller_id = v_seller
    AND c.context_key = v_context
  LIMIT 1;

  IF v_id IS NULL THEN
    INSERT INTO public.conversations (
      participant_buyer_id, participant_seller_id, listing_context_id,
      order_context_id, context_key, created_at, updated_at
    ) VALUES (
      v_buyer, v_seller, v_listing, p_order_id, v_context, now(), now()
    ) RETURNING id::bigint INTO v_id;
  END IF;

  RETURN jsonb_build_object('conversation_id', v_id);
END;
$fn$;

CREATE OR REPLACE FUNCTION public.get_messaging_conversations()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_uid uuid := auth.uid();
  v_role text := auth.jwt() -> 'app_metadata' ->> 'role';
  v_result jsonb;
BEGIN
  IF v_uid IS NULL OR v_role IS NULL OR v_role NOT IN ('2','3') THEN
    RAISE EXCEPTION 'Buyer or Seller authentication is required';
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', q.id,
    'buyer_id', q.participant_buyer_id,
    'seller_id', q.participant_seller_id,
    'other_participant_name', public.siklo_messaging_display_name(
      CASE WHEN q.participant_buyer_id = v_uid THEN q.participant_seller_id ELSE q.participant_buyer_id END
    ),
    'context_type', CASE WHEN q.order_context_id IS NOT NULL THEN 'order' ELSE 'listing' END,
    'listing_id', q.listing_context_id,
    'order_id', q.order_context_id,
    'context_title', CASE
      WHEN q.order_context_id IS NOT NULL THEN 'Order #' || upper(left(replace(q.order_context_id::text, '-', ''), 8))
      ELSE coalesce(q.listing_title, 'Product inquiry')
    END,
    'listing_title', q.listing_title,
    'latest_message', coalesce(q.latest_message, ''),
    'latest_message_at', q.latest_message_at,
    'unread_count', q.unread_count,
    'created_at', q.created_at
  ) ORDER BY coalesce(q.latest_message_at, q.updated_at, q.created_at) DESC, q.id DESC), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT c.*,
      l.title AS listing_title,
      (SELECT m.body FROM public.messages m
       WHERE m.siklo_conversation_id = c.id
       ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS latest_message,
      (SELECT m.created_at FROM public.messages m
       WHERE m.siklo_conversation_id = c.id
       ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS latest_message_at,
      (SELECT count(*)::integer FROM public.messages m
       WHERE m.siklo_conversation_id = c.id
         AND m.sender_id IS DISTINCT FROM v_uid AND m.read_at IS NULL) AS unread_count
    FROM public.conversations c
    LEFT JOIN public.listings l ON l.id = c.listing_context_id
    WHERE c.context_key IS NOT NULL
      AND ((v_role = '3' AND c.participant_buyer_id = v_uid)
        OR (v_role = '2' AND c.participant_seller_id = v_uid))
  ) q;
  RETURN v_result;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.get_conversation_messages(p_conversation_id bigint)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_uid uuid := auth.uid();
  v_role text := auth.jwt() -> 'app_metadata' ->> 'role';
  v_result jsonb;
BEGIN
  IF v_uid IS NULL OR v_role IS NULL OR v_role NOT IN ('2','3') THEN
    RAISE EXCEPTION 'Buyer or Seller authentication is required';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.conversations c
    WHERE c.id = p_conversation_id
      AND ((v_role = '3' AND c.participant_buyer_id = v_uid)
        OR (v_role = '2' AND c.participant_seller_id = v_uid))
  ) THEN
    RAISE EXCEPTION 'Conversation not found for this account';
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id::text,
    'conversation_id', m.siklo_conversation_id,
    'sender_id', m.sender_id,
    'sender_name', public.siklo_messaging_display_name(m.sender_id),
    'body', m.body,
    'created_at', m.created_at,
    'read_at', m.read_at
  ) ORDER BY m.created_at, m.id), '[]'::jsonb)
  INTO v_result
  FROM public.messages m
  WHERE m.siklo_conversation_id = p_conversation_id AND m.body IS NOT NULL;
  RETURN v_result;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.send_conversation_message(
  p_conversation_id bigint,
  p_body text,
  p_client_message_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_uid uuid := auth.uid();
  v_role text := auth.jwt() -> 'app_metadata' ->> 'role';
  v_text text := btrim(coalesce(p_body, ''));
  v_message public.messages%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR v_role IS NULL OR v_role NOT IN ('2','3') THEN
    RAISE EXCEPTION 'Buyer or Seller authentication is required';
  END IF;
  IF p_client_message_id IS NULL THEN RAISE EXCEPTION 'A message request id is required'; END IF;
  IF length(v_text) NOT BETWEEN 1 AND 2000 THEN
    RAISE EXCEPTION 'Message must contain between 1 and 2000 characters';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.conversations c
    WHERE c.id = p_conversation_id
      AND ((v_role = '3' AND c.participant_buyer_id = v_uid)
        OR (v_role = '2' AND c.participant_seller_id = v_uid))
  ) THEN
    RAISE EXCEPTION 'Conversation not found for this account';
  END IF;

  SELECT * INTO v_message FROM public.messages
  WHERE siklo_conversation_id = p_conversation_id
    AND sender_id = v_uid AND client_message_id = p_client_message_id;

  IF NOT FOUND THEN
    INSERT INTO public.messages (
      siklo_conversation_id, sender_id, body, message, client_message_id, created_at
    ) VALUES (
      p_conversation_id, v_uid, v_text, v_text, p_client_message_id, now()
    )
    ON CONFLICT DO NOTHING
    RETURNING * INTO v_message;

    IF NOT FOUND THEN
      SELECT * INTO v_message FROM public.messages
      WHERE siklo_conversation_id = p_conversation_id
        AND sender_id = v_uid AND client_message_id = p_client_message_id;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'id', v_message.id::text,
    'conversation_id', v_message.siklo_conversation_id,
    'sender_id', v_message.sender_id,
    'sender_name', public.siklo_messaging_display_name(v_message.sender_id),
    'body', v_message.body,
    'created_at', v_message.created_at,
    'read_at', v_message.read_at
  );
END;
$fn$;

CREATE OR REPLACE FUNCTION public.mark_conversation_read(p_conversation_id bigint)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_uid uuid := auth.uid();
  v_role text := auth.jwt() -> 'app_metadata' ->> 'role';
  v_count integer;
BEGIN
  IF v_uid IS NULL OR v_role IS NULL OR v_role NOT IN ('2','3') THEN
    RAISE EXCEPTION 'Buyer or Seller authentication is required';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.conversations c
    WHERE c.id = p_conversation_id
      AND ((v_role = '3' AND c.participant_buyer_id = v_uid)
        OR (v_role = '2' AND c.participant_seller_id = v_uid))
  ) THEN
    RAISE EXCEPTION 'Conversation not found for this account';
  END IF;
  UPDATE public.messages SET read_at = coalesce(read_at, now())
  WHERE siklo_conversation_id = p_conversation_id
    AND sender_id IS DISTINCT FROM v_uid AND read_at IS NULL;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  UPDATE public.in_app_notifications SET read_at = coalesce(read_at, now())
  WHERE user_id = v_uid AND conversation_id = p_conversation_id AND read_at IS NULL;
  RETURN v_count;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.get_my_notifications(p_limit integer DEFAULT 50)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_result jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication is required'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', n.id,
    'type', n.notification_type,
    'title', n.title,
    'body', n.body,
    'conversation_id', n.conversation_id,
    'order_id', n.fulfillment_order_id,
    'read_at', n.read_at,
    'created_at', n.created_at
  ) ORDER BY n.created_at DESC), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT * FROM public.in_app_notifications
    WHERE user_id = v_uid
    ORDER BY created_at DESC
    LIMIT greatest(1, least(coalesce(p_limit, 50), 100))
  ) n;
  RETURN v_result;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.mark_notification_read(p_notification_id uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_count integer;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication is required'; END IF;
  UPDATE public.in_app_notifications SET read_at = coalesce(read_at, now())
  WHERE id = p_notification_id AND user_id = v_uid;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count > 0;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.mark_all_notifications_read()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_count integer;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication is required'; END IF;
  UPDATE public.in_app_notifications SET read_at = now()
  WHERE user_id = v_uid AND read_at IS NULL;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.siklo_insert_notification(
  p_user uuid, p_type text, p_title text, p_body text,
  p_conversation bigint, p_order uuid, p_dedupe text
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
  -- Never let a notification failure abort the trusted checkout/fulfillment
  -- event that produced it (e.g. a deleted recipient account).
  IF p_user IS NULL OR p_dedupe IS NULL
     OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user) THEN
    RETURN;
  END IF;
  INSERT INTO public.in_app_notifications (
    user_id, notification_type, title, body, conversation_id,
    fulfillment_order_id, dedupe_key
  ) VALUES (
    p_user, p_type, left(btrim(p_title), 120), left(btrim(p_body), 500),
    p_conversation, p_order, p_dedupe
  ) ON CONFLICT (user_id, dedupe_key) DO NOTHING;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.siklo_after_message_insert()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_conversation public.conversations%ROWTYPE; v_recipient uuid;
BEGIN
  IF NEW.siklo_conversation_id IS NULL OR NEW.sender_id IS NULL OR NEW.body IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT * INTO v_conversation FROM public.conversations
  WHERE id = NEW.siklo_conversation_id;
  IF NOT FOUND
     OR v_conversation.participant_buyer_id IS NULL
     OR v_conversation.participant_seller_id IS NULL
     OR (
       NEW.sender_id IS DISTINCT FROM v_conversation.participant_buyer_id
       AND NEW.sender_id IS DISTINCT FROM v_conversation.participant_seller_id
     ) THEN
    RAISE EXCEPTION 'Message sender is not a conversation participant';
  END IF;
  v_recipient := CASE WHEN NEW.sender_id = v_conversation.participant_buyer_id
    THEN v_conversation.participant_seller_id ELSE v_conversation.participant_buyer_id END;
  UPDATE public.conversations SET last_message_at = NEW.created_at, updated_at = now()
  WHERE id = NEW.siklo_conversation_id;
  PERFORM public.siklo_insert_notification(
    v_recipient,
    'new_message',
    'New message from ' || public.siklo_messaging_display_name(NEW.sender_id),
    left(NEW.body, 160),
    NEW.siklo_conversation_id,
    v_conversation.order_context_id,
    'message:' || NEW.id::text
  );
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS siklo_after_message_insert ON public.messages;
CREATE TRIGGER siklo_after_message_insert
AFTER INSERT ON public.messages
FOR EACH ROW EXECUTE FUNCTION public.siklo_after_message_insert();

CREATE OR REPLACE FUNCTION public.siklo_after_order_event_insert()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_order public.fulfillment_orders%ROWTYPE; v_reference text;
BEGIN
  SELECT * INTO v_order FROM public.fulfillment_orders WHERE id = NEW.fulfillment_order_id;
  IF NOT FOUND THEN RETURN NEW; END IF;
  v_reference := '#' || upper(left(replace(v_order.id::text, '-', ''), 8));

  IF NEW.event = 'placed' THEN
    PERFORM public.siklo_insert_notification(v_order.seller_id, 'new_order',
      'New order received', 'Order ' || v_reference || ' is awaiting your review.',
      NULL, v_order.id, 'order-event:' || NEW.id::text || ':new-order');
  ELSIF NEW.event = 'cancelled' THEN
    PERFORM public.siklo_insert_notification(v_order.seller_id, 'buyer_cancelled',
      'Buyer cancelled an order', 'Order ' || v_reference || ' was cancelled by the Buyer.',
      NULL, v_order.id, 'order-event:' || NEW.id::text || ':buyer-cancelled');
  ELSIF NEW.event = 'accepted' THEN
    PERFORM public.siklo_insert_notification(v_order.buyer_id, 'order_accepted',
      'Order accepted', 'The Seller accepted order ' || v_reference || '.',
      NULL, v_order.id, 'order-event:' || NEW.id::text || ':accepted');
  ELSIF NEW.event = 'declined' THEN
    PERFORM public.siklo_insert_notification(v_order.buyer_id, 'order_declined',
      'Order declined', 'The Seller declined order ' || v_reference || '.',
      NULL, v_order.id, 'order-event:' || NEW.id::text || ':declined');
  ELSIF NEW.event = 'preparing' THEN
    PERFORM public.siklo_insert_notification(v_order.buyer_id, 'order_preparing',
      'Order is being prepared', 'The Seller is preparing order ' || v_reference || '.',
      NULL, v_order.id, 'order-event:' || NEW.id::text || ':preparing');
  ELSIF NEW.event = 'out_for_delivery' THEN
    PERFORM public.siklo_insert_notification(v_order.buyer_id, 'out_for_delivery',
      'Order is out for delivery', 'Order ' || v_reference || ' is on the way.',
      NULL, v_order.id, 'order-event:' || NEW.id::text || ':out-for-delivery');
  ELSIF NEW.event = 'ready_for_pickup' THEN
    PERFORM public.siklo_insert_notification(v_order.buyer_id, 'ready_for_pickup',
      'Order is ready for pickup', 'Order ' || v_reference || ' is ready for pickup.',
      NULL, v_order.id, 'order-event:' || NEW.id::text || ':ready-for-pickup');
  ELSIF NEW.event IN ('delivered','handed_over') THEN
    PERFORM public.siklo_insert_notification(v_order.buyer_id, 'awaiting_receipt_confirmation',
      CASE WHEN NEW.event = 'delivered' THEN 'Order delivered' ELSE 'Order handed over' END,
      'Confirm receipt for order ' || v_reference || ' when everything is complete.',
      NULL, v_order.id, 'order-event:' || NEW.id::text || ':awaiting-confirmation');
  ELSIF NEW.event = 'completed' THEN
    PERFORM public.siklo_insert_notification(v_order.seller_id, 'buyer_receipt_confirmed',
      'Buyer confirmed receipt', 'Order ' || v_reference || ' is now completed.',
      NULL, v_order.id, 'order-event:' || NEW.id::text || ':seller-completed');
    PERFORM public.siklo_insert_notification(v_order.buyer_id, 'transaction_completed',
      'Transaction completed', 'Order ' || v_reference || ' is complete.',
      NULL, v_order.id, 'order-event:' || NEW.id::text || ':buyer-completed');
  END IF;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS siklo_after_order_event_insert ON public.fulfillment_order_events;
CREATE TRIGGER siklo_after_order_event_insert
AFTER INSERT ON public.fulfillment_order_events
FOR EACH ROW EXECUTE FUNCTION public.siklo_after_order_event_insert();

REVOKE ALL ON FUNCTION
  public.siklo_insert_notification(uuid,text,text,text,bigint,uuid,text),
  public.siklo_after_message_insert(),
  public.siklo_after_order_event_insert()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION
  public.get_or_create_conversation(bigint,uuid),
  public.get_messaging_conversations(),
  public.get_conversation_messages(bigint),
  public.send_conversation_message(bigint,text,uuid),
  public.mark_conversation_read(bigint),
  public.get_my_notifications(integer),
  public.mark_notification_read(uuid),
  public.mark_all_notifications_read()
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.get_or_create_conversation(bigint,uuid),
  public.get_messaging_conversations(),
  public.get_conversation_messages(bigint),
  public.send_conversation_message(bigint,text,uuid),
  public.mark_conversation_read(bigint),
  public.get_my_notifications(integer),
  public.mark_notification_read(uuid),
  public.mark_all_notifications_read()
TO authenticated;

-- Realtime UPDATE/DELETE events under RLS need full replica identity so the
-- row sent to subscribers can be evaluated against the owner/participant policy.
ALTER TABLE public.conversations REPLICA IDENTITY FULL;
ALTER TABLE public.messages REPLICA IDENTITY FULL;
ALTER TABLE public.in_app_notifications REPLICA IDENTITY FULL;

-- Realtime still obeys SELECT RLS. Add each table once without requiring a
-- publication recreation.
DO $realtime$
DECLARE v_table text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_table IN ARRAY ARRAY['conversations','messages','in_app_notifications'] LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM pg_publication p
        JOIN pg_publication_rel pr ON pr.prpubid = p.oid
        JOIN pg_class c ON c.oid = pr.prrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE p.pubname = 'supabase_realtime' AND n.nspname = 'public' AND c.relname = v_table
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
      END IF;
    END LOOP;
  END IF;
END;
$realtime$;

COMMIT;
