import React, { useState } from 'react'
import './CommentPanel.css'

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
  is_robot?: number
  robot_action?: string
  robot_field?: string
  robot_old_value?: string
  robot_new_value?: string
  robot_status?: string
}

interface CommentPanelProps {
  comments: Comment[]
  onReply: (parentId: string, replyText: string) => void
  onCommentHover?: (comment: Comment | null) => void
  onRobotAction?: (commentId: string, action: 'update' | 'revoke' | 'hide') => void
  onCommentClick?: (comment: Comment) => void
}

const CommentItem: React.FC<{
  comment: Comment
  onReply: (parentId: string, replyText: string) => void
  onCommentHover?: (comment: Comment | null) => void
  onRobotAction?: (commentId: string, action: 'update' | 'revoke' | 'hide') => void
  onCommentClick?: (comment: Comment) => void
  level?: number
}> = ({ comment, onReply, onCommentHover, onRobotAction, onCommentClick, level = 0 }) => {
  const [showReplyInput, setShowReplyInput] = useState(false)
  const [replyText, setReplyText] = useState('')

  const displayName =
    comment.is_robot === 1 && comment.robot_action === 'review'
      ? '初审助手'
      : comment.username || '匿名用户'

  const handleReply = () => {
    if (replyText.trim()) {
      onReply(comment.id, replyText.trim())
      setReplyText('')
      setShowReplyInput(false)
    }
  }

  const handleMouseEnter = (e: React.MouseEvent) => {
    e.stopPropagation()
    onCommentHover?.(comment)
  }

  const handleMouseLeave = (e: React.MouseEvent) => {
    e.stopPropagation()
    onCommentHover?.(null)
  }

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    // 如果评论有位置信息，触发跳转
    if (comment.position && onCommentClick) {
      onCommentClick(comment)
    }
  }

  return (
    <div 
      className={`comment-item ${level > 0 ? 'comment-reply' : ''} ${comment.position ? 'comment-clickable' : ''}`}
      data-robot={comment.is_robot === 1 ? 'true' : 'false'}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={handleClick}
    >
      <div className="comment-header">
        <div className="comment-meta">
          {comment.index && (
            <span className="comment-index">#{comment.index}</span>
          )}
          <span className="comment-username">
            {displayName ? `@${displayName}` : '匿名用户'}
          </span>
        </div>
        <span className="comment-time">
          {new Date(comment.created_at).toLocaleString()}
        </span>
      </div>
      {comment.selected_text && (
        <div className="comment-selected-text">
          "{comment.selected_text}"
        </div>
      )}
      <div className="comment-content">
        {comment.comment.split(/(@[a-zA-Z0-9_\u4e00-\u9fa5]+)/g).map((part, index) => {
          if (part.startsWith('@')) {
            return <span key={index} className="mention-highlight">{part}</span>
          }
          return <span key={index}>{part}</span>
        })}
      </div>
      {comment.is_robot === 1 && comment.robot_status !== 'hidden' && onRobotAction && comment.robot_action !== 'review' && (
        <div className="robot-comment-actions">
          {comment.robot_status === 'pending' && (
            <>
              <button 
                className="robot-action-btn robot-update-btn" 
                onClick={() => onRobotAction(comment.id, 'update')}
              >
                更新
              </button>
              <button 
                className="robot-action-btn robot-revoke-btn" 
                onClick={() => onRobotAction(comment.id, 'revoke')}
              >
                撤销
              </button>
            </>
          )}
          {comment.robot_status === 'updated' && (
            <span className="robot-status-text">已更新</span>
          )}
          {comment.robot_status === 'revoked' && (
            <span className="robot-status-text">已撤销</span>
          )}
          <button 
            className="robot-action-btn robot-hide-btn" 
            onClick={() => onRobotAction(comment.id, 'hide')}
          >
            不显示
          </button>
        </div>
      )}
      {(comment.is_robot !== 1 || comment.robot_action === 'review') && (
        <button 
          className="reply-btn" 
          onClick={() => setShowReplyInput(!showReplyInput)}
        >
          {showReplyInput ? '取消回复' : '回复'}
        </button>
      )}
      {showReplyInput && (
        <div className="reply-input-box">
          <textarea
            className="reply-textarea"
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            placeholder="输入回复..."
            rows={2}
          />
          <div className="reply-actions">
            <button className="reply-submit-btn" onClick={handleReply}>
              提交
            </button>
            <button 
              className="reply-cancel-btn" 
              onClick={() => {
                setShowReplyInput(false)
                setReplyText('')
              }}
            >
              取消
            </button>
          </div>
        </div>
      )}
      {comment.replies && comment.replies.length > 0 && (
        <div className="comment-replies">
          {comment.replies.map((reply) => (
            <CommentItem
              key={reply.id}
              comment={reply}
              onReply={onReply}
              onCommentHover={onCommentHover}
              onCommentClick={onCommentClick}
              level={level + 1}
            />
          ))}
        </div>
      )}
    </div>
  )
}

const CommentPanel: React.FC<CommentPanelProps> = ({ comments, onReply, onCommentHover, onRobotAction, onCommentClick }) => {
  // 过滤掉隐藏的robot评论
  const visibleComments = comments.filter(comment => 
    !(comment.is_robot === 1 && comment.robot_status === 'hidden')
  )
  
  // 阻止评论区的事件传播到编辑器
  const handlePanelMouseDown = (e: React.MouseEvent) => {
    e.stopPropagation()
  }

  const handlePanelClick = (e: React.MouseEvent) => {
    e.stopPropagation()
  }
  
  return (
    <div 
      className="comment-panel"
      onMouseDown={handlePanelMouseDown}
      onClick={handlePanelClick}
    >
      <h3>评论 ({visibleComments.length})</h3>
      <div className="comment-list">
        {visibleComments.length === 0 ? (
          <div className="no-comments">暂无评论</div>
        ) : (
          visibleComments.map((comment) => (
            <CommentItem
              key={comment.id}
              comment={comment}
              onReply={onReply}
              onCommentHover={onCommentHover}
              onRobotAction={onRobotAction}
              onCommentClick={onCommentClick}
            />
          ))
        )}
      </div>
    </div>
  )
}

export default CommentPanel