'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { Database } from '@/types/supabase'

type Shift = Database['public']['Functions']['personal_shifts']['Returns']['rows'][number]
const date = (value: string) => new Date(value).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'medium' })
function duration(ms: number) {
    const s = Math.max(0, Math.floor(ms / 1000))
    return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(n => String(n).padStart(2, '0')).join(':')
}
function totals(row: Shift, now: number) {
    const rest = row.breaks.reduce((sum, b) => sum + (b.until ? Date.parse(b.until) : now) - Date.parse(b.since), 0)
    return { rest: duration(rest), work: duration((row.finished ? Date.parse(row.finished) : now) - Date.parse(row.started) - rest) }
}

export default function ControlHorario() {
    const [rows, setRows] = useState<Shift[]>([])
    const [offset, setOffset] = useState(0)
    const [now, setNow] = useState(0)
    const [busy, setBusy] = useState(true)
    const [error, setError] = useState(false)
    const lock = useRef(false)
    const drift = useRef(0)
    const load = useCallback(async (action = 'history', id: string | null = null, page = 0) => {
        if (lock.current) return
        lock.current = true
        setBusy(true)
        try {
            const { data, error } = await createClient().rpc('personal_shifts', { action, shift_id: id, page_offset: page })
            if (error || !data) throw error
            drift.current = Date.parse(data.now) - Date.now()
            setNow(Date.parse(data.now))
            setRows(data.rows)
            setOffset(page)
            setError(false)
        } catch {
            setError(true)
        } finally {
            lock.current = false
            setBusy(false)
        }
    }, [])
    useEffect(() => {
        const refresh = () => void load('history', null, offset)
        refresh()
        window.addEventListener('focus', refresh)
        const timer = setInterval(() => setNow(Date.now() + drift.current), 1000)
        return () => { clearInterval(timer); window.removeEventListener('focus', refresh) }
    }, [load, offset])

    const active = rows.find(row => !row.finished)
    const paused = active?.breaks.some(b => !b.until)
    const button = 'rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-accent disabled:opacity-50'
    return (
        <main className="mx-auto w-full max-w-3xl space-y-6 p-4 pb-32 sm:p-8 sm:pb-32">
            <h1 className="text-2xl font-bold">Control horario</h1>
            {error ? <div role="alert">No se pudo confirmar el estado de la jornada. <button className={button} onClick={() => load()}>Actualizar</button></div>
            : !now || (!rows.length && busy) ? <p>Cargando…</p>
            : offset === 0 && <fieldset disabled={busy} className="space-y-4 rounded-2xl border border-border bg-card p-6">
                <legend className="sr-only">Fichaje</legend>
                <p>{active ? (paused ? 'En pausa' : 'Trabajando') + ' · Entrada ' + date(active.started) : 'Sin jornada abierta'}</p>
                <p className="text-4xl font-semibold tabular-nums">{active ? totals(active, now).work : '00:00:00'}</p>
                {active && <p className="text-sm text-muted-foreground">Pausas · {totals(active, now).rest}</p>}
                <div className="flex flex-wrap gap-3">
                    <button className={button + ' bg-primary text-primary-foreground hover:bg-primary/90'} onClick={() => load(!active ? 'start' : paused ? 'resume' : 'pause', active?.id)}>
                        {!active ? 'Fichar entrada' : paused ? 'Reanudar' : 'Iniciar pausa'}
                    </button>
                    {active && <button className={button} onClick={() => load('finish', active.id)}>Fichar salida</button>}
                </div>
            </fieldset>}
            <h2 className="text-lg font-semibold">Mi historial</h2>
            {!busy && !error && !rows.some(r => r.finished) && <p>Aún no hay jornadas finalizadas.</p>}
            {rows.slice(0, 20).map(row => row.finished && <article key={row.id} className="space-y-2 border-b border-border pb-4 text-sm">
                <p>Entrada {date(row.started)} · Salida {date(row.finished)}</p>
                <strong className="tabular-nums">Trabajo efectivo · {totals(row, now).work}</strong>
                {!!row.breaks.length && <details><summary className="cursor-pointer">Pausas · {totals(row, now).rest}</summary>
                    {row.breaks.map(b => <p key={b.since}>{date(b.since)} – {b.until && date(b.until)}</p>)}
                </details>}
            </article>)}
            <div className="flex gap-2">
                {offset > 0 && <button disabled={busy} className={button} onClick={() => load()}>Volver al fichaje</button>}
                {rows.length > 20 && <button disabled={busy} className={button} onClick={() => load('history', null, offset + 20)}>Ver anteriores</button>}
            </div>
        </main>
    )
}
