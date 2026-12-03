import type { Subtask } from '@/lib/utils/subtasks'

export function SharedSubtasks({ subtasks, light = false }: { subtasks?: Omit<Subtask, 'id'>[]; light?: boolean }) {
    if (!subtasks?.length) return null
    const completed = subtasks.filter(item => item.isCompleted).length
    const muted = light ? 'text-zinc-600' : 'text-zinc-400'
    const active = light ? 'text-zinc-900' : 'text-zinc-200'
    const success = light ? 'text-green-700' : 'text-green-400'
    return <section aria-label="Subtareas" className={`mt-4 border-t pt-3 space-y-3 ${light ? 'border-border' : 'border-white/10'}`}>
        <p className={`text-sm ${muted}`}>Subtareas · {completed} de {subtasks.length} completadas</p>
        <ul className="space-y-3">
            {subtasks.map((item, index) => <li key={index} className="flex items-start gap-3">
                <span aria-hidden="true" className={item.isCompleted ? success : 'text-zinc-500'}>{item.isCompleted ? '✓' : '○'}</span>
                <div className="min-w-0">
                    <span className="sr-only">{item.isCompleted ? 'Completada: ' : 'Pendiente: '}</span>
                    <p className={`text-sm break-words ${item.isCompleted ? `${muted} line-through` : active}`}>{item.text}</p>
                    {item.description && <p className={`mt-1 text-sm ${muted} whitespace-pre-wrap break-words`}>{item.description}</p>}
                </div>
            </li>)}
        </ul>
    </section>
}
