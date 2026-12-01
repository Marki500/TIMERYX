-- Requires create_project_messages.sql. Run once in the Supabase SQL editor.
BEGIN;

CREATE TABLE public.project_share_links (
    project_id uuid PRIMARY KEY REFERENCES public.projects(id) ON DELETE CASCADE,
    token text UNIQUE NOT NULL DEFAULT replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
    created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.project_share_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage project links" ON public.project_share_links
FOR ALL TO authenticated USING (EXISTS (
    SELECT 1 FROM public.projects p JOIN public.workspace_members wm ON wm.workspace_id = p.workspace_id
    WHERE p.id = project_id AND wm.user_id = auth.uid() AND wm.role = 'admin'
)) WITH CHECK (EXISTS (
    SELECT 1 FROM public.projects p JOIN public.workspace_members wm ON wm.workspace_id = p.workspace_id
    WHERE p.id = project_id AND wm.user_id = auth.uid() AND wm.role = 'admin'
));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_share_links TO authenticated;
REVOKE ALL ON public.project_share_links FROM anon;

ALTER TABLE public.project_messages ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE public.project_messages ADD COLUMN guest_name text;
ALTER TABLE public.project_messages ADD CONSTRAINT project_message_author CHECK (
    (user_id IS NOT NULL AND guest_name IS NULL) OR
    (user_id IS NULL AND guest_name IS NOT NULL AND length(btrim(guest_name)) BETWEEN 1 AND 80)
);
-- Guest messages can only be inserted through the token-checked function below.
DROP POLICY "Users can create messages in accessible projects" ON public.project_messages;
CREATE POLICY "Users can create messages in accessible projects" ON public.project_messages
FOR INSERT TO authenticated WITH CHECK (
    user_id = auth.uid() AND guest_name IS NULL AND (
        EXISTS (SELECT 1 FROM public.projects p JOIN public.workspace_members wm ON wm.workspace_id = p.workspace_id
            WHERE p.id = project_messages.project_id AND wm.user_id = auth.uid())
        OR EXISTS (SELECT 1 FROM public.project_clients pc WHERE pc.project_id = project_messages.project_id AND pc.user_id = auth.uid())
    )
);

-- Deliberately exposes only the client-facing fields; no email, tokens or internal descriptions.
CREATE FUNCTION public.get_shared_project(p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_project uuid; v_result jsonb;
BEGIN
    SELECT s.project_id INTO v_project FROM public.project_share_links s WHERE s.token = p_token FOR SHARE;
    IF v_project IS NULL THEN RAISE EXCEPTION 'Enlace desactivado o no válido'; END IF;
    SELECT jsonb_build_object('name', p.name, 'color', p.color,
        'tasks', COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'id', t.id, 'title', t.title, 'status', t.status, 'due_date', t.due_date
        ) ORDER BY t.created_at DESC) FROM public.tasks t WHERE t.project_id = v_project), '[]'::jsonb),
        'messages', COALESCE((SELECT jsonb_agg(m ORDER BY m.created_at, m.id) FROM (
            SELECT pm.id, pm.message, pm.created_at, pm.is_edited,
                COALESCE(pm.guest_name, pr.full_name, 'Equipo') AS author,
                (pm.user_id IS NULL) AS is_guest
            FROM public.project_messages pm LEFT JOIN public.profiles pr ON pr.id = pm.user_id
            WHERE pm.project_id = v_project ORDER BY pm.created_at DESC, pm.id DESC LIMIT 100
        ) m), '[]'::jsonb)
    ) INTO v_result FROM public.projects p WHERE p.id = v_project;
    RETURN v_result;
END;
$$;

CREATE FUNCTION public.send_shared_project_message(p_token text, p_name text, p_message text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_project uuid;
BEGIN
    SELECT s.project_id INTO v_project FROM public.project_share_links s WHERE s.token = p_token FOR UPDATE;
    IF v_project IS NULL THEN RAISE EXCEPTION 'Enlace desactivado o no válido'; END IF;
    IF p_name IS NULL OR length(btrim(p_name)) NOT BETWEEN 1 AND 80
        OR p_message IS NULL OR length(btrim(p_message)) NOT BETWEEN 1 AND 4000 THEN
        RAISE EXCEPTION 'Introduce un nombre y un mensaje válidos';
    END IF;
    -- Serialize sends per link and bound anonymous traffic to one message per two seconds.
    IF EXISTS (SELECT 1 FROM public.project_messages WHERE project_id = v_project AND user_id IS NULL
        AND created_at > clock_timestamp() - interval '2 seconds') THEN
        RAISE EXCEPTION 'Espera un momento antes de enviar otro mensaje';
    END IF;
    INSERT INTO public.project_messages(project_id, guest_name, message)
    VALUES (v_project, btrim(p_name), btrim(p_message));
END;
$$;
REVOKE ALL ON FUNCTION public.get_shared_project(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.send_shared_project_message(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_shared_project(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.send_shared_project_message(text, text, text) TO anon, authenticated;
COMMIT;
