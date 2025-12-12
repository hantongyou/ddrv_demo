import React, { useState } from 'react'
import './CustomerQABot.css'

type CustomerQABotProps = {
  companyName?: string
  industry?: string
}

type Message = {
  id: number
  role: 'user' | 'bot'
  text: string
}

const CustomerQABot: React.FC<CustomerQABotProps> = ({ companyName, industry }) => {
  const [isOpen, setIsOpen] = useState(false)
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState<Message[]>(() => {
    const introParts = []
    if (companyName) introParts.push(`【${companyName}】`)
    if (industry) introParts.push(`所属行业：${industry}`)
    const introSuffix =
      introParts.length > 0
        ? `当前上下文：${introParts.join('，')}。你可以就客户经营、行业情况、风险点等发起提问。`
        : '请输入企业名称并生成综合视图后，机器人将结合该客户及行业为你提供辅助说明。'
    return [
      {
        id: 1,
        role: 'bot',
        text: `您好，我是客户问答助理，支持就单个客户及其所在行业进行快速问询。${introSuffix}`,
      },
    ]
  })

  const handleSend = () => {
    const content = input.trim()
    if (!content) return

    setMessages((prev) => [
      ...prev,
      {
        id: prev.length + 1,
        role: 'user',
        text: content,
      },
    ])

    const contextPrefix =
      companyName || industry
        ? `基于当前客户${companyName ? `【${companyName}】` : ''}${
            industry ? `，所属行业【${industry}】` : ''
          }，`
        : ''

    const reply = `${contextPrefix}以下为示例性分析回答，仅用于页面展示：\n\n1）从公开信息和一般行业特征看，该客户在资产规模、营收体量和盈利能力方面处于行业中上水平；\n2）可重点关注应收账款回款节奏、主要交易对手集中度以及行业景气度变化；\n3）如需正式尽调结论，请结合内部风控系统、授信客户信息系统和外部征信平台进一步核实。`

    setMessages((prev) => [
      ...prev,
      {
        id: prev.length + 2,
        role: 'bot',
        text: reply,
      },
    ])
    setInput('')
  }

  return (
    <>
      <button
        className="qa-bot-toggle"
        onClick={() => setIsOpen((open) => !open)}
        title="客户问答机器人"
      >
        问
      </button>
      {isOpen && (
        <div className="qa-bot-panel">
          <div className="qa-bot-header">
            <div>
              <div className="qa-bot-title">客户问答机器人</div>
              {companyName && (
                <div className="qa-bot-subtitle">
                  当前客户：<span>{companyName}</span>
                </div>
              )}
            </div>
            <button className="qa-bot-close" onClick={() => setIsOpen(false)}>
              ×
            </button>
          </div>
          <div className="qa-bot-body">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={
                  msg.role === 'user' ? 'qa-bot-message qa-bot-message--user' : 'qa-bot-message'
                }
              >
                <div className="qa-bot-message-role">
                  {msg.role === 'user' ? '我' : '机器人'}
                </div>
                <div className="qa-bot-message-text">
                  {msg.text.split('\n').map((line, index) => (
                    <p key={index}>{line}</p>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="qa-bot-input-bar">
            <input
              className="qa-bot-input"
              placeholder="请输入想了解的问题，例如：该客户的行业整体风险如何？"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  handleSend()
                }
              }}
            />
            <button className="qa-bot-send" onClick={handleSend}>
              发送
            </button>
          </div>
        </div>
      )}
    </>
  )
}

export default CustomerQABot


