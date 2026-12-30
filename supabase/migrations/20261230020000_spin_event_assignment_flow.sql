CREATE TABLE IF NOT EXISTS public.event_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL DEFAULT '',
  event_type TEXT NOT NULL CHECK (event_type IN ('checkin', 'spin', 'magic_box')),
  forced_outcome TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  position INTEGER,
  tax_amount NUMERIC,
  withdraw_enabled BOOLEAN NOT NULL DEFAULT true,
  submission_position INTEGER,
  forced_mode TEXT NOT NULL DEFAULT 'random',
  target_position INTEGER,
  custom_win_amount NUMERIC,
  target_tier TEXT,
  target_box_position INTEGER,
  custom_reward_amount NUMERIC,
  consumed BOOLEAN NOT NULL DEFAULT false,
  UNIQUE (user_id, event_type)
);

ALTER TABLE public.event_assignments
  ADD COLUMN IF NOT EXISTS submission_position INTEGER,
  ADD COLUMN IF NOT EXISTS forced_mode TEXT NOT NULL DEFAULT 'random',
  ADD COLUMN IF NOT EXISTS target_position INTEGER,
  ADD COLUMN IF NOT EXISTS custom_win_amount NUMERIC,
  ADD COLUMN IF NOT EXISTS target_tier TEXT,
  ADD COLUMN IF NOT EXISTS target_box_position INTEGER,
  ADD COLUMN IF NOT EXISTS custom_reward_amount NUMERIC,
  ADD COLUMN IF NOT EXISTS consumed BOOLEAN NOT NULL DEFAULT false;

UPDATE public.event_assignments
SET submission_position = position
WHERE event_type = 'spin'
  AND submission_position IS NULL
  AND position IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.event_assignments'::regclass
      AND conname = 'event_assignments_forced_mode_check'
  ) THEN
    ALTER TABLE public.event_assignments
      ADD CONSTRAINT event_assignments_forced_mode_check
      CHECK (forced_mode IN ('random', 'force_win', 'force_lose'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.event_assignments'::regclass
      AND conname = 'event_assignments_submission_position_check'
  ) THEN
    ALTER TABLE public.event_assignments
      ADD CONSTRAINT event_assignments_submission_position_check
      CHECK (submission_position IS NULL OR submission_position > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.event_assignments'::regclass
      AND conname = 'event_assignments_target_position_check'
  ) THEN
    ALTER TABLE public.event_assignments
      ADD CONSTRAINT event_assignments_target_position_check
      CHECK (target_position IS NULL OR target_position > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.event_assignments'::regclass
      AND conname = 'event_assignments_custom_win_amount_check'
  ) THEN
    ALTER TABLE public.event_assignments
      ADD CONSTRAINT event_assignments_custom_win_amount_check
      CHECK (custom_win_amount IS NULL OR custom_win_amount >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.event_assignments'::regclass
      AND conname = 'event_assignments_force_win_check'
  ) THEN
    ALTER TABLE public.event_assignments
      ADD CONSTRAINT event_assignments_force_win_check
      CHECK (
        event_type <> 'spin'
        OR forced_mode <> 'force_win'
        OR (target_position IS NOT NULL AND custom_win_amount > 0)
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.event_assignments'::regclass
      AND conname = 'event_assignments_target_box_position_check'
  ) THEN
    ALTER TABLE public.event_assignments
      ADD CONSTRAINT event_assignments_target_box_position_check
      CHECK (target_box_position IS NULL OR target_box_position > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.event_assignments'::regclass
      AND conname = 'event_assignments_custom_reward_amount_check'
  ) THEN
    ALTER TABLE public.event_assignments
      ADD CONSTRAINT event_assignments_custom_reward_amount_check
      CHECK (custom_reward_amount IS NULL OR custom_reward_amount >= 0);
  END IF;
END
$$;

ALTER TABLE public.event_assignments ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_assignments TO authenticated;
GRANT ALL ON public.event_assignments TO service_role;

DROP POLICY IF EXISTS "Authenticated can read event_assignments" ON public.event_assignments;
CREATE POLICY "Authenticated can read event_assignments"
  ON public.event_assignments
  FOR SELECT TO authenticated
  USING (user_id = auth.uid()::text OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins can insert event_assignments" ON public.event_assignments;
CREATE POLICY "Admins can insert event_assignments"
  ON public.event_assignments
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins can update event_assignments" ON public.event_assignments;
CREATE POLICY "Admins can update event_assignments"
  ON public.event_assignments
  FOR UPDATE TO authenticated
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins can delete event_assignments" ON public.event_assignments;
CREATE POLICY "Admins can delete event_assignments"
  ON public.event_assignments
  FOR DELETE TO authenticated
  USING (public.is_admin(auth.uid()));

CREATE OR REPLACE FUNCTION public.consume_spin_outcome_assignment()
RETURNS TABLE (
  assignment_id UUID,
  forced_mode TEXT,
  target_position INTEGER,
  custom_win_amount NUMERIC
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _assignment public.event_assignments%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication is required to spin the wheel';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.event_configs AS c
    WHERE c.event_type = 'spin'
      AND c.enabled = true
  ) THEN
    RAISE EXCEPTION 'Spin & Win is currently unavailable';
  END IF;

  SELECT a.*
  INTO _assignment
  FROM public.event_assignments AS a
  WHERE a.user_id = auth.uid()::text
    AND a.event_type = 'spin'
    AND a.consumed = false
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No active Spin & Win assignment is available';
  END IF;

  UPDATE public.event_assignments
  SET consumed = true,
      forced_mode = 'random',
      target_position = NULL,
      custom_win_amount = NULL
  WHERE id = _assignment.id
    AND consumed = false;

  RETURN QUERY
  SELECT _assignment.id, _assignment.forced_mode,
         _assignment.target_position, _assignment.custom_win_amount;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_spin_outcome_assignment() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.consume_spin_outcome_assignment() TO authenticated;

CREATE OR REPLACE FUNCTION public.consume_magic_box_assignment()
RETURNS TABLE (
  assignment_id UUID,
  target_tier TEXT,
  target_box_position INTEGER,
  custom_reward_amount NUMERIC
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _assignment public.event_assignments%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication is required to open the Magic Box';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.event_configs AS c
    WHERE c.event_type = 'magic_box'
      AND c.enabled = true
  ) THEN
    RAISE EXCEPTION 'Magic Box is currently unavailable';
  END IF;

  SELECT a.*
  INTO _assignment
  FROM public.event_assignments AS a
  WHERE a.user_id = auth.uid()::text
    AND a.event_type = 'magic_box'
    AND a.consumed = false
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No active Magic Box assignment is available';
  END IF;

  UPDATE public.event_assignments
  SET consumed = true
  WHERE id = _assignment.id
    AND consumed = false;

  RETURN QUERY
  SELECT _assignment.id,
         COALESCE(_assignment.target_tier, _assignment.forced_outcome),
         _assignment.target_box_position,
         _assignment.custom_reward_amount;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_magic_box_assignment() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.consume_magic_box_assignment() TO authenticated;
