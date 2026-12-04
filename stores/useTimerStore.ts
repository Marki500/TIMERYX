'use client'

import { create } from 'zustand'
import { createClient } from '@/lib/supabase/client'
import { Database } from '@/types/supabase'

type TimeEntry = Database['public']['Tables']['time_entries']['Row']
type Profile = Database['public']['Tables']['profiles']['Row']

type ActiveEntryWithTask = TimeEntry & {
    task: { title: string } | null
}

interface TimerState {
    activeEntry: TimeEntry | null
    taskTitle: string | null
    isLoading: boolean
    duration: number
    isPaused: boolean
    pausedAt: number | null

    startTimer: (taskId: string, subtaskId?: string) => Promise<boolean>
    stopTimer: () => Promise<boolean>
    pauseTimer: () => void
    resumeTimer: () => void
    fetchActiveTimer: () => Promise<void>
    tick: () => void
    loadFromStorage: () => Promise<void>
    addManualEntry: (taskId: string, durationSeconds: number, date: string) => Promise<void>
    adjustTaskDuration: (taskId: string, differenceSeconds: number, targetDate?: string) => Promise<void>
}

const STORAGE_KEY = 'timeryx_active_timer'

type RefreshCallback = () => void
const refreshCallbacks = new Set<RefreshCallback>()
let activeTimerRequest = 0

export function registerTimerRefresh(onRefresh: RefreshCallback) {
    refreshCallbacks.add(onRefresh)
    return () => {
        refreshCallbacks.delete(onRefresh)
    }
}

export const useTimerStore = create<TimerState>((set, get) => ({
    activeEntry: null,
    taskTitle: null,
    isLoading: false,
    duration: 0,
    isPaused: false,
    pausedAt: null,

    loadFromStorage: async () => {
        if (typeof window === 'undefined') return

        await get().fetchActiveTimer()

        const stored = localStorage.getItem(STORAGE_KEY)
        if (stored) {
            const { activeEntry } = get()
            if (!activeEntry) {
                localStorage.removeItem(STORAGE_KEY)
            }
        }
    },

    startTimer: async (taskId, subtaskId) => {
        if (get().isLoading) return false
        set({ isLoading: true })
        try {
            const args = { p_task_id: taskId, p_description: null }
            const { error } = await createClient().rpc('start_timer', subtaskId
                ? { ...args, p_subtask_id: subtaskId }
                : args)
            if (error) throw error
            await get().fetchActiveTimer()
            refreshCallbacks.forEach(cb => cb())
            return true
        } catch (error) {
            console.error('Error starting timer:', error)
            return false
        } finally {
            set({ isLoading: false })
        }
    },

    stopTimer: async () => {
        if (get().isLoading) return false
        set({ isLoading: true })
        try {
            const { error } = await createClient().rpc('stop_timer')
            if (error) throw error
            await get().fetchActiveTimer()
            if (typeof window !== 'undefined') localStorage.removeItem(STORAGE_KEY)
            refreshCallbacks.forEach(cb => cb())
            return true
        } catch (error) {
            console.error('Error stopping timer:', error)
            return false
        } finally {
            set({ isLoading: false })
        }
    },

    pauseTimer: () => {
        const { activeEntry } = get()
        if (!activeEntry) return

        set({ isPaused: true, pausedAt: Date.now() })

        if (typeof window !== 'undefined') {
            const state = get()
            localStorage.setItem(STORAGE_KEY, JSON.stringify({
                activeEntry: state.activeEntry,
                taskTitle: state.taskTitle,
                duration: state.duration,
                isPaused: state.isPaused,
                pausedAt: state.pausedAt
            }))
        }
    },

    resumeTimer: () => {
        const { activeEntry } = get()
        if (!activeEntry) return

        set({ isPaused: false, pausedAt: null })

        if (typeof window !== 'undefined') {
            const state = get()
            localStorage.setItem(STORAGE_KEY, JSON.stringify({
                activeEntry: state.activeEntry,
                taskTitle: state.taskTitle,
                duration: state.duration,
                isPaused: state.isPaused,
                pausedAt: state.pausedAt
            }))
        }
    },

    fetchActiveTimer: async () => {
        const request = ++activeTimerRequest
        const supabase = createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return

        const { data: profile, error: profileError } = await supabase
            .from('profiles')
            .select('active_timer_id')
            .eq('id', user.id)
            .single<Pick<Profile, 'active_timer_id'>>()

        if (profileError || !profile?.active_timer_id) {
            if (!profileError && request === activeTimerRequest) {
                set({ activeEntry: null, taskTitle: null, duration: 0, isPaused: false, pausedAt: null })
            }
            return
        }

        const { data: entry, error } = await supabase
            .from('time_entries')
            .select('*, task:tasks(title)')
            .eq('id', profile.active_timer_id)
            .single<ActiveEntryWithTask>()

        if (error || request !== activeTimerRequest) return
        if (!entry || entry.end_time) {
            set({ activeEntry: null, taskTitle: null, duration: 0, isPaused: false, pausedAt: null })
            return
        }

        const start = new Date(entry.start_time).getTime()
        const now = Date.now()
        const seconds = Math.max(0, Math.floor((now - start) / 1000))

        const unchanged = get().activeEntry?.id === entry.id
        const isPaused = unchanged && get().isPaused
        set({
            activeEntry: entry,
            taskTitle: entry.task?.title ?? null,
            duration: isPaused ? get().duration : seconds,
            isPaused,
            pausedAt: unchanged ? get().pausedAt : null
        })
    },

    tick: () => {
        const { activeEntry, isPaused } = get()
        if (activeEntry && !isPaused) {
            const start = new Date(activeEntry.start_time).getTime()
            const now = Date.now()
            const elapsed = Math.max(0, Math.floor((now - start) / 1000))
            set({ duration: elapsed })
        }
    },

    addManualEntry: async (taskId, durationSeconds, date) => {
        const supabase = createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) throw new Error('Not authenticated')

        const startTime = new Date(date + 'T12:00:00')
        const endTime = new Date(startTime.getTime() + durationSeconds * 1000)

        const { error } = await supabase.rpc('add_manual_time_entry', {
            p_task_id: taskId,
            p_start_time: startTime.toISOString(),
            p_end_time: endTime.toISOString(),
            p_description: null
        })

        if (error) {
            console.error('Error adding manual entry:', error)
            throw error
        }

        refreshCallbacks.forEach(cb => cb())
    },

    adjustTaskDuration: async (taskId, diff, targetDate) => {
        const supabase = createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) throw new Error('Not authenticated')

        const { data: entries, error: fetchError } = await supabase
            .from('time_entries')
            .select('*')
            .eq('task_id', taskId)
            .eq('user_id', user.id)
            .is('subtask_id', null)
            .order('start_time', { ascending: false })

        if (fetchError) {
            console.error('Error fetching entries:', fetchError)
            throw fetchError
        }

        const list = entries ?? []
        const currentTotal = list.reduce((sum, e) => {
            if (!e.end_time) return sum
            const dur = (new Date(e.end_time).getTime() - new Date(e.start_time).getTime()) / 1000
            return sum + Math.max(0, dur)
        }, 0)

        if (Math.abs(diff) < 1) return
        if (-diff > currentTotal + 0.5) {
            throw new Error('Solo se puede reducir el tiempo que has registrado directamente en esta tarea.')
        }

        if (diff > 0) {
            let startTime: Date

            if (targetDate) {
                startTime = new Date(targetDate + 'T12:00:00')
            } else {
                const { data: task } = await supabase
                    .from('tasks')
                    .select('created_at')
                    .eq('id', taskId)
                    .single<Pick<Database['public']['Tables']['tasks']['Row'], 'created_at'>>()

                if (task?.created_at) {
                    startTime = new Date(task.created_at)
                } else {
                    startTime = new Date()
                    startTime.setHours(12, 0, 0, 0)
                }
            }

            const endTime = new Date(startTime.getTime() + diff * 1000)

            const { error: insertError } = await supabase.rpc('add_manual_time_entry', {
                p_task_id: taskId,
                p_start_time: startTime.toISOString(),
                p_end_time: endTime.toISOString(),
                p_description: 'Manual time adjustment (+)'
            })

            if (insertError) {
                console.error('Error adding time:', insertError)
                throw insertError
            }
        } else {
            let remaining = Math.abs(diff)
            const idsToDelete: string[] = []
            let entryToShorten: { id: string; newEndTime: string } | null = null

            for (const entry of list) {
                if (remaining <= 0) break
                if (!entry.end_time) continue

                const entryDuration = (new Date(entry.end_time).getTime() - new Date(entry.start_time).getTime()) / 1000

                if (entryDuration <= remaining) {
                    idsToDelete.push(entry.id)
                    remaining -= entryDuration
                } else {
                    const newEndTime = new Date(
                        new Date(entry.end_time).getTime() - remaining * 1000
                    )
                    entryToShorten = { id: entry.id, newEndTime: newEndTime.toISOString() }
                    remaining = 0
                }
            }

            if (idsToDelete.length > 0) {
                const { error: deleteError } = await supabase
                    .from('time_entries')
                    .delete()
                    .in('id', idsToDelete)

                if (deleteError) {
                    console.error('Error deleting time entries:', deleteError)
                    throw deleteError
                }
            }

            if (entryToShorten) {
                const { error: shortenError } = await supabase
                    .from('time_entries')
                    .update({ end_time: entryToShorten.newEndTime })
                    .eq('id', entryToShorten.id)

                if (shortenError) {
                    console.error('Error shortening time entry:', shortenError)
                    throw shortenError
                }
            }
        }

        refreshCallbacks.forEach(cb => cb())
    }
}))
