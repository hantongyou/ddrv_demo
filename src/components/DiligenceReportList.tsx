import React, { useState } from 'react'
import './DocumentList.css'

interface Document {
  id: string
  title: string
  company_name?: string
  creator?: string
  updated_at: string
}

interface DiligenceReportListProps {
  documents: Document[]
  grouped?: Record<string, Document[]>
  groupBy?: 'company' | 'creator' | null
  currentDocId: string | null
  onSelectDoc: (docId: string) => void
  onRefresh: () => void | Promise<void>
  onGroupByChange?: (groupBy: 'company' | 'creator' | null) => void
  onDeleteDoc?: (docId: string) => void | Promise<void>
}

const DiligenceReportList: React.FC<DiligenceReportListProps> = ({
  documents,
  grouped,
  groupBy,
  currentDocId,
  onSelectDoc,
  onRefresh,
  onGroupByChange,
  onDeleteDoc,
}) => {
  const [localGroupBy, setLocalGroupBy] = useState<'company' | 'creator' | null>(groupBy || null)
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({})
  const [searchQuery, setSearchQuery] = useState('')

  const normalizedQuery = searchQuery.trim().toLowerCase()

  const matchDoc = (doc: Document) => {
    if (!normalizedQuery) return true
    const title = (doc.title || '').toLowerCase()
    const company = (doc.company_name || '').toLowerCase()
    const creator = (doc.creator || '').toLowerCase()
    return (
      title.includes(normalizedQuery) ||
      company.includes(normalizedQuery) ||
      creator.includes(normalizedQuery)
    )
  }

  const handleGroupByChange = (newGroupBy: 'company' | 'creator' | null) => {
    setLocalGroupBy(newGroupBy)
    // 切换分组方式时重置折叠状态
    setCollapsedGroups({})
    // 切换分组不清空搜索，继续按当前关键字筛选
    onGroupByChange?.(newGroupBy)
  }

  const handleDelete = async (e: React.MouseEvent, docId: string) => {
    e.stopPropagation() // 阻止触发文档选择
    if (window.confirm('确定要删除这篇文档吗？')) {
      await onDeleteDoc?.(docId)
    }
  }

  const renderDocumentItem = (doc: Document) => (
    <div
      key={doc.id}
      className={`document-item ${currentDocId === doc.id ? 'active' : ''}`}
      onClick={() => onSelectDoc(doc.id)}
    >
      <div className="document-item-header">
        <div className="document-title">{doc.title}</div>
        {onDeleteDoc && (
          <button
            className="delete-btn"
            onClick={(e) => handleDelete(e, doc.id)}
            title="删除文档"
          >
            ×
          </button>
        )}
      </div>
      <div className="document-meta">
        {doc.company_name && (
          <span className="document-tag company-tag">{doc.company_name}</span>
        )}
        {doc.creator && (
          <span className="document-tag creator-tag">{doc.creator}</span>
        )}
      </div>
      <div className="document-time">
        {new Date(doc.updated_at).toLocaleString()}
      </div>
    </div>
  )

  const toggleGroupCollapse = (groupName: string) => {
    setCollapsedGroups((prev) => ({
      ...prev,
      [groupName]: !prev[groupName],
    }))
  }

  const renderGroupedDocuments = () => {
    if (!grouped || Object.keys(grouped).length === 0) {
      return <div className="empty-list">暂无文档</div>
    }

    const renderedGroups = Object.entries(grouped).map(([groupName, docs]) => {
      const filteredDocs = docs.filter((doc) => matchDoc(doc))
      if (filteredDocs.length === 0) {
        return null
      }

      // 分组视图下默认折叠；如果用户手动点开，则以用户操作为准
      const isCollapsed = collapsedGroups[groupName] ?? true
      const displayName = groupName || (localGroupBy === 'company' ? '未分类公司' : '未分类创建者')

      return (
        <div key={groupName || 'empty'} className="document-group">
          <button
            type="button"
            className="document-group-header"
            onClick={() => toggleGroupCollapse(groupName)}
          >
            <span className={`group-toggle-icon ${isCollapsed ? 'collapsed' : 'expanded'}`}>
              {isCollapsed ? '▶' : '▼'}
            </span>
            <span className="group-name">{displayName}</span>
            <span className="group-count">({filteredDocs.length})</span>
          </button>
          {!isCollapsed && (
            <div className="document-group-items">
              {filteredDocs.map((doc) => renderDocumentItem(doc))}
            </div>
          )}
        </div>
      )
    }).filter(Boolean)

    if (renderedGroups.length === 0) {
      return <div className="empty-list">未找到匹配的文档</div>
    }

    return renderedGroups as JSX.Element[]
  }

  const renderFlatDocuments = () => {
    const filteredDocs = documents.filter((doc) => matchDoc(doc))

    if (documents.length === 0 && !normalizedQuery) {
      return <div className="empty-list">暂无文档</div>
    }

    if (filteredDocs.length === 0 && normalizedQuery) {
      return <div className="empty-list">未找到匹配的文档</div>
    }

    return filteredDocs.map((doc) => renderDocumentItem(doc))
  }

  return (
    <div className="document-list">
      <div className="document-list-header">
        <h2>尽调报告管理</h2>
        <button className="refresh-btn" onClick={onRefresh}>
          刷新
        </button>
      </div>
      <div className="document-search">
        <input
          className="document-search-input"
          placeholder="按标题、公司名称或创建者搜索"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
      </div>
      <div className="document-group-controls">
        <button
          className={`group-btn ${localGroupBy === null ? 'active' : ''}`}
          onClick={() => handleGroupByChange(null)}
        >
          全部
        </button>
        <button
          className={`group-btn ${localGroupBy === 'company' ? 'active' : ''}`}
          onClick={() => handleGroupByChange('company')}
        >
          按公司
        </button>
        <button
          className={`group-btn ${localGroupBy === 'creator' ? 'active' : ''}`}
          onClick={() => handleGroupByChange('creator')}
        >
          按创建者
        </button>
      </div>
      <div className="document-items">
        {localGroupBy ? renderGroupedDocuments() : renderFlatDocuments()}
      </div>
    </div>
  )
}

export default DiligenceReportList

