import { createClient } from '@/lib/supabase/client'

export async function checkTimeRange(start: Date, end: Date, excludeId?: string) {
    if (!(+end > +start && +end <= Date.now())) {
        return 'Revisa la duración. La hora de fin no puede estar en el futuro.'
    }
    const db = createClient()
    const { data: { user } } = await db.auth.getUser()
    if (!user) return 'No se pudo verificar tu sesión.'
    let query = db.from('time_entries').select('id').eq('user_id', user.id)
        .lt('start_time', end.toISOString()).or('end_time.is.null,end_time.gt.' + start.toISOString())
    if (excludeId) query = query.neq('id', excludeId)
    const { data, error } = await query.limit(1)
    if (error) return 'No se pudo comprobar el horario.'
    return data.length ? 'Este horario coincide con otro registro. Elige otro intervalo.' : null
}
