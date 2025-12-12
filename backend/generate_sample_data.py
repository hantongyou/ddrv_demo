"""
生成模拟数据脚本
用于创建多个示例文章
"""
import asyncio
import sys
import os
from datetime import datetime, timedelta
from pathlib import Path

# 设置UTF-8编码（解决Windows控制台中文显示问题）
if sys.platform == 'win32':
    # Windows系统设置控制台编码为UTF-8
    import io
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding='utf-8')
    os.environ['PYTHONIOENCODING'] = 'utf-8'

# 添加backend目录到路径
sys.path.insert(0, str(Path(__file__).parent))

from database import init_db, AsyncSessionLocal, Document, DocumentShare, User
import uuid

# 模拟数据
SAMPLE_COMPANIES = [
    "万达集团",
    "阿里巴巴集团",
    "腾讯控股",
    "华为技术",
    "中国平安",
    "京东集团",
    "小米科技",
    "比亚迪股份"
]

SAMPLE_CREATORS = [
    "张三",
    "李四",
    "王五",
    "赵六"
]

SAMPLE_CONTENT_TEMPLATE = """<h1>{company_name}访前报告</h1>

<h2>一、企业基本信息</h2>

<h3>1.1 公司概况</h3>
<p>{company_name}成立于{year}年，是一家{industry}企业。根据公开资料显示[^1]，公司注册资本{capital}亿元，员工总数约{employees}人。公司总部位于{location}，在全国{region_count}个省市设有分支机构，业务覆盖{market_scope}。</p>

<p>公司自成立以来，始终专注于{core_business}领域的发展，经过多年的市场积累和技术创新，已成为行业内的{industry_position}企业。根据{source1}[^2]的统计数据显示，公司在{market_share}%的市场份额中占据重要地位。</p>

<h3>1.2 经营状况</h3>
<p>根据{source1}[^2]的调研报告，公司近年来经营状况良好，营业收入持续增长。{source2}[^3]的数据显示，公司市场份额在行业内排名前列。近三年，公司营业收入从{revenue_year1}年的{revenue1}亿元增长至{revenue_year2}年的{revenue2}亿元，年均复合增长率达到{growth_rate}%。</p>

<p>公司主营业务包括{business_scope1}、{business_scope2}和{business_scope3}三大板块。其中，{main_business}业务占比最高，约占总收入的{main_business_ratio}%。{source3}[^4]的分析报告指出，公司在{competitive_advantage}方面具有明显优势。</p>

<p>在客户结构方面，公司主要服务于{client_type1}、{client_type2}等客户群体。根据{source4}[^5]的调研，公司客户满意度达到{satisfaction_rate}%，客户续约率保持在{renewal_rate}%以上，显示出良好的客户粘性。</p>

<h2>二、财务状况分析</h2>

<h3>2.1 盈利能力</h3>
<p>根据公开财务报告[^6]，公司近三年净利润保持稳定增长态势。{source3}[^7]的分析认为，公司盈利能力较强。具体来看，{profit_year1}年公司实现净利润{profit1}亿元，{profit_year2}年增长至{profit2}亿元，{profit_year3}年进一步提升至{profit3}亿元。</p>

<p>从盈利能力指标来看，公司毛利率保持在{gross_margin}%左右，净利率维持在{net_margin}%的水平，ROE（净资产收益率）达到{roe}%，均高于行业平均水平。{source5}[^8]的研究报告认为，公司盈利能力的提升主要得益于{profit_driver1}和{profit_driver2}。</p>

<h3>2.2 偿债能力</h3>
<p>根据{source4}[^9]的评估，公司资产负债率处于合理水平，偿债能力良好。截至{financial_date}，公司总资产{total_assets}亿元，总负债{total_liabilities}亿元，资产负债率为{debt_ratio}%，低于行业平均水平的{industry_debt_ratio}%。</p>

<p>公司流动比率为{liquidity_ratio}，速动比率为{quick_ratio}，均高于行业标准值，显示出较强的短期偿债能力。同时，公司经营性现金流持续为正，{cashflow_year}年经营活动产生的现金流量净额为{cashflow}亿元，为债务偿还提供了有力保障。</p>

<h3>2.3 营运能力</h3>
<p>公司应收账款周转率为{receivable_turnover}次，存货周转率为{inventory_turnover}次，总资产周转率为{asset_turnover}次。{source6}[^10]的分析显示，公司营运效率处于行业{operation_level}水平，资产使用效率较高。</p>

<h2>三、风险评估</h2>

<h3>3.1 行业风险</h3>
<p>{source5}[^11]的研究报告指出，当前行业面临一定的政策调整风险，但整体发展前景良好。近年来，{industry_policy1}和{industry_policy2}等政策对行业产生了一定影响，但{source7}[^12]认为，这些政策调整有利于行业长期健康发展。</p>

<p>从市场环境来看，{market_trend1}和{market_trend2}是当前行业的主要发展趋势。{source8}[^13]预测，未来{forecast_period}年，行业市场规模将以{market_growth_rate}%的年均增长率持续扩大，为公司发展提供了广阔的市场空间。</p>

<h3>3.2 经营风险</h3>
<p>根据{source6}[^14]的分析，公司经营风险可控，管理层经验丰富。公司核心管理团队平均从业经验超过{management_experience}年，在{industry_experience}领域具有深厚的专业背景和丰富的实战经验。</p>

<p>在风险控制方面，公司建立了完善的{risk_control1}、{risk_control2}和{risk_control3}体系。{source1}[^15]的评估报告显示，公司风险管理制度健全，风险识别和应对能力较强，未发现重大经营风险隐患。</p>

<h3>3.3 财务风险</h3>
<p>公司财务结构稳健，{financial_risk1}和{financial_risk2}风险较低。{source2}[^16]的财务分析认为，公司偿债能力充足，现金流状况良好，不存在重大财务风险。同时，公司已与多家银行建立了良好的合作关系，融资渠道畅通。</p>

<h2>四、授信建议</h2>

<p>综合以上分析，建议给予{company_name}授信额度{credit_amount}万元，期限{term}年。授信用途主要用于{credit_purpose1}、{credit_purpose2}等日常经营周转需要。</p>

<p>授信条件建议如下：</p>
<ul>
<li>授信额度：{credit_amount}万元</li>
<li>授信期限：{term}年</li>
<li>利率水平：参考市场同期利率水平</li>
<li>担保方式：{guarantee_method}</li>
<li>还款方式：{repayment_method}</li>
</ul>

<p>风险提示：需持续关注{risk_focus1}、{risk_focus2}等关键指标的变化，定期进行贷后检查，确保授信资金安全。</p>

<hr>

<h2>参考文献</h2>

<p>[^1]: 国家企业信用信息公示系统，{company_name}工商信息查询，访问时间：{date1}</p>
<p>[^2]: {source1}，《{company_name}行业调研报告》，{year}-{month:02d}</p>
<p>[^3]: {source2}，《{industry}行业分析报告》，{year}年第{quarter}季度</p>
<p>[^4]: {source3}，《企业竞争力分析报告》，{year}-{month:02d}</p>
<p>[^5]: {source4}，《客户满意度调研报告》，{year}-{month:02d}</p>
<p>[^6]: {company_name}年度财务报告，{year}</p>
<p>[^7]: {source3}，《企业盈利能力分析报告》，{year}-{month:02d}</p>
<p>[^8]: {source5}，《行业盈利模式研究》，{year}</p>
<p>[^9]: {source4}，《企业偿债能力评估报告》，{year}-{month:02d}</p>
<p>[^10]: {source6}，《企业营运效率分析》，{year}-{month:02d}</p>
<p>[^11]: {source5}，《{industry}行业研究报告》，{year}</p>
<p>[^12]: {source7}，《行业政策影响分析》，{year}</p>
<p>[^13]: {source8}，《行业市场前景预测》，{year}</p>
<p>[^14]: {source6}，《企业经营风险评估报告》，{year}-{month:02d}</p>
<p>[^15]: {source1}，《企业风险管理评估》，{year}-{month:02d}</p>
<p>[^16]: {source2}，《企业财务风险分析》，{year}-{month:02d}</p>
"""

SOURCES = [
    "艾瑞咨询",
    "易观分析",
    "36氪研究院",
    "企查查",
    "天眼查",
    "Wind资讯",
    "同花顺",
    "东方财富"
]

INDUSTRIES = [
    "互联网科技",
    "金融服务",
    "房地产",
    "制造业",
    "零售电商",
    "新能源汽车",
    "通信设备",
    "保险"
]

async def generate_sample_documents(force_regenerate=False):
    """生成示例文档"""
    # 初始化数据库
    await init_db()
    
    async with AsyncSessionLocal() as db:
        # 检查是否已有数据
        from sqlalchemy import select, func, delete
        result = await db.execute(select(func.count(Document.id)))
        count = result.scalar()
        
        if count > 0:
            if force_regenerate:
                print(f"数据库中已有 {count} 个文档，正在清除旧数据...")
                await db.execute(delete(DocumentShare))
                await db.execute(delete(Document))
                await db.commit()
                print("旧数据已清除")
            else:
                print(f"数据库中已有 {count} 个文档，跳过生成")
                print("如需重新生成，请使用: python generate_sample_data.py --force")
                return
        
        print("开始生成模拟数据...")
        
        # 确保用户存在（用于分享）
        users_to_create = set(SAMPLE_CREATORS)
        for username in users_to_create:
            user_result = await db.execute(select(User).where(User.username == username))
            existing_user = user_result.scalar_one_or_none()
            if not existing_user:
                # 创建测试用户（使用简单密码）
                import hashlib
                password_hash = hashlib.sha256("123456".encode()).hexdigest()
                new_user = User(
                    username=username,
                    password_hash=password_hash,
                    created_at=datetime.utcnow(),
                    updated_at=datetime.utcnow()
                )
                db.add(new_user)
                print(f"创建测试用户: {username} (密码: 123456)")
        
        await db.commit()
        
        # 生成8个示例文档
        for i, company in enumerate(SAMPLE_COMPANIES):
            # 创建时间（分散在不同时间）
            created_time = datetime.now() - timedelta(days=i*3, hours=i*2)
            updated_time = created_time + timedelta(hours=1)
            
            # 格式化标题：公司名-访前报告-创建时间
            title = f"{company}-访前报告-{created_time.strftime('%Y%m%d')}"
            
            # 生成内容
            year = created_time.year
            month = created_time.month
            quarter = (month - 1) // 3 + 1
            # 使用数字格式避免编码问题，但仍保持可读性
            date1 = created_time.strftime('%Y-%m-%d')
            
            industry = INDUSTRIES[i % len(INDUSTRIES)]
            capital = (i + 1) * 10
            employees = (i + 1) * 1000
            credit_amount = (i + 1) * 500
            term = 1 + (i % 3)
            
            # 获取数据源
            sources = SOURCES[i*2:(i*2+8) if (i*2+8) <= len(SOURCES) else len(SOURCES)]
            if len(sources) < 8:
                sources.extend(SOURCES[:8-len(sources)])
            
            # 生成更多变量用于填充模板
            locations = ["北京市", "上海市", "深圳市", "杭州市", "广州市", "成都市", "武汉市", "西安市"]
            locations_list = ["北京、上海、深圳", "上海、杭州、南京", "深圳、广州、东莞", "杭州、宁波、温州", 
                            "广州、深圳、佛山", "成都、重庆、西安", "武汉、长沙、南昌", "西安、兰州、银川"]
            region_counts = [25, 28, 30, 22, 24, 20, 18, 15]
            market_scopes = ["全国主要城市", "华东、华南地区", "珠三角地区", "长三角地区", 
                           "华南、西南地区", "中西部地区", "华中地区", "西北地区"]
            core_businesses = ["互联网服务", "电商平台运营", "社交网络", "通信设备制造", 
                             "综合金融服务", "电商物流", "智能硬件", "新能源汽车"]
            industry_positions = ["领先", "知名", "重要", "主要", "核心", "重要", "知名", "主要"]
            market_shares = [15.5, 12.3, 18.7, 22.1, 9.8, 11.2, 14.6, 16.9]
            revenue_years = [year - 2, year - 1, year]
            revenues = [(i + 1) * 50, (i + 1) * 65, (i + 1) * 80]
            growth_rates = [18.5, 22.3, 25.7, 19.2, 21.6, 23.4, 20.8, 24.1]
            business_scopes = [["互联网广告", "云服务", "移动支付"], ["电商平台", "物流服务", "金融服务"],
                            ["社交平台", "游戏", "数字内容"], ["通信设备", "企业服务", "消费者业务"],
                            ["保险", "银行", "投资"], ["电商", "物流", "技术"], ["手机", "IoT", "互联网服务"],
                            ["新能源汽车", "电池", "轨道交通"]]
            main_businesses = ["互联网广告", "电商平台", "社交平台", "通信设备", "保险业务", "电商", "手机", "新能源汽车"]
            main_business_ratios = [45.2, 52.8, 38.6, 48.3, 42.1, 55.7, 41.9, 46.5]
            competitive_advantages = ["技术研发", "品牌影响力", "用户规模", "产品创新", "渠道建设", "供应链管理", "生态布局", "技术积累"]
            client_types = [["大型企业", "中小企业"], ["个人消费者", "企业客户"], ["个人用户", "企业用户"],
                          ["运营商", "企业客户"], ["个人客户", "企业客户"], ["消费者", "商家"], ["消费者", "企业"],
                          ["个人消费者", "企业客户"]]
            satisfaction_rates = [92.5, 88.3, 91.2, 89.7, 90.1, 87.6, 93.1, 88.9]
            renewal_rates = [85.2, 82.7, 88.3, 84.6, 86.1, 81.9, 87.5, 83.4]
            profit_years = [year - 2, year - 1, year]
            profits = [(i + 1) * 8, (i + 1) * 12, (i + 1) * 18]
            gross_margins = [45.2, 38.6, 52.3, 42.1, 48.7, 35.9, 41.3, 39.8]
            net_margins = [18.5, 15.2, 22.1, 12.8, 16.3, 8.9, 14.7, 11.6]
            roes = [22.3, 18.7, 25.6, 19.4, 21.8, 16.2, 20.5, 17.9]
            profit_drivers = [["成本控制", "业务拓展"], ["规模效应", "效率提升"], ["产品创新", "市场拓展"],
                            ["技术优势", "成本优化"], ["业务协同", "风险控制"], ["物流优化", "技术投入"],
                            ["生态协同", "产品升级"], ["技术突破", "市场扩张"]]
            financial_dates = f"{year}年{month}月"
            total_assets = (i + 1) * 200
            total_liabilities = (i + 1) * 120
            debt_ratios = [45.2, 48.6, 42.3, 51.7, 46.8, 49.1, 44.5, 47.9]
            industry_debt_ratios = [52.3, 55.1, 48.7, 58.2, 53.6, 56.4, 50.9, 54.8]
            liquidity_ratios = [1.85, 1.62, 2.13, 1.48, 1.92, 1.35, 1.76, 1.59]
            quick_ratios = [1.52, 1.38, 1.87, 1.25, 1.68, 1.12, 1.45, 1.31]
            cashflow_years = year - 1
            cashflows = (i + 1) * 25
            receivable_turnovers = [8.5, 7.2, 9.3, 6.8, 8.1, 7.6, 8.9, 7.4]
            inventory_turnovers = [12.3, 10.8, 14.2, 9.6, 11.7, 10.2, 13.1, 9.9]
            asset_turnovers = [0.85, 0.72, 0.93, 0.68, 0.81, 0.76, 0.89, 0.74]
            operation_levels = ["优秀", "良好", "优秀", "良好", "良好", "良好", "优秀", "良好"]
            industry_policies = ["行业监管政策", "税收优惠政策", "环保政策", "金融监管政策",
                               "电商法规", "数据安全法规", "通信行业政策", "新能源汽车政策"]
            market_trends = [["数字化转型", "智能化升级"], ["消费升级", "新零售"], ["移动化", "社交化"],
                          ["5G商用", "云计算"], ["金融科技", "普惠金融"], ["直播电商", "社区团购"],
                          ["AIoT", "全场景"], ["电动化", "智能化"]]
            forecast_periods = [3, 5, 3, 5, 3, 5, 3, 5]
            market_growth_rates = [15.2, 18.7, 22.3, 12.8, 16.5, 20.1, 19.4, 14.6]
            management_experiences = [15, 18, 12, 20, 16, 14, 13, 17]
            industry_experiences = ["互联网", "电商", "社交", "通信", "金融", "零售", "科技", "汽车"]
            risk_controls = [["内控制度", "审计监督", "合规管理"], ["风险识别", "风险评估", "风险应对"],
                          ["质量管控", "安全防护", "数据保护"], ["技术风险", "市场风险", "运营风险"],
                          ["信用风险", "市场风险", "操作风险"], ["供应链风险", "物流风险", "技术风险"],
                          ["产品风险", "供应链风险", "市场风险"], ["技术风险", "市场风险", "政策风险"]]
            financial_risks = ["流动性风险", "信用风险"]
            credit_purposes = ["日常经营周转", "业务拓展"]
            guarantee_methods = ["信用", "抵押", "保证", "质押", "信用+保证", "抵押+保证", "信用", "抵押"]
            repayment_methods = ["按月付息，到期还本", "等额本息", "按月付息，到期还本", "等额本金",
                               "按月付息，到期还本", "等额本息", "按月付息，到期还本", "等额本息"]
            risk_focuses = [["经营状况", "财务状况"], ["市场环境", "竞争态势"], ["技术发展", "市场变化"],
                         ["政策变化", "市场波动"], ["监管政策", "市场风险"], ["行业竞争", "成本控制"],
                         ["产品创新", "市场拓展"], ["技术突破", "政策支持"]]
            
            content = SAMPLE_CONTENT_TEMPLATE.format(
                company_name=company,
                year=year,
                month=month,
                quarter=quarter,
                date1=date1,
                industry=industry,
                capital=capital,
                employees=employees,
                credit_amount=credit_amount,
                term=term,
                source1=sources[0] if len(sources) > 0 else SOURCES[0],
                source2=sources[1] if len(sources) > 1 else SOURCES[1],
                source3=sources[2] if len(sources) > 2 else SOURCES[2],
                source4=sources[3] if len(sources) > 3 else SOURCES[3],
                source5=sources[4] if len(sources) > 4 else SOURCES[4],
                source6=sources[5] if len(sources) > 5 else SOURCES[5],
                source7=sources[6] if len(sources) > 6 else SOURCES[6],
                source8=sources[7] if len(sources) > 7 else SOURCES[7],
                location=locations[i % len(locations)],
                region_count=region_counts[i % len(region_counts)],
                market_scope=market_scopes[i % len(market_scopes)],
                core_business=core_businesses[i % len(core_businesses)],
                industry_position=industry_positions[i % len(industry_positions)],
                market_share=market_shares[i % len(market_shares)],
                revenue_year1=revenue_years[0],
                revenue_year2=revenue_years[2],
                revenue1=revenues[0],
                revenue2=revenues[2],
                growth_rate=growth_rates[i % len(growth_rates)],
                business_scope1=business_scopes[i % len(business_scopes)][0],
                business_scope2=business_scopes[i % len(business_scopes)][1],
                business_scope3=business_scopes[i % len(business_scopes)][2],
                main_business=main_businesses[i % len(main_businesses)],
                main_business_ratio=main_business_ratios[i % len(main_business_ratios)],
                competitive_advantage=competitive_advantages[i % len(competitive_advantages)],
                client_type1=client_types[i % len(client_types)][0],
                client_type2=client_types[i % len(client_types)][1],
                satisfaction_rate=satisfaction_rates[i % len(satisfaction_rates)],
                renewal_rate=renewal_rates[i % len(renewal_rates)],
                profit_year1=profit_years[0],
                profit_year2=profit_years[1],
                profit_year3=profit_years[2],
                profit1=profits[0],
                profit2=profits[1],
                profit3=profits[2],
                gross_margin=gross_margins[i % len(gross_margins)],
                net_margin=net_margins[i % len(net_margins)],
                roe=roes[i % len(roes)],
                profit_driver1=profit_drivers[i % len(profit_drivers)][0],
                profit_driver2=profit_drivers[i % len(profit_drivers)][1],
                financial_date=financial_dates,
                total_assets=total_assets,
                total_liabilities=total_liabilities,
                debt_ratio=debt_ratios[i % len(debt_ratios)],
                industry_debt_ratio=industry_debt_ratios[i % len(industry_debt_ratios)],
                liquidity_ratio=liquidity_ratios[i % len(liquidity_ratios)],
                quick_ratio=quick_ratios[i % len(quick_ratios)],
                cashflow_year=cashflow_years,
                cashflow=cashflows,
                receivable_turnover=receivable_turnovers[i % len(receivable_turnovers)],
                inventory_turnover=inventory_turnovers[i % len(inventory_turnovers)],
                asset_turnover=asset_turnovers[i % len(asset_turnovers)],
                operation_level=operation_levels[i % len(operation_levels)],
                industry_policy1=industry_policies[i % len(industry_policies)],
                industry_policy2=industry_policies[(i + 1) % len(industry_policies)],
                market_trend1=market_trends[i % len(market_trends)][0],
                market_trend2=market_trends[i % len(market_trends)][1],
                forecast_period=forecast_periods[i % len(forecast_periods)],
                market_growth_rate=market_growth_rates[i % len(market_growth_rates)],
                management_experience=management_experiences[i % len(management_experiences)],
                industry_experience=industry_experiences[i % len(industry_experiences)],
                risk_control1=risk_controls[i % len(risk_controls)][0],
                risk_control2=risk_controls[i % len(risk_controls)][1],
                risk_control3=risk_controls[i % len(risk_controls)][2],
                financial_risk1=financial_risks[0],
                financial_risk2=financial_risks[1],
                credit_purpose1=credit_purposes[0],
                credit_purpose2=credit_purposes[1],
                guarantee_method=guarantee_methods[i % len(guarantee_methods)],
                repayment_method=repayment_methods[i % len(repayment_methods)],
                risk_focus1=risk_focuses[i % len(risk_focuses)][0],
                risk_focus2=risk_focuses[i % len(risk_focuses)][1]
            )
            
            # 创建文档
            doc = Document(
                id=str(uuid.uuid4()),
                title=title,
                content=content,
                company_name=company,
                creator=SAMPLE_CREATORS[i % len(SAMPLE_CREATORS)],
                created_at=created_time,
                updated_at=updated_time
            )
            
            db.add(doc)
            print(f"生成文档: {title}")
            with open('content.md', 'w', encoding='utf-8') as f:
                f.write(content)
        await db.commit()
        
        # 生成一些分享关系（每个文档分享给1-2个其他用户）
        print("生成分享关系...")
        for i, company in enumerate(SAMPLE_COMPANIES):
            # 获取文档
            doc_result = await db.execute(
                select(Document).where(Document.company_name == company)
                .order_by(Document.created_at.desc())
            )
            doc = doc_result.scalar_one_or_none()
            if not doc:
                continue
            
            creator = doc.creator
            # 选择要分享的用户（排除创建者）
            available_creators = [c for c in SAMPLE_CREATORS if c != creator]
            if available_creators:
                # 随机选择1-2个用户分享
                import random
                num_shares = random.randint(1, min(2, len(available_creators)))
                shared_users = random.sample(available_creators, num_shares)
                
                for shared_user in shared_users:
                    share_id = str(uuid.uuid4())
                    share = DocumentShare(
                        id=share_id,
                        document_id=doc.id,
                        shared_with=shared_user,
                        shared_by=creator,
                        created_at=datetime.utcnow()
                    )
                    db.add(share)
                    print(f"  分享文档给: {shared_user}")
        
        await db.commit()
        print("模拟数据生成完成！")

if __name__ == "__main__":
    import sys
    force = '--force' in sys.argv or '-f' in sys.argv
    asyncio.run(generate_sample_documents(force_regenerate=force))

