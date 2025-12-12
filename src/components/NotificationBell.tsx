import React, { useState, useEffect, useRef } from 'react'
import { Socket } from 'socket.io-client'
import './NotificationBell.css'
import { getNotifications, getUnreadNotificationCount, markNotificationAsRead, markAllNotificationsAsRead } from '../services/api'

interface Notification {
  id: string
  user_id: string
  document_id: string
  document_title: string
  notification_type: string
  message: string
  is_read: number
  created_at: string
}

interface NotificationBellProps {
  onNotificationClick: (documentId: string) => void
  socket?: Socket | null
}

const NotificationBell: React.FC<NotificationBellProps> = ({ onNotificationClick, socket }) => {
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [isOpen, setIsOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  const fetchNotifications = async () => {
    try {
      const data = await getNotifications()
      setNotifications(data.notifications || [])
    } catch (error) {
      console.error('获取通知失败:', error)
    }
  }

  const fetchUnreadCount = async () => {
    try {
      const data = await getUnreadNotificationCount()
      setUnreadCount(data.unread_count || 0)
    } catch (error) {
      console.error('获取未读数量失败:', error)
    }
  }

  useEffect(() => {
    fetchNotifications()
    fetchUnreadCount()
    
    // 每30秒刷新一次
    const interval = setInterval(() => {
      fetchNotifications()
      fetchUnreadCount()
    }, 30000)
    
    // 监听WebSocket实时通知
    if (socket) {
      const handleNewNotification = (data: {
        notification_id: string
        message: string
        document_id: string
        document_title: string
        created_at: string
      }) => {
        // 添加新通知到列表顶部
        const newNotification: Notification = {
          id: data.notification_id,
          user_id: '',
          document_id: data.document_id,
          document_title: data.document_title,
          notification_type: 'document_shared',
          message: data.message,
          is_read: 0,
          created_at: data.created_at
        }
        setNotifications(prev => [newNotification, ...prev])
        setUnreadCount(prev => prev + 1)
      }
      
      socket.on('new_notification', handleNewNotification)
      
      return () => {
        socket.off('new_notification', handleNewNotification)
        clearInterval(interval)
      }
    }
    
    return () => clearInterval(interval)
  }, [socket])

  // 点击外部关闭下拉菜单
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isOpen])

  const handleNotificationClick = async (notification: Notification) => {
    if (notification.is_read === 0) {
      try {
        await markNotificationAsRead(notification.id)
        setNotifications(prev => 
          prev.map(n => n.id === notification.id ? { ...n, is_read: 1 } : n)
        )
        setUnreadCount(prev => Math.max(0, prev - 1))
      } catch (error) {
        console.error('标记通知已读失败:', error)
      }
    }
    setIsOpen(false)
    onNotificationClick(notification.document_id)
  }

  const handleMarkAllAsRead = async () => {
    try {
      await markAllNotificationsAsRead()
      setNotifications(prev => prev.map(n => ({ ...n, is_read: 1 })))
      setUnreadCount(0)
    } catch (error) {
      console.error('标记所有通知已读失败:', error)
    }
  }

  const formatTime = (dateString: string) => {
    const date = new Date(dateString)
    const now = new Date()
    const diff = now.getTime() - date.getTime()
    const minutes = Math.floor(diff / 60000)
    const hours = Math.floor(diff / 3600000)
    const days = Math.floor(diff / 86400000)
    
    if (minutes < 1) return '刚刚'
    if (minutes < 60) return `${minutes}分钟前`
    if (hours < 24) return `${hours}小时前`
    if (days < 7) return `${days}天前`
    return date.toLocaleDateString('zh-CN')
  }

  const unreadNotifications = notifications.filter(n => n.is_read === 0)

  return (
    <div className="notification-bell-container" ref={dropdownRef}>
      <button 
        className="notification-bell-btn"
        onClick={() => setIsOpen(!isOpen)}
        aria-label="通知"
      >
        <svg 
          width="24" 
          height="24" 
          viewBox="0 0 24 24" 
          fill="none" 
          stroke="currentColor" 
          strokeWidth="2"
        >
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="notification-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>
        )}
      </button>
      
      {isOpen && (
        <div className="notification-dropdown">
          <div className="notification-header">
            <h3>消息通知</h3>
            {unreadNotifications.length > 0 && (
              <button 
                className="mark-all-read-btn"
                onClick={handleMarkAllAsRead}
              >
                全部已读
              </button>
            )}
          </div>
          
          <div className="notification-list">
            {notifications.length === 0 ? (
              <div className="notification-empty">暂无通知</div>
            ) : (
              notifications.map(notification => (
                <div
                  key={notification.id}
                  className={`notification-item ${notification.is_read === 0 ? 'unread' : ''}`}
                  onClick={() => handleNotificationClick(notification)}
                >
                  <div className="notification-content">
                    <div className="notification-message">{notification.message}</div>
                    <div className="notification-meta">
                      <span className="notification-document">{notification.document_title}</span>
                      <span className="notification-time">{formatTime(notification.created_at)}</span>
                    </div>
                  </div>
                  {notification.is_read === 0 && (
                    <div className="notification-dot"></div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default NotificationBell

