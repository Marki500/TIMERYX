'use client'

import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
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

    const field = 'w-full rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-white'
    const completed = project?.tasks.filter(t => t.status === 'done').length || 0
    return (
        <main className="min-h-screen bg-zinc-950 text-white p-4 md:p-8">
            <div className="max-w-4xl mx-auto space-y-8">
                {loading ? <p role="status">Cargando proyecto…</p> : error ? <p role="alert" className="rounded-xl bg-red-500/10 p-6 text-red-300">{error}</p> : project && <>
                    <header className="space-y-3">
                        <p className="text-sm text-zinc-400">Espacio del cliente · Acceso mediante enlace privado</p>
                        <h1 className="text-3xl font-bold">{project.name}</h1>
                        <p className="text-zinc-300">{completed} de {project.tasks.length} tareas completadas</p>
                    </header>
                    <section className="space-y-3" aria-labelledby="tasks-title">
                        <h2 id="tasks-title" className="text-xl font-semibold">Tareas</h2>
                        {!project.tasks.length && <p className="text-zinc-400">Todavía no hay tareas compartidas contigo.</p>}
                        {project.tasks.map(task => <article key={task.id} className="rounded-xl border border-white/10 bg-white/5 p-4">
                            <div className="flex flex-wrap justify-between gap-3">
                                <h3 className="font-medium break-words min-w-0">{task.title}</h3>
                                <div className="text-sm text-zinc-400">{({ done: 'Completada', in_progress: 'En curso', todo: 'Pendiente', backlog: 'Por planificar', review: 'En revisión', cancelled: 'Cancelada' } as Record<string, string>)[task.status] || task.status}
                                    {task.due_date && <span> · Fecha: {new Date(task.due_date).toLocaleDateString('es-ES')}</span>}
                                </div>
                            </div>
                            <SharedSubtasks subtasks={task.subtasks} />
                        </article>)}
                    </section>
                    <section className="space-y-4 rounded-2xl border border-white/10 p-4 md:p-6" aria-labelledby="chat-title">
                        <h2 id="chat-title" className="text-xl font-semibold">Chat del proyecto</h2>
                        <p className="text-sm text-zinc-400">Escribe tu nombre para conversar con el equipo. No necesitas una cuenta. Los nombres de visitantes no están verificados.</p>
                        <div className="max-h-[480px] overflow-y-auto space-y-3" role="log" aria-label="Mensajes del proyecto">
                            {!project.messages.length && <p className="text-zinc-400">Todavía no hay mensajes. Inicia la conversación.</p>}
                            {project.messages.map(msg => <article key={msg.id} className="rounded-xl bg-white/5 p-3">
                                <div className="text-sm text-zinc-400 flex flex-wrap gap-2"><strong className="text-white">{msg.author}</strong><span>{msg.is_guest ? 'Visitante' : 'Usuario registrado'}</span><time dateTime={msg.created_at}>{new Date(msg.created_at).toLocaleString('es-ES')}</time></div>
                                <p className="mt-1 whitespace-pre-wrap break-words">{msg.message}</p>
                                {msg.is_edited && <span className="text-xs text-zinc-500">Editado</span>}
                            </article>)}
                        </div>
                        <form onSubmit={send} className="space-y-3">
                            <label className="block text-sm">Tu nombre<input className={`${field} mt-1`} value={name} onChange={e => setName(e.target.value)} required maxLength={80} autoComplete="name" disabled={sending} /></label>
                            <label className="block text-sm">Mensaje<textarea className={`${field} mt-1`} value={message} onChange={e => setMessage(e.target.value)} required maxLength={4000} rows={3} disabled={sending} /></label>
                            {sendError && <p role="alert" className="text-red-300">{sendError}</p>}
                            <button type="submit" disabled={sending || !name.trim() || !message.trim()} className="rounded-xl bg-blue-600 px-6 py-3 font-semibold disabled:opacity-50">{sending ? 'Enviando…' : 'Enviar mensaje'}</button>
                        </form>
                    </section>
                </>}
            </div>
        </main>
    )
}
