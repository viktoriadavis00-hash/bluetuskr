CREATE TABLE IF NOT EXISTS public.premium_task_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  assigned_group TEXT NOT NULL CHECK (btrim(assigned_group) <> ''),
  position INTEGER NOT NULL CHECK (position > 0),
  product JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'used', 'cancelled')),
  used BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  used_at TIMESTAMPTZ,
  CHECK ((status = 'used') = used)
);

ALTER TABLE public.premium_task_assignments
  ADD COLUMN IF NOT EXISTS id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS user_id TEXT NOT NULL,
  ADD COLUMN IF NOT EXISTS assigned_group TEXT NOT NULL CHECK (btrim(assigned_group) <> ''),
  ADD COLUMN IF NOT EXISTS position INTEGER NOT NULL CHECK (position > 0),
  ADD COLUMN IF NOT EXISTS product JSONB NOT NULL,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'used', 'cancelled')),
  ADD COLUMN IF NOT EXISTS used BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS used_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS premium_task_assignments_pending_position_idx
  ON public.premium_task_assignments (user_id, position)
  WHERE status = 'pending' AND used = false;

CREATE INDEX IF NOT EXISTS premium_task_assignments_user_group_status_idx
  ON public.premium_task_assignments (user_id, assigned_group, status, position);

ALTER TABLE public.premium_task_assignments ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.premium_task_assignments TO authenticated;
GRANT ALL ON public.premium_task_assignments TO service_role;

DROP POLICY IF EXISTS "Users and admins can read premium task assignments"
  ON public.premium_task_assignments;
CREATE POLICY "Users and admins can read premium task assignments"
  ON public.premium_task_assignments
  FOR SELECT TO authenticated
  USING (user_id = auth.uid()::text OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins can insert premium task assignments"
  ON public.premium_task_assignments;
CREATE POLICY "Admins can insert premium task assignments"
  ON public.premium_task_assignments
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins can update premium task assignments"
  ON public.premium_task_assignments;
CREATE POLICY "Admins can update premium task assignments"
  ON public.premium_task_assignments
  FOR UPDATE TO authenticated
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins can delete premium task assignments"
  ON public.premium_task_assignments;
CREATE POLICY "Admins can delete premium task assignments"
  ON public.premium_task_assignments
  FOR DELETE TO authenticated
  USING (public.is_admin(auth.uid()));

INSERT INTO public.premium_task_assignments (
  user_id, assigned_group, position, product, status, used
)
SELECT user_id, assigned_group, position, premium_product, 'pending', false
FROM (
  SELECT
    user_id,
    assigned_group,
    premium_product,
    CASE
      WHEN premium_product->>'position' ~ '^[0-9]+$'
        THEN (premium_product->>'position')::integer
      ELSE NULL
    END AS position
  FROM public.task_assignments
  WHERE premium_product IS NOT NULL
    AND COALESCE(assigned_group, '') <> ''
) AS legacy_assignments
WHERE position > 0
ON CONFLICT (user_id, position)
  WHERE status = 'pending' AND used = false
DO NOTHING;

CREATE OR REPLACE FUNCTION public.enforce_assigned_task_submission()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _assigned_group text;
  _position integer;
  _premium_assignment_id uuid;
  _consumed integer;
BEGIN
  IF COALESCE(btrim(NEW."group"), '') = '' THEN
    IF public.is_admin(auth.uid()) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'A task submission requires an assigned product group';
  END IF;

  IF auth.uid() IS NULL OR NEW.user_id <> auth.uid()::text THEN
    RAISE EXCEPTION 'Users may only submit tasks for their own account';
  END IF;

  SELECT assigned_group
  INTO _assigned_group
  FROM public.task_assignments
  WHERE user_id = auth.uid()::text
  FOR UPDATE;

  IF NOT FOUND OR COALESCE(btrim(_assigned_group), '') = ''
     OR NEW."group" IS DISTINCT FROM _assigned_group THEN
    RAISE EXCEPTION 'The submitted product group is not assigned to this user';
  END IF;

  SELECT count(*) + 1
  INTO _position
  FROM public.submissions
  WHERE user_id = auth.uid()::text
    AND "group" = _assigned_group;

  SELECT id
  INTO _premium_assignment_id
  FROM public.premium_task_assignments
  WHERE user_id = auth.uid()::text
    AND assigned_group = _assigned_group
    AND position = _position
    AND status = 'pending'
    AND used = false
  FOR UPDATE;

  IF NEW.is_premium AND _premium_assignment_id IS NULL THEN
    RAISE EXCEPTION 'No pending premium assignment exists at this submission position';
  END IF;

  IF NOT NEW.is_premium AND _premium_assignment_id IS NOT NULL THEN
    RAISE EXCEPTION 'A premium product is assigned at this submission position';
  END IF;

  IF _premium_assignment_id IS NOT NULL THEN
    UPDATE public.premium_task_assignments
    SET status = 'used', used = true, used_at = now()
    WHERE id = _premium_assignment_id
      AND status = 'pending'
      AND used = false;
    GET DIAGNOSTICS _consumed = ROW_COUNT;
    IF _consumed <> 1 THEN
      RAISE EXCEPTION 'The premium assignment is no longer available';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS submissions_enforce_assigned_task ON public.submissions;
CREATE TRIGGER submissions_enforce_assigned_task
  BEFORE INSERT ON public.submissions
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_assigned_task_submission();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
    AND NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'premium_task_assignments'
    )
  THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.premium_task_assignments;
  END IF;
END
$$;
