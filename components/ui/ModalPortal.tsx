'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

let openDialogs = 0
let previousOverflow = ''

/** Keep fixed dialogs outside transformed/scrolling page ancestors. */
export function ModalPortal({ children }: { children: ReactNode }) {
    const [mounted, setMounted] = useState(false)

    useEffect(() => {
        setMounted(true)
        if (openDialogs++ === 0) {
            previousOverflow = document.body.style.overflow
            document.body.style.overflow = 'hidden'
        }
        return () => {
            if (--openDialogs === 0) document.body.style.overflow = previousOverflow
        }
    }, [])

    return mounted ? createPortal(children, document.body) : null
}
