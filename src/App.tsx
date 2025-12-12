import React, { useState, useEffect, useCallback, useRef } from 'react'
import { io, Socket } from 'socket.io-client'
import DocumentEditor from './components/DocumentEditor'
import DocumentList from './components/DocumentList'
import DiligenceReportList from './components/DiligenceReportList'
import DueDiligenceAssistant from './components/DueDiligenceAssistant'
import DueDiligenceReportAssistant from './components/DueDiligenceReportAssistant'
import NotificationBell from './components/NotificationBell'
import CustomerOverview from './components/CustomerOverview'
import './App.css'
import {
  loginUser,
  registerUser,
  setAuthToken,
  deleteDocument,
  getDiligenceReports,
  API_BASE_URL,
  API_ORIGIN,
} from './services/api'

function App() {
  const [currentDocId, setCurrentDocId] = useState<string | null>(null)
  const [documents, setDocuments] = useState<any[]>([])
  const [groupedDocuments, setGroupedDocuments] = useState<Record<string, any[]>>({})
  const [groupBy, setGroupBy] = useState<'company' | 'creator' | null>(null)
  const [diligenceReports, setDiligenceReports] = useState<any[]>([])
  const [groupedDiligenceReports, setGroupedDiligenceReports] = useState<Record<string, any[]>>({})
  const [diligenceGroupBy, setDiligenceGroupBy] = useState<'company' | 'creator' | null>(null)
  const [activePage, setActivePage] = useState<'assistant' | 'documents' | 'overview' | 'report' | 'diligence-reports'>('assistant')
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login')
  const [authForm, setAuthForm] = useState({ username: '', password: '' })
  const [authError, setAuthError] = useState<string | null>(null)
  const [authToken, setAuthTokenState] = useState<string | null>(() => localStorage.getItem('authToken'))
  const [currentUser, setCurrentUser] = useState<string | null>(() => localStorage.getItem('currentUser'))
  const notificationSocketRef = useRef<Socket | null>(null)

  const isAuthenticated = Boolean(authToken)

  const fetchDocuments = useCallback(async (groupByParam: 'company' | 'creator' | null = null) => {
    if (!authToken) return
    try {
      const baseUrl = `${API_BASE_URL}/documents`
      const url = groupByParam ? `${baseUrl}?group_by=${groupByParam}` : baseUrl
      const response = await fetch(url, {
        headers: authToken
          ? {
              Authorization: `Bearer ${authToken}`,
            }
          : {},
      })
      const data = await response.json()
      if (data.grouped) {
        setGroupedDocuments(data.grouped)
        setDocuments([])
      } else {
        setDocuments(data.documents || [])
        setGroupedDocuments({})
      }
    } catch (error) {
      console.error('获取文档列表失败:', error)
    }
  }, [authToken])

  const fetchDiligenceReports = useCallback(async (groupByParam: 'company' | 'creator' | null = null) => {
    if (!authToken) return
    try {
      const data = await getDiligenceReports(groupByParam)
      if (data.grouped) {
        setGroupedDiligenceReports(data.grouped)
        setDiligenceReports([])
      } else {
        setDiligenceReports(data.documents || [])
        setGroupedDiligenceReports({})
      }
    } catch (error) {
      console.error('获取尽调报告列表失败:', error)
    }
  }, [authToken])

  const handleGroupByChange = useCallback((newGroupBy: 'company' | 'creator' | null) => {
    setGroupBy(newGroupBy)
    fetchDocuments(newGroupBy)
  }, [fetchDocuments])

  const handleDiligenceGroupByChange = useCallback((newGroupBy: 'company' | 'creator' | null) => {
    setDiligenceGroupBy(newGroupBy)
    fetchDiligenceReports(newGroupBy)
  }, [fetchDiligenceReports])

  useEffect(() => {
    const handler = () => setActivePage('overview')
    window.addEventListener('navigate_to_overview', handler)
    return () => window.removeEventListener('navigate_to_overview', handler)
  }, [])

  useEffect(() => {
    setAuthToken(authToken)
    if (authToken && currentUser) {
      // 初次加载或刷新时，根据当前分组条件拉取文档列表
      fetchDocuments(groupBy)
      fetchDiligenceReports(diligenceGroupBy)
      
      // 建立WebSocket连接以接收通知
      const socket = io(API_ORIGIN)
      notificationSocketRef.current = socket
      
      socket.on('connect', () => {
        socket.emit('join_user_room', { username: currentUser })
      })
      
      return () => {
        if (socket) {
          socket.disconnect()
        }
      }
    } else {
      setDocuments([])
      setGroupedDocuments({})
      setDiligenceReports([])
      setGroupedDiligenceReports({})
      setCurrentDocId(null)
      // 断开WebSocket连接
      if (notificationSocketRef.current) {
        notificationSocketRef.current.disconnect()
        notificationSocketRef.current = null
      }
    }
  }, [authToken, currentUser, fetchDocuments, fetchDiligenceReports, groupBy, diligenceGroupBy])

  const handleCreateDocument = async () => {
    if (!authToken) return
    const companyName = prompt('请输入公司名称：')
    if (!companyName || !companyName.trim()) {
      return // 用户取消或未输入
    }
    try {
      const response = await fetch(`${API_BASE_URL}/documents`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          title: '', // 留空，后端会自动生成格式：公司名-访前报告-创建时间
          content: '',
          company_name: companyName.trim(),
        }),
      })
      const newDoc = await response.json()
      fetchDocuments(groupBy)  // 刷新列表以保持分组状态
      setCurrentDocId(newDoc.id)
    } catch (error) {
      console.error('创建文档失败:', error)
      alert('创建文档失败，请重试')
    }
  }

  const handleDeleteDocument = async (docId: string) => {
    if (!authToken) return
    try {
      await deleteDocument(docId)
      // 如果删除的是当前打开的文档，关闭编辑器
      if (currentDocId === docId) {
        setCurrentDocId(null)
      }
      // 刷新列表
      fetchDocuments(groupBy)
    } catch (error: any) {
      console.error('删除文档失败:', error)
      alert(error.message || '删除文档失败，请重试')
    }
  }

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setAuthError(null)
    const { username, password } = authForm
    if (!username.trim() || !password.trim()) {
      setAuthError('请输入用户名和密码')
      return
    }
    try {
      if (authMode === 'register') {
        await registerUser(username.trim(), password)
      }
      const loginResult = await loginUser(username.trim(), password)
      setAuthTokenState(loginResult.token)
      setAuthToken(loginResult.token)
      setCurrentUser(loginResult.username)
      localStorage.setItem('authToken', loginResult.token)
      localStorage.setItem('currentUser', loginResult.username)
      setAuthForm({ username: '', password: '' })
      fetchDocuments()
      // 登录成功后默认进入"访前报告助手应用"页面
      setActivePage('assistant')
    } catch (error: any) {
      setAuthError(error.message || '认证失败')
    }
  }

  const handleLogout = () => {
    setAuthTokenState(null)
    setAuthToken(null)
    setCurrentUser(null)
    localStorage.removeItem('authToken')
    localStorage.removeItem('currentUser')
    setDocuments([])
    setCurrentDocId(null)
    setActivePage('assistant')
  }

  const renderAuthForm = () => (
    <div className="auth-container">
      <div className="auth-card">
        <div className="auth-toggle">
          <button
            className={authMode === 'login' ? 'auth-toggle-btn active' : 'auth-toggle-btn'}
            onClick={() => {
              setAuthMode('login')
              setAuthError(null)
            }}
          >
            登录
          </button>
          <button
            className={authMode === 'register' ? 'auth-toggle-btn active' : 'auth-toggle-btn'}
            onClick={() => {
              setAuthMode('register')
              setAuthError(null)
            }}
          >
            注册
          </button>
        </div>
        <form className="auth-form" onSubmit={handleAuthSubmit}>
          <input
            className="auth-input"
            placeholder="用户名"
            value={authForm.username}
            onChange={(e) => setAuthForm({ ...authForm, username: e.target.value })}
          />
          <input
            className="auth-input"
            placeholder="密码"
            type="password"
            value={authForm.password}
            onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
          />
          {authError && <div className="auth-error">{authError}</div>}
          <button className="auth-submit-btn" type="submit">
            {authMode === 'login' ? '登录' : '注册'}
          </button>
        </form>
      </div>
    </div>
  )

  return (
    <div className="app">
      <header className="app-header">
        <h1>智能访前报告助手</h1>
        {isAuthenticated ? (
          <div className="user-controls">
            <span className="user-name">欢迎，{currentUser}</span>
            <NotificationBell 
              socket={notificationSocketRef.current}
              onNotificationClick={(documentId) => {
                setCurrentDocId(documentId)
                setActivePage('documents')
              }}
            />
            <button
              className="pending-btn"
              onClick={() => {
                setActivePage('documents')
              }}
              title="查看待处理流程，进入已保存的尽调报告"
            >
              待处理流程
            </button>
            <button className="create-btn" onClick={handleCreateDocument}>
              新建文档
            </button>
            <button className="logout-btn" onClick={handleLogout}>
              退出登录
            </button>
          </div>
        ) : (
          <div className="user-controls">
            <span className="user-name">请先登录以编辑文档</span>
          </div>
        )}
      </header>
      {isAuthenticated ? (
        <div className="app-content">
          <aside className="app-sidebar">
            <div className="app-sidebar-title">功能导航</div>
            <button
              className={
                activePage === 'overview'
                  ? 'app-sidebar-item active'
                  : 'app-sidebar-item'
              }
              onClick={() => setActivePage('overview')}
            >
              客户综合视图
            </button>
            <button
              className={
                activePage === 'documents'
                  ? 'app-sidebar-item active'
                  : 'app-sidebar-item'
              }
              onClick={() => setActivePage('documents')}
            >
              访前报告管理
            </button>
            <button
              className={
                activePage === 'assistant'
                  ? 'app-sidebar-item active'
                  : 'app-sidebar-item'
              }
              onClick={() => setActivePage('assistant')}
            >
              访前报告助手应用
            </button>
            <button
              className={
                activePage === 'report'
                  ? 'app-sidebar-item active'
                  : 'app-sidebar-item'
              }
              onClick={() => setActivePage('report')}
            >
              尽调报告助手
            </button>
            <button
              className={
                activePage === 'diligence-reports'
                  ? 'app-sidebar-item active'
                  : 'app-sidebar-item'
              }
              onClick={() => setActivePage('diligence-reports')}
            >
              尽调报告管理
            </button>
          </aside>
          <div className="app-main">
            {activePage === 'assistant' && (
              <DueDiligenceAssistant
                onReportCreated={(docId) => {
                  setCurrentDocId(docId)
                  setActivePage('documents')
                }}
                onAfterCreate={() => fetchDocuments(groupBy)}
              />
            )}
            {activePage === 'documents' && (
              <>
                <DocumentList
                  documents={documents}
                  grouped={groupedDocuments}
                  groupBy={groupBy}
                  currentDocId={currentDocId}
                  onSelectDoc={(docId) => setCurrentDocId(docId)}
                  onRefresh={() => fetchDocuments(groupBy)}
                  onGroupByChange={handleGroupByChange}
                  onDeleteDoc={handleDeleteDocument}
                />
                <div className="editor-container">
                  {currentDocId ? (
                    <DocumentEditor
                      documentId={currentDocId}
                      onClose={() => setCurrentDocId(null)}
                      onTitleUpdate={fetchDocuments}
                    />
                  ) : (
                    <div className="empty-state">
                      <p>请选择一个文档或创建新文档</p>
                    </div>
                  )}
                </div>
              </>
            )}
            {activePage === 'overview' && <CustomerOverview />}
            {activePage === 'report' && (
              <DueDiligenceReportAssistant
                onReportCreated={(docId) => {
                  setCurrentDocId(docId)
                  setActivePage('diligence-reports')
                }}
                onAfterCreate={() => fetchDiligenceReports(diligenceGroupBy)}
              />
            )}
            {activePage === 'diligence-reports' && (
              <>
                <DiligenceReportList
                  documents={diligenceReports}
                  grouped={groupedDiligenceReports}
                  groupBy={diligenceGroupBy}
                  currentDocId={currentDocId}
                  onSelectDoc={(docId) => setCurrentDocId(docId)}
                  onRefresh={() => fetchDiligenceReports(diligenceGroupBy)}
                  onGroupByChange={handleDiligenceGroupByChange}
                  onDeleteDoc={handleDeleteDocument}
                />
                <div className="editor-container">
                  {currentDocId ? (
                    <DocumentEditor
                      documentId={currentDocId}
                      onClose={() => setCurrentDocId(null)}
                      onTitleUpdate={() => fetchDiligenceReports(diligenceGroupBy)}
                    />
                  ) : (
                    <div className="empty-state">
                      <p>请选择一个文档或创建新文档</p>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        renderAuthForm()
      )}
    </div>
  )
}

export default App

