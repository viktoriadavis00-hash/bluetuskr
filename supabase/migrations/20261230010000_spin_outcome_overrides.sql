CREATE TABLE IF NOT EXISTS public.spin_outcome_overrides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target_user_id TEXT NOT NULL DEFAULT 'global',
  forced_mode TEXT NOT NULL DEFAULT 'random',
  target_position INTEGER,
  custom_win_amount NUMERIC,
  consumed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.spin_outcome_overrides
  ADD COLUMN IF NOT EXISTS id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS target_user_id TEXT NOT NULL DEFAULT 'global',
  ADD COLUMN IF NOT EXISTS forced_mode TEXT NOT NULL DEFAULT 'random',
  ADD COLUMN IF NOT EXISTS target_position INTEGER,
  ADD COLUMN IF NOT EXISTS custom_win_amount NUMERIC,
  ADD COLUMN IF NOT EXISTS consumed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS spin_outcome_overrides_target_user_id_idx
  ON public.spin_outcome_overrides (target_user_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.spin_outcome_overrides'::regclass
      AND conname = 'spin_outcome_overrides_forced_mode_check'
  ) THEN
    ALTER TABLE public.spin_outcome_overrides
      ADD CONSTRAINT spin_outcome_overrides_forced_mode_check
      CHECK (forced_mode IN ('random', 'force_win', 'force_lose'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.spin_outcome_overrides'::regclass
      AND conname = 'spin_outcome_overrides_target_position_check'
  ) THEN
    ALTER TABLE public.spin_outcome_overrides
      ADD CONSTRAINT spin_outcome_overrides_target_position_check
      CHECK (target_position IS NULL OR target_position > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.spin_outcome_overrides'::regclass
      AND conname = 'spin_outcome_overrides_custom_win_amount_check'
  ) THEN
    ALTER TABLE public.spin_outcome_overrides
      ADD CONSTRAINT spin_outcome_overrides_custom_win_amount_check
      CHECK (custom_win_amount IS NULL OR custom_win_amount >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.spin_outcome_overrides'::regclass
      AND conname = 'spin_outcome_overrides_force_win_check'
  ) THEN
    ALTER TABLE public.spin_outcome_overrides
      ADD CONSTRAINT spin_outcome_overrides_force_win_check
      CHECK (
        forced_mode <> 'force_win'
        OR (target_position IS NOT NULL AND custom_win_amount > 0)
      );
  END IF;
END
$$;

ALTER TABLE public.spin_outcome_overrides ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.spin_outcome_overrides TO authenticated;
GRANT ALL ON public.spin_outcome_overrides TO service_role;

DROP POLICY IF EXISTS "Users and admins can read spin outcome overrides"
  ON public.spin_outcome_overrides;
CREATE POLICY "Users and admins can read spin outcome overrides"
  ON public.spin_outcome_overrides
  FOR SELECT TO authenticated
  USING (
    public.is_admin(auth.uid())
    OR target_user_id = auth.uid()::text
    OR target_user_id = 'global'
  );

DROP POLICY IF EXISTS "Admins can insert spin outcome overrides"
  ON public.spin_outcome_overrides;
CREATE POLICY "Admins can insert spin outcome overrides"
  ON public.spin_outcome_overrides
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins can update spin outcome overrides"
  ON public.spin_outcome_overrides;
CREATE POLICY "Admins can update spin outcome overrides"
  ON public.spin_outcome_overrides
  FOR UPDATE TO authenticated
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins can delete spin outcome overrides"
  ON public.spin_outcome_overrides;
CREATE POLICY "Admins can delete spin outcome overrides"
  ON public.spin_outcome_overrides
  FOR DELETE TO authenticated
  USING (public.is_admin(auth.uid()));

CREATE OR REPLACE FUNCTION public.consume_spin_outcome_override()
RETURNS TABLE (
  forced_mode TEXT,
  target_position INTEGER,
  custom_win_amount NUMERIC,
  override_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _override public.spin_outcome_overrides%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication is required to spin the wheel';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.event_assignments AS a
    WHERE a.user_id = auth.uid()::text
      AND a.event_type = 'spin'
  ) THEN
    RAISE EXCEPTION 'A Spin & Win assignment is required';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.event_configs AS c
    WHERE c.event_type = 'spin'
      AND c.enabled = true
  ) THEN
    RAISE EXCEPTION 'Spin & Win is currently unavailable';
  END IF;

  SELECT o.*
  INTO _override
  FROM public.spin_outcome_overrides AS o
  WHERE o.target_user_id IN (auth.uid()::text, 'global')
    AND o.consumed = false
    AND o.forced_mode <> 'random'
  ORDER BY (o.target_user_id = auth.uid()::text) DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'random'::TEXT, NULL::INTEGER, NULL::NUMERIC, NULL::UUID;
    RETURN;
  END IF;

  UPDATE public.spin_outcome_overrides
  SET consumed = true,
      forced_mode = 'random',
      target_position = NULL,
      custom_win_amount = NULL,
      updated_at = now()
  WHERE id = _override.id;

  RETURN QUERY
  SELECT _override.forced_mode, _override.target_position,
         _override.custom_win_amount, _override.id;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_spin_outcome_override() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.consume_spin_outcome_override() TO authenticated;

UPDATE public.event_configs
SET config = jsonb_set(
      config,
      '{segments}',
      '[
        {"label":"Lose","amount":0,"color":"#ef4444"},
        {"label":"$100.00","amount":100,"color":"#10b981"},
        {"label":"Lose","amount":0,"color":"#ef4444"},
        {"label":"Lose","amount":0,"color":"#ef4444"},
        {"label":"$500.00","amount":500,"color":"#f59e0b"}
      ]'::JSONB,
      true
    ),
    updated_at = now()
WHERE event_type = 'spin'
  AND config->'segments' = '[
    {"label":"$0.50","amount":0.5,"color":"#f59e0b"},
    {"label":"$1","amount":1,"color":"#10b981"},
    {"label":"Lose","amount":0,"color":"#ef4444"},
    {"label":"$2","amount":2,"color":"#8b5cf6"},
    {"label":"$0.25","amount":0.25,"color":"#3b82f6"},
    {"label":"Lose","amount":0,"color":"#ef4444"}
  ]'::JSONB;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
    AND NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'spin_outcome_overrides'
    )
  THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.spin_outcome_overrides;
  END IF;
END
$$;
