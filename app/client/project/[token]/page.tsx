'use client'

import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
import { Moon, Sun } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { SharedSubtasks } from '@/components/tasks/SharedSubtasks'
import type { Subtask } from '@/lib/utils/subtasks'

type SharedProject = {
    name: string
    tasks: { id: string; title: string; status: string; due_date: string | null; subtasks?: Omit<Subtask, 'id'>[] }[]
    messages: { id: string; author: string; message: string; created_at: string; is_guest: boolean; is_edited: boolean }[]
}

export default function ClientProjectView() {
    const { token } = useParams<{ token: string }>()
    const supabase = useMemo(() => createClient(), [])
    const [project, setProject] = useState<SharedProject | null>(null)
    const [name, setName] = useState('')
    const [message, setMessage] = useState('')
    const [error, setError] = useState('')
    const [sendError, setSendError] = useState('')
    const [sending, setSending] = useState(false)
    const [loading, setLoading] = useState(true)
    const [theme, setTheme] = useState<'dark' | 'light'>('dark')

    useEffect(() => {
        try {
            if (localStorage.getItem('timeryx-client-theme') === 'light') setTheme('light')
        } catch {}
    }, [])

    function toggleTheme() {
        const nextTheme = theme === 'dark' ? 'light' : 'dark'
        setTheme(nextTheme)
        try { localStorage.setItem('timeryx-client-theme', nextTheme) } catch {}
    }

    useEffect(() => {
        let active = true
        let pending = false
        setProject(null)
        setLoading(true)
        setError('')
        setMessage('')
        setName('')
        try { setName(localStorage.getItem('timeryx-guest-name') || '') } catch {}
        async function refresh() {
            if (pending) return
            pending = true
            try {
                const { data, error } = await (supabase.rpc as any)('get_shared_project', { p_token: token })
                if (!active) return
                if (error || !data) {
                    setProject(null)
                    setError('No se pudo acceder al proyecto. El enlace puede estar desactivado o haber cambiado. Puedes volver a intentarlo o pedir un nuevo enlace al equipo.')
                } else { setProject(data); setError('') }
            } catch {
                if (active) { setProject(null); setError('No se pudo conectar. Volveremos a intentarlo automáticamente.') }
            } finally { pending = false; if (active) setLoading(false) }
        }
        refresh()
        const timer = setInterval(refresh, 5000)
        return () => { active = false; clearInterval(timer) }
    }, [token, supabase])

    async function send(event: React.FormEvent) {
        event.preventDefault()
        if (sending || !name.trim() || !message.trim()) return
        setSending(true)
        setSendError('')
        try {
            const { error } = await (supabase.rpc as any)('send_shared_project_message', {
                p_token: token, p_name: name.trim(), p_message: message.trim()
            })
            if (error) { setSendError(error.message || 'No se pudo enviar el mensaje.'); return }
            try { localStorage.setItem('timeryx-guest-name', name.trim()) } catch {}
            setMessage('')
            const { data, error: refreshError } = await (supabase.rpc as any)('get_shared_project', { p_token: token })
            if (!refreshError && data) setProject(data)
        } catch { setSendError('No se pudo conectar. Comprueba la conexión antes de volver a enviar.') }
        finally { setSending(false) }
    }

    const field = 'w-full rounded-xl border border-input bg-background px-4 py-3 text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring'
    const errorText = theme === 'dark' ? 'text-red-300' : 'text-red-800'
    const completed = project?.tasks.filter(t => t.status === 'done').length || 0
    return (
        <main lang="es" className={`${theme} min-h-screen bg-background text-foreground p-4 md:p-8`} style={{ colorScheme: theme }}>
            <div className="max-w-4xl mx-auto space-y-8">
                <header className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 flex-1 basis-64 space-y-3">
                        <p className="text-sm text-muted-foreground">Espacio del cliente · Acceso mediante enlace privado</p>
                        {project && <>
                            <h1 className="break-words text-3xl font-bold">{project.name}</h1>
                            <p>{completed} de {project.tasks.length} tareas completadas</p>
                        </>}
                    </div>
                    <button type="button" onClick={toggleTheme} className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm font-medium hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                        {theme === 'dark' ? <><Sun size={16} aria-hidden="true" /> Modo claro</> : <><Moon size={16} aria-hidden="true" /> Modo oscuro</>}
                    </button>
                </header>
                {loading ? <p role="status">Cargando proyecto…</p> : error ? <p role="alert" className={`rounded-xl bg-red-500/10 p-6 ${errorText}`}>{error}</p> : project && <>
                    <section className="space-y-3" aria-labelledby="tasks-title">
                        <h2 id="tasks-title" className="text-xl font-semibold">Tareas</h2>
                        {!project.tasks.length && <p className="text-muted-foreground">Todavía no hay tareas compartidas contigo.</p>}
                        {project.tasks.map(task => <article key={task.id} className="rounded-xl border border-border bg-card p-4">
                            <div className="flex flex-wrap justify-between gap-3">
                                <h3 className="font-medium break-words min-w-0">{task.title}</h3>
                                <div className="text-sm text-muted-foreground">{({ done: 'Completada', in_progress: 'En curso', todo: 'Pendiente', backlog: 'Por planificar', review: 'En revisión', cancelled: 'Cancelada' } as Record<string, string>)[task.status] || task.status}
                                    {task.due_date && <span> · Fecha: {new Date(task.due_date).toLocaleDateString('es-ES')}</span>}
                                </div>
                            </div>
                            <SharedSubtasks subtasks={task.subtasks} light={theme === 'light'} />
                        </article>)}
                    </section>
                    <section className="space-y-4 rounded-2xl border border-border bg-card p-4 md:p-6" aria-labelledby="chat-title">
                        <h2 id="chat-title" className="text-xl font-semibold">Chat del proyecto</h2>
                        <p className="text-sm text-muted-foreground">Escribe tu nombre para conversar con el equipo. No necesitas una cuenta. Los nombres de visitantes no están verificados.</p>
                        <div className="max-h-[480px] overflow-y-auto space-y-3" role="log" aria-label="Mensajes del proyecto">
                            {!project.messages.length && <p className="text-muted-foreground">Todavía no hay mensajes. Inicia la conversación.</p>}
                            {project.messages.map(msg => <article key={msg.id} className="rounded-xl bg-muted p-3">
                                <div className="text-sm text-muted-foreground flex flex-wrap gap-2"><strong className="text-foreground">{msg.author}</strong><span>{msg.is_guest ? 'Visitante' : 'Usuario registrado'}</span><time dateTime={msg.created_at}>{new Date(msg.created_at).toLocaleString('es-ES')}</time></div>
                                <p className="mt-1 whitespace-pre-wrap break-words">{msg.message}</p>
                                {msg.is_edited && <span className="text-xs text-muted-foreground">Editado</span>}
                            </article>)}
                        </div>
                        <form onSubmit={send} className="space-y-3">
                            <label className="block text-sm">Tu nombre<input className={`${field} mt-1`} value={name} onChange={e => setName(e.target.value)} required maxLength={80} autoComplete="name" disabled={sending} /></label>
                            <label className="block text-sm">Mensaje<textarea className={`${field} mt-1`} value={message} onChange={e => setMessage(e.target.value)} required maxLength={4000} rows={3} disabled={sending} /></label>
                            {sendError && <p role="alert" className={errorText}>{sendError}</p>}
                            <button type="submit" disabled={sending || !name.trim() || !message.trim()} className="rounded-xl bg-blue-700 px-6 py-3 font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50">{sending ? 'Enviando…' : 'Enviar mensaje'}</button>
                        </form>
                    </section>
                </>}
            </div>
        </main>
    )
}
