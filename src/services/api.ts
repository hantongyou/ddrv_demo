const resolveApiOrigin = () => {
  if (import.meta.env.VITE_API_ORIGIN) {
    return import.meta.env.VITE_API_ORIGIN.replace(/\/$/, '')
  }
  const protocol = window.location.protocol
  const hostname = window.location.hostname || 'localhost'
  const defaultPort = '8080'
  const port = import.meta.env.VITE_API_PORT || defaultPort
  return `${protocol}//${hostname}:${port}`
}

export const API_ORIGIN = resolveApiOrigin()
export const API_BASE_URL = `${API_ORIGIN}/api`

let authToken: string | null = null

export const setAuthToken = (token: string | null) => {
  authToken = token
}

const buildHeaders = (includeJson = false) => {
  const headers: Record<string, string> = {}
  if (includeJson) {
    headers['Content-Type'] = 'application/json'
  }
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`
  }
  return headers
}

export const registerUser = async (username: string, password: string) => {
  const response = await fetch(`${API_BASE_URL}/auth/register`, {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify({ username, password }),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '注册失败')
  }
  return response.json()
}

export const loginUser = async (username: string, password: string) => {
  const response = await fetch(`${API_BASE_URL}/auth/login`, {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify({ username, password }),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '登录失败')
  }
  return response.json()
}

export const getDocument = async (documentId: string) => {
  const response = await fetch(`${API_BASE_URL}/documents/${documentId}`, {
    headers: buildHeaders(),
  })
  if (!response.ok) throw new Error('获取文档失败')
  return response.json()
}

export const updateDocument = async (documentId: string, content?: string, title?: string) => {
  const body: { content?: string; title?: string } = {}
  if (content !== undefined) body.content = content
  if (title !== undefined) body.title = title
  
  const response = await fetch(`${API_BASE_URL}/documents/${documentId}`, {
    method: 'PUT',
    headers: buildHeaders(true),
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error('更新文档失败')
  return response.json()
}

export const updateDocumentTitle = async (documentId: string, title: string) => {
  return updateDocument(documentId, undefined, title)
}

export const createComment = async (
  documentId: string,
  selectedText: string,
  comment: string,
  position: { start: number; end: number },
  parentId?: string
) => {
  const response = await fetch(`${API_BASE_URL}/comments`, {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify({
      document_id: documentId,
      selected_text: selectedText,
      comment,
      position,
      parent_id: parentId || null,
    }),
  })
  if (!response.ok) throw new Error('创建评论失败')
  return response.json()
}

export const replyToComment = async (
  documentId: string,
  parentId: string,
  replyText: string
) => {
  return createComment(documentId, '', replyText, { start: 0, end: 0 }, parentId)
}

export const getComments = async (documentId: string) => {
  const response = await fetch(`${API_BASE_URL}/documents/${documentId}/comments`, {
    headers: buildHeaders(),
  })
  if (!response.ok) throw new Error('获取评论失败')
  return response.json()
}

export const deleteComment = async (commentId: string) => {
  const response = await fetch(`${API_BASE_URL}/comments/${commentId}`, {
    method: 'DELETE',
    headers: buildHeaders(),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '删除评论失败')
  }
  return response.json()
}

export const updateCommentPosition = async (commentId: string, position: { start: number; end: number }) => {
  const response = await fetch(`${API_BASE_URL}/comments/${commentId}/position`, {
    method: 'PUT',
    headers: buildHeaders(true),
    body: JSON.stringify({ position }),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '更新评论位置失败')
  }
  return response.json()
}

export const processWithAI = async (
  documentId: string,
  selectedText: string,
  action: 'rewrite' | 'continue'
) => {
  const response = await fetch(`${API_BASE_URL}/ai/process`, {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify({
      document_id: documentId,
      selected_text: selectedText,
      action,
    }),
  })
  if (!response.ok) {
    const error = await response.json()
    throw new Error(error.detail || 'AI处理失败')
  }
  return response.json()
}

export const deleteDocument = async (documentId: string) => {
  const response = await fetch(`${API_BASE_URL}/documents/${documentId}`, {
    method: 'DELETE',
    headers: buildHeaders(),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '删除文档失败')
  }
  return response.json()
}

export const crossValidateText = async (
  documentId: string,
  payload: {
    selected_text: string
    selection_range?: { start: number; end: number }
    enable_external_search: boolean
    external_search_scope?: string
    enable_data_api: boolean
    data_api_name?: string
    enable_business_system: boolean
    business_system_name?: string
    enable_knowledge_doc: boolean
    knowledge_doc_name?: string
    save_result?: boolean
  }
) => {
  const response = await fetch(`${API_BASE_URL}/cross_validate`, {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify({
      document_id: documentId,
      ...payload,
    }),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '交叉验证失败')
  }
  return response.json()
}

// 分享相关API
export const shareDocument = async (documentId: string, sharedWith: string) => {
  const response = await fetch(`${API_BASE_URL}/documents/${documentId}/share`, {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify({
      document_id: documentId,
      shared_with: sharedWith,
    }),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '分享文档失败')
  }
  return response.json()
}

export const removeShare = async (documentId: string, sharedWith: string) => {
  const response = await fetch(`${API_BASE_URL}/documents/${documentId}/share/${sharedWith}`, {
    method: 'DELETE',
    headers: buildHeaders(),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '取消分享失败')
  }
  return response.json()
}

export const getDocumentShares = async (documentId: string) => {
  const response = await fetch(`${API_BASE_URL}/documents/${documentId}/shares`, {
    headers: buildHeaders(),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '获取分享列表失败')
  }
  return response.json()
}

export const getUsers = async () => {
  const response = await fetch(`${API_BASE_URL}/users`, {
    headers: buildHeaders(),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '获取用户列表失败')
  }
  return response.json()
}

export const generatePrevisitReport = async (
  companyName: string,
  industry?: string,
  requirements?: string,
) => {
  const response = await fetch(`${API_BASE_URL}/previsit_report`, {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify({
      company_name: companyName,
      industry,
      requirements,
    }),
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '生成访前报告失败')
  }

  return response.json()
}

export const downloadPrevisitTemplate = async () => {
  const response = await fetch(`${API_BASE_URL}/previsit_report/template`, {
    headers: buildHeaders(),
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '下载模板失败')
  }

  const blob = await response.blob()
  const url = window.URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = '尽调访前报告批量模板.xlsx'
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.URL.revokeObjectURL(url)
}

export const batchGeneratePrevisitReports = async (
  file: File,
  requirements?: string,
) => {
  const formData = new FormData()
  formData.append('file', file)
  if (requirements && requirements.trim()) {
    formData.append('requirements', requirements.trim())
  }

  const response = await fetch(`${API_BASE_URL}/previsit_report/batch`, {
    method: 'POST',
    headers: buildHeaders(), // 不指定 Content-Type，让浏览器自动设置 multipart/form-data
    body: formData,
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '批量生成访前报告失败')
  }

  return response.json()
}

// 通知相关API
export const getNotifications = async () => {
  const response = await fetch(`${API_BASE_URL}/notifications`, {
    headers: buildHeaders(),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '获取通知失败')
  }
  return response.json()
}

export const getUnreadNotificationCount = async () => {
  const response = await fetch(`${API_BASE_URL}/notifications/unread-count`, {
    headers: buildHeaders(),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '获取未读数量失败')
  }
  return response.json()
}

export const markNotificationAsRead = async (notificationId: string) => {
  const response = await fetch(`${API_BASE_URL}/notifications/${notificationId}/read`, {
    method: 'PUT',
    headers: buildHeaders(),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '标记通知已读失败')
  }
  return response.json()
}

export const markAllNotificationsAsRead = async () => {
  const response = await fetch(`${API_BASE_URL}/notifications/read-all`, {
    method: 'PUT',
    headers: buildHeaders(),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '标记所有通知已读失败')
  }
  return response.json()
}

export const getDocumentAccessibleUsers = async (documentId: string) => {
  const response = await fetch(`${API_BASE_URL}/documents/${documentId}/accessible-users`, {
    headers: buildHeaders(),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '获取可@用户列表失败')
  }
  return response.json()
}

export const informationCheck = async (documentId: string, selectedText?: string) => {
  const url = `${API_BASE_URL}/information-check`
  const headers = buildHeaders(true)
  const body = JSON.stringify({
      document_id: documentId,
      selected_text: selectedText || null,
  })
  
  console.log('信息检核请求:', { 
    url, 
    method: 'POST',
    headers: { ...headers, Authorization: headers.Authorization ? 'Bearer ***' : 'none' }, 
    body 
  })
  
  // 检查认证 token
  if (!authToken) {
    console.warn('警告: 未设置认证 token，请求可能失败')
  }
  
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: headers,
      body: body,
  })
    
    console.log('信息检核响应:', { 
      status: response.status, 
      statusText: response.statusText, 
      ok: response.ok,
      headers: Object.fromEntries(response.headers.entries())
    })
    
  if (!response.ok) {
      let errorMessage = '信息检核失败'
      try {
        const error = await response.json()
        errorMessage = error.detail || error.message || errorMessage
        console.error('信息检核错误响应:', error)
      } catch (e) {
        // 如果无法解析 JSON，使用状态文本
        const text = await response.text().catch(() => '')
        errorMessage = `信息检核失败: ${response.status} ${response.statusText}${text ? ` - ${text.substring(0, 200)}` : ''}`
        console.error('信息检核错误文本:', text)
      }
      throw new Error(errorMessage)
    }
    
    const result = await response.json()
    console.log('信息检核成功:', result)
    return result
  } catch (error: any) {
    console.error('信息检核异常详情:', {
      name: error.name,
      message: error.message,
      stack: error.stack
    })
    
    // 处理网络错误
    if (error.name === 'TypeError' && (error.message.includes('fetch') || error.message.includes('Failed to fetch'))) {
      const detailedError = `网络连接失败，请检查：
1. 后端服务是否运行在 ${API_ORIGIN}
2. 浏览器控制台是否有 CORS 错误
3. 网络连接是否正常
请求 URL: ${url}`
      throw new Error(detailedError)
    }
    // 重新抛出其他错误
    throw error
  }
}

export const robotCommentAction = async (commentId: string, action: 'update' | 'revoke' | 'hide') => {
  const response = await fetch(`${API_BASE_URL}/robot-comment-action`, {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify({
      comment_id: commentId,
      action,
    }),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '操作失败')
  }
  return response.json()
}

export const getCustomerView = async (companyName: string) => {
  const response = await fetch(`${API_BASE_URL}/customer-view/${encodeURIComponent(companyName)}`, {
    headers: buildHeaders(),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '获取客户视图失败')
  }
  return response.json()
}

// 尽调报告助手相关API
export const uploadDiligenceFile = async (categoryId: string, file: File) => {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('category_id', categoryId)

  const response = await fetch(`${API_BASE_URL}/diligence-report/upload`, {
    method: 'POST',
    headers: buildHeaders(), // 不指定 Content-Type，让浏览器自动设置 multipart/form-data
    body: formData,
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '上传文件失败')
  }

  return response.json()
}

export const uploadDiligencePackage = async (file: File) => {
  const formData = new FormData()
  formData.append('file', file)

  const response = await fetch(`${API_BASE_URL}/diligence-report/upload-package`, {
    method: 'POST',
    headers: buildHeaders(),
    body: formData,
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '上传压缩包失败')
  }

  return response.json()
}

export const downloadDiligenceTemplate = async () => {
  const response = await fetch(`${API_BASE_URL}/diligence-report/template`, {
    headers: buildHeaders(),
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '下载模板失败')
  }

  const blob = await response.blob()
  const url = window.URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = '尽调材料模板.zip'
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.URL.revokeObjectURL(url)
}

export const saveDiligenceReport = async (data: {
  customerInfo: any
  fileUploads: Array<{ categoryId: string; fileId: string }>
}) => {
  const response = await fetch(`${API_BASE_URL}/diligence-report/save`, {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify(data),
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '保存尽调报告失败')
  }

  return response.json()
}

export const generateDiligenceReport = async (data: {
  customerInfo: any
  fileUploads: Array<{ categoryId: string; fileId: string }>
}) => {
  const response = await fetch(`${API_BASE_URL}/diligence-report/generate`, {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify(data),
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '生成尽调报告失败')
  }

  return response.json()
}

export const getDiligenceReports = async (groupBy?: 'company' | 'creator' | null) => {
  const baseUrl = `${API_BASE_URL}/diligence-reports`
  const url = groupBy ? `${baseUrl}?group_by=${groupBy}` : baseUrl
  const response = await fetch(url, {
    headers: buildHeaders(true),
  })

  if (!response.ok) {
    throw new Error('获取尽调报告列表失败')
  }

  return response.json()
}

export const autoReviewDiligenceReport = async (documentId: string, requirements?: string) => {
  const response = await fetch(`${API_BASE_URL}/diligence-report/${documentId}/auto-review`, {
    method: 'POST',
    headers: buildHeaders(true),
    body: JSON.stringify({
      requirements: requirements || null,
    }),
  })

  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.detail || '机器初审失败')
  }

  return response.json()
}

