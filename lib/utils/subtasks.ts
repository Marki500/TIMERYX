export interface Subtask {
    id: string
    text: string
    description?: string
    isCompleted: boolean
}

const marker = '\n\n---SUBTASKS---\n'
const storedMarker = /(?:\r\n|\n|\r(?!\n)){2}---SUBTASKS---(?:\r\n|\n|\r)/
const checklistLine = /^- \[([xX ])\] ?(.*)$/
const idLine = /^  <!-- subtask-id:([a-zA-Z0-9-]+) -->$/

/** Each non-empty line is an item; its first sentence is the editable title. */
export function parsePastedSubtasks(input: string): Omit<Subtask, 'id'>[] {
    return input.replace(/\r\n?/g, '\n').replace(/\\[ \t]*(?=\n|$)/g, '')
        .split('\n').map(line => line.trim()).filter(Boolean)
        .filter(line => !/^(?:[-*+•]|\d+[.)]|(?:[-*+•]\s+)?\[[ xX]\])$/.test(line))
        .map(line => {
            const isCompleted = /^(?:[-*+•]\s+)?\[[xX]\]\s+/.test(line)
            const text = line.replace(/^(?:[-*+•]\s+(?:\[[ xX]\]\s*)?|\d+[.)]\s+|\[[ xX]\]\s+)/, '').trim()
            const sentence = text.match(/^(.+?[.!?])\s+([\s\S]+)$/)
            return { text: sentence ? sentence[1] : text, description: sentence ? sentence[2] : '', isCompleted }
        }).filter(item => item.text.length > 0)
}

/** Preserve the existing checklist format; indented lines hold optional details. */
export function serializeSubtasks(description: string, subtasks: Subtask[]): string {
    const items = subtasks.filter(item => item.text.trim())
    if (!items.length) return description
    return description + marker + items.map(item => {
        const title = item.text.trim().replace(/\r?\n/g, ' ')
        const details = item.description?.trim().replace(/\r\n?/g, '\n')
        return `- [${item.isCompleted ? 'x' : ' '}] ${title}\n  <!-- subtask-id:${item.id} -->` +
            (details ? '\n' + details.split('\n').map(line => `  ${line}`).join('\n') : '')
    }).join('\n')
}

export function stripSubtaskIds(value: string): string {
    const match = storedMarker.exec(value)
    if (!match) return value

    const start = match.index + match[0].length
    const lines = value.slice(start).split(/(\r\n|\n|\r)/)
    for (let index = lines.length - 1; index >= 2; index -= 2) {
        if (idLine.test(lines[index]) && checklistLine.test(lines[index - 2])) {
            lines.splice(index - 1, 2)
        }
    }
    return value.slice(0, start) + lines.join('')
}

export function readSubtasks(value: string): { description: string; subtasks: Subtask[] } {
    const normalized = value.replace(/\r\n?/g, '\n')
    const index = normalized.indexOf(marker)
    if (index < 0) return { description: value, subtasks: [] }
    const subtasks: Subtask[] = []
    const lines = normalized.slice(index + marker.length).split('\n')
    for (let index = 0; index < lines.length; index++) {
        const line = lines[index]
        const match = line.match(checklistLine)
        if (match) {
            const id = idLine.exec(lines[index + 1] ?? '')?.[1]
            subtasks.push({ id: id ?? `saved-${subtasks.length}`, text: match[2], description: '', isCompleted: match[1].toLowerCase() === 'x' })
            if (id) index++
        } else if (line.startsWith('  ') && subtasks.length) {
            const previous = subtasks[subtasks.length - 1]
            previous.description += (previous.description ? '\n' : '') + line.slice(2)
        } else if (line.trim()) {
            // Retain legacy entries that were stored without checklist syntax.
            subtasks.push({ id: `saved-${subtasks.length}`, text: line, description: '', isCompleted: false })
        }
    }
    return { description: normalized.slice(0, index), subtasks }
}

/** Change only the selected item's marker, including in older plain-text lists. */
export function setSubtaskCompletion(value: string, id: string, isCompleted: boolean): string | null {
    const match = storedMarker.exec(value)
    if (!match) return null

    const start = match.index + match[0].length
    const lines = value.slice(start).split(/(\r\n|\n|\r)/)
    let itemIndex = 0
    for (let index = 0; index < lines.length; index += 2) {
        const line = lines[index]
        const checkbox = checklistLine.exec(line)
        if (!checkbox && (!line.trim() || (itemIndex > 0 && line.startsWith('  ')))) continue
        const itemId = (checkbox && idLine.exec(lines[index + 2] ?? '')?.[1]) || `saved-${itemIndex}`
        itemIndex++
        if (itemId !== id) continue
        if ((checkbox?.[1].toLowerCase() === 'x') === isCompleted) return value

        lines[index] = checkbox
            ? `${line.slice(0, 3)}${isCompleted ? 'x' : ' '}${line.slice(4)}`
            : `- [x] ${line}`
        return value.slice(0, start) + lines.join('')
    }
    return null
}
