import React, { useEffect, useRef } from 'react'
import './ContextMenu.css'

interface ContextMenuProps {
  x: number
  y: number
  onClose: () => void
  onRewrite: () => void
  onContinue: () => void
  onComment: () => void
  onCrossValidate: () => void
  onInformationCheck?: () => void
}

const ContextMenu: React.FC<ContextMenuProps> = ({
  x,
  y,
  onClose,
  onRewrite,
  onContinue,
  onComment,
  onCrossValidate,
  onInformationCheck,
}) => {
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose()
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [onClose])

  return (
    <div
      ref={menuRef}
      className="context-menu"
      style={{ left: `${x}px`, top: `${y}px` }}
    >
      <div className="context-menu-item" onClick={onRewrite}>
        <span>改写</span>
      </div>
      <div className="context-menu-item" onClick={onContinue}>
        <span>续写</span>
      </div>
      <div className="context-menu-item" onClick={onComment}>
        <span>添加评论</span>
      </div>
      <div className="context-menu-item" onClick={onCrossValidate}>
        <span>交叉验证</span>
      </div>
      {onInformationCheck && (
        <div className="context-menu-item" onClick={onInformationCheck}>
          <span>信息检核</span>
        </div>
      )}
    </div>
  )
}

export default ContextMenu

