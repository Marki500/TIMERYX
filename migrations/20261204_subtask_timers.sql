BEGIN;

ALTER TABLE public.time_entries ADD COLUMN IF NOT EXISTS subtask_id text;

-- Older checklists use their original position until the editor saves their IDs.
CREATE OR REPLACE FUNCTION public.task_subtasks(p_description text) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE
    v_text text := replace(replace(coalesce(p_description, ''), E'\r\n', E'\n'), E'\r', E'\n');
    v_marker text := E'\n\n---SUBTASKS---\n';
    v_start integer := strpos(v_text, v_marker);
    v_lines text[];
    v_index integer := 1;
    v_line text;
    v_match text[];
    v_id text[];
    v_item jsonb;
    v_result jsonb := '[]'::jsonb;
BEGIN
    IF v_start = 0 THEN RETURN v_result; END IF;
    v_lines := string_to_array(substr(v_text, v_start + length(v_marker)), E'\n');
    WHILE v_index <= coalesce(array_length(v_lines, 1), 0) LOOP
        v_line := v_lines[v_index];
        v_match := regexp_match(v_line, '^- \[([xX ])\] ?(.*)$');
        IF v_match IS NOT NULL THEN
            IF v_item IS NOT NULL THEN v_result := v_result || jsonb_build_array(v_item); END IF;
            v_id := regexp_match(v_lines[v_index + 1], '^  <!-- subtask-id:([a-zA-Z0-9-]+) -->$');
            v_item := jsonb_build_object('id', coalesce(v_id[1], 'saved-' || jsonb_array_length(v_result)),
                'text', v_match[2], 'description', '', 'isCompleted', lower(v_match[1]) = 'x');
            IF v_id IS NOT NULL THEN v_index := v_index + 1; END IF;
        ELSIF left(v_line, 2) = '  ' AND v_item IS NOT NULL THEN
            v_item := jsonb_set(v_item, '{description}', to_jsonb(
                (v_item->>'description') || CASE WHEN v_item->>'description' = '' THEN '' ELSE E'\n' END || substr(v_line, 3)
            ));
        ELSIF v_line ~ '[^[:space:]]' THEN
            IF v_item IS NOT NULL THEN v_result := v_result || jsonb_build_array(v_item); END IF;
            v_item := jsonb_build_object('id', 'saved-' || jsonb_array_length(v_result),
                'text', v_line, 'description', '', 'isCompleted', false);
        END IF;
        v_index := v_index + 1;
    END LOOP;
    IF v_item IS NOT NULL THEN v_result := v_result || jsonb_build_array(v_item); END IF;
    RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.task_subtasks(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.task_subtasks(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.shared_task_subtasks(p_description text) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
    SELECT coalesce(jsonb_agg(item - 'id' ORDER BY position), '[]'::jsonb)
    FROM jsonb_array_elements(public.task_subtasks(p_description)) WITH ORDINALITY AS subtasks(item, position);
$$;
REVOKE ALL ON FUNCTION public.shared_task_subtasks(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.stop_timer(p_description text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    v_user uuid := auth.uid();
    v_timer uuid;
BEGIN
    SELECT active_timer_id INTO v_timer FROM public.profiles WHERE id = v_user FOR UPDATE;
    IF v_timer IS NULL THEN RETURN; END IF;

    UPDATE public.time_entries
    SET end_time = greatest(clock_timestamp(), start_time + interval '1 microsecond'),
        description = coalesce(p_description, description)
    WHERE id = v_timer AND user_id = v_user AND end_time IS NULL;

    UPDATE public.profiles SET active_timer_id = NULL WHERE id = v_user;
END;
$$;

CREATE OR REPLACE FUNCTION public.start_timer(p_task_id uuid, p_description text, p_subtask_id text) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
    v_user uuid := auth.uid();
    v_entry uuid;
    v_subtask_title text;
BEGIN
    -- Serialize starts and stops across devices for this user.
    PERFORM 1 FROM public.profiles WHERE id = v_user FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'No timer profile available'; END IF;

    IF p_subtask_id IS NOT NULL THEN
        SELECT item->>'text' INTO v_subtask_title
        FROM public.tasks t
        CROSS JOIN LATERAL jsonb_array_elements(public.task_subtasks(t.description)) AS items(item)
        WHERE t.id = p_task_id AND item->>'id' = p_subtask_id;
        IF NOT FOUND THEN RAISE EXCEPTION 'Subtask is unavailable'; END IF;
    END IF;

    PERFORM public.stop_timer();

    -- RLS checks that this user can record time on the task. If the insert
    -- fails, the transaction also rolls back the stop above.
    INSERT INTO public.time_entries (task_id, user_id, start_time, description, is_manual, subtask_id)
    VALUES (p_task_id, v_user, clock_timestamp(), coalesce(v_subtask_title, p_description), false, p_subtask_id)
    RETURNING id INTO v_entry;

    UPDATE public.profiles SET active_timer_id = v_entry WHERE id = v_user;
    RETURN v_entry;
END;
$$;

CREATE OR REPLACE FUNCTION public.start_timer(p_task_id uuid, p_description text DEFAULT NULL) RETURNS uuid
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
    SELECT public.start_timer(p_task_id, p_description, NULL);
$$;

CREATE OR REPLACE FUNCTION public.get_subtask_timer_totals(p_task_id uuid)
RETURNS TABLE (subtask_id text, duration_seconds double precision)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
    SELECT entry.subtask_id, sum(extract(epoch FROM entry.end_time - entry.start_time))::double precision
    FROM public.time_entries entry
    WHERE entry.task_id = p_task_id AND entry.end_time IS NOT NULL
    GROUP BY entry.subtask_id;
$$;

REVOKE ALL ON FUNCTION public.start_timer(uuid, text, text), public.get_subtask_timer_totals(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_timer(uuid, text, text), public.get_subtask_timer_totals(uuid) TO authenticated;

COMMIT;
