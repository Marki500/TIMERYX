'use client'

import { useState, type Dispatch, type SetStateAction } from 'react'
import { parsePastedSubtasks, type Subtask } from '@/lib/utils/subtasks'

interface Props {
    subtasks: Subtask[]
    onChange: Dispatch<SetStateAction<Subtask[]>>
    disabled?: boolean
}

export function SubtasksEditor({ subtasks, onChange, disabled = false }: Props) {
    const [showImport, setShowImport] = useState(false)
    const [input, setInput] = useState('')
    const [preview, setPreview] = useState<Subtask[] | null>(null)
    const [notice, setNotice] = useState('')
    const field = 'w-full min-w-0 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white disabled:opacity-50'
    const button = 'rounded-lg bg-white/5 px-3 py-2 text-sm text-zinc-300 hover:bg-white/10 disabled:opacity-50'

    function closeImport() {
        setShowImport(false)
        setInput('')
        setPreview(null)
    }

    return <fieldset disabled={disabled} className="space-y-3 min-w-0" onKeyDown={event => {
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault()
    }}>
        <legend className="text-sm font-medium text-zinc-400">Subtareas ({subtasks.length})</legend>
        <div className="flex flex-wrap gap-2">
            <button type="button" className={button} onClick={() => onChange(items => [...items, { id: crypto.randomUUID(), text: '', isCompleted: false }])}>Añadir subtarea</button>
            <button type="button" className={button} aria-expanded={showImport} onClick={() => { setShowImport(value => !value); setNotice('') }}>Pegar lista de subtareas</button>
        </div>
        {showImport && <div className="rounded-xl border border-blue-500/30 bg-blue-500/5 p-3 space-y-3">
            <label className="block text-sm text-zinc-300">Lista de subtareas
                <textarea className={`${field} mt-2`} rows={5} value={input} placeholder="Pega una subtarea por línea…" onChange={event => { setInput(event.target.value); setPreview(null) }} />
            </label>
            <p className="text-xs text-zinc-400">Cada línea será una subtarea. La primera frase será el título y el resto, la descripción. Se eliminan viñetas, números y barras al final de línea.</p>
            <button type="button" className={button} disabled={!input.trim()} onClick={() => setPreview(parsePastedSubtasks(input).map(item => ({ ...item, id: crypto.randomUUID() })))}>Revisar subtareas</button>
            {preview !== null && <>
                <p className="text-sm text-zinc-300">Vista previa: {preview.length} subtareas. Puedes editar o quitar elementos antes de añadirlos.</p>
                {!preview.length && <p role="status" className="text-sm text-amber-300">No se han encontrado subtareas. Pega una línea de texto por subtarea.</p>}
                <div className="max-h-64 overflow-y-auto space-y-3">
                    {preview.map((item, index) => <div key={item.id} className="space-y-2 border-b border-white/10 pb-3">
                        <label className="block text-xs text-zinc-400">Título {index + 1}<input className={`${field} mt-1`} value={item.text} onChange={event => setPreview(items => items?.map(row => row.id === item.id ? { ...row, text: event.target.value } : row) ?? null)} /></label>
                        <label className="block text-xs text-zinc-400">Descripción {index + 1}<textarea rows={2} className={`${field} mt-1`} value={item.description || ''} onChange={event => setPreview(items => items?.map(row => row.id === item.id ? { ...row, description: event.target.value } : row) ?? null)} /></label>
                        <button type="button" className={button} aria-label={`Quitar subtarea ${index + 1} de la vista previa`} onClick={() => setPreview(items => items?.filter(row => row.id !== item.id) ?? null)}>Quitar</button>
                    </div>)}
                </div>
                <button type="button" className={`${button} bg-blue-600 text-white`} disabled={!preview.length || preview.some(item => !item.text.trim())} onClick={() => {
                    onChange(items => [...items, ...preview])
                    setNotice(`${preview.length} subtareas añadidas. Guarda la tarea para conservarlas.`)
                    closeImport()
                }}>Crear {preview.length} subtareas</button>
            </>}
            <button type="button" className={button} onClick={closeImport}>Cancelar importación</button>
        </div>}
        {notice && <p role="status" className="text-sm text-green-400">{notice}</p>}
        <div className="max-h-64 overflow-y-auto space-y-3">
            {subtasks.map((item, index) => <div key={item.id} className="flex items-start gap-2">
                <input type="checkbox" aria-label={`Completar subtarea ${index + 1}`} className="mt-3 accent-blue-500" checked={item.isCompleted} onChange={event => onChange(items => items.map(row => row.id === item.id ? { ...row, isCompleted: event.target.checked } : row))} />
                <div className="flex-1 min-w-0 space-y-1">
                    <input aria-label={`Título de subtarea ${index + 1}`} className={`${field} ${item.isCompleted ? 'line-through text-zinc-500' : ''}`} value={item.text} placeholder="Título de la subtarea" onChange={event => onChange(items => items.map(row => row.id === item.id ? { ...row, text: event.target.value } : row))} />
                    <textarea aria-label={`Descripción de subtarea ${index + 1}`} rows={2} className={field} value={item.description || ''} placeholder="Descripción (opcional)" onChange={event => onChange(items => items.map(row => row.id === item.id ? { ...row, description: event.target.value } : row))} />
                </div>
                <button type="button" className={button} aria-label={`Eliminar subtarea ${index + 1}`} onClick={() => onChange(items => items.filter(row => row.id !== item.id))}>✕</button>
            </div>)}
        </div>
    </fieldset>
}
