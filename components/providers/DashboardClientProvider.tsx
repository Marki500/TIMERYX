'use client'

import { useEffect } from 'react'
import { DndProvider } from 'react-dnd'
import { HTML5Backend } from 'react-dnd-html5-backend'
import { useUserStore } from '@/stores/useUserStore'
import { useProjectStore } from '@/stores/useProjectStore'
import { useTimerStore, registerTimerRefresh } from '@/stores/useTimerStore'
import { useTaskStore } from '@/stores/useTaskStore'
import { useDashboardStore } from '@/stores/useDashboardStore'
import { ToastContainer } from '@/components/ui/ToastContainer'
import { FloatingDock } from '@/components/layout/FloatingDock'
import { ActiveTimer } from '@/components/timer/ActiveTimer'
import { CreateTaskDialog } from '@/components/tasks/CreateTaskDialog'
import { TaskSubtasksDialog } from '@/components/tasks/TaskSubtasks'
import { createClient } from '@/lib/supabase/client'

export function DashboardClientProvider({
    children,
    initialProfile,
    initialWorkspaces,
    initialWorkspaceData
}: {
    children: React.ReactNode
    initialProfile: any
    initialWorkspaces: any[]
    initialWorkspaceData: any | null // { workspace, role }
}) {
    const {
        setProfile,
        setWorkspaces,
        setCurrentWorkspace,
        setCurrentRole,
        currentWorkspace
    } = useUserStore()

    const { fetchProjects } = useProjectStore()
    const { fetchActiveTimer, loadFromStorage } = useTimerStore()

    // Load active timer once on mount (avoids duplicate fetches from TimerBar + ActiveTimer)
    useEffect(() => {
        loadFromStorage()
    }, []) // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        return registerTimerRefresh(refreshTaskTimes)
    }, [])

    // Realtime: sync timer when another device (e.g. mobile app) changes it
    useEffect(() => {
        const supabase = createClient()
        let channel: ReturnType<typeof supabase.channel> | undefined
        let disposed = false

        supabase.auth.getUser().then(({ data: { user } }) => {
            if (!user || disposed) return

            channel = supabase
                .channel('timer-sync')
                .on('postgres_changes', {
                    event: 'UPDATE',
                    schema: 'public',
                    table: 'profiles',
                    filter: `id=eq.${user.id}`,
                }, async () => {
                    if (useTimerStore.getState().isLoading) return
                    const previousId = useTimerStore.getState().activeEntry?.id
                    await fetchActiveTimer()
                    if (!disposed && previousId !== useTimerStore.getState().activeEntry?.id) refreshTaskTimes()
                })
                .subscribe()

        })
        return () => {
            disposed = true
            if (channel) void supabase.removeChannel(channel)
        }
    }, [fetchActiveTimer])

    // Hydrate store on mount with server data
    useEffect(() => {
        if (initialProfile) setProfile(initialProfile)

        if (initialWorkspaces && initialWorkspaces.length > 0) {
            setWorkspaces(initialWorkspaces)

            // Only set if not already set by hydration persistence
            if (!currentWorkspace && initialWorkspaceData) {
                setCurrentWorkspace(initialWorkspaceData.workspace)
                setCurrentRole(initialWorkspaceData.role)
            }
        }
    }, [])

    // Fetch projects when current workspace changes
    useEffect(() => {
        if (currentWorkspace?.id) {
            fetchProjects(currentWorkspace.id)
        }
    }, [currentWorkspace?.id, fetchProjects])

    return (
        <DndProvider backend={HTML5Backend}>
            {children}
            {/* Unified Floating Dock */}
            <FloatingDock />

            {/* Floating Active Timer */}
            <ActiveTimer />

            {/* Global Modals */}
            <CreateTaskDialog />
            <TaskSubtasksDialog />

            {/* Toast Notifications */}
            <ToastContainer />
        </DndProvider>
    )
}

function refreshTaskTimes() {
    const taskStore = useTaskStore.getState()
    void taskStore.fetchTasks(taskStore.currentProjectId || undefined)
    useDashboardStore.getState().triggerRefresh()
}
