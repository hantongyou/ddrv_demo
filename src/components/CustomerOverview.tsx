import React, { useMemo, useState } from 'react'
import './CustomerOverview.css'
import CustomerQABot from './CustomerQABot'

type CompanyOverview = {
  id: string
  name: string
  industry: string
  region: string
  ownership: string
  rating: string
  registerCapital: number
  establishedYear: number
  customerTags: string[]

  revenue: number
  netProfitMargin: number
  assets: number
  liabilities: number
  cashFlow: number

  riskLevel: '低' | '中' | '高'
  riskTags: string[]
  creditScore: number
  openLoans: number
  overdueDays: number

  contact: string
  contactPhone: string
  branchName: string
  cooperationYears: number
  creditLimit: number
  creditUsed: number

  mainProducts: string[]
  mainCustomers: string[]
  mainSuppliers: string[]
  coreRegions: string[]
  topCounterparties: {
    name: string
    direction: '收款' | '付款'
    amount: number
    count: number
  }[]

  industrySummary: string
  industryProspect: string

  recentNews: string[]
  sentiment: '正面' | '中性' | '负面'

  litigationCount: number
  litigationAmount: number

  internalWarning: boolean
  lastReviewDate: string
}

const INDUSTRIES = ['制造业', '新能源', '物流供应链', '生物医药', '信息科技', '大宗贸易']
const REGIONS = ['上海', '北京', '深圳', '广州', '杭州', '南京', '苏州', '天津']
const OWNERSHIPS = ['民营', '国有', '外资', '合资']
const RATINGS = ['AAA', 'AA+', 'AA', 'AA-', 'A+']
const CONTACTS = ['张伟', '李静', '王磊', '刘洋', '陈婷', '赵敏', '孙博', '周倩', '黄俊', '郭蕾']
const BRANCHES = ['上海分行营业部', '上海自贸区支行', '浦东支行', '北京分行营业部', '深圳高新园支行']
const RISK_LEVELS: Array<CompanyOverview['riskLevel']> = ['低', '中', '高']
const RISK_TAG_POOL = ['行业波动', '应收账款集中', '资产负债率偏高', '关联交易较多', '担保链条复杂', '盈利波动较大']
const CUSTOMER_TAG_POOL = ['代发工资客户', '企业网银用户', '中小微企业', '专精特新小巨人企业']
const PRODUCTS = ['流动资金贷款', '银行承兑汇票', '保函', '贸易融资', '票据池', '银企直连']
const REGIONS_DETAIL = ['长三角', '珠三角', '环渤海', '中西部核心城市']
const SUPPLIERS = ['中石化', '中石油', '宝钢股份', '中国移动', '顺丰供应链', '国电集团']
const CUSTOMERS = ['阿里巴巴', '京东', '美团', '拼多多', '万科地产', '华为终端']
const NEWS_POOL = [
  '公司签署重大战略合作协议，进一步拓展全国市场布局。',
  '启动新一轮技术改造项目，提升智能制造水平。',
  '成功发行中期票据，优化融资结构，降低整体融资成本。',
  '与核心客户续签长期供货合同，订单保障程度进一步提升。',
  '因行业周期性调整，公司阶段性压缩部分低毛利业务。',
]

const randomBetween = (min: number, max: number, precision = 2) => {
  const value = Math.random() * (max - min) + min
  return Number(value.toFixed(precision))
}

const formatNumber = (value: number) =>
  value >= 100 ? `${(value / 100).toFixed(1)} 亿` : `${value.toFixed(1)} 亿元`

const generateRiskTags = (): string[] => {
  const count = Math.floor(randomBetween(1, 4, 0))
  const shuffled = [...RISK_TAG_POOL].sort(() => 0.5 - Math.random())
  return shuffled.slice(0, count)
}

const generateCustomerTags = (): string[] => {
  const count = Math.floor(randomBetween(1, 4, 0))
  const shuffled = [...CUSTOMER_TAG_POOL].sort(() => 0.5 - Math.random())
  return shuffled.slice(0, count)
}

const generateNews = (): string[] => {
  const count = Math.floor(randomBetween(1, 4, 0))
  const shuffled = [...NEWS_POOL].sort(() => 0.5 - Math.random())
  return shuffled.slice(0, count)
}

const generateCompany = (name: string): CompanyOverview => {
  const assets = randomBetween(50, 500)
  const liabilities = randomBetween(10, assets * 0.9)
  const revenue = randomBetween(20, 600)
  const cashFlow = randomBetween(-10, 80)
  const overdueDays = Math.random() > 0.75 ? Math.floor(randomBetween(1, 60, 0)) : 0
  const riskLevel = RISK_LEVELS[Math.floor(Math.random() * RISK_LEVELS.length)]

  return {
    id: `${name}-${Date.now()}`,
    name,
    industry: INDUSTRIES[Math.floor(Math.random() * INDUSTRIES.length)],
    region: REGIONS[Math.floor(Math.random() * REGIONS.length)],
    ownership: OWNERSHIPS[Math.floor(Math.random() * OWNERSHIPS.length)],
    rating: RATINGS[Math.floor(Math.random() * RATINGS.length)],
    registerCapital: randomBetween(1, 20),
    establishedYear: Math.floor(randomBetween(1995, 2020, 0)),
    customerTags: generateCustomerTags(),

    revenue,
    netProfitMargin: randomBetween(5, 28),
    assets,
    liabilities,
    cashFlow,

    riskLevel,
    riskTags: generateRiskTags(),
    creditScore: Math.floor(randomBetween(70, 98, 0)),
    openLoans: Math.floor(randomBetween(2, 12, 0)),
    overdueDays,

    contact: CONTACTS[Math.floor(Math.random() * CONTACTS.length)],
    contactPhone: `13${Math.floor(randomBetween(100000000, 999999999, 0))}`,
    branchName: BRANCHES[Math.floor(Math.random() * BRANCHES.length)],
    cooperationYears: Math.floor(randomBetween(1, 12, 0)),
    creditLimit: randomBetween(5, 30),
    creditUsed: randomBetween(1, 20),

    mainProducts: PRODUCTS.sort(() => 0.5 - Math.random()).slice(0, 3),
    mainCustomers: CUSTOMERS.sort(() => 0.5 - Math.random()).slice(0, 3),
    mainSuppliers: SUPPLIERS.sort(() => 0.5 - Math.random()).slice(0, 3),
    coreRegions: REGIONS_DETAIL.sort(() => 0.5 - Math.random()).slice(0, 2),
    topCounterparties: [...SUPPLIERS, ...CUSTOMERS]
      .sort(() => 0.5 - Math.random())
      .slice(0, 5)
      .map((cp) => ({
        name: cp,
        direction: Math.random() > 0.5 ? '收款' : '付款',
        amount: randomBetween(0.5, 10),
        count: Math.floor(randomBetween(5, 80, 0)),
      })),

    industrySummary: '公司所处行业整体保持稳健增长，龙头企业集中度持续提升，盈利能力良好。',
    industryProspect: '受益于宏观政策支持与下游需求扩张，预计未来 2-3 年仍将维持中高速发展态势。',

    recentNews: generateNews(),
    sentiment: overdueDays > 30 ? '负面' : overdueDays > 0 ? '中性' : '正面',

    litigationCount: Math.random() > 0.7 ? Math.floor(randomBetween(1, 5, 0)) : 0,
    litigationAmount: Math.random() > 0.7 ? randomBetween(0.1, 3) : 0,

    internalWarning: riskLevel === '高' || overdueDays > 30,
    lastReviewDate: new Date(Date.now() - Math.random() * 30 * 86400000)
      .toISOString()
      .split('T')[0],
  }
}

const CustomerOverview: React.FC = () => {
  const [inputName, setInputName] = useState('')
  const [selectedCompany, setSelectedCompany] = useState<CompanyOverview | null>(null)
  const [error, setError] = useState<string | null>(null)

  const handleSearch = () => {
    const name = inputName.trim()
    if (!name) {
      setError('请输入企业名称')
      setSelectedCompany(null)
      return
    }
    setError(null)
    setSelectedCompany(generateCompany(name))
  }

  React.useEffect(() => {
    const handler = (event: any) => {
      const name = event?.detail?.name as string
      if (name) {
        setInputName(name)
        setError(null)
        setSelectedCompany(generateCompany(name))
      }
    }
    window.addEventListener('navigate_to_overview', handler)
    const preset = localStorage.getItem('overview_prefill_name')
    if (preset) {
      setInputName(preset)
      setSelectedCompany(generateCompany(preset))
    }
    return () => window.removeEventListener('navigate_to_overview', handler)
  }, [])

  const debtRatio = useMemo(() => {
    if (!selectedCompany) return null
    return ((selectedCompany.liabilities / selectedCompany.assets) * 100).toFixed(1)
  }, [selectedCompany])

  const creditUsedRatio = useMemo(() => {
    if (!selectedCompany) return null
    if (!selectedCompany.creditLimit) return null
    return ((selectedCompany.creditUsed / selectedCompany.creditLimit) * 100).toFixed(1)
  }, [selectedCompany])

  return (
    <div className="customer-overview">
      <div className="customer-overview__header">
        <div>
          <h2>客户综合视图</h2>
          <p>从多维度快速了解单一对公客户的画像、经营与风险情况</p>
          {selectedCompany && (
            <div className="customer-overview__current-name">
              <span>当前客户：</span>
              <span className="customer-overview__current-name-text">
                {selectedCompany.name}
              </span>
            </div>
          )}
        </div>
        <div className="customer-overview__search-area">
          <input
            className="customer-overview__search"
            placeholder="请输入企业名称，例如：万达集团"
            value={inputName}
            onChange={(event) => setInputName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                handleSearch()
              }
            }}
          />
          <button className="customer-overview__search-btn" onClick={handleSearch}>
            查询
          </button>
        </div>
      </div>
      {error && <div className="customer-overview__error">{error}</div>}
      {!selectedCompany ? (
        <div className="customer-overview__empty">
          <p>请输入并查询企业名称后，将在此展示该企业的综合视图。</p>
          <p>视图包含：企业基本信息、经营信息、财务信息、上下游情况、行业总结、我行业务合作、舆情、司法涉诉及风险信息等。</p>
        </div>
      ) : (
        <div className="customer-overview__content">
          <section className="overview-section">
            <div className="overview-section__header">
              <h3>一、企业基本信息</h3>
            </div>
            <div className="overview-section__grid">
              <div className="overview-card">
                <div className="overview-card__header">
                  <div>
                    <h3>{selectedCompany.name}</h3>
                    <span className="overview-card__subtitle">
                      {selectedCompany.industry} · {selectedCompany.region} ·{' '}
                      {selectedCompany.ownership}
                    </span>
                  </div>
                  <div className="overview-card__score">
                    <span>内部授信评分</span>
                    <strong>{selectedCompany.creditScore}</strong>
                  </div>
                </div>
                <div className="overview-card__metrics">
                  <div>
                    <label>主体评级</label>
                    <strong>{selectedCompany.rating}</strong>
                  </div>
                  <div>
                    <label>注册资本</label>
                    <strong>{selectedCompany.registerCapital.toFixed(1)} 亿元</strong>
                  </div>
                  <div>
                    <label>成立年份</label>
                    <strong>{selectedCompany.establishedYear} 年</strong>
                  </div>
                  <div>
                    <label>最近风险检视日期</label>
                    <strong>{selectedCompany.lastReviewDate}</strong>
                  </div>
                </div>
                <div className="overview-card__customer-tags">
                  <label>客户标签</label>
                  <div className="overview-tag-list">
                    {selectedCompany.customerTags.map((tag) => (
                      <span key={tag} className="overview-tag overview-tag--highlight">
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
              <div className="overview-card overview-card--compact">
                <div className="overview-card__metrics">
                  <div>
                    <label>客户经理</label>
                    <strong>{selectedCompany.contact}</strong>
                  </div>
                  <div>
                    <label>联系方式</label>
                    <strong>{selectedCompany.contactPhone}</strong>
                  </div>
                  <div>
                    <label>经办机构</label>
                    <strong>{selectedCompany.branchName}</strong>
                  </div>
                  <div>
                    <label>合作年限</label>
                    <strong>{selectedCompany.cooperationYears} 年</strong>
                  </div>
                </div>
                <div className="overview-card__risk-tags">
                  <span>当前风险等级</span>
                  <span className={`risk-badge risk-badge--${selectedCompany.riskLevel}`}>
                    {selectedCompany.riskLevel}
                  </span>
                </div>
              </div>
            </div>
          </section>

          <section className="overview-section">
            <div className="overview-section__header">
              <h3>二、经营与财务信息</h3>
            </div>
            <div className="overview-section__grid">
              <div className="overview-card">
                <h4 className="overview-card__title">经营规模与盈利能力</h4>
                <div className="overview-card__metrics">
                  <div>
                    <label>年度营收规模</label>
                    <strong>{formatNumber(selectedCompany.revenue)}</strong>
                  </div>
                  <div>
                    <label>资产总额</label>
                    <strong>{formatNumber(selectedCompany.assets)}</strong>
                  </div>
                  <div>
                    <label>资产负债率</label>
                    <strong>{debtRatio}%</strong>
                  </div>
                  <div>
                    <label>净利率</label>
                    <strong>{selectedCompany.netProfitMargin.toFixed(1)}%</strong>
                  </div>
                </div>
              </div>
              <div className="overview-card">
                <h4 className="overview-card__title">现金流与上下游集中度</h4>
                <div className="overview-card__metrics">
                  <div>
                    <label>经营性现金流</label>
                    <strong>
                      {selectedCompany.cashFlow >= 0 ? '正向 ' : '负向 '}
                      {Math.abs(selectedCompany.cashFlow).toFixed(1)} 亿元
                    </strong>
                  </div>
                  <div>
                    <label>核心区域</label>
                    <strong>{selectedCompany.coreRegions.join('、')}</strong>
                  </div>
                  <div>
                    <label>主要产品/业务</label>
                    <strong>{selectedCompany.mainProducts.join('、')}</strong>
                  </div>
                  <div>
                    <label>在贷笔数</label>
                    <strong>{selectedCompany.openLoans} 笔</strong>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="overview-section">
            <div className="overview-section__header">
              <h3>三、上下游信息</h3>
            </div>
            <div className="overview-section__grid overview-section__grid--full">
              <div className="overview-card">
                <h4 className="overview-card__title">上游核心供应商</h4>
                <ul className="overview-list">
                  {selectedCompany.mainSuppliers.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
                <p className="overview-paragraph">
                  上游主要供应商集中于大型央企及区域龙头，整体议价能力较强。应重点关注大额原材料采购价格波动、单一供应商依赖度以及供应合同的稳定性。
                </p>
              </div>
              <div className="overview-card">
                <h4 className="overview-card__title">下游核心客户</h4>
                <ul className="overview-list">
                  {selectedCompany.mainCustomers.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
                <p className="overview-paragraph">
                  下游客户以头部互联网平台及行业龙头为主，订单稳定性较好，但应持续关注信用政策变化及应收账款回款周期。
                </p>
              </div>
              <div className="overview-card overview-card--full-width">
                <h4 className="overview-card__title">在我行账户前五大交易对手（近一年）</h4>
                <table className="overview-table">
                  <thead>
                    <tr>
                      <th>交易对手名称</th>
                      <th>方向</th>
                      <th>交易金额</th>
                      <th>交易笔数</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedCompany.topCounterparties.map((cp) => (
                      <tr key={`${cp.name}-${cp.direction}`}>
                        <td>{cp.name}</td>
                        <td>{cp.direction}</td>
                        <td>{cp.amount.toFixed(2)} 亿元</td>
                        <td>{cp.count} 笔</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          <section className="overview-section">
            <div className="overview-section__header">
              <h3>四、行业情况总结</h3>
            </div>
            <div className="overview-section__grid overview-section__grid--full">
              <div className="overview-card">
                <p className="overview-paragraph">{selectedCompany.industrySummary}</p>
                <p className="overview-paragraph">行业展望：{selectedCompany.industryProspect}</p>
                <p className="overview-paragraph">
                  监管层面持续强化对行业内杠杆率、环保合规及信息披露的要求，头部企业在资金、技术与合规管理方面具备相对优势。对我行而言，可重点围绕产业链核心企业，深挖供应链金融、现金管理及投行综合服务机会。
                </p>
              </div>
            </div>
          </section>

          <section className="overview-section">
            <div className="overview-section__header">
              <h3>五、我行业务合作信息</h3>
            </div>
            <div className="overview-section__grid">
              <div className="overview-card">
                <h4 className="overview-card__title">授信与合作概况</h4>
                <div className="overview-card__metrics">
                  <div>
                    <label>授信总额度</label>
                    <strong>{selectedCompany.creditLimit.toFixed(1)} 亿元</strong>
                  </div>
                  <div>
                    <label>已用额度</label>
                    <strong>{selectedCompany.creditUsed.toFixed(1)} 亿元</strong>
                  </div>
                  <div>
                    <label>额度使用率</label>
                    <strong>{creditUsedRatio}%</strong>
                  </div>
                  <div>
                    <label>主要合作产品</label>
                    <strong>{selectedCompany.mainProducts.join('、')}</strong>
                  </div>
                </div>
              </div>
              <div className="overview-card">
                <h4 className="overview-card__title">风险暴露与逾期情况</h4>
                <div className="overview-card__metrics">
                  <div>
                    <label>逾期天数</label>
                    <strong>
                      {selectedCompany.overdueDays ? `${selectedCompany.overdueDays} 天` : '无'}
                    </strong>
                  </div>
                  <div>
                    <label>内部预警</label>
                    <strong>{selectedCompany.internalWarning ? '是' : '否'}</strong>
                  </div>
                  <div className="overview-card__risk-tags">
                    <label>主要风险点</label>
                    <div className="overview-tag-list">
                      {selectedCompany.riskTags.map((tag) => (
                        <span key={tag} className="overview-tag">
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="overview-section">
            <div className="overview-section__header">
              <h3>六、近期舆情与司法涉诉</h3>
            </div>
            <div className="overview-section__grid">
              <div className="overview-card">
                <h4 className="overview-card__title">近期舆情</h4>
                <div className="overview-sentiment">
                  <span>舆情整体倾向</span>
                  <span className={`sentiment-badge sentiment-badge--${selectedCompany.sentiment}`}>
                    {selectedCompany.sentiment}
                  </span>
                </div>
                <ul className="overview-list">
                  {selectedCompany.recentNews.map((news) => (
                    <li key={news}>{news}</li>
                  ))}
                </ul>
              </div>
              <div className="overview-card">
                <h4 className="overview-card__title">司法涉诉概况</h4>
                <div className="overview-card__metrics">
                  <div>
                    <label>涉诉案件数量</label>
                    <strong>
                      {selectedCompany.litigationCount
                        ? `${selectedCompany.litigationCount} 起`
                        : '暂无公开涉诉'}
                    </strong>
                  </div>
                  <div>
                    <label>涉诉金额</label>
                    <strong>
                      {selectedCompany.litigationAmount
                        ? `${selectedCompany.litigationAmount.toFixed(2)} 亿元`
                        : '—'}
                    </strong>
                  </div>
                  <div>
                    <label>整体风险判断</label>
                    <strong>{selectedCompany.riskLevel} 风险</strong>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}
      <CustomerQABot companyName={selectedCompany?.name} industry={selectedCompany?.industry} />
    </div>
  )
}

export default CustomerOverview


