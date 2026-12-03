'use client'

import { useEffect, useRef, useState } from 'react'
import { ListChecks, X } from 'lucide-react'
import { useTaskStore, type Task } from '@/stores/useTaskStore'
import { readSubtasks } from '@/lib/utils/subtasks'
import { cn } from '@/lib/utils'

export function TaskSubtasksTrigger({ task, className, compact = false }: {
    task: Pick<Task, 'id' | 'title' | 'description'>
    className?: string
    compact?: boolean
}) {
    const { subtasks } = readSubtasks(task.description ?? '')
    if (!subtasks.length || task.id.startsWith('temp-')) return <span className={className}>{task.title}</span>

    const completed = subtasks.filter(item => item.isCompleted).length
    return (
        <button
            type="button"
            aria-haspopup="dialog"
            aria-label={`${task.title}. Subtareas: ${completed} de ${subtasks.length} completadas`}
            onClick={(event) => {
                event.stopPropagation()
                useTaskStore.getState().openSubtasks(task.id)
            }}
            className={cn('inline-flex max-w-full items-center gap-2 rounded text-left hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring', compact && 'w-full', className)}
        >
            <span className={compact ? 'min-w-0 flex-1 truncate' : 'min-w-0 break-words'}>{task.title}</span>
            <span aria-hidden="true" className={cn('inline-flex shrink-0 items-center gap-1', !compact && 'rounded-md bg-white/10 px-2 py-1 text-xs text-zinc-300')}>
                <ListChecks size={14} />
                {!compact && `${completed}/${subtasks.length}`}
            </span>
        </button>
    )
}

export function TaskSubtasksDialog() {
    const task = useTaskStore(state => state.tasks.find(item => item.id === state.subtasksTaskId))
    return task ? <SubtasksDialog key={task.id} task={task} /> : null
}

function SubtasksDialog({ task }: { task: Task }) {
    const dialog = useRef<HTMLDialogElement>(null)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')
    const { subtasks } = readSubtasks(task.description ?? '')
    const completed = subtasks.filter(item => item.isCompleted).length

    useEffect(() => {
        dialog.current?.showModal()
    }, [])

    async function setCompleted(subtaskId: string, isCompleted: boolean) {
        if (saving || task.description === null) return
        setSaving(true)
        setError('')
        try {
            await useTaskStore.getState().updateSubtask(task.id, task.description, subtaskId, isCompleted)
        } catch (error) {
            setError(error instanceof Error ? error.message : 'No se pudo guardar la subtarea. Vuelve a intentarlo.')
        } finally {
            setSaving(false)
        }
    }

    return (
        <dialog
            ref={dialog}
            aria-labelledby="task-subtasks-title"
            onClose={() => useTaskStore.getState().closeSubtasks()}
            className="w-[calc(100%-2rem)] max-w-2xl overflow-hidden rounded-2xl border border-border bg-card p-0 text-card-foreground shadow-2xl backdrop:bg-black/65"
        >
            <div className="flex max-h-[85dvh] flex-col">
                <header className="shrink-0 space-y-3 border-b border-border p-5 sm:p-6">
                    <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                            <h2 id="task-subtasks-title" className="break-words text-xl font-semibold">{task.title}</h2>
                            {subtasks.length > 0 && <p role="status" className="mt-1 text-sm text-muted-foreground">
                                {completed} de {subtasks.length} subtareas completadas{saving && ' · Guardando…'}
                            </p>}
                        </div>
                        <button type="button" onClick={() => dialog.current?.close()} aria-label="Cerrar subtareas" className="shrink-0 rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">
                            <X size={20} />
                        </button>
                    </div>
                    {subtasks.length > 0 && <progress aria-label="Progreso de subtareas" value={completed} max={subtasks.length} className="block h-2 w-full accent-blue-600" />}
                    {error && <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-800 dark:text-red-300">{error}</p>}
                </header>
                <div className="min-h-0 overflow-y-auto overscroll-contain p-5 sm:p-6">
                    {subtasks.length === 0 ? <p className="text-muted-foreground">Esta tarea ya no tiene subtareas.</p> : (
                        <fieldset aria-label="Subtareas" className="space-y-3">
                            {subtasks.map(item => (
                                <label key={item.id} className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-background p-4 hover:border-primary">
                                    <input
                                        type="checkbox"
                                        checked={item.isCompleted}
                                        aria-disabled={saving}
                                        onChange={event => void setCompleted(item.id, event.target.checked)}
                                        className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-blue-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                                    />
                                    <span className="min-w-0">
                                        <span className={cn('block break-words font-medium', item.isCompleted && 'text-muted-foreground line-through')}>{item.text || 'Subtarea sin título'}</span>
                                        {item.description && <span className="mt-1 block whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">{item.description}</span>}
                                    </span>
                                </label>
                            ))}
                        </fieldset>
                    )}
                </div>
            </div>
        </dialog>
    )
}
