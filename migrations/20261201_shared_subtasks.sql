-- Run AFTER 20261201_select_shared_tasks.sql. Keeps links and task selections.
BEGIN;

-- Extract only the checklist; the task's internal description stays private.
CREATE OR REPLACE FUNCTION public.shared_task_subtasks(p_description text) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE
    v_text text := replace(replace(coalesce(p_description, ''), E'\r\n', E'\n'), E'\r', E'\n');
    v_marker text := E'\n\n---SUBTASKS---\n';
    v_index integer;
    v_line text;
    v_match text[];
    v_item jsonb := NULL;
    v_result jsonb := '[]'::jsonb;
BEGIN
    v_index := strpos(v_text, v_marker);
    IF v_index = 0 THEN RETURN v_result; END IF;
    FOREACH v_line IN ARRAY string_to_array(substr(v_text, v_index + length(v_marker)), E'\n') LOOP
        v_match := regexp_match(v_line, '^- \[([xX ])\] ?(.*)$');
        IF v_match IS NOT NULL THEN
            IF v_item IS NOT NULL THEN v_result := v_result || jsonb_build_array(v_item); END IF;
            v_item := jsonb_build_object('text', v_match[2], 'description', '', 'isCompleted', lower(v_match[1]) = 'x');
        ELSIF left(v_line, 2) = '  ' AND v_item IS NOT NULL THEN
            v_item := jsonb_set(v_item, '{description}', to_jsonb(
                (v_item->>'description') || CASE WHEN v_item->>'description' = '' THEN '' ELSE E'\n' END || substr(v_line, 3)
            ));
        ELSIF btrim(v_line) <> '' THEN
            IF v_item IS NOT NULL THEN v_result := v_result || jsonb_build_array(v_item); END IF;
            v_item := jsonb_build_object('text', v_line, 'description', '', 'isCompleted', false);
        END IF;
    END LOOP;
    IF v_item IS NOT NULL THEN v_result := v_result || jsonb_build_array(v_item); END IF;
    RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.shared_task_subtasks(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_shared_project(p_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_project uuid; v_result jsonb;
BEGIN
    SELECT s.project_id INTO v_project FROM public.project_share_links s WHERE s.token = p_token FOR SHARE;
    IF v_project IS NULL THEN RAISE EXCEPTION 'Enlace desactivado o no válido'; END IF;
    SELECT jsonb_build_object('name', p.name, 'color', p.color,
        'tasks', COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'id', t.id, 'title', t.title, 'status', t.status, 'due_date', t.due_date,
            'subtasks', public.shared_task_subtasks(t.description)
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
