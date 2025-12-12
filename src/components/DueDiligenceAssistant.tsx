import React, { useState } from 'react'
import './DueDiligenceAssistant.css'
import {
  generatePrevisitReport,
  downloadPrevisitTemplate,
  batchGeneratePrevisitReports,
} from '../services/api'
import { searchGbIndustries, GbIndustryItem } from '../utils/gbIndustries'

interface DueDiligenceAssistantProps {
  onReportCreated: (documentId: string) => void
  onAfterCreate?: () => void | Promise<void>
}

const DueDiligenceAssistant: React.FC<DueDiligenceAssistantProps> = ({
  onReportCreated,
  onAfterCreate,
}) => {
  const [companyName, setCompanyName] = useState('')
  const [industry, setIndustry] = useState('')
  const [industrySuggestions, setIndustrySuggestions] = useState<GbIndustryItem[]>([])
  const [requirements, setRequirements] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const [batchFile, setBatchFile] = useState<File | null>(null)
  const [batchLoading, setBatchLoading] = useState(false)
  const [batchMessage, setBatchMessage] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSuccessMessage(null)

    const trimmedCompany = companyName.trim()
    if (!trimmedCompany) {
      setError('请输入公司名称')
      return
    }

    setLoading(true)
    try {
      const result = await generatePrevisitReport(trimmedCompany, industry.trim() || undefined, requirements.trim() || undefined)
      if (result?.id) {
        setSuccessMessage('访前报告已生成，并已加入文档列表')
        onReportCreated(result.id)
        await onAfterCreate?.()
      } else {
        setError('生成报告成功，但返回数据格式异常，请刷新后在文档列表中查看')
      }
    } catch (err: any) {
      setError(err.message || '生成访前报告失败，请稍后重试')
    } finally {
      setLoading(false)
    }
  }

  const renderIndustrySuggestions = () => {
    if (!industrySuggestions.length) return null
    return (
      <div className="dda-suggestion-panel">
        {industrySuggestions.map((item) => (
          <button
            type="button"
            key={item.code}
            className="dda-suggestion-item"
            onMouseDown={(e) => {
              e.preventDefault()
              setIndustry(item.name)
              setIndustrySuggestions([])
            }}
          >
            {item.name}
          </button>
        ))}
      </div>
    )
  }

  const handleDownloadTemplate = async () => {
    try {
      await downloadPrevisitTemplate()
    } catch (err: any) {
      setError(err.message || '下载模板失败，请稍后重试')
    }
  }

  const handleBatchSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setBatchMessage(null)

    if (!batchFile) {
      setError('请先选择要上传的模板文件')
      return
    }

    setBatchLoading(true)
    try {
      const result = await batchGeneratePrevisitReports(batchFile, requirements)
      if (result?.success_count > 0) {
        const { total_rows, success_count, failed_count, documents } = result
        setBatchMessage(
          `批量生成完成：有效行数 ${total_rows}，成功 ${success_count} 条，失败 ${failed_count} 条。`
        )
        // 如果有生成的文档，默认打开第一条，并刷新文档列表
        if (documents && documents.length > 0) {
          onReportCreated(documents[0].id)
          await onAfterCreate?.()
        } else {
          await onAfterCreate?.()
        }
      } else {
        setBatchMessage('未成功生成任何报告，请检查Excel内容是否正确填写公司名称。')
      }
    } catch (err: any) {
      setError(err.message || '批量生成访前报告失败，请稍后重试')
    } finally {
      setBatchLoading(false)
    }
  }

  return (
    <div className="dda-page">
      <div className="dda-header">
        <h2>访前报告助手</h2>
        <p className="dda-subtitle">
          输入公司名称和行业信息，系统自动生成授信尽调访前报告，并按文档管理逻辑统一管理。
        </p>
      </div>
      <div className="dda-content">
        <div className="dda-form-column">
          <form className="dda-form" onSubmit={handleSubmit}>
            <div className="dda-section-title">单个企业生成</div>
            <div className="dda-form-group">
              <label className="dda-label">
                公司名称<span className="dda-required">*</span>
              </label>
              <input
                className="dda-input"
                placeholder="请输入拟尽调企业名称，如“万达集团股份有限公司”"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
              />
            </div>

            <div className="dda-form-group">
              <label className="dda-label">所属行业</label>
              <div className="dda-cascader" tabIndex={-1}>
                <input
                  className="dda-input"
                  placeholder="可输入关键字（国标/常见行业），如“软件”“制造业”"
                  value={industry}
                  onChange={(e) => {
                    const val = e.target.value
                    setIndustry(val)
                    setIndustrySuggestions(val ? searchGbIndustries(val, 12) : [])
                  }}
                  onFocus={() => {
                    if (industry) {
                      setIndustrySuggestions(searchGbIndustries(industry, 12))
                    }
                  }}
                  onBlur={() => setTimeout(() => setIndustrySuggestions([]), 120)}
                />
                {renderIndustrySuggestions()}
              </div>
            </div>

            <div className="dda-form-group">
              <label className="dda-label">补充说明 / 重点关注事项（可选）</label>
              <textarea
                className="dda-textarea"
                rows={4}
                placeholder="可填写本次授信背景、拟合作产品、额度规模、已识别的风险点等，帮助系统更有针对性地生成内容。"
                value={requirements}
                onChange={(e) => setRequirements(e.target.value)}
              />
            </div>

            {error && <div className="dda-alert dda-alert-error">{error}</div>}
            {successMessage && <div className="dda-alert dda-alert-success">{successMessage}</div>}

            <div className="dda-actions">
              <button className="dda-submit-btn" type="submit" disabled={loading}>
                {loading ? '正在生成访前报告…' : '生成访前报告并打开编辑'}
              </button>
            </div>
          </form>

          <form className="dda-form dda-form-batch" onSubmit={handleBatchSubmit}>
            <div className="dda-section-title">批量生成</div>
            <div className="dda-form-group-inline">
              <button
                type="button"
                className="dda-secondary-btn"
                onClick={handleDownloadTemplate}
              >
                下载Excel模板
              </button>
              <input
                type="file"
                accept=".xlsx,.xlsm"
                onChange={(e) => setBatchFile(e.target.files?.[0] || null)}
              />
            </div>
            <div className="dda-form-group">
              <span className="dda-hint">
                模板中每行一家公司，系统会按“公司名称、所属行业”批量生成访前报告，创建人为当前登录用户。
              </span>
            </div>
            {batchMessage && <div className="dda-alert dda-alert-success">{batchMessage}</div>}
            <div className="dda-actions">
              <button className="dda-submit-btn" type="submit" disabled={batchLoading}>
                {batchLoading ? '正在批量生成…' : '上传模板并批量生成'}
              </button>
            </div>
          </form>
        </div>

        <div className="dda-tips-card">
          <h3>使用小贴士</h3>
          <ul>
            <li>生成的访前报告会自动进入“文档列表”，支持后续协同编辑、评论和分享。</li>
            <li>建议尽量补充本次业务背景、额度诉求等信息，提升报告的针对性。</li>
            <li>批量生成时，模板中必须填写公司名称，所属行业可为空。</li>
            <li>生成结果为辅助材料，请结合企业实际情况和银行内部制度进行审慎判断。</li>
          </ul>
        </div>
      </div>
    </div>
  )
}

export default DueDiligenceAssistant


