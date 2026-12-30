'use client'

import Link from 'next/link'
import { ArrowUpRight, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useDashboardStore } from '@/stores/useDashboardStore'
import { useUserStore } from '@/stores/useUserStore'
import { useTaskStore } from '@/stores/useTaskStore'
import { useTranslation } from '@/stores/useLocaleStore'
import { createClient } from '@/lib/supabase/client'
import { clipTime, dayBounds, weekDays } from '@/lib/utils/timeSlices'
import { TaskCalendar } from '@/components/tasks/TaskCalendar'
import { TaskTable } from '@/components/tasks/TaskTable'
import { ViewSwitcher } from '@/components/tasks/ViewSwitcher'

type Entry = {
    id: string
    start_time: string
    end_time: string
    description: string | null
    tasks: { title: string; projects: { name: string } }
}

function time(ms: number) {
    const minutes = Math.floor(ms / 60000)
    if (!minutes && ms > 0) return '<1 min'
    return Math.floor(minutes / 60) + ' h ' + String(minutes % 60).padStart(2, '0') + ' min'
}

export default function DashboardPage() {
    const { locale, t } = useTranslation()
    const es = locale === 'es'
    const workspace = useUserStore(s => s.currentWorkspace?.id)
    const user = useUserStore(s => s.profile?.id)
    const revision = useDashboardStore(s => s.refreshTrigger)
    const fetchTasks = useTaskStore(s => s.fetchTasks)
    const view = useTaskStore(s => s.viewMode)
    const create = useTaskStore(s => s.openCreateModal)
    const [offset, setOffset] = useState(0)
    const [today, setToday] = useState(() => dayBounds(new Date())[0].getTime())
    const [result, setResult] = useState<{ key: string; entries: Entry[] | null }>()
    const anchor = new Date(today)
    anchor.setDate(anchor.getDate() + offset * 7)
    const days = weekDays(anchor)
    const start = days[0].toISOString()
    const end = dayBounds(days[6])[1].toISOString()
    const key = [user, workspace, start, today].join('/')
    const rows = result?.key === key ? result.entries : undefined
    const refresh = useDashboardStore(s => s.triggerRefresh)

    useEffect(() => {
        if (workspace) void fetchTasks()
    }, [workspace, fetchTasks])

    useEffect(() => {
        const tick = () => setToday(dayBounds(new Date())[0].getTime())
        const timer = setInterval(tick, 30000)
        window.addEventListener('focus', refresh)
        return () => { clearInterval(timer); window.removeEventListener('focus', refresh) }
    }, [refresh])

    useEffect(() => {
        if (!workspace || !user) return
        const controller = new AbortController()
        async function readWeek(workspaceId: string, userId: string) {
            const db = createClient()
            const entries: Entry[] = []
            const cutoff = new Date(Math.min(Date.now(), Date.parse(end))).toISOString()
            for (;;) {
                const { data, error } = await db.from('time_entries')
                    .select('id,start_time,end_time,description,tasks!inner(title,projects!inner(name,workspace_id))')
                    .eq('user_id', userId).eq('tasks.projects.workspace_id', workspaceId)
                    .gt('end_time', start).lt('start_time', cutoff)
                    .order('start_time', { ascending: false }).order('id')
                    .range(entries.length, entries.length + 499).abortSignal(controller.signal)
                    .returns<Entry[]>()
                if (controller.signal.aborted) return
                if (error) throw error
                entries.push(...data)
                if (data.length < 500) break
            }
            setResult({ key, entries: entries.map(e => ({ ...e, end_time: new Date(Math.min(Date.parse(e.end_time), Date.parse(cutoff))).toISOString() })) })
        }
        void readWeek(workspace, user).catch(() => {
            if (!controller.signal.aborted) setResult({ key, entries: null })
        })
        return () => controller.abort()
    }, [workspace, user, start, end, key, revision])

    const values = days.map(day => (rows ?? []).reduce((sum, e) => sum + clipTime(e.start_time, e.end_time, ...dayBounds(day)), 0))
    const peak = Math.max(1, ...values)
    const total = values.reduce((a, b) => a + b, 0)
    const short = (day: Date) => day.toLocaleDateString(locale, { day: 'numeric', month: 'short' })
    const control = 'rounded-md p-2 text-zinc-300 hover:bg-white/10 disabled:opacity-30'
    return (
        <div data-activity className="mx-auto max-w-[1360px] text-zinc-100">
            <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
                <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{es ? 'Mi actividad' : 'My activity'}</h1>
                <div className="flex flex-wrap items-center gap-4 text-sm">
                    <Link href="/control-horario" className="flex items-center gap-1 text-zinc-300 hover:text-white">{es ? 'Control horario' : 'Attendance'} <ArrowUpRight size={15}/></Link>
                    <button onClick={() => create()} className="flex items-center gap-2 rounded-lg bg-zinc-100 px-3 py-2 font-medium text-zinc-950 hover:bg-white">
                        <Plus size={16}/>{t('common.new_task')}
                    </button>
                </div>
            </header>
            <div className="flex flex-wrap items-center gap-2 pt-4 text-sm">
                <button className={control} aria-label={es ? 'Semana anterior' : 'Previous week'} onClick={() => setOffset(n => n - 1)}><ChevronLeft size={17}/></button>
                <span suppressHydrationWarning className="font-medium tabular-nums">{short(days[0])} – {short(days[6])} {days[6].getFullYear()}</span>
                <button className={control} disabled={!offset} aria-label={es ? 'Semana siguiente' : 'Next week'} onClick={() => setOffset(n => n + 1)}><ChevronRight size={17}/></button>
                {!!offset && <button className="text-teal-300 hover:underline" onClick={() => setOffset(0)}>{es ? 'Esta semana' : 'This week'}</button>}
            </div>
            {rows === null ? <p role="alert" className="py-8">{es ? 'No se pudo cargar la semana.' : 'Unable to load week.'} <button className="underline" onClick={refresh}>{es ? 'Reintentar' : 'Retry'}</button></p>
            : rows === undefined ? <p role="status" className="py-12 text-zinc-400">{es ? 'Cargando actividad…' : 'Loading activity…'}</p>
            : <div className="grid gap-8 pb-8 pt-4 lg:grid-cols-[1.25fr_1fr]">
                <section className="min-w-0">
                    <h2 className="text-sm text-zinc-400">{es ? 'Tiempo registrado en tareas' : 'Time logged on tasks'}</h2>
                    <p className="mt-1 text-3xl font-medium tracking-tight tabular-nums">{time(total)}</p>
                    <div className="mt-6 grid grid-cols-7 gap-1">
                        {days.map((day, i) => <div key={day.getTime()} className="flex flex-col items-center text-xs tabular-nums" title={time(values[i])}>
                            <span className="text-zinc-300">{values[i] ? Math.floor(values[i]/3600000) + ':' + String(Math.floor(values[i]/60000)%60).padStart(2,'0') : '–'}</span>
                            <div className="my-2 flex h-24 w-2/3 max-w-10 items-end rounded-sm bg-white/5">
                                <div className={'w-full rounded-sm ' + (day.getTime() === today ? 'bg-teal-300' : 'bg-teal-600')} style={{height: values[i] ? Math.max(2, values[i] / peak * 100) + '%' : 0}}/>
                            </div>
                            <span className={day.getTime() === today ? 'text-teal-300' : 'text-zinc-400'}>{day.toLocaleDateString(locale, { weekday: 'short' })}</span>
                        </div>)}
                    </div>
                </section>
                <section className="min-w-0 lg:border-l lg:border-white/10 lg:pl-8">
                    <div className="flex items-center justify-between gap-2 pb-2">
                        <h2 className="font-medium">{es ? 'Últimos registros' : 'Recent entries'}</h2>
                        <Link className="text-sm text-teal-300 hover:underline" href="/timesheet">{es ? 'Ver todos' : 'View all'}</Link>
                    </div>
                    {!rows.length && <p className="py-6 text-sm text-zinc-400">{es ? 'Sin registros cerrados esta semana.' : 'No completed entries this week.'}</p>}
                    <ul className="divide-y divide-white/10">
                        {rows.slice(0,4).map(e => <li key={e.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                            <div className="min-w-0">
                                <p className="truncate" title={e.tasks.title}>{e.tasks.title}</p>
                                <p className="truncate text-xs text-zinc-400">{short(new Date(e.start_time))} · {e.tasks.projects.name}{e.description && ' · ' + e.description}</p>
                            </div>
                            <span className="shrink-0 tabular-nums">{time(clipTime(e.start_time, e.end_time, days[0], new Date(end)))}</span>
                        </li>)}
                    </ul>
                </section>
            </div>}
            <section className="space-y-4 border-t border-white/10 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-xl font-semibold tracking-tight">{t('dashboard.project_tasks')}</h2>
                    <ViewSwitcher excludedViews={['kanban']} />
                </div>
                {workspace && (view === 'calendar' ? <TaskCalendar workspaceId={workspace} onDateClick={date => create(date)} /> : <TaskTable workspaceId={workspace} />)}
            </section>
        </div>
    )
}
