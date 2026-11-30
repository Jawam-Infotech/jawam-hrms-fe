import { useEffect } from 'react'

export default function useModalDismiss(isOpen, onClose, disabled = false) {
  useEffect(() => {
    if (!isOpen) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !disabled) onClose?.()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [disabled, isOpen, onClose])
}
