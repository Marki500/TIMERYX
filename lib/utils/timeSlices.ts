export function clipTime(start: string, end: string, from: Date, until: Date) {
    const a = Math.max(Date.parse(start), from.getTime())
    const b = Math.min(Date.parse(end), until.getTime())
    return Math.max(0, b - a)
}

export function dayBounds(date: Date) {
    const start = new Date(date)
    start.setHours(0, 0, 0, 0)
    const end = new Date(start)
    end.setDate(start.getDate() + 1)
    return [start, end] as const
}

export function weekDays(date: Date) {
    const [start] = dayBounds(date)
    start.setDate(start.getDate() - (start.getDay() + 6) % 7)
    return Array.from({ length: 7 }, (_, index) => {
        const day = new Date(start)
        day.setDate(day.getDate() + index)
        return day
    })
}
