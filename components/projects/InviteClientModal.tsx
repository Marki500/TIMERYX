'use client'

import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { ModalPortal } from '@/components/ui/ModalPortal'

interface InviteClientModalProps {
    isOpen: boolean
    onClose: () => void
    projectId: string
    projectName: string
}

export function InviteClientModal({ isOpen, onClose, projectId, projectName }: InviteClientModalProps) {
    const supabase = useMemo(() => createClient(), [])
    const [token, setToken] = useState<string | null>(null)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [copied, setCopied] = useState(false)
    const [confirming, setConfirming] = useState<'rotate' | 'revoke' | null>(null)
    const [ready, setReady] = useState(false)
    const [origin, setOrigin] = useState('')
    const [tasks, setTasks] = useState<{ id: string; title: string }[]>([])
    const [selectedIds, setSelectedIds] = useState<string[]>([])
    const [savedIds, setSavedIds] = useState<string[]>([])
    const [notice, setNotice] = useState('')

    useEffect(() => {
        if (!isOpen) return
        let active = true
        setOrigin(process.env.NEXT_PUBLIC_CLIENT_PORTAL_URL?.trim().replace(/\/+$/, '') || window.location.origin)
        setToken(null)
        setReady(false)
        setError('')
        setCopied(false)
        setConfirming(null)
        setTasks([])
        setSelectedIds([])
        setSavedIds([])
        setNotice('')
        async function load() {
            const { data: { user } } = await supabase.auth.getUser()
            const { data: project } = await supabase.from('projects').select('workspace_id').eq('id', projectId).single()
            const { data: membership } = user && project
                ? await supabase.from('workspace_members').select('role').eq('workspace_id', project.workspace_id).eq('user_id', user.id).single()
                : { data: null }
            if (!active) return
            if (membership?.role !== 'admin') {
                setError('Solo los administradores pueden gestionar el enlace.')
                return
            }
            const [linkResult, tasksResult] = await Promise.all([
                supabase.from('project_share_links').select('token, visible_task_ids').eq('project_id', projectId).maybeSingle(),
                supabase.from('tasks').select('id, title').eq('project_id', projectId).order('created_at', { ascending: false })
            ])
            if (!active) return
            if (linkResult.error || tasksResult.error) setError('No se pudieron cargar las opciones. Comprueba que las migraciones de enlaces y selección de tareas estén aplicadas.')
            else {
                const ids = linkResult.data?.visible_task_ids ?? []
                setToken(linkResult.data?.token ?? null)
                setTasks(tasksResult.data ?? [])
                setSelectedIds(ids)
                setSavedIds(ids)
                setReady(true)
            }
        }
        load().catch(() => { if (active) setError('No se pudo cargar el enlace.') })
        return () => { active = false }
    }, [isOpen, projectId, supabase])

    async function manage(action: 'create' | 'rotate' | 'revoke' | 'save') {
        if (busy) return
        setBusy(true)
        setError('')
        setCopied(false)
        setNotice('')
        try {
            const table = () => supabase.from('project_share_links')
            if (action === 'revoke') {
                const { data, error } = await table().delete().eq('project_id', projectId).select('project_id').single()
                if (error || !data) throw new Error()
                setToken(null)
            } else if (action === 'save') {
                const { data, error } = await table().update({ visible_task_ids: selectedIds }).eq('project_id', projectId).select('project_id').single()
                if (error || !data) throw new Error()
                setSavedIds([...selectedIds])
                setNotice('Tareas compartidas actualizadas.')
            } else {
                const nextToken = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('')
                const query = action === 'create'
                    ? table().insert({ project_id: projectId, token: nextToken, visible_task_ids: selectedIds })
                    : table().update({ token: nextToken }).eq('project_id', projectId)
                const { data, error } = await query.select('token').single()
                if (error || !data) throw new Error()
                setToken(data.token)
                if (action === 'create') setSavedIds([...selectedIds])
            }
            setConfirming(null)
        } catch { setError('No se pudo guardar el cambio. Vuelve a abrir el panel e inténtalo otra vez.') }
        finally { setBusy(false) }
    }

    if (!isOpen) return null
    const link = token ? `${origin}/client/project/${token}` : ''
    const button = 'rounded-xl bg-white/10 px-4 py-3 text-white disabled:opacity-50 hover:bg-white/20'
    const changed = selectedIds.length !== savedIds.length || selectedIds.some(id => !savedIds.includes(id))
    return (
        <ModalPortal>
            <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4">
                <section role="dialog" aria-modal="true" aria-labelledby="share-title" className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl border border-white/10 bg-zinc-900 p-6 text-white space-y-5">
                    <div className="flex justify-between gap-4">
                        <div><h2 id="share-title" className="text-xl font-bold">Compartir proyecto</h2><p className="text-zinc-400">{projectName}</p></div>
                        <button className={button} onClick={onClose} disabled={busy} aria-label="Cerrar">✕</button>
                    </div>
                    <p className="text-sm text-zinc-300">El cliente podrá ver los títulos, estados y fechas de las tareas seleccionadas, sus subtareas con sus descripciones y participar en el chat del proyecto con su nombre, sin crear una cuenta.</p>
                    <p className="text-sm text-amber-300">Cualquier persona con el enlace tendrá acceso a las tareas y al historial del chat. Comparte el enlace solo con tu cliente.</p>
                    {error && <p role="alert" className="text-red-400">{error}</p>}
                    {!ready && !error && <p>Cargando…</p>}
                    {ready && <fieldset className="space-y-3" disabled={busy}>
                        <legend className="font-semibold">Tareas que verá el cliente</legend>
                        <p className="text-sm text-zinc-400">Solo se mostrarán las tareas marcadas. Las tareas nuevas quedan ocultas hasta que las selecciones.</p>
                        <div className="flex gap-3 text-sm">
                            <button type="button" className={button} onClick={() => setSelectedIds(tasks.map(task => task.id))}>Seleccionar todas</button>
                            <button type="button" className={button} onClick={() => setSelectedIds([])}>Ninguna</button>
                        </div>
                        <div className="max-h-52 overflow-y-auto space-y-2 rounded-xl border border-white/10 p-3">
                            {!tasks.length && <p className="text-sm text-zinc-400">Este proyecto todavía no tiene tareas.</p>}
                            {tasks.map(task => <label key={task.id} className="flex items-start gap-3 text-sm cursor-pointer">
                                <input type="checkbox" className="mt-1 accent-blue-500" checked={selectedIds.includes(task.id)} onChange={event => setSelectedIds(ids => event.target.checked ? [...ids, task.id] : ids.filter(id => id !== task.id))} />
                                <span className="break-words min-w-0">{task.title}</span>
                            </label>)}
                        </div>
                        <p className="text-sm text-zinc-400">{tasks.filter(task => selectedIds.includes(task.id)).length} de {tasks.length} tareas seleccionadas</p>
                        {token && <button className={button} disabled={busy || !changed} onClick={() => manage('save')}>{busy ? 'Guardando…' : 'Guardar tareas compartidas'}</button>}
                        {token && changed && <p className="text-sm text-amber-300">Tienes cambios sin guardar.</p>}
                    </fieldset>}
                    {notice && <p role="status" className="text-green-400">{notice}</p>}
                    {ready && (token ? <>
                        <label className="block text-sm">Enlace privado<input aria-label="Enlace privado" readOnly value={link} className="mt-2 w-full rounded-xl bg-black/30 border border-white/10 p-3" /></label>
                        <div className="flex flex-wrap gap-3">
                            <button className={button} disabled={busy} onClick={async () => {
                                try { await navigator.clipboard.writeText(link); setCopied(true) }
                                catch { setError('No se pudo copiar. Selecciona y copia el enlace manualmente.') }
                            }}>{copied ? 'Copiado' : 'Copiar enlace'}</button>
                            <a className={button} href={link} target="_blank" rel="noreferrer">Vista del cliente</a>
                            <button className={button} disabled={busy} onClick={() => setConfirming('rotate')}>Renovar enlace</button>
                            <button className={button} disabled={busy} onClick={() => setConfirming('revoke')}>Desactivar</button>
                        </div>
                        {confirming && <div className="space-y-3 border-t border-white/10 pt-4">
                            <p>{confirming === 'rotate' ? 'El enlace anterior dejará de funcionar. El chat se conservará.' : 'El cliente perderá el acceso por este enlace. El chat se conservará.'}</p>
                            <button className={button} disabled={busy} onClick={() => manage(confirming)}>{busy ? 'Guardando…' : 'Confirmar'}</button>{' '}
                            <button className={button} disabled={busy} onClick={() => setConfirming(null)}>Cancelar</button>
                        </div>}
                    </> : <button className={button} disabled={busy} onClick={() => manage('create')}>{busy ? 'Creando…' : 'Crear enlace privado'}</button>)}
                </section>
            </div>
        </ModalPortal>
    )
}
