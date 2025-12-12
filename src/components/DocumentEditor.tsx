import React, { useState, useEffect, useRef } from 'react'
import ReactQuill from 'react-quill'
import 'react-quill/dist/quill.snow.css'
import { io, Socket } from 'socket.io-client'
import ContextMenu from './ContextMenu'
import CommentPanel from './CommentPanel'
import {
  getDocument,
  updateDocument,
  updateDocumentTitle,
  createComment,
  replyToComment,
  getComments,
  processWithAI,
  shareDocument,
  removeShare,
  getDocumentShares,
  getUsers,
  crossValidateText,
  getDocumentAccessibleUsers,
  informationCheck,
  robotCommentAction,
  deleteComment,
  updateCommentPosition,
  autoReviewDiligenceReport,
  API_ORIGIN,
} from '../services/api'
import './DocumentEditor.css'
import Quill from 'quill'
// @ts-ignore
import 'quill-table/src/css/quill.table.css'
import { initQuillTable } from '../utils/quillTableInit'
import { parseCitations, generateMockCitation } from '../utils/citationParser'

interface DocumentEditorProps {
  documentId: string
  onClose: () => void
  onTitleUpdate?: () => void
}

interface Comment {
  id: string
  index?: number
  selected_text?: string
  comment: string
  position?: { start: number; end: number }
  created_at: string
  replies?: Comment[]
  parent_id?: string
  username?: string
}

interface CrossValidationOptionsState {
  externalSearch: { enabled: boolean; scope: string }
  dataApi: { enabled: boolean; name: string }
  businessSystem: { enabled: boolean; name: string }
  knowledgeDoc: { enabled: boolean; name: string }
}

const DocumentEditor: React.FC<DocumentEditorProps> = ({ documentId, onClose, onTitleUpdate }) => {
  const [content, setContent] = useState('')
  const [title, setTitle] = useState('')
  const [comments, setComments] = useState<Comment[]>([])
  const [selectedText, setSelectedText] = useState('')
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null)
  const [showCommentInput, setShowCommentInput] = useState(false)
  const [commentText, setCommentText] = useState('')
  const [selectionRange, setSelectionRange] = useState<{ start: number; end: number } | null>(null)
  const [isEditingTitle, setIsEditingTitle] = useState(false)
  const [editingTitle, setEditingTitle] = useState('')
  const [hoveredComment, setHoveredComment] = useState<Comment | null>(null)
  const [hoveredCitation, setHoveredCitation] = useState<{ number: number; content: string; x: number; y: number } | null>(null)
  const [showShareDialog, setShowShareDialog] = useState(false)
  const [shares, setShares] = useState<Array<{ id: string; shared_with: string; shared_by: string; created_at: string }>>([])
  const [availableUsers, setAvailableUsers] = useState<Array<{ username: string }>>([])
  const [selectedUser, setSelectedUser] = useState('')
  const [documentCreator, setDocumentCreator] = useState('')
  const currentUser = useState<string | null>(() => localStorage.getItem('currentUser'))[0]
  const [autoReviewLoading, setAutoReviewLoading] = useState(false)
  const [isDiligenceDoc, setIsDiligenceDoc] = useState(false)
  const [mentionUsers, setMentionUsers] = useState<Array<{ username: string }>>([])
  const [showMentionList, setShowMentionList] = useState(false)
  const [mentionSearchText, setMentionSearchText] = useState('')
  const [mentionListPosition, setMentionListPosition] = useState({ top: 0, left: 0 })
  const commentTextareaRef = useRef<HTMLTextAreaElement>(null)
  const [showCrossValidateModal, setShowCrossValidateModal] = useState(false)
  const [crossValidationOptions, setCrossValidationOptions] = useState<CrossValidationOptionsState>({
    externalSearch: { enabled: true, scope: '' },
    dataApi: { enabled: false, name: '' },
    businessSystem: { enabled: false, name: '' },
    knowledgeDoc: { enabled: false, name: '' },
  })
  const [crossValidationResult, setCrossValidationResult] = useState('')
  const [isCrossValidating, setIsCrossValidating] = useState(false)
  const [isSavingCrossResult, setIsSavingCrossResult] = useState(false)
  const [pendingRobotAction, setPendingRobotAction] = useState<{ commentId: string; action: 'update' | 'revoke' } | null>(null)
  const [isRobotActionProcessing, setIsRobotActionProcessing] = useState(false)
  const socketRef = useRef<Socket | null>(null)
  const quillRef = useRef<ReactQuill>(null)
  const titleInputRef = useRef<HTMLInputElement>(null)
  const contentLoadedRef = useRef(false) // 跟踪内容是否已加载
  const isProgrammaticUpdateRef = useRef(false)
  const citationsRef = useRef<Map<number, string>>(new Map())
  const hoverTimeoutRef = useRef<number | null>(null)
  const tooltipRef = useRef<HTMLDivElement | null>(null)
  const isHoveringCommentRef = useRef(false) // 跟踪是否正在悬停评论
  const checkCommentsTimeoutRef = useRef<number | null>(null) // 防抖检查评论的定时器

  useEffect(() => {
    // 重置内容加载状态
    contentLoadedRef.current = false
    
    // 注册标准 HTML 表格标签，防止被 Quill 过滤
    const registerStandardTableTags = () => {
      try {
        const Block = Quill.import('blots/block')
        const Container = Quill.import('blots/container')
        
        // 注册 table 作为容器
        class TableBlot extends Container {
          static blotName = 'table'
          static tagName = 'table'
          static className = 'ql-table'
          
          static create(value: any) {
            const node = super.create()
            if (typeof value === 'object' && value.innerHTML) {
              node.innerHTML = value.innerHTML
            } else if (typeof value === 'string') {
              node.innerHTML = value
            }
            return node
          }
          
          static formats(node: HTMLElement) {
            return {
              innerHTML: node.innerHTML
            }
          }
        }
        
        // 注册 tr
        class TableRowBlot extends Container {
          static blotName = 'tr'
          static tagName = 'tr'
        }
        
        // 注册 td
        class TableCellBlot extends Block {
          static blotName = 'td'
          static tagName = 'td'
        }
        
        // 注册 th
        class TableHeaderBlot extends Block {
          static blotName = 'th'
          static tagName = 'th'
        }
        
        // 注册 tbody
        class TableBodyBlot extends Container {
          static blotName = 'tbody'
          static tagName = 'tbody'
        }
        
        // 注册 thead
        class TableHeadBlot extends Container {
          static blotName = 'thead'
          static tagName = 'thead'
        }
        
        // 只在未注册时注册
        try {
          Quill.register(TableBlot, true)
          Quill.register(TableRowBlot, true)
          Quill.register(TableCellBlot, true)
          Quill.register(TableHeaderBlot, true)
          Quill.register(TableBodyBlot, true)
          Quill.register(TableHeadBlot, true)
          console.log('标准 HTML 表格标签已注册')
        } catch (e) {
          console.warn('表格标签可能已注册:', e)
        }
      } catch (error) {
        console.warn('注册标准表格标签失败:', error)
      }
    }
    
    // 确保表格模块已注册
    const setupTableModule = async () => {
      const success = await initQuillTable()
      if (success) {
        console.log('表格模块已就绪')
      }
      // 注册标准 HTML 表格标签
      registerStandardTableTags()
    }
    setupTableModule()
    
    // 先加载文档内容
    loadDocument()
    loadComments()
    connectWebSocket()

    // 监听全局鼠标事件，防止从评论区移回编辑器时触发焦点变化
    const handleDocumentMouseMove = (e: MouseEvent) => {
      const target = e.target as HTMLElement
      const isInCommentPanel = target.closest('.comment-panel')
      const quill = quillRef.current?.getEditor()
      
      if (isInCommentPanel && quill) {
        // 如果鼠标在评论区，确保编辑器失去焦点
        const editorElement = quill.root
        if (document.activeElement === editorElement) {
          editorElement.blur()
        }
      }
    }

    // 监听键盘事件，防止在悬停评论时误触发
    const handleDocumentKeyDown = (e: KeyboardEvent) => {
      // 如果正在悬停评论，阻止某些键盘事件
      if (isHoveringCommentRef.current) {
        const target = e.target as HTMLElement
        // 如果焦点在编辑器上，且是Enter键，阻止默认行为
        if (target.closest('.ql-editor') && e.key === 'Enter') {
          e.preventDefault()
          e.stopPropagation()
        }
      }
    }

    // 监听编辑器焦点事件
    const handleEditorFocus = () => {
      // 如果正在悬停评论，立即移除焦点
      if (isHoveringCommentRef.current) {
        const quill = quillRef.current?.getEditor()
        if (quill) {
          quill.root.blur()
        }
      }
    }

    document.addEventListener('mousemove', handleDocumentMouseMove)
    document.addEventListener('keydown', handleDocumentKeyDown, true)
    
    // 延迟添加编辑器焦点事件监听，确保quill已初始化
    setTimeout(() => {
      const quill = quillRef.current?.getEditor()
      if (quill) {
        const editorElement = quill.root
        editorElement.addEventListener('focus', handleEditorFocus, true)
      }
    }, 100)

    return () => {
      if (socketRef.current) {
        socketRef.current.disconnect()
      }
      // 清理时重置加载状态
      contentLoadedRef.current = false
      document.removeEventListener('mousemove', handleDocumentMouseMove)
      document.removeEventListener('keydown', handleDocumentKeyDown, true)
      
      // 清理编辑器焦点事件监听
      const quill = quillRef.current?.getEditor()
      if (quill) {
        const editorElement = quill.root
        editorElement.removeEventListener('focus', handleEditorFocus, true)
      }
      // 清理检查评论的定时器
      if (checkCommentsTimeoutRef.current) {
        clearTimeout(checkCommentsTimeoutRef.current)
      }
    }
  }, [documentId])

  useEffect(() => {
    const quill = quillRef.current?.getEditor()
    if (!quill || !contentLoadedRef.current) return

    // 只在有 hoveredComment 时才处理高亮
    if (hoveredComment && hoveredComment.position) {
      isHoveringCommentRef.current = true
      const { start, end } = hoveredComment.position
      const length = quill.getLength()
      
      // 确保位置有效
      if (start >= 0 && end <= length && start < end) {
        // 保存当前选择状态
        const currentSelection = quill.getSelection(true)
        const editorElement = quill.root
        const hadFocus = document.activeElement === editorElement
        
        // 只清除临时高亮（backgroundColor），不影响其他格式和评论高亮
        // 使用更精确的方式，只清除临时高亮背景色
        try {
          // 获取当前格式，只清除背景色
          quill.formatText(start, end - start, {
            backgroundColor: '#ffff00',
            color: '#000000'
          }, 'user')
        } catch (e) {
          console.warn('高亮评论位置失败:', e)
        }
        
        // 恢复用户的选择状态（如果有的话）
        if (currentSelection && currentSelection.index !== null) {
          requestAnimationFrame(() => {
            try {
              quill.setSelection(currentSelection.index, currentSelection.length || 0, 'silent')
            } catch (e) {
              // 如果恢复选择失败，忽略
            }
          })
        }
        
        // 使用更安全的方式滚动，不改变选择范围，不触发焦点变化
        requestAnimationFrame(() => {
          try {
            if (editorElement) {
              // 获取目标位置的DOM节点
              const [line] = quill.getLine(start)
              if (line && line.domNode) {
                // 滚动到目标节点，但不改变焦点
                const scrollContainer = editorElement.closest('.ql-container') || editorElement.parentElement
                if (scrollContainer) {
                  const nodeRect = line.domNode.getBoundingClientRect()
                  const containerRect = scrollContainer.getBoundingClientRect()
                  
                  // 只在节点不在可视区域时才滚动
                  if (nodeRect.top < containerRect.top || nodeRect.bottom > containerRect.bottom) {
                    line.domNode.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' })
                  }
                }
              }
              
              // 如果之前没有焦点，确保现在也没有焦点，避免触发键盘事件
              if (!hadFocus && document.activeElement === editorElement) {
                editorElement.blur()
              }
            }
          } catch (e) {
            // 如果滚动失败，忽略
          }
        })
      }
    } else if (!hoveredComment) {
      isHoveringCommentRef.current = false
      // 如果没有 hoveredComment，只清除临时高亮背景色，不影响评论高亮和其他格式
      // 不执行任何操作，让评论高亮保持原样
    }
  }, [hoveredComment])

  // 处理角标悬停事件和动态标记角标
  useEffect(() => {
    if (!contentLoadedRef.current) return
    
    const quill = quillRef.current?.getEditor()
    if (!quill) return
    
    const editorElement = quill.root
    if (!editorElement) return
    
    // 函数：标记角标文本（处理 [^n] 格式）
    const markCitations = () => {
      const walker = document.createTreeWalker(
        editorElement,
        NodeFilter.SHOW_TEXT,
        null
      )
      
      const textNodes: Text[] = []
      let node
      while ((node = walker.nextNode())) {
        if (node.nodeType === Node.TEXT_NODE && node.textContent) {
          textNodes.push(node as Text)
        }
      }
      
      textNodes.forEach(textNode => {
        const text = textNode.textContent || ''
        const citationRegex = /\[\^(\d+)\]/g
        let match
        const matches: Array<{ number: number; index: number; length: number; text: string }> = []
        
        while ((match = citationRegex.exec(text)) !== null) {
          matches.push({
            number: parseInt(match[1], 10),
            index: match.index,
            length: match[0].length,
            text: match[0]
          })
        }
        
        // 从后往前替换，避免索引变化
        if (matches.length > 0) {
          matches.reverse().forEach(({ number, index, length }) => {
            const parent = textNode.parentElement
            if (!parent || parent.classList.contains('citation-mark')) return
            
            // 分割文本节点
            const beforeText = text.substring(0, index)
            const afterText = text.substring(index + length)
            
            // 创建角标元素
            const sup = document.createElement('sup')
            sup.className = 'citation-mark'
            sup.setAttribute('data-citation', number.toString())
            sup.textContent = `[${number}]`
            
            // 替换文本节点
            if (beforeText) {
              const beforeNode = document.createTextNode(beforeText)
              parent.insertBefore(beforeNode, textNode)
            }
            parent.insertBefore(sup, textNode)
            if (afterText) {
              const afterNode = document.createTextNode(afterText)
              parent.insertBefore(afterNode, textNode)
            }
            parent.removeChild(textNode)
          })
        }
      })
      
      // 确保所有已有的 <sup> 标签都被正确标记
      const supers = editorElement.querySelectorAll('sup')
      supers.forEach((sup) => {
        const text = sup.textContent || ''
        const match = text.match(/\[(\d+)\]/) || text.match(/(\d+)/)
        if (match) {
          const number = match[1]
          sup.classList.add('citation-mark')
          sup.setAttribute('data-citation', number)
        }
      })
    }
    
    // 延迟执行，确保DOM已完全渲染
    const timeoutId = setTimeout(() => {
      markCitations()
    }, 300)
    
    // 使用MutationObserver监听DOM变化，重新标记角标
    const observer = new MutationObserver(() => {
      // 延迟执行，避免频繁触发
      setTimeout(markCitations, 100)
    })
    
    observer.observe(editorElement, {
      childList: true,
      subtree: true,
      characterData: true
    })
    
    // 处理角标悬停事件
    const handleMouseOver = (e: MouseEvent) => {
      const target = e.target as HTMLElement
      const citationElement = target.classList.contains('citation-mark') 
        ? target 
        : target.closest('.citation-mark') as HTMLElement | null
      
      if (citationElement) {
        const citationNumber = citationElement.getAttribute('data-citation')
        
        if (citationNumber) {
          const number = parseInt(citationNumber, 10)
          const content = citationsRef.current.get(number) || generateMockCitation(number, '企业信息')
          
          // 显示tooltip
          setHoveredCitation({
            number,
            content,
            x: e.clientX + 10,
            y: e.clientY + 10
          })
        }
      }
    }
    
    const handleMouseOut = (e: MouseEvent) => {
      const target = e.target as HTMLElement
      
      // 检查是否从角标移出
      const isLeavingCitation = target.classList.contains('citation-mark') || 
                                 target.closest('.citation-mark')
      
      if (isLeavingCitation) {
        // 延迟隐藏，避免快速移动时闪烁
        setTimeout(() => {
          setHoveredCitation(null)
        }, 100)
      }
    }
    
    // 全局鼠标移动监听，用于更新tooltip位置
    const handleGlobalMouseMove = (e: MouseEvent) => {
      // 如果鼠标在评论区，不处理，避免干扰编辑器
      const target = e.target as HTMLElement
      if (target.closest('.comment-panel')) {
        return
      }
      
      // 检查鼠标是否在角标上
      const isOnCitation = target.classList.contains('citation-mark') || 
                          target.closest('.citation-mark')
      
      // 如果tooltip已显示且鼠标在角标上，更新位置
      if (isOnCitation) {
        setHoveredCitation(prev => {
          if (prev) {
            return {
              ...prev,
              x: e.clientX + 10,
              y: e.clientY + 10
            }
          }
          return null
        })
      }
    }
    
    editorElement.addEventListener('mouseover', handleMouseOver, true)
    editorElement.addEventListener('mouseout', handleMouseOut, true)
    document.addEventListener('mousemove', handleGlobalMouseMove)
    
    return () => {
      clearTimeout(timeoutId)
      observer.disconnect()
      if (hoverTimeoutRef.current) {
        clearTimeout(hoverTimeoutRef.current)
        hoverTimeoutRef.current = null
      }
      editorElement.removeEventListener('mouseover', handleMouseOver, true)
      editorElement.removeEventListener('mouseout', handleMouseOut, true)
      document.removeEventListener('mousemove', handleGlobalMouseMove)
      // 清理时也隐藏tooltip
      setHoveredCitation(null)
    }
  }, [content])

  const applyServerContent = (
    html: string,
    options: { markLoaded?: boolean; retryCount?: number } = {}
  ) => {
    const { markLoaded = false, retryCount = 0 } = options
    const quill = quillRef.current?.getEditor()

    if (!quill) {
      if (retryCount < 10) {
        setTimeout(() => applyServerContent(html, { markLoaded, retryCount: retryCount + 1 }), 150)
      } else {
        setContent(html)
        if (markLoaded) {
          contentLoadedRef.current = true
          // 重新解析引用
          const citations = parseCitations(html)
          citationsRef.current.clear()
          citations.forEach(citation => {
            citationsRef.current.set(citation.number, citation.content)
          })
        }
      }
      return
    }

    isProgrammaticUpdateRef.current = true
    const prevSelection = quill.getSelection(true)
    
    // 直接操作 DOM 来保留表格，然后更新 Quill
    const editorElement = quill.root
    
    // 保存当前滚动位置
    const scrollTop = editorElement.scrollTop
    
    // 直接设置 HTML（这会保留所有标签包括表格）
    // Quill 的 dangerouslyPasteHTML 和 clipboard.convert 可能会过滤表格
    // 所以直接设置 innerHTML 并保持 DOM 状态，不经过 Quill 的转换
    try {
      // 直接设置 innerHTML，完全绕过 Quill 的 HTML 过滤
      // 这样可以确保所有 HTML 标签（包括表格）都被保留
      editorElement.innerHTML = html
      
      // 重要：不要调用 quill.update() 或任何会重新解析内容的方法
      // 因为这会触发 Quill 的 HTML 清理，导致表格被过滤
      
      // 恢复滚动位置
      editorElement.scrollTop = scrollTop
      
      // 直接从 DOM 获取内容，确保表格被保留
      const newContent = editorElement.innerHTML
      setContent(newContent)
      
      // 标记内容已加载，但不触发 Quill 的重新解析
      // 这样表格会一直保留在 DOM 中
      
      if (prevSelection && prevSelection.index !== null) {
        try {
          // 尝试恢复选择，但如果内容变化太大可能失败
          const length = quill.getLength()
          if (prevSelection.index < length) {
            quill.setSelection(
              Math.min(prevSelection.index, length - 1), 
              Math.min(prevSelection.length || 0, length - Math.min(prevSelection.index, length - 1)), 
              'silent'
            )
          }
        } catch {
          // ignore selection restore failure
        }
      }
      
      if (markLoaded) {
        contentLoadedRef.current = true
        // 重新解析引用
        const citations = parseCitations(html)
        citationsRef.current.clear()
        citations.forEach(citation => {
          citationsRef.current.set(citation.number, citation.content)
        })
      }
      
      setTimeout(() => {
        processCitationsInEditor()
        isProgrammaticUpdateRef.current = false
      }, 200)
    } catch (error) {
      console.error('直接设置 HTML 失败，回退到标准方法:', error)
      // 回退到标准方法：直接设置 innerHTML
      // 即使出错也要尝试保留表格
      try {
        editorElement.innerHTML = html
        const newContent = editorElement.innerHTML
        setContent(newContent)
      } catch (fallbackError) {
        // 最后的回退：使用 dangerouslyPasteHTML（可能会丢失表格）
        console.warn('使用 dangerouslyPasteHTML，表格可能会被过滤')
        quill.clipboard.dangerouslyPasteHTML(html, 'silent')
        const newContent = quill.root.innerHTML
        setContent(newContent)
      }
      if (markLoaded) {
        contentLoadedRef.current = true
        const citations = parseCitations(html)
        citationsRef.current.clear()
        citations.forEach(citation => {
          citationsRef.current.set(citation.number, citation.content)
        })
      }
      setTimeout(() => {
        processCitationsInEditor()
        isProgrammaticUpdateRef.current = false
      }, 200)
    }
  }

  const loadDocument = async () => {
    try {
      const doc = await getDocument(documentId)
      const docContent = doc.content || ''
      const docTitle = doc.title || ''
      
      // 保存创建者信息
      setDocumentCreator(doc.creator || '')
      setIsDiligenceDoc(Boolean(docTitle && docTitle.includes('尽调报告')))
      
      // 解析角标引用（在应用内容之前）
      const citations = parseCitations(docContent)
      citationsRef.current.clear()
      citations.forEach(citation => {
        citationsRef.current.set(citation.number, citation.content)
      })
      
      console.log('解析到的引用:', Array.from(citationsRef.current.entries()))
      
      applyServerContent(docContent, { markLoaded: true })
      setTitle(docTitle)
      
      // 如果是创建者，加载分享列表
      if (doc.creator === currentUser) {
        loadShares()
      }
      
      // 延迟处理角标，确保DOM已完全渲染
      setTimeout(() => {
        processCitationsInEditor()
        const quill = quillRef.current?.getEditor()
        if (quill) {
          const editorElement = quill.root
          const supers = editorElement.querySelectorAll('sup.citation-mark')
          console.log('找到的角标数量:', supers.length)
          supers.forEach((sup, index) => {
            const citationNum = sup.getAttribute('data-citation')
            console.log(`角标 ${index}: data-citation="${citationNum}"`)
          })
        }
      }, 500)
    } catch (error) {
      console.error('加载文档失败:', error)
      contentLoadedRef.current = true // 即使失败也标记为已加载，避免阻塞
    }
  }

  const loadShares = async () => {
    try {
      const data = await getDocumentShares(documentId)
      setShares(data.shares || [])
    } catch (error) {
      console.error('加载分享列表失败:', error)
    }
  }

  const loadUsers = async () => {
    try {
      const data = await getUsers()
      // 过滤掉当前用户和已分享的用户
      const filtered = (data.users || []).filter(
        (user: { username: string }) => 
          user.username !== currentUser && 
          !shares.some(share => share.shared_with === user.username)
      )
      setAvailableUsers(filtered)
    } catch (error) {
      console.error('加载用户列表失败:', error)
    }
  }

  const loadMentionUsers = async () => {
    try {
      const data = await getDocumentAccessibleUsers(documentId)
      // 过滤掉当前用户
      const filtered = (data.users || []).filter(
        (user: { username: string }) => user.username !== currentUser
      )
      setMentionUsers(filtered)
    } catch (error) {
      console.error('加载可@用户列表失败:', error)
    }
  }

  const handleShare = async () => {
    if (!selectedUser) {
      alert('请选择要分享的用户')
      return
    }
    try {
      await shareDocument(documentId, selectedUser)
      await loadShares()
      await loadUsers()
      setSelectedUser('')
      alert('分享成功')
    } catch (error: any) {
      alert(error.message || '分享失败')
    }
  }

  const handleRemoveShare = async (sharedWith: string) => {
    if (!window.confirm(`确定要取消与 ${sharedWith} 的分享吗？`)) {
      return
    }
    try {
      await removeShare(documentId, sharedWith)
      await loadShares()
      await loadUsers()
      alert('已取消分享')
    } catch (error: any) {
      alert(error.message || '取消分享失败')
    }
  }

  const handleShareDialogOpen = () => {
    setShowShareDialog(true)
    loadUsers()
  }

  const resetCrossValidationState = () => {
    setCrossValidationResult('')
    setCrossValidationOptions({
      externalSearch: { enabled: true, scope: '' },
      dataApi: { enabled: false, name: '' },
      businessSystem: { enabled: false, name: '' },
      knowledgeDoc: { enabled: false, name: '' },
    })
  }

  const handleCrossValidateAction = () => {
    if (!selectedText || !selectionRange) {
      alert('请先选中文本再执行交叉验证')
      return
    }
    setContextMenu(null)
    setShowCrossValidateModal(true)
    resetCrossValidationState()
  }

  const handleInformationCheck = async () => {
    setContextMenu(null)
    try {
      const result = await informationCheck(documentId, selectedText || undefined)
      const newOrUpdatedCount = result.new_or_updated_count || result.count || 0
      const totalCount = result.count || 0
      
      if (totalCount > 0) {
        if (newOrUpdatedCount > 0) {
          alert(`信息检核完成，发现 ${totalCount} 处不一致，其中 ${newOrUpdatedCount} 处已创建或更新robot评论提醒`)
        } else {
          alert(`信息检核完成，发现 ${totalCount} 处不一致（已存在，未重复创建）`)
        }
        loadComments()
      } else {
        alert('信息检核完成，未发现不一致')
      }
    } catch (error: any) {
      console.error('信息检核失败:', error)
      alert(error.message || '信息检核失败')
    }
  }

  const performRobotAction = async (commentId: string, action: 'update' | 'revoke' | 'hide') => {
    try {
      await robotCommentAction(commentId, action)
      await loadComments()
    } catch (error: any) {
      console.error('操作失败:', error)
      alert(error.message || '操作失败')
      throw error
    }
  }

  const handleRobotActionRequest = (commentId: string, action: 'update' | 'revoke' | 'hide') => {
    if (action === 'update' || action === 'revoke') {
      setPendingRobotAction({ commentId, action })
    } else {
      performRobotAction(commentId, action).catch(() => {})
    }
  }

  const confirmRobotAction = async () => {
    if (!pendingRobotAction) return
    setIsRobotActionProcessing(true)
    try {
      await performRobotAction(pendingRobotAction.commentId, pendingRobotAction.action)
      setPendingRobotAction(null)
    } catch (error) {
      // 错误已在 performRobotAction 中处理
    } finally {
      setIsRobotActionProcessing(false)
    }
  }

  const cancelRobotAction = () => {
    if (isRobotActionProcessing) return
    setPendingRobotAction(null)
  }

  const updateCrossOption = <K extends keyof CrossValidationOptionsState>(
    key: K,
    updates: Partial<CrossValidationOptionsState[K]>
  ) => {
    setCrossValidationOptions(prev => ({
      ...prev,
      [key]: {
        ...prev[key],
        ...updates,
      },
    }))
  }

  const performCrossValidation = async (saveResult = false) => {
    if (!selectedText || !selectionRange) {
      alert('请选择需要验证的文本')
      return
    }
    const hasSource =
      crossValidationOptions.externalSearch.enabled ||
      crossValidationOptions.dataApi.enabled ||
      crossValidationOptions.businessSystem.enabled ||
      crossValidationOptions.knowledgeDoc.enabled
    if (!hasSource) {
      alert('请至少选择一个交叉验证来源')
      return
    }
    if (saveResult) {
      setIsSavingCrossResult(true)
    } else {
      setIsCrossValidating(true)
    }
    try {
      const payload = {
        selected_text: selectedText,
        selection_range: selectionRange,
        enable_external_search: crossValidationOptions.externalSearch.enabled,
        external_search_scope: crossValidationOptions.externalSearch.scope,
        enable_data_api: crossValidationOptions.dataApi.enabled,
        data_api_name: crossValidationOptions.dataApi.name,
        enable_business_system: crossValidationOptions.businessSystem.enabled,
        business_system_name: crossValidationOptions.businessSystem.name,
        enable_knowledge_doc: crossValidationOptions.knowledgeDoc.enabled,
        knowledge_doc_name: crossValidationOptions.knowledgeDoc.name,
        save_result: saveResult,
      }
      const response = await crossValidateText(documentId, payload)
      setCrossValidationResult(response.summary)
      if (saveResult && response.saved_comment_id) {
        await loadComments()
        alert('交叉验证结果已保存为评论')
      }
    } catch (error: any) {
      alert(error.message || '交叉验证失败')
    } finally {
      setIsCrossValidating(false)
      setIsSavingCrossResult(false)
    }
  }

  const closeCrossValidateModal = () => {
    setShowCrossValidateModal(false)
    setCrossValidationResult('')
    resetCrossValidationState()
  }

  const processCitationsInEditor = () => {
    const quill = quillRef.current?.getEditor()
    if (!quill) return

    const editorElement = quill.root
    if (!editorElement) return

    // 处理所有 <sup> 标签，确保它们都有正确的 class 和 data-citation 属性
    const supers = editorElement.querySelectorAll('sup')
    supers.forEach((sup) => {
      // 如果已经有 data-citation 属性，确保 class 正确
      const existingCitation = sup.getAttribute('data-citation')
      if (existingCitation) {
        sup.classList.add('citation-mark')
        return
      }
      
      // 否则尝试从文本内容中提取数字
      const text = sup.textContent || ''
      const match = text.match(/\[(\d+)\]/) || text.match(/(\d+)/)
      if (match) {
        const number = match[1]
        sup.classList.add('citation-mark')
        sup.setAttribute('data-citation', number)
      }
    })
    
    console.log('processCitationsInEditor: 处理了', supers.length, '个角标')
  }

  const loadComments = async () => {
    try {
      const data = await getComments(documentId)
      setComments(data.comments || [])
      
      // 恢复评论高亮标记（只在用户没有正在操作时）
      const quill = quillRef.current?.getEditor()
      if (quill && contentLoadedRef.current && data.comments && data.comments.length > 0) {
        // 检查用户是否正在选择文本
        const selection = quill.getSelection(true)
        if (!selection || selection.length === 0) {
          // 用户没有选择文本，可以安全地恢复高亮
          setTimeout(() => {
            restoreCommentHighlights(quill, data.comments || [])
          }, 200)
        } else {
          // 用户正在选择文本，延迟恢复
          setTimeout(() => {
            restoreCommentHighlights(quill, data.comments || [])
          }, 1000)
        }
      }
    } catch (error) {
      console.error('加载评论失败:', error)
    }
  }

  const handleAutoReview = async () => {
    if (autoReviewLoading) return
    setAutoReviewLoading(true)
    try {
      await autoReviewDiligenceReport(documentId)
      await loadComments()
      alert('机器初审意见已生成并添加到评论区')
    } catch (error: any) {
      alert(error.message || '机器初审失败')
    } finally {
      setAutoReviewLoading(false)
    }
  }

  // 恢复评论高亮标记
  const restoreCommentHighlights = (quill: any, comments: Comment[]) => {
    // 检查是否有用户正在选择文本，如果有则不恢复高亮，避免干扰用户操作
    const currentSelection = quill.getSelection(true)
    if (currentSelection && currentSelection.length > 0) {
      // 用户正在选择文本，延迟恢复
      setTimeout(() => {
        restoreCommentHighlights(quill, comments)
      }, 500)
      return
    }
    
    const docLength = quill.getLength()
    
    // 保存当前选择状态
    const savedSelection = currentSelection
    
    // 先清除所有现有的评论高亮
    try {
      quill.removeFormat(0, docLength, 'commentHighlight')
    } catch (e) {
      console.warn('清除评论高亮失败:', e)
    }
    
    // 为每个有位置信息的评论恢复高亮
    const restoreHighlights = (commentList: Comment[]) => {
      commentList.forEach(comment => {
        if (comment.position && comment.id && !comment.parent_id) {
          const { start, end } = comment.position
          if (start >= 0 && end <= docLength && start < end) {
            try {
              quill.formatText(start, end - start, 'commentHighlight', comment.id, 'silent')
            } catch (e) {
              console.warn('恢复评论高亮失败:', e)
            }
          }
        }
        // 递归处理回复
        if (comment.replies && comment.replies.length > 0) {
          restoreHighlights(comment.replies)
        }
      })
    }
    
    restoreHighlights(comments)
    
    // 恢复用户的选择状态
    if (savedSelection && savedSelection.index !== null) {
      requestAnimationFrame(() => {
        try {
          quill.setSelection(savedSelection.index, savedSelection.length || 0, 'silent')
        } catch (e) {
          // 如果恢复选择失败，忽略
        }
      })
    }
  }

  const connectWebSocket = () => {
    const socket = io(API_ORIGIN)
    socketRef.current = socket

    socket.on('connect', () => {
      socket.emit('join_document', { document_id: documentId })
    })

    socket.on('document_updated', (data: { content: string }) => {
      if (!data?.content) {
        return
      }
      if (!contentLoadedRef.current || data.content !== content) {
        const citations = parseCitations(data.content)
        citationsRef.current.clear()
        citations.forEach(citation => {
          citationsRef.current.set(citation.number, citation.content)
        })
        applyServerContent(data.content)
      }
    })

    socket.on('new_comment', (data: { comment: Comment }) => {
      // 如果是回复，需要更新对应的父评论
      if (data.comment.parent_id) {
        setComments((prev) => {
          const updateCommentWithReply = (comments: Comment[]): Comment[] => {
            return comments.map(comment => {
              if (comment.id === data.comment.parent_id) {
                return {
                  ...comment,
                  replies: [...(comment.replies || []), data.comment]
                }
              }
              if (comment.replies) {
                return {
                  ...comment,
                  replies: updateCommentWithReply(comment.replies)
                }
              }
              return comment
            })
          }
          return updateCommentWithReply(prev)
        })
      } else {
        // 新评论，添加到列表
        setComments((prev) => [...prev, data.comment])
      }
      // 同时重新加载评论以确保数据同步
      loadComments()
    })
  }

  const handleContentChange = async (value: string) => {
    if (isProgrammaticUpdateRef.current) {
      setContent(value)
      return
    }
    // 如果正在悬停评论，完全阻止所有内容变化
    if (isHoveringCommentRef.current) {
      const quill = quillRef.current?.getEditor()
      if (quill) {
        const currentContent = quill.root.innerHTML
        // 如果内容发生了变化，立即恢复
        if (value !== currentContent) {
          // 使用setTimeout确保在下一个事件循环中恢复，避免与Quill的内部操作冲突
          setTimeout(() => {
            if (quillRef.current) {
              const editor = quillRef.current.getEditor()
              if (editor) {
                // 保存当前选择状态
                const selection = editor.getSelection(true)
                // 恢复内容
                const length = editor.getLength()
                editor.root.innerHTML = currentContent
                // 恢复选择范围（如果有的话）
                if (selection && selection.index !== null && selection.index < length) {
                  try {
                    editor.setSelection(selection.index, selection.length || 0, 'silent')
                  } catch (e) {
                    // 如果恢复选择失败，忽略
                  }
                }
              }
            }
          }, 0)
        }
      }
      // 直接返回，不更新内容
      return
    }
    
    const oldContent = content
    setContent(value)
    
    // 检查评论引用的内容是否被删除或位置是否变化（防抖，避免频繁检查）
    if (oldContent && value !== oldContent) {
      // 清除之前的定时器
      if (checkCommentsTimeoutRef.current) {
        clearTimeout(checkCommentsTimeoutRef.current)
      }
      
      // 检查内容是否被删除（长度减少）
      const contentDeleted = value.length < oldContent.length
      
      // 如果内容被删除，立即检查；如果是添加内容，延迟检查
      const delay = contentDeleted ? 300 : 1000
      
      // 延迟检查，避免在用户正在编辑时频繁触发
      checkCommentsTimeoutRef.current = window.setTimeout(async () => {
        // 检查时确保用户没有正在选择文本
        const quill = quillRef.current?.getEditor()
        if (quill) {
          const selection = quill.getSelection(true)
          if (!selection || selection.length === 0) {
            // 先更新评论位置（基于文本匹配）
            await updateCommentPositions(value, oldContent)
            // 等待位置更新完成后再检查无效评论
            setTimeout(() => {
              checkAndDeleteInvalidComments(value)
            }, 200)
          } else {
            // 如果用户正在选择，延迟检查
            setTimeout(async () => {
              await updateCommentPositions(value, oldContent)
              setTimeout(() => {
                checkAndDeleteInvalidComments(value)
              }, 200)
            }, 1000)
          }
        } else {
          updateCommentPositions(value, oldContent).then(() => {
            setTimeout(() => {
              checkAndDeleteInvalidComments(value)
            }, 200)
          })
        }
      }, delay)
    }
    
    // 重新解析角标
    const citations = parseCitations(value)
    citationsRef.current.clear()
    citations.forEach(citation => {
      citationsRef.current.set(citation.number, citation.content)
    })
    
    // 延迟处理角标样式
    setTimeout(() => {
      processCitationsInEditor()
    }, 50)
    
    // 防抖保存
    // 重要：保存时直接从 DOM 获取内容，确保表格被保留
    // 因为 Quill 的 value 可能已经过滤了表格标签
    const quill = quillRef.current?.getEditor()
    const contentToSave = quill ? quill.root.innerHTML : value
    
    if (socketRef.current) {
      socketRef.current.emit('document_change', {
        document_id: documentId,
        content: contentToSave,
      })
    }

    // 保存到服务器
    try {
      await updateDocument(documentId, contentToSave)
    } catch (error) {
      console.error('保存文档失败:', error)
    }
  }

  // 更新评论位置（当文档内容变化时，通过文本匹配找到新位置）
  const updateCommentPositions = async (newContent: string, oldContent: string) => {
    const quill = quillRef.current?.getEditor()
    if (!quill) return

    // 获取所有主评论（不包括回复）
    const mainComments = comments.filter(c => !c.parent_id && c.position && c.selected_text)
    if (mainComments.length === 0) return

    const updates: Array<{ commentId: string; newPosition: { start: number; end: number } }> = []

    for (const comment of mainComments) {
      if (!comment.position || !comment.selected_text || !comment.id) continue

      const oldPosition = comment.position
      const { start: oldStart, end: oldEnd } = oldPosition
      const selectedText = comment.selected_text.trim()

      // 检查旧位置是否仍然有效
      const docLength = quill.getLength()
      let needsUpdate = true
      
      if (oldStart >= 0 && oldEnd <= docLength && oldStart < oldEnd) {
        try {
          // 检查高亮标记是否还在正确位置
          const formats = quill.getFormat(oldStart, oldEnd - oldStart)
          const hasCorrectHighlight = formats.commentHighlight === comment.id
          
          if (hasCorrectHighlight) {
            // 检查旧位置的文本是否仍然匹配
            const textAtOldPosition = quill.getText(oldStart, oldEnd - oldStart).trim()
            
            // 如果旧位置的文本仍然匹配，位置不需要更新
            if (textAtOldPosition === selectedText || 
                textAtOldPosition.includes(selectedText) || 
                selectedText.includes(textAtOldPosition) ||
                (textAtOldPosition.length > 0 && selectedText.length > 0 && 
                 Math.abs(textAtOldPosition.length - selectedText.length) / Math.max(textAtOldPosition.length, selectedText.length) < 0.3)) {
              // 位置、高亮和文本都匹配，不需要更新
              needsUpdate = false
            }
          }
        } catch (e) {
          // 如果获取失败，需要重新查找位置
          needsUpdate = true
        }
      }
      
      if (!needsUpdate) {
        continue
      }

      // 需要重新查找位置：在新文档中搜索引用的文本
      const newPosition = findTextPosition(quill, selectedText, oldStart)
      
      if (newPosition) {
        updates.push({
          commentId: comment.id,
          newPosition
        })
      }
    }

    // 批量更新评论位置
    if (updates.length > 0) {
      console.log('需要更新位置的评论:', updates.length)
      
      for (const update of updates) {
        try {
          const { start, end } = update.newPosition
          
          // 清除旧位置的高亮（如果存在）
          try {
            const oldComment = mainComments.find(c => c.id === update.commentId)
            if (oldComment && oldComment.position) {
              const oldStart = oldComment.position.start
              const oldEnd = oldComment.position.end
              if (oldStart >= 0 && oldEnd <= quill.getLength()) {
                quill.removeFormat(oldStart, oldEnd - oldStart, 'commentHighlight')
              }
            }
          } catch (e) {
            // 忽略清除旧位置的错误
          }
          
          // 在新位置添加高亮标记
          quill.formatText(start, end - start, 'commentHighlight', update.commentId, 'silent')
          
          // 更新后端数据库
          await updateCommentPosition(update.commentId, update.newPosition)
          
          console.log('已更新评论位置:', update.commentId, update.newPosition)
        } catch (error) {
          console.error('更新评论位置失败:', error, update.commentId)
        }
      }
      
      // 更新本地评论状态（递归更新，包括回复）
      const updateCommentInTree = (commentList: Comment[]): Comment[] => {
        return commentList.map(comment => {
          const update = updates.find(u => u.commentId === comment.id)
          if (update && !comment.parent_id) {
            return {
              ...comment,
              position: update.newPosition
            }
          }
          // 递归处理回复
          if (comment.replies && comment.replies.length > 0) {
            return {
              ...comment,
              replies: updateCommentInTree(comment.replies)
            }
          }
          return comment
        })
      }
      
      setComments(prev => updateCommentInTree(prev))
      
      // 重新加载评论以确保数据同步
      setTimeout(() => {
        loadComments()
      }, 500)
    }
  }

  // 在文档中查找文本的位置
  const findTextPosition = (quill: any, searchText: string, hintStart: number = 0): { start: number; end: number } | null => {
    if (!searchText || searchText.trim().length === 0) return null

    const docLength = quill.getLength()
    const normalizedSearchText = searchText.trim()
    
    // 方法1：在提示位置附近查找（优先）
    if (hintStart >= 0 && hintStart < docLength) {
      const searchRange = 500 // 在提示位置前后500个字符范围内搜索
      const searchStart = Math.max(0, hintStart - searchRange)
      const searchEnd = Math.min(docLength, hintStart + searchRange)
      
      const textInRange = quill.getText(searchStart, searchEnd - searchStart)
      const index = textInRange.indexOf(normalizedSearchText)
      
      if (index !== -1) {
        return {
          start: searchStart + index,
          end: searchStart + index + normalizedSearchText.length
        }
      }
    }
    
    // 方法2：在整个文档中查找
    const fullText = quill.getText(0, docLength)
    const index = fullText.indexOf(normalizedSearchText)
    
    if (index !== -1) {
      return {
        start: index,
        end: index + normalizedSearchText.length
      }
    }
    
    // 方法3：模糊匹配（如果精确匹配失败）
    // 查找包含搜索文本前几个字符的位置
    if (normalizedSearchText.length > 5) {
      const prefix = normalizedSearchText.substring(0, Math.min(10, normalizedSearchText.length))
      const prefixIndex = fullText.indexOf(prefix)
      
      if (prefixIndex !== -1) {
        // 找到前缀后，尝试匹配更多字符
        const remainingText = fullText.substring(prefixIndex)
        let matchLength = prefix.length
        
        // 尝试扩展匹配
        for (let i = prefix.length; i < normalizedSearchText.length && i < remainingText.length; i++) {
          if (remainingText[i] === normalizedSearchText[i]) {
            matchLength++
          } else {
            break
          }
        }
        
        // 如果匹配长度超过原始文本的70%，认为找到了
        if (matchLength >= normalizedSearchText.length * 0.7) {
          return {
            start: prefixIndex,
            end: prefixIndex + matchLength
          }
        }
      }
    }
    
    return null
  }

  // 检查并删除无效的评论（引用内容被完全删除的评论）
  const checkAndDeleteInvalidComments = async (newContent: string) => {
    const quill = quillRef.current?.getEditor()
    if (!quill) return

    // 获取所有评论（包括回复）
    const getAllComments = (comments: Comment[]): Comment[] => {
      const all: Comment[] = []
      comments.forEach(comment => {
        all.push(comment)
        if (comment.replies && comment.replies.length > 0) {
          all.push(...getAllComments(comment.replies))
        }
      })
      return all
    }

    const allComments = getAllComments(comments)
    const commentsToDelete: string[] = []
    
    // 方法1：检查DOM中是否存在评论高亮标记（最可靠的方法）
    const editorElement = quill.root
    const highlightElements = editorElement.querySelectorAll('mark.comment-highlight[data-comment-id]')
    const existingCommentIds = new Set<string>()
    highlightElements.forEach((el: Element) => {
      const commentId = el.getAttribute('data-comment-id')
      if (commentId) {
        existingCommentIds.add(commentId)
        // 同时检查该元素是否包含有效文本
        const text = el.textContent || ''
        if (!text.trim()) {
          // 如果高亮标记存在但没有文本，也认为内容被删除
          // 但这里不立即删除，让后续的文本检查来处理
        }
      }
    })
    
    // 方法2：检查每个评论的位置和文本
    for (const comment of allComments) {
      if (!comment.position || !comment.id || comment.parent_id) continue
      
      const { start, end } = comment.position
      const docLength = quill.getLength()
      
      // 检查位置是否仍然有效
      if (start < 0 || end > docLength || start >= end) {
        // 位置无效，标记为删除
        commentsToDelete.push(comment.id)
        continue
      }
      
      // 检查1：DOM中是否存在高亮标记
      if (!existingCommentIds.has(comment.id)) {
        // 高亮标记不存在，进一步检查文本
        try {
          const textAtPosition = quill.getText(start, end - start)
          
          // 如果文本为空，说明内容被完全删除
          if (!textAtPosition || !textAtPosition.trim()) {
            // 尝试在整个文档中查找文本（可能位置已更新但高亮未恢复）
            if (comment.selected_text) {
              const searchText = comment.selected_text.trim()
              const foundPosition = findTextPosition(quill, searchText, start)
              
              if (foundPosition) {
                // 找到了文本，更新位置而不是删除
                try {
                  // 在新位置添加高亮
                  quill.formatText(foundPosition.start, foundPosition.end - foundPosition.start, 'commentHighlight', comment.id, 'silent')
                  // 更新后端
                  await updateCommentPosition(comment.id, foundPosition)
                  // 更新本地状态
                  setComments(prev => {
                    const updateCommentInTree = (commentList: Comment[]): Comment[] => {
                      return commentList.map(c => {
                        if (c.id === comment.id) {
                          return { ...c, position: foundPosition }
                        }
                        if (c.replies && c.replies.length > 0) {
                          return { ...c, replies: updateCommentInTree(c.replies) }
                        }
                        return c
                      })
                    }
                    return updateCommentInTree(prev)
                  })
                  continue // 已更新，跳过删除
                } catch (e) {
                  console.warn('更新评论位置失败:', e, comment.id)
                }
              }
            }
            
            // 如果找不到文本，标记为删除
            commentsToDelete.push(comment.id)
            continue
          }
          
          // 如果文本存在但与原始引用文本差异很大，也认为内容被删除
          if (comment.selected_text) {
            const originalText = comment.selected_text.trim()
            const currentText = textAtPosition.trim()
            
            // 如果文本长度差异超过70%，或者前10个字符都不匹配，认为内容被删除
            const lengthDiff = Math.abs(originalText.length - currentText.length) / Math.max(originalText.length, 1)
            const prefixMatch = originalText.length > 0 && currentText.length > 0 && 
                                currentText.substring(0, Math.min(10, currentText.length)) === 
                                originalText.substring(0, Math.min(10, originalText.length))
            
            if (lengthDiff > 0.7 && !prefixMatch) {
              commentsToDelete.push(comment.id)
              continue
            }
          }
        } catch (e) {
          // 如果获取文本失败，说明位置无效，尝试重新查找
          if (comment.selected_text) {
            const searchText = comment.selected_text.trim()
            const foundPosition = findTextPosition(quill, searchText, start)
            
            if (foundPosition) {
              // 找到了文本，更新位置
              try {
                quill.formatText(foundPosition.start, foundPosition.end - foundPosition.start, 'commentHighlight', comment.id, 'silent')
                await updateCommentPosition(comment.id, foundPosition)
                setComments(prev => {
                  const updateCommentInTree = (commentList: Comment[]): Comment[] => {
                    return commentList.map(c => {
                      if (c.id === comment.id) {
                        return { ...c, position: foundPosition }
                      }
                      if (c.replies && c.replies.length > 0) {
                        return { ...c, replies: updateCommentInTree(c.replies) }
                      }
                      return c
                    })
                  }
                  return updateCommentInTree(prev)
                })
                continue // 已更新，跳过删除
              } catch (e) {
                console.warn('更新评论位置失败:', e, comment.id)
              }
            }
          }
          
          // 如果找不到文本，标记为删除
          console.warn('检查评论位置失败:', e, comment.id)
          commentsToDelete.push(comment.id)
        }
      }
      
      // 检查2：即使高亮标记存在，也验证文本是否匹配
      if (!commentsToDelete.includes(comment.id)) {
        try {
          const formats = quill.getFormat(start, end - start)
          const hasCommentHighlight = formats.commentHighlight === comment.id
          
          // 如果格式中的高亮标记ID不匹配，说明标记被移除了
          if (!hasCommentHighlight && !existingCommentIds.has(comment.id)) {
            commentsToDelete.push(comment.id)
          }
        } catch (e) {
          // 如果获取格式失败，但DOM中也没有标记，标记为删除
          if (!existingCommentIds.has(comment.id)) {
            commentsToDelete.push(comment.id)
          }
        }
      }
    }
    
    // 批量删除无效的评论
    if (commentsToDelete.length > 0) {
      console.log('发现需要删除的无效评论:', commentsToDelete.length, commentsToDelete)
      for (const commentId of commentsToDelete) {
        try {
          await deleteComment(commentId)
          console.log('已删除无效评论:', commentId)
        } catch (error) {
          console.error('删除无效评论失败:', error, commentId)
        }
      }
      
      // 重新加载评论列表
      await loadComments()
    }
  }

  const handleTextSelection = (e: React.MouseEvent) => {
    // 检查事件是否来自编辑器内部，而不是评论区
    const target = e.target as HTMLElement
    if (target.closest('.comment-panel')) {
      // 如果点击来自评论区，不处理
      return
    }
    
    // 使用 requestAnimationFrame 延迟处理，确保选择状态已稳定
    requestAnimationFrame(() => {
      const selection = window.getSelection()
      if (selection && selection.toString().trim()) {
        const text = selection.toString()
        setSelectedText(text)
        
        // 获取选中文本在编辑器中的位置
        const quill = quillRef.current?.getEditor()
        if (quill) {
          try {
            const range = quill.getSelection(true)
            if (range && range.length > 0) {
              setSelectionRange({
                start: range.index,
                end: range.index + range.length,
              })
            }
          } catch (e) {
            // 如果获取选择失败，忽略
          }
        }
      }
    })
  }

  const handleContextMenu = (e: React.MouseEvent) => {
    // 检查事件是否来自编辑器内部，而不是评论区
    const target = e.target as HTMLElement
    if (target.closest('.comment-panel')) {
      // 如果右键点击来自评论区，不处理
      return
    }
    
    e.preventDefault()
    
    // 使用 setTimeout 确保选择状态已稳定
    setTimeout(() => {
      const quill = quillRef.current?.getEditor()
      if (!quill) return
      
      try {
        const range = quill.getSelection(true)
        if (range && range.length > 0) {
          // 获取选中文本
          const text = quill.getText(range.index, range.length)
          if (text && text.trim()) {
            setSelectedText(text.trim())
            setSelectionRange({
              start: range.index,
              end: range.index + range.length,
            })
            setContextMenu({ x: e.clientX, y: e.clientY })
          }
        }
      } catch (error) {
        console.warn('获取选择范围失败:', error)
        // 如果获取失败，尝试使用 window.getSelection
        const selection = window.getSelection()
        if (selection && selection.toString().trim()) {
          const text = selection.toString().trim()
          setSelectedText(text)
          setContextMenu({ x: e.clientX, y: e.clientY })
        }
      }
    }, 0)
  }

  const handleContextMenuAction = async (action: 'rewrite' | 'continue') => {
    if (!selectedText || !selectionRange) return

    setContextMenu(null)
    
    try {
      const result = await processWithAI(documentId, selectedText, action)
      
      // 将AI结果插入到文档中
      const quill = quillRef.current?.getEditor()
      if (quill) {
        if (action === 'rewrite') {
          // 改写：替换选中文本
          quill.deleteText(selectionRange.start, selectionRange.end - selectionRange.start)
          quill.insertText(selectionRange.start, result.result)
        } else {
          // 续写：在选中文本后插入
          quill.insertText(selectionRange.end, ' ' + result.result)
        }
      }
    } catch (error) {
      console.error('AI处理失败:', error)
      alert('AI处理失败，请检查API配置')
    }
  }

  const handleCommentTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value
    setCommentText(value)
    
    // 检测@符号
    const cursorPos = e.target.selectionStart
    const textBeforeCursor = value.substring(0, cursorPos)
    const lastAtIndex = textBeforeCursor.lastIndexOf('@')
    
    if (lastAtIndex !== -1) {
      // 检查@后面是否有空格或其他分隔符
      const textAfterAt = textBeforeCursor.substring(lastAtIndex + 1)
      if (!textAfterAt.includes(' ') && !textAfterAt.includes('\n')) {
        // 显示@用户列表
        const searchText = textAfterAt.toLowerCase()
        setMentionSearchText(searchText)
        
        // 计算下拉列表位置
        const textarea = e.target
        const rect = textarea.getBoundingClientRect()
        const lineHeight = 20 // 估算行高
        const lines = textBeforeCursor.split('\n').length
        setMentionListPosition({
          top: rect.top + (lines * lineHeight) + 30,
          left: rect.left + 10
        })
        
        setShowMentionList(true)
        return
      }
    }
    
    setShowMentionList(false)
  }

  const handleMentionSelect = (username: string) => {
    const cursorPos = commentTextareaRef.current?.selectionStart || 0
    const textBeforeCursor = commentText.substring(0, cursorPos)
    const lastAtIndex = textBeforeCursor.lastIndexOf('@')
    
    if (lastAtIndex !== -1) {
      const newText = commentText.substring(0, lastAtIndex + 1) + username + ' ' + commentText.substring(cursorPos)
      setCommentText(newText)
      setShowMentionList(false)
      
      // 恢复焦点并设置光标位置
      setTimeout(() => {
        if (commentTextareaRef.current) {
          const newCursorPos = lastAtIndex + 1 + username.length + 1
          commentTextareaRef.current.focus()
          commentTextareaRef.current.setSelectionRange(newCursorPos, newCursorPos)
        }
      }, 0)
    }
  }

  const handleAddComment = async () => {
    if (!commentText.trim() || !selectedText || !selectionRange) return

    try {
      const commentData = await createComment(documentId, selectedText, commentText, selectionRange)
      
      // 在文档中插入评论高亮标记
      const quill = quillRef.current?.getEditor()
      if (quill && commentData.id && selectionRange) {
        const { start, end } = selectionRange
        const length = end - start
        
        // 检查位置是否仍然有效
        const docLength = quill.getLength()
        if (start >= 0 && end <= docLength && start < end) {
          // 先选中对应文本
          quill.setSelection(start, length, 'silent')
          // 应用评论高亮格式
          quill.formatText(start, length, 'commentHighlight', commentData.id, 'user')
          // 清除选择
          quill.setSelection(null, 'silent')
        }
      }
      
      setCommentText('')
      setShowCommentInput(false)
      setSelectedText('')
      setShowMentionList(false)
      loadComments()
    } catch (error) {
      console.error('添加评论失败:', error)
    }
  }

  // 处理评论点击，跳转到对应位置
  const handleCommentClick = (comment: Comment) => {
    if (!comment.position) return
    
    const quill = quillRef.current?.getEditor()
    if (!quill) return
    
    const { start, end } = comment.position
    const docLength = quill.getLength()
    
    // 检查位置是否有效
    if (start >= 0 && end <= docLength && start < end) {
      // 选中对应文本并滚动到该位置
      quill.setSelection(start, end - start, 'user')
      
      // 滚动到目标位置
      requestAnimationFrame(() => {
        try {
          const [line] = quill.getLine(start)
          if (line && line.domNode) {
            line.domNode.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' })
          }
        } catch (e) {
          console.warn('滚动到评论位置失败:', e)
        }
      })
    }
  }

  const handleTitleClick = () => {
    setEditingTitle(title)
    setIsEditingTitle(true)
    setTimeout(() => {
      titleInputRef.current?.focus()
      titleInputRef.current?.select()
    }, 0)
  }

  const handleTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setEditingTitle(e.target.value)
  }

  const saveTitleChanges = async () => {
    const trimmedTitle = editingTitle.trim()
    if (!trimmedTitle) {
      setEditingTitle(title)
      setIsEditingTitle(false)
      return
    }
    if (trimmedTitle === title) {
      setIsEditingTitle(false)
      return
    }
    try {
      await updateDocumentTitle(documentId, trimmedTitle)
      setTitle(trimmedTitle)
      if (onTitleUpdate) {
        onTitleUpdate()
      }
    } catch (error) {
      console.error('更新文档标题失败:', error)
      setEditingTitle(title)
    } finally {
      setIsEditingTitle(false)
    }
  }

  const cancelTitleEditing = () => {
    setEditingTitle(title)
    setIsEditingTitle(false)
  }

  const handleTitleBlur = () => {
    saveTitleChanges()
  }

  const handleTitleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      saveTitleChanges()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      cancelTitleEditing()
    }
  }

  // 注册角标自定义格式
  useEffect(() => {
    const CitationBlot = Quill.import('blots/inline')
    
    class Citation extends CitationBlot {
      static blotName = 'citation'
      static tagName = 'sup'
      static className = 'citation-mark'
      
      static create(value: string) {
        const node = super.create()
        node.setAttribute('data-citation', value)
        node.classList.add('citation-mark')
        return node
      }
      
      static formats(node: HTMLElement) {
        return node.getAttribute('data-citation') || ''
      }
    }
    
    Quill.register(Citation, true)
  }, [])

  // 注册评论高亮自定义格式
  useEffect(() => {
    const InlineBlot = Quill.import('blots/inline')
    
    class CommentHighlight extends InlineBlot {
      static blotName = 'commentHighlight'
      static tagName = 'mark'
      static className = 'comment-highlight'
      
      static create(value: string) {
        const node = super.create()
        node.setAttribute('data-comment-id', value)
        node.classList.add('comment-highlight')
        return node
      }
      
      static formats(node: HTMLElement) {
        return node.getAttribute('data-comment-id') || ''
      }
    }
    
    Quill.register(CommentHighlight, true)
  }, [])

  const modules = {
    toolbar: [
      [{ 'header': [1, 2, 3, false] }],
      ['bold', 'italic', 'underline', 'strike'],
      [{ 'align': [] }],
      [{ 'list': 'ordered'}, { 'list': 'bullet' }],
      [{ 'color': [] }, { 'background': [] }],
      ['link', 'image'],
      [{ 'table': [] }],
      ['clean']
    ],
    table: true,
  }

  const formats = [
    'header',
    'bold',
    'italic',
    'underline',
    'strike',
    'align',
    'list',
    'bullet',
    'color',
    'background',
    'link',
    'image',
    'table',
    'table-row',
    'table-cell',
    'table-header',
    'citation',
    'commentHighlight',
  ]

  const robotActionTexts = pendingRobotAction
    ? pendingRobotAction.action === 'update'
      ? {
          title: '确认更新客户视图？',
          description: '执行此操作后，将使用该评论中的信息更新客户视图数据。'
        }
      : {
          title: '确认撤销此次更新？',
          description: '执行此操作后，将撤销前一次更新并恢复原有数据。'
        }
    : null

  return (
    <div className="document-editor">
      <div className="editor-header">
        {isEditingTitle ? (
          <div className="title-edit-container">
            <input
              ref={titleInputRef}
              type="text"
              className="title-input"
              value={editingTitle}
              onChange={handleTitleChange}
              onBlur={handleTitleBlur}
              onKeyDown={handleTitleKeyDown}
            />
            <div className="title-edit-actions">
              <button
                className="title-save-btn"
                onMouseDown={(e) => e.preventDefault()}
                onClick={saveTitleChanges}
              >
                保存
              </button>
              <button
                className="title-cancel-btn"
                onMouseDown={(e) => e.preventDefault()}
                onClick={cancelTitleEditing}
              >
                取消
              </button>
            </div>
          </div>
        ) : (
          <h2 className="editable-title" onClick={handleTitleClick} title="点击编辑标题">
            {title}
          </h2>
        )}
        <div className="header-actions">
        {isDiligenceDoc && (
          <button
            className="share-btn"
            onClick={handleAutoReview}
            disabled={autoReviewLoading}
            title="对整篇尽调报告进行机器初审"
          >
            {autoReviewLoading ? '初审中…' : '机器初审'}
          </button>
        )}
          {documentCreator === currentUser && (
            <button className="share-btn" onClick={handleShareDialogOpen} title="分享文档">
              分享
            </button>
          )}
          <button className="close-btn" onClick={onClose}>关闭</button>
        </div>
      </div>
      <div className="editor-content-wrapper">
        <div
          className="editor-wrapper"
          onMouseUp={handleTextSelection}
          onContextMenu={handleContextMenu}
          onMouseDown={(e) => {
            // 如果点击来自评论区，阻止事件传播
            const target = e.target as HTMLElement
            if (target.closest('.comment-panel')) {
              e.preventDefault()
              e.stopPropagation()
            }
          }}
          onMouseMove={(e) => {
            // 如果鼠标移动来自评论区，阻止事件传播
            const target = e.target as HTMLElement
            if (target.closest('.comment-panel')) {
              e.stopPropagation()
              return
            }
          }}
          onMouseEnter={(e) => {
            // 如果正在悬停评论，阻止编辑器获得焦点
            if (isHoveringCommentRef.current) {
              const quill = quillRef.current?.getEditor()
              if (quill) {
                const editorElement = quill.root
                if (document.activeElement === editorElement) {
                  editorElement.blur()
                }
              }
              // 阻止事件传播，避免触发其他操作
              e.stopPropagation()
            }
          }}
        >
          <ReactQuill
            ref={quillRef}
            theme="snow"
            value={content}
            onChange={handleContentChange}
            modules={modules}
            formats={formats}
            placeholder="开始编辑文档..."
          />
          {contextMenu && (
            <ContextMenu
              x={contextMenu.x}
              y={contextMenu.y}
              onClose={() => setContextMenu(null)}
              onRewrite={() => handleContextMenuAction('rewrite')}
              onContinue={() => handleContextMenuAction('continue')}
              onComment={() => {
                setContextMenu(null)
                setShowCommentInput(true)
              }}
              onCrossValidate={handleCrossValidateAction}
              onInformationCheck={handleInformationCheck}
            />
          )}
        </div>
        <CommentPanel 
          comments={comments} 
          onReply={async (parentId, replyText) => {
            try {
              await replyToComment(documentId, parentId, replyText)
              loadComments()
            } catch (error) {
              console.error('回复评论失败:', error)
            }
          }}
          onCommentHover={(comment) => setHoveredComment(comment)}
          onRobotAction={handleRobotActionRequest}
          onCommentClick={handleCommentClick}
        />
      </div>
      {showCommentInput && (
        <div className="comment-input-overlay">
          <div className="comment-input-box">
            <h3>添加评论</h3>
            <p className="selected-text-preview">选中文本: "{selectedText}"</p>
            <div style={{ position: 'relative' }}>
              <textarea
                ref={commentTextareaRef}
                className="comment-textarea"
                value={commentText}
                onChange={handleCommentTextChange}
                onFocus={() => {
                  loadMentionUsers()
                }}
                placeholder="输入评论，使用@可以提及用户..."
                rows={4}
              />
              {showMentionList && mentionUsers.length > 0 && (
                <div 
                  className="mention-list"
                  style={{
                    position: 'fixed',
                    top: `${mentionListPosition.top}px`,
                    left: `${mentionListPosition.left}px`,
                    zIndex: 1000
                  }}
                >
                  {mentionUsers
                    .filter(user => 
                      !mentionSearchText || 
                      user.username.toLowerCase().includes(mentionSearchText)
                    )
                    .map(user => (
                      <div
                        key={user.username}
                        className="mention-item"
                        onClick={() => handleMentionSelect(user.username)}
                      >
                        @{user.username}
                      </div>
                    ))}
                </div>
              )}
            </div>
            <div className="comment-actions">
              <button className="comment-submit-btn" onClick={handleAddComment}>
                提交
              </button>
              <button
                className="comment-cancel-btn"
                onClick={() => {
                  setShowCommentInput(false)
                  setCommentText('')
                  setSelectedText('')
                  setShowMentionList(false)
                }}
              >
                取消
              </button>
            </div>
          </div>
        </div>
      )}
      {hoveredCitation && (
        <div
          ref={tooltipRef}
          className="citation-tooltip"
          style={{
            left: `${hoveredCitation.x}px`,
            top: `${hoveredCitation.y}px`,
            pointerEvents: 'none', // 不拦截鼠标事件，让事件穿透到角标
          }}
        >
          <div className="citation-tooltip-header">
            引用来源 [{hoveredCitation.number}]
          </div>
          <div className="citation-tooltip-content">
            {hoveredCitation.content}
          </div>
        </div>
      )}
      {showCrossValidateModal && (
        <div className="cross-validate-overlay" onClick={closeCrossValidateModal}>
          <div className="cross-validate-box" onClick={(e) => e.stopPropagation()}>
            <h3>交叉验证</h3>
            <p className="selected-text-preview">选中文本: "{selectedText}"</p>
            <div className="cross-option">
              <label>
                <input
                  type="checkbox"
                  checked={crossValidationOptions.externalSearch.enabled}
                  onChange={(e) => updateCrossOption('externalSearch', { enabled: e.target.checked })}
                />
                外部搜索
              </label>
              <input
                type="text"
                className="cross-input"
                placeholder="请输入网站范围（可选）"
                value={crossValidationOptions.externalSearch.scope}
                onChange={(e) => updateCrossOption('externalSearch', { scope: e.target.value })}
                disabled={!crossValidationOptions.externalSearch.enabled}
              />
            </div>
            <div className="cross-option">
              <label>
                <input
                  type="checkbox"
                  checked={crossValidationOptions.dataApi.enabled}
                  onChange={(e) => updateCrossOption('dataApi', { enabled: e.target.checked })}
                />
                数据接口
              </label>
              <input
                type="text"
                className="cross-input"
                placeholder="请输入接口名称或来源"
                value={crossValidationOptions.dataApi.name}
                onChange={(e) => updateCrossOption('dataApi', { name: e.target.value })}
                disabled={!crossValidationOptions.dataApi.enabled}
              />
            </div>
            <div className="cross-option">
              <label>
                <input
                  type="checkbox"
                  checked={crossValidationOptions.businessSystem.enabled}
                  onChange={(e) => updateCrossOption('businessSystem', { enabled: e.target.checked })}
                />
                业务系统
              </label>
              <input
                type="text"
                className="cross-input"
                placeholder="如：授信审批系统"
                value={crossValidationOptions.businessSystem.name}
                onChange={(e) => updateCrossOption('businessSystem', { name: e.target.value })}
                disabled={!crossValidationOptions.businessSystem.enabled}
              />
            </div>
            <div className="cross-option">
              <label>
                <input
                  type="checkbox"
                  checked={crossValidationOptions.knowledgeDoc.enabled}
                  onChange={(e) => updateCrossOption('knowledgeDoc', { enabled: e.target.checked })}
                />
                知识库文档
              </label>
              <input
                type="text"
                className="cross-input"
                placeholder="请输入文档名称"
                value={crossValidationOptions.knowledgeDoc.name}
                onChange={(e) => updateCrossOption('knowledgeDoc', { name: e.target.value })}
                disabled={!crossValidationOptions.knowledgeDoc.enabled}
              />
            </div>
            {crossValidationResult && (
              <div className="cross-result">
                <h4>交叉验证结果</h4>
                <p>{crossValidationResult}</p>
              </div>
            )}
            <div className="cross-actions">
              <button
                className="cross-btn primary"
                onClick={() => performCrossValidation(false)}
                disabled={isCrossValidating || isSavingCrossResult}
              >
                {isCrossValidating ? '执行中...' : '执行交叉验证'}
              </button>
              <button
                className="cross-btn"
                onClick={() => performCrossValidation(true)}
                disabled={!crossValidationResult || isSavingCrossResult}
              >
                {isSavingCrossResult ? '保存中...' : '保存为评论'}
              </button>
              <button className="cross-btn ghost" onClick={closeCrossValidateModal}>
                关闭
              </button>
            </div>
          </div>
        </div>
      )}
      {pendingRobotAction && robotActionTexts && (
        <div
          className="robot-action-modal-overlay"
          onClick={isRobotActionProcessing ? undefined : cancelRobotAction}
        >
          <div
            className="robot-action-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <h3>{robotActionTexts.title}</h3>
            <p>{robotActionTexts.description}</p>
            <div className="robot-action-buttons">
              <button
                className="robot-action-button ghost"
                onClick={cancelRobotAction}
                disabled={isRobotActionProcessing}
              >
                取消
              </button>
              <button
                className="robot-action-button primary"
                onClick={confirmRobotAction}
                disabled={isRobotActionProcessing}
              >
                {isRobotActionProcessing ? '处理中...' : '确认'}
              </button>
            </div>
          </div>
        </div>
      )}
      {showShareDialog && (
        <div className="share-dialog-overlay" onClick={() => setShowShareDialog(false)}>
          <div className="share-dialog-box" onClick={(e) => e.stopPropagation()}>
            <h3>分享文档</h3>
            <div className="share-section">
              <h4>已分享给：</h4>
              {shares.length === 0 ? (
                <p className="no-shares">暂无分享</p>
              ) : (
                <ul className="share-list">
                  {shares.map((share) => (
                    <li key={share.id} className="share-item">
                      <span>{share.shared_with}</span>
                      <button
                        className="remove-share-btn"
                        onClick={() => handleRemoveShare(share.shared_with)}
                      >
                        取消分享
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="share-section">
              <h4>分享给新用户：</h4>
              <div className="share-input-group">
                <select
                  className="user-select"
                  value={selectedUser}
                  onChange={(e) => setSelectedUser(e.target.value)}
                >
                  <option value="">选择用户</option>
                  {availableUsers.map((user) => (
                    <option key={user.username} value={user.username}>
                      {user.username}
                    </option>
                  ))}
                </select>
                <button className="share-submit-btn" onClick={handleShare}>
                  分享
                </button>
              </div>
            </div>
            <div className="share-dialog-actions">
              <button className="share-close-btn" onClick={() => setShowShareDialog(false)}>
                关闭
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default DocumentEditor

