import React, { useState } from 'react'
import './DueDiligenceReportAssistant.css'
import {
  saveDiligenceReport,
  generateDiligenceReport,
  uploadDiligencePackage,
  downloadDiligenceTemplate,
} from '../services/api'
import { GbIndustryItem, GbIndustryNode, buildGbIndustryTree, searchGbIndustries } from '../utils/gbIndustries'

interface DueDiligenceReportAssistantProps {
  onSave?: () => void
  onReportCreated?: (docId: string) => void
  onAfterCreate?: () => void | Promise<void>
}

// 行内客户示例（用于模糊匹配和客户号反显）
const INTERNAL_CUSTOMERS = [
  { name: '万达集团股份有限公司', customerNo: 'C000012345' },
  { name: '上海电气集团股份有限公司', customerNo: 'C000045678' },
  { name: '中国宝武钢铁集团有限公司', customerNo: 'C000078901' },
  { name: '京东方科技集团股份有限公司', customerNo: 'C000099988' },
  { name: '中车株洲电力机车有限公司', customerNo: 'C000065432' },
  { name: '华润置地有限公司', customerNo: 'C000043210' },
]

interface CustomerInfo {
  companyName: string
  unifiedSocialCreditCode: string
  legalRepresentative: string
  registeredAddress: string
  registeredCapital: string
  establishmentDate: string
  businessScope: string
  industry: string
  loanProduct: string
  loanTenor: string
  techQualified: boolean
  loanMethod: string
  loanRate: string
  applicationAmount: string
  applicationMode: string
  contactPerson: string
  contactPhone: string
  contactEmail: string
  // 担保人信息（兼容后端字段）
  guarantorCompanyName: string
  guarantorUnifiedSocialCreditCode: string
  guarantorLegalRepresentative: string
  guarantorRegisteredAddress: string
  guarantorContactPerson: string
  guarantorContactPhone: string
  guarantorContactEmail: string
}

interface GuarantorInfo {
  type: 'enterprise' | 'individual'
  companyName: string
  personName: string
  idType: string
  idNumber: string
  customerNo: string | null
}

const defaultCustomerInfo: CustomerInfo = {
  companyName: '',
  unifiedSocialCreditCode: '',
  legalRepresentative: '',
  registeredAddress: '',
  registeredCapital: '',
  establishmentDate: '',
  businessScope: '',
  industry: '',
  loanProduct: '',
  loanTenor: '',
  techQualified: false,
  loanMethod: '',
  loanRate: '',
  applicationAmount: '',
  applicationMode: '',
  contactPerson: '',
  contactPhone: '',
  contactEmail: '',
  guarantorCompanyName: '',
  guarantorUnifiedSocialCreditCode: '',
  guarantorLegalRepresentative: '',
  guarantorRegisteredAddress: '',
  guarantorContactPerson: '',
  guarantorContactPhone: '',
  guarantorContactEmail: '',
}

const deriveTechQualified = (info: Pick<CustomerInfo, 'companyName' | 'industry' | 'businessScope'>) => {
  const text = `${info.companyName} ${info.industry} ${info.businessScope}`.toLowerCase()
  const keywords = ['科创', '专精特新', '高新技术', '科技']
  return keywords.some((k) => text.includes(k.toLowerCase()))
}

const loadPersistedState = () => {
  try {
    const raw = localStorage.getItem('ddra_form_state')
    if (raw) {
      const parsed = JSON.parse(raw)
      const parsedGuarantors: GuarantorInfo[] = Array.isArray(parsed.guarantors)
        ? parsed.guarantors.map((g: any) => ({
            type: g?.type === 'individual' ? 'individual' : 'enterprise',
            companyName: g?.companyName || '',
            personName: g?.personName || '',
            idType: g?.idType || '',
            idNumber: g?.idNumber || '',
            customerNo: g?.customerNo || null,
          }))
        : []
      return {
        customerInfo: { ...defaultCustomerInfo, ...(parsed.customerInfo || {}) },
        applicantCustomerNo: parsed.applicantCustomerNo ?? null,
        guarantors: parsedGuarantors,
      }
    }
  } catch (err) {
    console.warn('加载尽调报告助手缓存失败', err)
  }
  return {
    customerInfo: defaultCustomerInfo,
    applicantCustomerNo: null as string | null,
    guarantors: [] as GuarantorInfo[],
  }
}

const DueDiligenceReportAssistant: React.FC<DueDiligenceReportAssistantProps> = ({
  onSave,
  onReportCreated,
  onAfterCreate,
}) => {
  const persisted = loadPersistedState()
  const [customerInfo, setCustomerInfo] = useState<CustomerInfo>(persisted.customerInfo)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const [packageUploading, setPackageUploading] = useState(false)
  const [packageName, setPackageName] = useState<string | null>(null)
  const [packageFileId, setPackageFileId] = useState<string | null>(null)
  const [applicantCustomerNo, setApplicantCustomerNo] = useState<string | null>(
    persisted.applicantCustomerNo
  )
  const [applicantSuggestions, setApplicantSuggestions] = useState<typeof INTERNAL_CUSTOMERS>([])
  const [guarantors, setGuarantors] = useState<GuarantorInfo[]>(persisted.guarantors)
  const [guarantorSuggestions, setGuarantorSuggestions] = useState<
    typeof INTERNAL_CUSTOMERS[]
  >(persisted.guarantors.map(() => []))
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null)
  const [industrySuggestions, setIndustrySuggestions] = useState<GbIndustryItem[]>([])
  const [industryTree] = useState<GbIndustryNode[]>(buildGbIndustryTree())
  const [activeIndustryParent, setActiveIndustryParent] = useState<GbIndustryNode | null>(null)
  const [showIndustryPanel, setShowIndustryPanel] = useState(false)
  const [availableTenors, setAvailableTenors] = useState<string[]>([])
  const [currentStep, setCurrentStep] = useState<'form' | 'sources' | 'preview'>('form')
  const [selectedSources, setSelectedSources] = useState<string[]>(['crm_view', 'uploaded_files'])
  const [generating, setGenerating] = useState(false)
  const [progress, setProgress] = useState(0)
  const [generatedReport, setGeneratedReport] = useState<string | null>(null)

  // 报告章节列表
  const REPORT_SECTIONS = [
    { value: 'basic', label: '企业基本情况' },
    { value: 'industry', label: '行业与竞争' },
    { value: 'finance', label: '经营与财务' },
    { value: 'credit', label: '授信需求与用途' },
    { value: 'risk', label: '风险识别与缓释' },
    { value: 'summary', label: '综合意见' },
  ]

  // 信息源配置：每个信息源对应章节、权重、提示词
  interface SourceConfig {
    chapters: string[]
    weight: number
    prompt: string
  }
  const [sourceConfigs, setSourceConfigs] = useState<Record<string, SourceConfig>>(() => {
    const saved = localStorage.getItem('ddra_source_configs')
    if (saved) {
      try {
        return JSON.parse(saved)
      } catch (e) {
        console.warn('加载信息源配置失败', e)
      }
    }
    return {}
  })

  // 配置管理
  interface SavedConfig {
    name: string
    sourceConfigs: Record<string, SourceConfig>
    createdAt: string
  }
  const [savedConfigs, setSavedConfigs] = useState<SavedConfig[]>(() => {
    const saved = localStorage.getItem('ddra_saved_configs')
    if (saved) {
      try {
        return JSON.parse(saved)
      } catch (e) {
        console.warn('加载保存的配置列表失败', e)
      }
    }
    return []
  })
  const [currentConfigName, setCurrentConfigName] = useState<string>('')
  const [showConfigModal, setShowConfigModal] = useState(false)

  React.useEffect(() => {
    if (showIndustryPanel && !activeIndustryParent && industryTree.length) {
      setActiveIndustryParent(industryTree[0])
    }
  }, [showIndustryPanel, activeIndustryParent, industryTree])

  React.useEffect(() => {
    const qualified = deriveTechQualified({
      companyName: customerInfo.companyName,
      industry: customerInfo.industry,
      businessScope: customerInfo.businessScope,
    })
    setCustomerInfo((prev) => (prev.techQualified === qualified ? prev : { ...prev, techQualified: qualified }))
  }, [customerInfo.companyName, customerInfo.industry, customerInfo.businessScope])

  const SOURCE_OPTIONS: Array<{ key: string; label: string; desc: string }> = [
    { key: 'crm_view', label: '对公CRM客户综合视图', desc: '客户标签、基本信息、关系、授信概况' },
    { key: 'uploaded_files', label: '尽调助手上传文件', desc: '本页上传的尽调材料压缩包与附件' },
    { key: 'rad', label: 'RAD系统', desc: '内部审批、风险评级与流程记录' },
    { key: 'smart_finance', label: '智能财报系统', desc: '财务报表、指标与趋势分析' },
    { key: 'external', label: '外部/第三方数据', desc: '舆情、法律诉讼、工商与供应链数据' },
  ]

  const toggleSource = (key: string) => {
    setSelectedSources((prev) => {
      const newSelected = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
      // 如果取消选择，清除配置
      if (!newSelected.includes(key)) {
        setSourceConfigs((configs) => {
          const updated = { ...configs }
          delete updated[key]
          return updated
        })
      } else if (!sourceConfigs[key]) {
        // 如果新选择且没有配置，初始化默认配置
        setSourceConfigs((configs) => ({
          ...configs,
          [key]: { chapters: [], weight: 1.0, prompt: '' },
        }))
      }
      return newSelected
    })
  }

  const updateSourceConfig = (key: string, updates: Partial<SourceConfig>) => {
    setSourceConfigs((configs) => ({
      ...configs,
      [key]: { ...(configs[key] || { chapters: [], weight: 1.0, prompt: '' }), ...updates },
    }))
  }

  const saveConfig = () => {
    if (!currentConfigName.trim()) {
      setError('请输入配置名称')
      return
    }
    const newConfig: SavedConfig = {
      name: currentConfigName.trim(),
      sourceConfigs: { ...sourceConfigs },
      createdAt: new Date().toISOString(),
    }
    const updated = [...savedConfigs.filter((c) => c.name !== newConfig.name), newConfig]
    setSavedConfigs(updated)
    localStorage.setItem('ddra_saved_configs', JSON.stringify(updated))
    setCurrentConfigName('')
    setShowConfigModal(false)
    setSuccessMessage(`配置"${newConfig.name}"已保存`)
  }

  const loadConfig = (config: SavedConfig) => {
    setSourceConfigs(config.sourceConfigs)
    setShowConfigModal(false)
    setSuccessMessage(`已加载配置"${config.name}"`)
  }

  const deleteConfig = (name: string) => {
    const updated = savedConfigs.filter((c) => c.name !== name)
    setSavedConfigs(updated)
    localStorage.setItem('ddra_saved_configs', JSON.stringify(updated))
    setSuccessMessage(`配置"${name}"已删除`)
  }

  React.useEffect(() => {
    localStorage.setItem('ddra_source_configs', JSON.stringify(sourceConfigs))
  }, [sourceConfigs])

  const handleGenerateReport = async () => {
    if (!selectedSources.length) {
      setError('请选择至少一个信息源用于生成报告')
      return
    }
    
    if (!customerInfo.companyName.trim()) {
      setError('请输入申请人公司名称')
      return
    }

    setError(null)
    setSuccessMessage(null)
    setGenerating(true)
    setProgress(0)

    const timer = setInterval(() => {
      setProgress((p) => (p < 90 ? p + 10 : p))
    }, 300)

    try {
      const primaryGuarantor =
        guarantors.find((g) => g.type === 'enterprise' && g.companyName.trim())?.companyName || ''

      // 调用生成报告API
      const result = await generateDiligenceReport({
        customerInfo: { ...customerInfo, guarantorCompanyName: primaryGuarantor },
        fileUploads: packageFileId
          ? [{ categoryId: 'zip_package', fileId: packageFileId }]
          : [],
      })

      clearInterval(timer)
      setProgress(100)

      if (result?.id) {
        setSuccessMessage('尽调报告已生成，并已加入文档列表')
        onReportCreated?.(result.id)
        await onAfterCreate?.()
        // 跳转到预览步骤
        const preview = `报告信息源：${selectedSources
          .map((k) => SOURCE_OPTIONS.find((o) => o.key === k)?.label || k)
          .join(' / ')}`
        setGeneratedReport(preview)
        setCurrentStep('preview')
      } else {
        setError('生成报告成功，但返回数据格式异常，请刷新后在文档列表中查看')
      }
    } catch (err: any) {
      clearInterval(timer)
      setError(err.message || '生成尽调报告失败，请稍后重试')
    } finally {
      setGenerating(false)
    }
  }

  React.useEffect(() => {
    localStorage.setItem(
      'ddra_form_state',
      JSON.stringify({ customerInfo, applicantCustomerNo, guarantors })
    )
  }, [customerInfo, applicantCustomerNo, guarantors])

  const handleInputChange = (field: keyof CustomerInfo, value: string) => {
    setCustomerInfo(prev => ({ ...prev, [field]: value }))
    if (field === 'companyName') {
      setApplicantCustomerNo(null)
      setApplicantSuggestions(
        value.trim()
          ? INTERNAL_CUSTOMERS.filter((c) => c.name.toLowerCase().includes(value.trim().toLowerCase())).slice(0, 5)
          : []
      )
    }
  }

  const handleIndustryChange = (value: string) => {
    handleInputChange('industry', value)
    const results = searchGbIndustries(value, 12)
    setIndustrySuggestions(results)
    setShowIndustryPanel(true)
  }

  const selectIndustry = (item: GbIndustryItem) => {
    setCustomerInfo((prev) => ({ ...prev, industry: `${item.code} ${item.name}` }))
    setIndustrySuggestions([])
    setShowIndustryPanel(false)
  }

  const LOAN_PRODUCTS: Array<{ value: string; label: string; maxYear: number }> = [
    { value: 'fixed_asset', label: '固定资产贷款', maxYear: 3 },
    { value: 'working_capital', label: '流动资金贷款', maxYear: 1 },
    { value: 'supply_chain', label: '供应链贷款', maxYear: 2 },
    { value: 'trade_finance', label: '贸易融资', maxYear: 1 },
    { value: 'bill_pool', label: '票据池', maxYear: 1 },
    { value: 'guarantee', label: '保函', maxYear: 2 },
    { value: 'tech_incubation', label: '科创孵化贷', maxYear: 3 },
  ]

  const buildTenors = (maxYear: number) => {
    const tenors: string[] = []
    for (let m = 6; m <= maxYear * 12; m += 6) {
      tenors.push(`${m} 个月`)
    }
    return tenors
  }

  const handleLoanProductChange = (value: string) => {
    const product = LOAN_PRODUCTS.find((p) => p.value === value)
    const tenors = product ? buildTenors(product.maxYear) : []
    setAvailableTenors(tenors)
    setCustomerInfo((prev) => ({
      ...prev,
      loanProduct: value,
      loanTenor: tenors[0] || '',
    }))
  }

  React.useEffect(() => {
    if (customerInfo.loanProduct) {
      const product = LOAN_PRODUCTS.find((p) => p.value === customerInfo.loanProduct)
      const tenors = product ? buildTenors(product.maxYear) : []
      setAvailableTenors(tenors)
    }
  }, []) // 初始化时填充可选期限

  const addGuarantor = () => {
    setGuarantors((prev) => [
      ...prev,
      { type: 'enterprise', companyName: '', personName: '', idType: '', idNumber: '', customerNo: null },
    ])
    setGuarantorSuggestions((prev) => [...prev, []])
  }

  const handleGuarantorChange = (
    index: number,
    field: keyof GuarantorInfo,
    value: string
  ) => {
    setGuarantors((prev) => {
      const next = [...prev]
      const base = next[index] || {
        type: 'enterprise',
        companyName: '',
        personName: '',
        idType: '',
        idNumber: '',
        customerNo: null,
      }
      if (field === 'type') {
        // 重置与类型相关的字段
        next[index] = {
          ...base,
          type: value === 'individual' ? 'individual' : 'enterprise',
          companyName: '',
          personName: '',
          idType: '',
          idNumber: '',
          customerNo: null,
        }
      } else {
        next[index] = { ...base, [field]: value, customerNo: null }
      }
      return next
    })
    if (field === 'companyName') {
      setGuarantorSuggestions((prev) => {
        const next = [...prev]
        next[index] = value.trim()
          ? INTERNAL_CUSTOMERS.filter((c) =>
              c.name.toLowerCase().includes(value.trim().toLowerCase())
            ).slice(0, 5)
          : []
        return next
      })
    }
  }

  const selectGuarantor = (index: number, name: string, customerNo: string) => {
    setGuarantors((prev) => {
      const next = [...prev]
      next[index] = {
        ...next[index],
        type: 'enterprise',
        companyName: name,
        personName: '',
        idType: '',
        idNumber: '',
        customerNo,
      }
      return next
    })
    setGuarantorSuggestions((prev) => {
      const next = [...prev]
      next[index] = []
      return next
    })
    localStorage.setItem('overview_prefill_name', name)
  }

  const handleDragStart = (index: number) => {
    setDraggingIndex(index)
  }

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
  }

  const handleDrop = (targetIndex: number) => {
    if (draggingIndex === null || draggingIndex === targetIndex) return
    setGuarantors((prev) => {
      const next = [...prev]
      const [moved] = next.splice(draggingIndex, 1)
      next.splice(targetIndex, 0, moved)
      return next
    })
    setGuarantorSuggestions((prev) => {
      const next = [...prev]
      const [moved] = next.splice(draggingIndex, 1)
      next.splice(targetIndex, 0, moved)
      return next
    })
    setDraggingIndex(null)
  }

  const removeGuarantor = (index: number) => {
    setGuarantors((prev) => prev.filter((_, i) => i !== index))
    setGuarantorSuggestions((prev) => prev.filter((_, i) => i !== index))
    setDraggingIndex(null)
  }

  const handleSave = async (goNext = false) => {
    if (!customerInfo.companyName.trim()) {
      setError('请输入申请人公司名称')
      return false
    }

    const primaryGuarantor =
      guarantors.find((g) => g.type === 'enterprise' && g.companyName.trim())?.companyName || ''

    setLoading(true)
    setError(null)
    setSuccessMessage(null)

    try {
      await saveDiligenceReport({
        customerInfo: { ...customerInfo, guarantorCompanyName: primaryGuarantor },
        fileUploads: packageFileId
          ? [{ categoryId: 'zip_package', fileId: packageFileId }]
          : [],
        guarantors,
      })

      setSuccessMessage('尽调报告信息保存成功')
      if (goNext) {
        setCurrentStep('sources')
      }
      onSave?.()
      return true
    } catch (err: any) {
      setError(err.message || '保存失败，请稍后重试')
      return false
    } finally {
      setLoading(false)
    }
  }

  const handleDownloadTemplate = async () => {
    setError(null)
    try {
      await downloadDiligenceTemplate()
    } catch (err: any) {
      setError(err.message || '下载模板失败')
    }
  }

  const handlePackageUpload = async (file: File | null) => {
    if (!file) return
    if (!file.name.toLowerCase().endsWith('.zip')) {
      setError('请上传 .zip 压缩包')
      return
    }
    setPackageUploading(true)
    setError(null)
    setSuccessMessage(null)
    try {
      const res = await uploadDiligencePackage(file)
      setPackageName(file.name)
      setPackageFileId(res.file_id)
      setSuccessMessage(res.message || '压缩包上传成功')
    } catch (err: any) {
      setError(err.message || '压缩包上传失败')
    } finally {
      setPackageUploading(false)
    }
  }

  const selectCustomer = (field: 'companyName', name: string, customerNo: string) => {
    handleInputChange(field, name)
    setApplicantCustomerNo(customerNo)
    setApplicantSuggestions([])
    localStorage.setItem('overview_prefill_name', name)
  }

  const renderSuggestions = (
    suggestions: typeof INTERNAL_CUSTOMERS,
    onSelect: (name: string, customerNo: string) => void
  ) => {
    if (!suggestions.length) return null
    return (
      <div className="ddra-suggestion-list">
        {suggestions.map((item) => (
          <button
            type="button"
            key={item.customerNo}
            className="ddra-suggestion-item"
            onClick={() => onSelect(item.name, item.customerNo)}
          >
            <span className="ddra-suggestion-name">{item.name}</span>
            <span className="ddra-suggestion-no">{item.customerNo}</span>
          </button>
        ))}
      </div>
    )
  }

  return (
    <div className="ddra-page">
      <div className="ddra-header">
        <h2>尽调报告助手</h2>
        <p className="ddra-subtitle">
          填写对公客户信息并上传材料压缩包，系统将统一管理尽调报告所需材料。
        </p>
        <div className="ddra-header-actions">
          <button className="ddra-primary-btn" type="button" onClick={handleDownloadTemplate}>
            下载材料模板压缩包
          </button>
          <label className="ddra-upload-package">
            <input
              type="file"
              accept=".zip"
              onChange={(e) => handlePackageUpload(e.target.files?.[0] || null)}
              disabled={packageUploading}
            />
            <span>{packageUploading ? '上传中...' : '上传打包文件（ZIP）'}</span>
          </label>
          {packageName && <span className="ddra-package-name">已上传：{packageName}</span>}
        </div>
      </div>

      <div className="ddra-content">
        <div className="ddra-form-section">
          <div className="ddra-steps">
            <div className={`ddra-step ${currentStep === 'form' ? 'active' : ''}`}>1. 填写申请信息</div>
            <div className={`ddra-step ${currentStep === 'sources' ? 'active' : ''}`}>2. 选择信息源</div>
            <div className={`ddra-step ${currentStep === 'preview' ? 'active' : ''}`}>3. 生成报告</div>
          </div>

          {currentStep === 'form' && (
            <div className="ddra-section">
              <h3 className="ddra-section-title">申请人基本信息</h3>
              <div className="ddra-form-grid">
              <div className="ddra-form-group">
                <label className="ddra-label">
                  公司名称<span className="ddra-required">*</span>
                </label>
                <input
                  type="text"
                  className="ddra-input"
                  value={customerInfo.companyName}
                  onChange={(e) => handleInputChange('companyName', e.target.value)}
                  placeholder="请输入公司全称"
                />
                {applicantCustomerNo && (
                  <div className="ddra-tag">
                    行内客户号：{applicantCustomerNo}
                    <button
                      type="button"
                      className="ddra-link-btn"
                      onClick={() => {
                        localStorage.setItem('overview_prefill_name', customerInfo.companyName)
                        window.dispatchEvent(
                          new CustomEvent('navigate_to_overview', {
                            detail: { name: customerInfo.companyName },
                          })
                        )
                      }}
                    >
                      查看客户综合视图
                    </button>
                  </div>
                )}
                {renderSuggestions(applicantSuggestions, (name, no) =>
                  selectCustomer('companyName', name, no)
                )}
              </div>
              <div className="ddra-form-group">
                <label className="ddra-label">所属行业（国标分类）</label>
                <div
                  className="ddra-cascader"
                  onFocus={() => setShowIndustryPanel(true)}
                  onBlur={() => setTimeout(() => setShowIndustryPanel(false), 120)}
                  tabIndex={-1}
                >
                  <input
                    type="text"
                    className="ddra-input"
                    value={customerInfo.industry}
                    onChange={(e) => handleIndustryChange(e.target.value)}
                    placeholder="输入关键字筛选，或从左侧大类选择"
                    onFocus={(e) => {
                      e.stopPropagation()
                      setShowIndustryPanel(true)
                    if (!activeIndustryParent && industryTree.length) {
                      setActiveIndustryParent(industryTree[0])
                    }
                      setIndustrySuggestions(
                        customerInfo.industry ? searchGbIndustries(customerInfo.industry, 12) : []
                      )
                    }}
                  />
                  {showIndustryPanel && (
                    <div className="ddra-cascader-panel">
                      <div className="ddra-cascader-column">
                        {industryTree.map((node) => (
                          <button
                            type="button"
                            key={node.code}
                            className={`ddra-cascader-item ${
                              activeIndustryParent?.code === node.code ? 'active' : ''
                            }`}
                            onMouseEnter={() => setActiveIndustryParent(node)}
                            onMouseDown={(e) => {
                              e.preventDefault()
                              setActiveIndustryParent(node)
                            }}
                          >
                            <span className="ddra-industry-code">{node.code}</span>
                            <span className="ddra-cascader-label">{node.name}</span>
                          </button>
                        ))}
                      </div>
                      <div className="ddra-cascader-column ddra-cascader-children">
                        {industrySuggestions.length > 0 ? (
                          industrySuggestions.map((item) => (
                            <button
                              type="button"
                              key={item.code}
                              className="ddra-cascader-item ddra-industry-option"
                              onMouseDown={(e) => {
                                e.preventDefault()
                                selectIndustry(item)
                              }}
                            >
                              <span className="ddra-industry-code">{item.code}</span>
                              <span className="ddra-industry-path">{item.path}</span>
                            </button>
                          ))
                        ) : activeIndustryParent?.children?.length ? (
                          activeIndustryParent.children.map((child) => (
                            <div key={child.code} className="ddra-cascader-group">
                              <div className="ddra-cascader-group-title">
                                <span className="ddra-industry-code">{child.code}</span>
                                <span className="ddra-cascader-label">{child.name}</span>
                              </div>
                              {child.children?.length ? (
                                child.children.map((leaf) => (
                                  <button
                                    type="button"
                                    key={leaf.code}
                                    className="ddra-cascader-item ddra-industry-option"
                                    onMouseDown={(e) => {
                                      e.preventDefault()
                                      selectIndustry(leaf)
                                    }}
                                  >
                                    <span className="ddra-industry-code">{leaf.code}</span>
                                    <span className="ddra-industry-path">{leaf.path}</span>
                                  </button>
                                ))
                              ) : (
                                <button
                                  type="button"
                                  className="ddra-cascader-item ddra-industry-option"
                                  onMouseDown={(e) => {
                                    e.preventDefault()
                                    selectIndustry(child)
                                  }}
                                >
                                  <span className="ddra-industry-code">{child.code}</span>
                                  <span className="ddra-industry-path">{child.path}</span>
                                </button>
                              )}
                            </div>
                          ))
                        ) : (
                          <div className="ddra-cascader-empty">请选择左侧大类或输入关键词搜索</div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
              <div className="ddra-form-group">
                <label className="ddra-label">授信产品类别</label>
                <select
                  className="ddra-input"
                  value={customerInfo.loanProduct}
                  onChange={(e) => handleLoanProductChange(e.target.value)}
                >
                  <option value="">请选择</option>
                  {LOAN_PRODUCTS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}（最长 {p.maxYear} 年）
                    </option>
                  ))}
                </select>
                {customerInfo.loanProduct === 'tech_incubation' && !customerInfo.techQualified && (
                  <div className="ddra-alert-inline">申请人无科创企业资质，请确认后再提交！</div>
                )}
              </div>
              <div className="ddra-form-group">
                <label className="ddra-label">授信期限</label>
                <select
                  className="ddra-input"
                  value={customerInfo.loanTenor}
                  onChange={(e) => setCustomerInfo((prev) => ({ ...prev, loanTenor: e.target.value }))}
                  disabled={!availableTenors.length}
                >
                  <option value="">请选择</option>
                  {availableTenors.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                {!availableTenors.length && (
                  <div className="ddra-hint">请选择授信产品后自动匹配可选期限，最长不超过 3 年</div>
                )}
              </div>
              <div className="ddra-form-group">
                <label className="ddra-label">发生方式</label>
                <select
                  className="ddra-input"
                  value={customerInfo.loanMethod}
                  onChange={(e) => handleInputChange('loanMethod', e.target.value)}
                >
                  <option value="">请选择</option>
                  <option value="首贷">首贷</option>
                  <option value="续借">续借</option>
                </select>
              </div>
              <div className="ddra-form-group">
                <label className="ddra-label">贷款利率（年化%）</label>
                <input
                  type="number"
                  className="ddra-input"
                  value={customerInfo.loanRate}
                  onChange={(e) => handleInputChange('loanRate', e.target.value)}
                  placeholder="如 3.85"
                  min="0"
                  step="0.01"
                />
              </div>
              <div className="ddra-form-group">
                <label className="ddra-label">申报金额（万元）</label>
                <input
                  type="number"
                  className="ddra-input"
                  value={customerInfo.applicationAmount}
                  onChange={(e) => handleInputChange('applicationAmount', e.target.value)}
                  placeholder="如 5000"
                  min="0"
                  step="0.01"
                />
              </div>
              <div className="ddra-form-group">
                <label className="ddra-label">申报模式</label>
                <select
                  className="ddra-input"
                  value={customerInfo.applicationMode}
                  onChange={(e) => handleInputChange('applicationMode', e.target.value)}
                >
                  <option value="">请选择</option>
                  <option value="单笔单批">单笔单批</option>
                  <option value="复合授信">复合授信</option>
                  <option value="集团综合授信">集团综合授信</option>
                </select>
              </div>
            </div>
          </div>
          )}

          {/* 担保人基本信息 */}
          {currentStep === 'form' && (
          <div className="ddra-section">
            <div className="ddra-section-header">
              <h3 className="ddra-section-title">担保人基本信息</h3>
              <button className="ddra-link-btn" type="button" onClick={addGuarantor}>
                + 添加担保人
              </button>
            </div>
            {!guarantors.length && (
              <div className="ddra-empty">暂无担保人，请点击“添加担保人”新增。</div>
            )}
            <div className="ddra-form-grid ddra-guarantor-list">
              {guarantors.map((guarantor, index) => (
                <div
                  key={index}
                  className="ddra-form-group ddra-guarantor-card"
                  draggable
                  onDragStart={() => handleDragStart(index)}
                  onDragOver={handleDragOver}
                  onDrop={() => handleDrop(index)}
                >
                  <div className="ddra-guarantor-card__header">
                    <span>担保人 {index + 1}</span>
                    {guarantor.customerNo && guarantor.type === 'enterprise' && (
                      <span className="ddra-tag">行内客户号：{guarantor.customerNo}</span>
                    )}
                    <button
                      type="button"
                      className="ddra-link-btn"
                      onClick={() => removeGuarantor(index)}
                    >
                      删除
                    </button>
                  </div>

                  <label className="ddra-label">担保人类型</label>
                  <select
                    className="ddra-input"
                    value={guarantor.type}
                    onChange={(e) => handleGuarantorChange(index, 'type', e.target.value)}
                  >
                    <option value="enterprise">企业</option>
                    <option value="individual">个人</option>
                  </select>

                  {guarantor.type === 'enterprise' ? (
                    <>
                      <label className="ddra-label">企业名称</label>
                      <input
                        type="text"
                        className="ddra-input"
                        value={guarantor.companyName}
                        onChange={(e) => handleGuarantorChange(index, 'companyName', e.target.value)}
                        placeholder="请输入担保人企业名称"
                      />
                      {guarantor.customerNo && (
                        <button
                          type="button"
                          className="ddra-link-btn"
                          onClick={() => {
                            localStorage.setItem('overview_prefill_name', guarantor.companyName)
                            window.dispatchEvent(
                              new CustomEvent('navigate_to_overview', {
                                detail: { name: guarantor.companyName },
                              })
                            )
                          }}
                        >
                          查看客户综合视图
                        </button>
                      )}
                      {guarantorSuggestions[index] && guarantorSuggestions[index].length > 0 && (
                        <div className="ddra-suggestion-list">
                          {guarantorSuggestions[index].map((item) => (
                            <button
                              type="button"
                              key={item.customerNo}
                              className="ddra-suggestion-item"
                              onClick={() => selectGuarantor(index, item.name, item.customerNo)}
                            >
                              <span className="ddra-suggestion-name">{item.name}</span>
                              <span className="ddra-suggestion-no">{item.customerNo}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <label className="ddra-label">姓名</label>
                      <input
                        type="text"
                        className="ddra-input"
                        value={guarantor.personName}
                        onChange={(e) => handleGuarantorChange(index, 'personName', e.target.value)}
                        placeholder="请输入担保人姓名"
                      />
                      <label className="ddra-label">证件类型</label>
                      <select
                        className="ddra-input"
                        value={guarantor.idType}
                        onChange={(e) => handleGuarantorChange(index, 'idType', e.target.value)}
                      >
                        <option value="">请选择</option>
                        <option value="身份证">身份证</option>
                        <option value="护照">护照</option>
                        <option value="其他">其他</option>
                      </select>
                      <label className="ddra-label">证件号</label>
                      <input
                        type="text"
                        className="ddra-input"
                        value={guarantor.idNumber}
                        onChange={(e) => handleGuarantorChange(index, 'idNumber', e.target.value)}
                        placeholder="请输入证件号"
                      />
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
          )}

          {currentStep === 'sources' && (
            <div className="ddra-section">
              <div className="ddra-section-header">
                <h3 className="ddra-section-title">选择报告信息源</h3>
                <button
                  type="button"
                  className="ddra-link-btn"
                  onClick={() => setShowConfigModal(true)}
                >
                  管理配置
                </button>
              </div>
              {savedConfigs.length > 0 && (
                <div className="ddra-config-selector">
                  <label className="ddra-label">快速加载配置：</label>
                  <select
                    className="ddra-input"
                    value=""
                    onChange={(e) => {
                      const config = savedConfigs.find((c) => c.name === e.target.value)
                      if (config) loadConfig(config)
                    }}
                  >
                    <option value="">选择已保存的配置...</option>
                    {savedConfigs.map((config) => (
                      <option key={config.name} value={config.name}>
                        {config.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="ddra-source-list">
                {SOURCE_OPTIONS.map((opt) => {
                  const isSelected = selectedSources.includes(opt.key)
                  const config = sourceConfigs[opt.key] || { chapters: [], weight: 1.0, prompt: '' }
                  return (
                    <div key={opt.key} className={`ddra-source-card-expanded ${isSelected ? 'checked' : ''}`}>
                      <div className="ddra-source-card__header">
                        <label className="ddra-source-checkbox">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSource(opt.key)}
                          />
                          <span className="ddra-source-label">{opt.label}</span>
                        </label>
                        <span className="ddra-source-desc">{opt.desc}</span>
                      </div>
                      {isSelected && (
                        <div className="ddra-source-config">
                          <div className="ddra-form-group">
                            <label className="ddra-label">用于生成章节（可多选）</label>
                            <div className="ddra-chapter-checkboxes">
                              {REPORT_SECTIONS.map((section) => (
                                <label key={section.value} className="ddra-checkbox">
                                  <input
                                    type="checkbox"
                                    checked={config.chapters.includes(section.value)}
                                    onChange={(e) => {
                                      const newChapters = e.target.checked
                                        ? [...config.chapters, section.value]
                                        : config.chapters.filter((c) => c !== section.value)
                                      updateSourceConfig(opt.key, { chapters: newChapters })
                                    }}
                                  />
                                  <span>{section.label}</span>
                                </label>
                              ))}
                            </div>
                          </div>
                          <div className="ddra-form-group">
                            <label className="ddra-label">权重参数（0.1-2.0）</label>
                            <input
                              type="number"
                              className="ddra-input"
                              value={config.weight}
                              onChange={(e) => {
                                const weight = Math.max(0.1, Math.min(2.0, parseFloat(e.target.value) || 1.0))
                                updateSourceConfig(opt.key, { weight })
                              }}
                              min="0.1"
                              max="2.0"
                              step="0.1"
                            />
                          </div>
                          <div className="ddra-form-group">
                            <label className="ddra-label">提示词要求</label>
                            <textarea
                              className="ddra-textarea"
                              rows={3}
                              value={config.prompt}
                              onChange={(e) => updateSourceConfig(opt.key, { prompt: e.target.value })}
                              placeholder="输入针对此信息源的特定提示词要求，例如：重点关注财务指标、强调风险点等"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
              <div className="ddra-actions">
                <button
                  type="button"
                  className="ddra-link-btn"
                  onClick={() => setCurrentStep('form')}
                  disabled={generating}
                >
                  上一步
                </button>
                <button
                  className="ddra-save-btn"
                  type="button"
                  onClick={handleGenerateReport}
                  disabled={generating}
                >
                  {generating ? '生成中...' : '生成报告'}
                </button>
              </div>
              {generating && (
                <div className="ddra-progress">
                  <div className="ddra-progress-bar" style={{ width: `${progress}%` }} />
                  <span className="ddra-progress-text">正在生成报告...</span>
                </div>
              )}
            </div>
          )}

          {showConfigModal && (
            <div className="ddra-modal-overlay" onClick={() => setShowConfigModal(false)}>
              <div className="ddra-modal" onClick={(e) => e.stopPropagation()}>
                <div className="ddra-modal-header">
                  <h3>配置管理</h3>
                  <button
                    type="button"
                    className="ddra-link-btn"
                    onClick={() => setShowConfigModal(false)}
                  >
                    关闭
                  </button>
                </div>
                <div className="ddra-modal-content">
                  <div className="ddra-form-group">
                    <label className="ddra-label">保存当前配置</label>
                    <div className="ddra-save-config-row">
                      <input
                        type="text"
                        className="ddra-input"
                        value={currentConfigName}
                        onChange={(e) => setCurrentConfigName(e.target.value)}
                        placeholder="输入配置名称"
                      />
                      <button type="button" className="ddra-primary-btn" onClick={saveConfig}>
                        保存
                      </button>
                    </div>
                  </div>
                  {savedConfigs.length > 0 && (
                    <div className="ddra-form-group">
                      <label className="ddra-label">已保存的配置</label>
                      <div className="ddra-config-list">
                        {savedConfigs.map((config) => (
                          <div key={config.name} className="ddra-config-item">
                            <div>
                              <span className="ddra-config-name">{config.name}</span>
                              <span className="ddra-config-date">
                                {new Date(config.createdAt).toLocaleDateString()}
                              </span>
                            </div>
                            <div className="ddra-config-actions">
                              <button
                                type="button"
                                className="ddra-link-btn"
                                onClick={() => loadConfig(config)}
                              >
                                加载
                              </button>
                              <button
                                type="button"
                                className="ddra-link-btn"
                                onClick={() => deleteConfig(config.name)}
                              >
                                删除
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {currentStep === 'preview' && (
            <div className="ddra-section">
              <h3 className="ddra-section-title">尽调报告预览</h3>
              {generatedReport && <div className="ddra-tag">{generatedReport}</div>}
              <div className="ddra-report-preview">
                <h4>参考结构（基于模板）</h4>
                <ol>
                  <li>企业基本情况：股权架构、控股股东/实际控制人、管理团队</li>
                  <li>行业与竞争：行业位置、上下游与竞争格局</li>
                  <li>经营与财务：主营业务与盈利模式、收入/利润/现金流与关键指标</li>
                  <li>授信需求与用途：本次申报金额、产品、期限与资金用途</li>
                  <li>风险识别与缓释：合规、财务、担保/增信及风险缓释措施</li>
                  <li>综合意见：授信建议、额度与期限、担保/条件、放款建议</li>
                </ol>
              </div>
              <div className="ddra-actions">
                <button
                  type="button"
                  className="ddra-link-btn"
                  onClick={() => setCurrentStep('sources')}
                >
                  上一步
                </button>
              </div>
            </div>
          )}

          {/* 错误和成功消息 */}
          {error && <div className="ddra-alert ddra-alert-error">{error}</div>}
          {successMessage && <div className="ddra-alert ddra-alert-success">{successMessage}</div>}

          {/* 保存/下一步 */}
          {currentStep === 'form' && (
            <div className="ddra-actions">
              <button
                type="button"
                className="ddra-save-btn"
                onClick={() => handleSave(false)}
                disabled={loading}
              >
                {loading ? '保存中...' : '保存'}
              </button>
              <button
                type="button"
                className="ddra-primary-btn"
                onClick={() => handleSave(true)}
                disabled={loading}
              >
                {loading ? '保存中...' : '下一步'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default DueDiligenceReportAssistant

