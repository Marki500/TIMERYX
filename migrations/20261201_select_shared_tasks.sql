-- Run AFTER 20261201_project_share_links.sql. Existing links start with no tasks selected.
BEGIN;

ALTER TABLE public.project_share_links
    ADD COLUMN visible_task_ids uuid[] NOT NULL DEFAULT '{}'::uuid[];

CREATE OR REPLACE FUNCTION public.get_shared_project(p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_project uuid; v_result jsonb;
BEGIN
    SELECT s.project_id INTO v_project FROM public.project_share_links s WHERE s.token = p_token FOR SHARE;
    IF v_project IS NULL THEN RAISE EXCEPTION 'Enlace desactivado o no válido'; END IF;
    SELECT jsonb_build_object('name', p.name, 'color', p.color,
        'tasks', COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'id', t.id, 'title', t.title, 'status', t.status, 'due_date', t.due_date
        ) ORDER BY t.created_at DESC) FROM public.tasks t WHERE t.project_id = v_project AND t.id = ANY (
            SELECT unnest(s.visible_task_ids) FROM public.project_share_links s WHERE s.project_id = v_project
        )), '[]'::jsonb),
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


COMMIT;
