import type { Subtask } from '@/lib/utils/subtasks'

export function SharedSubtasks({ subtasks }: { subtasks?: Omit<Subtask, 'id'>[] }) {
    if (!subtasks?.length) return null
    const completed = subtasks.filter(item => item.isCompleted).length
    return <section aria-label="Subtareas" className="mt-4 border-t border-white/10 pt-3 space-y-3">
        <p className="text-sm text-zinc-400">Subtareas · {completed} de {subtasks.length} completadas</p>
        <ul className="space-y-3">
            {subtasks.map((item, index) => <li key={index} className="flex items-start gap-3">
                <span aria-hidden="true" className={item.isCompleted ? 'text-green-400' : 'text-zinc-500'}>{item.isCompleted ? '✓' : '○'}</span>
                <div className="min-w-0">
                    <span className="sr-only">{item.isCompleted ? 'Completada: ' : 'Pendiente: '}</span>
                    <p className={`text-sm break-words ${item.isCompleted ? 'text-zinc-400 line-through' : 'text-zinc-200'}`}>{item.text}</p>
                    {item.description && <p className="mt-1 text-sm text-zinc-400 whitespace-pre-wrap break-words">{item.description}</p>}
                </div>
            </li>)}
        </ul>
    </section>
}
