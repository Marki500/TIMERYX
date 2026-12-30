import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

type Entry = { id: string; start_time: string; end_time: string | null }

export function ManualTime({ taskId, subtaskId, title, onSaved }: {
    taskId: string; subtaskId: string; title: string; onSaved: () => void
}) {
    const [entries, setEntries] = useState<Entry[]>([])
    const [uid, setUid] = useState('')
    const [selected, setSelected] = useState('')
    const [value, setValue] = useState('')
    const [error, setError] = useState('')
    const [busy, setBusy] = useState(false)
    useEffect(() => {
        let cancelled = false
        async function load() {
            const db = createClient()
            const { data: { user } } = await db.auth.getUser()
            if (!user) throw Error()
            const { data, error } = await db.from('time_entries').select('id,start_time,end_time')
                .eq('task_id', taskId).eq('subtask_id', subtaskId).eq('user_id', user.id)
                .not('end_time', 'is', null).order('start_time', { ascending: false })
            if (error) throw error
            if (!cancelled) {
                setEntries(data)
                setUid(user.id)
            }
        }
        void load().catch(() => { if (!cancelled) setError('No se pudieron cargar tus registros.') })
        return () => { cancelled = true }
    }, [taskId, subtaskId])

    function choose(id: string) {
        setSelected(id)
        setError('')
        const row = entries.find(e => e.id === id)
        if (!row?.end_time) return setValue('')
        const s = Math.round((Date.parse(row.end_time) - Date.parse(row.start_time)) / 1000)
        setValue([Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(n => String(n).padStart(2, '0')).join(':'))
    }

    async function save() {
        const [h, m, s = 0] = value.split(':').map(Number)
        const ms = (h * 3600 + m * 60 + s) * 1000
        if (!/^\d{1,4}:[0-5]\d(:[0-5]\d)?$/.test(value) || !ms) return setError('Introduce una duración positiva en HH:MM o HH:MM:SS.')
        const row = entries.find(e => e.id === selected)
        setBusy(true)
        try {
            const table = createClient().from('time_entries')
            const end = Date.now()
            const query = row?.end_time
                ? table.update({ end_time: new Date(Date.parse(row.start_time) + ms).toISOString(), is_manual: true })
                    .eq('id', row.id).eq('user_id', uid).eq('end_time', row.end_time).eq('start_time', row.start_time)
                : table.insert({ task_id: taskId, subtask_id: subtaskId, user_id: uid, description: title,
                    start_time: new Date(end - ms).toISOString(), end_time: new Date(end).toISOString(), is_manual: true })
            const { error } = await query.select('id').single()
            if (error) throw error
            onSaved()
        } catch {
            setError('No se pudo confirmar el cambio. Vuelve a abrir tus registros.')
        } finally {
            setBusy(false)
        }
    }

    return <fieldset disabled={busy || !uid} className="flex w-full min-w-0 flex-wrap items-end gap-2 border-t border-border pt-3 text-sm">
        <label className="min-w-0 flex-1 basis-44">Mis registros
            <select className="block w-full rounded border bg-background p-2" value={selected} onChange={e => choose(e.target.value)}>
                <option value="">Añadir tiempo hasta ahora</option>
                {entries.map(e => <option key={e.id} value={e.id}>{new Date(e.start_time).toLocaleString('es-ES')}</option>)}
            </select>
        </label>
        <label>Duración
            <input className="block w-28 rounded border bg-background p-2" placeholder="HH:MM" value={value} onChange={e => setValue(e.target.value)} />
        </label>
        <button type="button" className="rounded bg-blue-600 px-3 py-2 text-white" onClick={save}>{selected ? 'Guardar' : 'Añadir'}</button>
        {error && <p className="w-full text-red-500" role="alert">{error}</p>}
    </fieldset>
}
