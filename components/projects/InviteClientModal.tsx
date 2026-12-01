'use client'

import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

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

    useEffect(() => {
        if (!isOpen) return
        let active = true
        setOrigin(window.location.origin)
        setToken(null)
        setReady(false)
        setError('')
        setCopied(false)
        setConfirming(null)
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
            const { data, error } = await supabase.from('project_share_links').select('token').eq('project_id', projectId).maybeSingle()
            if (!active) return
            if (error) setError('No se pudo cargar el enlace. Comprueba que la migración de enlaces compartidos esté aplicada.')
            else { setToken(data?.token ?? null); setReady(true) }
        }
        load().catch(() => { if (active) setError('No se pudo cargar el enlace.') })
        return () => { active = false }
    }, [isOpen, projectId, supabase])

    async function manage(action: 'create' | 'rotate' | 'revoke') {
        if (busy) return
        setBusy(true)
        setError('')
        setCopied(false)
        try {
            const table = () => supabase.from('project_share_links')
            if (action === 'revoke') {
                const { data, error } = await table().delete().eq('project_id', projectId).select('project_id').single()
                if (error || !data) throw new Error()
                setToken(null)
            } else {
                const nextToken = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('')
                const query = action === 'create'
                    ? table().insert({ project_id: projectId, token: nextToken })
                    : table().update({ token: nextToken }).eq('project_id', projectId)
                const { data, error } = await query.select('token').single()
                if (error || !data) throw new Error()
                setToken(data.token)
            }
            setConfirming(null)
        } catch { setError('No se pudo guardar el cambio. Vuelve a abrir el panel e inténtalo otra vez.') }
        finally { setBusy(false) }
    }

    if (!isOpen) return null
    const link = token ? `${origin}/client/project/${token}` : ''
    const button = 'rounded-xl bg-white/10 px-4 py-3 text-white disabled:opacity-50 hover:bg-white/20'
    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4">
            <section role="dialog" aria-modal="true" aria-labelledby="share-title" className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl border border-white/10 bg-zinc-900 p-6 text-white space-y-5">
                <div className="flex justify-between gap-4">
                    <div><h2 id="share-title" className="text-xl font-bold">Compartir proyecto</h2><p className="text-zinc-400">{projectName}</p></div>
                    <button className={button} onClick={onClose} disabled={busy} aria-label="Cerrar">✕</button>
                </div>
                <p className="text-sm text-zinc-300">El cliente podrá ver los títulos, estados y fechas de las tareas y participar en el chat del proyecto con su nombre, sin crear una cuenta.</p>
                <p className="text-sm text-amber-300">Cualquier persona con el enlace tendrá acceso a las tareas y al historial del chat. Comparte el enlace solo con tu cliente.</p>
                {error && <p role="alert" className="text-red-400">{error}</p>}
                {!ready && !error && <p>Cargando…</p>}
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
    )
}
