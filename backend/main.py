# -*- coding: utf-8 -*-

from fastapi import FastAPI, HTTPException, Header, Depends, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel
from typing import List, Dict, Optional
import json
import uuid
import re
from datetime import datetime, timedelta
import socketio
import asyncio
import os
import zipfile
import hashlib
import inspect
import io
import sys
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from sqlalchemy.orm import selectinload
from database import init_db, get_db, User, Session, Document, Comment, DocumentShare, Notification, CustomerView, DiligenceFile, DiligenceReport, DiligenceReportFile, AsyncSessionLocal
from openpyxl import Workbook, load_workbook

# 兼容旧版 python-engineio 对 ASGI translate_request 的签名
def _patch_translate_request():
    def _build_environ(scope, receive=None, send=None):
        # 兼容新旧版本的参数签名
        if scope.get('type') != 'http':
            return {}
        body = b''
        query_bytes = scope.get('query_string', b'') or b''
        query_string = query_bytes.decode('latin-1')
        server = scope.get('server') or ('localhost', 80)
        client = scope.get('client') or ('127.0.0.1', 0)
        environ = {
            'REQUEST_METHOD': scope.get('method', 'GET'),
            'QUERY_STRING': query_string,
            'RAW_QUERY_STRING': query_bytes,
            'SERVER_NAME': server[0],
            'SERVER_PORT': str(server[1]),
            'REMOTE_ADDR': client[0],
            'REMOTE_PORT': str(client[1]),
            'wsgi.version': (1, 0),
            'wsgi.url_scheme': scope.get('scheme', 'http'),
            'wsgi.input': io.BytesIO(body),
            'wsgi.errors': sys.stderr,
            'wsgi.multithread': False,
            'wsgi.multiprocess': False,
            'wsgi.run_once': False,
            'asgi.scope': scope,
        }
        headers = scope.get('headers') or []
        for name, value in headers:
            header_name = name.decode('latin-1').upper().replace('-', '_')
            header_value = value.decode('latin-1')
            if header_name == 'CONTENT_TYPE':
                environ['CONTENT_TYPE'] = header_value
            elif header_name == 'CONTENT_LENGTH':
                environ['CONTENT_LENGTH'] = header_value
            else:
                environ[f'HTTP_{header_name}'] = header_value
        if 'CONTENT_LENGTH' not in environ:
            environ['CONTENT_LENGTH'] = str(len(body))
        if 'CONTENT_TYPE' not in environ:
            environ['CONTENT_TYPE'] = ''
        return environ
    
    # 创建一个包装函数，兼容新旧版本的调用方式
    def _translate_request_wrapper(*args, **kwargs):
        # 如果只传入一个参数（旧版本），直接使用
        if len(args) == 1:
            return _build_environ(args[0])
        # 如果传入三个参数（新版本），忽略 receive 和 send
        elif len(args) == 3:
            return _build_environ(args[0], args[1], args[2])
        # 其他情况，使用第一个参数
        elif len(args) > 0:
            return _build_environ(args[0])
        else:
            return {}
    
    def _assign(func):
        try:
            module = __import__(func, fromlist=['translate_request'])
            module.translate_request = _translate_request_wrapper  # type: ignore
        except Exception:
            pass
    _assign('engineio.async_drivers.asgi')
    _assign('engineio.async_server')

_patch_translate_request()

app = FastAPI()

# CORS配置
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000","*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 初始化Socket.IO服务器
sio = socketio.AsyncServer(cors_allowed_origins="*")
socket_app = socketio.ASGIApp(sio, app)

# 存储WebSocket连接（文档ID -> Socket ID列表）
active_connections: Dict[str, List[str]] = {}

# OpenAI客户端（需要设置OPENAI_API_KEY环境变量）
client = None
try:
    if os.getenv("OPENAI_API_KEY"):
        import openai
        openai.api_key = os.getenv("OPENAI_API_KEY")
        client = openai
except ImportError:
    pass

AUTO_INFO_CHECK_AFTER_CREATE = os.getenv("AUTO_INFO_CHECK_AFTER_CREATE", "false").lower() == "true"

# 数据模型
class DocumentCreate(BaseModel):
    title: str
    content: str = ""
    company_name: Optional[str] = None
    creator: Optional[str] = None

class DocumentUpdate(BaseModel):
    content: Optional[str] = None
    title: Optional[str] = None
    company_name: Optional[str] = None

class CommentCreate(BaseModel):
    document_id: str
    selected_text: Optional[str] = None
    comment: str
    position: Optional[Dict] = None
    parent_id: Optional[str] = None  # 父评论ID，用于回复

class UserRegister(BaseModel):
    username: str
    password: str

class UserLogin(BaseModel):
    username: str
    password: str

class AuthResponse(BaseModel):
    token: str
    username: str

def hash_password(password: str) -> str:
    return hashlib.sha256(password.encode()).hexdigest()

def verify_password(password: str, hashed: str) -> bool:
    return hash_password(password) == hashed

async def get_username_from_token(
    authorization: Optional[str] = Header(None),
    db: AsyncSession = Depends(get_db)
) -> str:
    """根据Authorization头获取用户名"""
    if not authorization:
        raise HTTPException(status_code=401, detail="未提供认证信息")
    token = authorization.replace("Bearer", "").strip()
    if not token:
        raise HTTPException(status_code=401, detail="无效的认证信息")
    
    # 从数据库查询会话
    result = await db.execute(select(Session).where(Session.token == token))
    session = result.scalar_one_or_none()
    
    if not session:
        raise HTTPException(status_code=401, detail="认证已失效，请重新登录")
    
    # 检查会话是否过期（可选，这里设置7天过期）
    if session.expires_at and session.expires_at < datetime.utcnow():
        await db.delete(session)
        await db.commit()
        raise HTTPException(status_code=401, detail="认证已失效，请重新登录")
    
    return session.username

def find_comment_in_replies(replies: List[Dict], comment_id: str) -> Optional[Dict]:
    """在回复列表中递归查找评论"""
    for reply in replies:
        if reply["id"] == comment_id:
            return reply
        if "replies" in reply:
            found = find_comment_in_replies(reply["replies"], comment_id)
            if found:
                return found
    return None

async def check_document_access(
    db: AsyncSession,
    document_id: str,
    username: str
) -> bool:
    """检查用户是否有权限访问文档"""
    # 查询文档
    result = await db.execute(select(Document).where(Document.id == document_id))
    document = result.scalar_one_or_none()
    
    if not document:
        return False
    
    # 如果是创建者，有权限
    if document.creator == username:
        return True
    
    # 检查是否被分享给该用户
    share_result = await db.execute(
        select(DocumentShare).where(
            DocumentShare.document_id == document_id,
            DocumentShare.shared_with == username
        )
    )
    share = share_result.scalar_one_or_none()
    
    return share is not None

async def get_user_accessible_documents(
    db: AsyncSession,
    username: str
) -> List[Document]:
    """获取用户可访问的所有文档（包括创建的和被分享的）"""
    # 获取用户创建的文档
    created_result = await db.execute(
        select(Document).where(Document.creator == username)
    )
    created_docs = created_result.scalars().all()
    
    # 获取分享给用户的文档
    shared_result = await db.execute(
        select(Document)
        .join(DocumentShare, Document.id == DocumentShare.document_id)
        .where(DocumentShare.shared_with == username)
    )
    shared_docs = shared_result.scalars().all()
    
    # 合并并去重
    all_docs = {doc.id: doc for doc in created_docs}
    for doc in shared_docs:
        if doc.id not in all_docs:
            all_docs[doc.id] = doc
    
    return list(all_docs.values())

# 用户认证API
@app.post("/api/auth/register")
async def register_user(user: UserRegister, db: AsyncSession = Depends(get_db)):
    # 检查用户名是否已存在
    result = await db.execute(select(User).where(User.username == user.username))
    existing_user = result.scalar_one_or_none()
    
    if existing_user:
        raise HTTPException(status_code=400, detail="用户名已存在")
    
    # 创建新用户
    new_user = User(
        username=user.username,
        password_hash=hash_password(user.password),
        created_at=datetime.utcnow(),
        updated_at=datetime.utcnow()
    )
    db.add(new_user)
    await db.commit()
    await db.refresh(new_user)
    
    return {"message": "注册成功"}

@app.post("/api/auth/login", response_model=AuthResponse)
async def login_user(user: UserLogin, db: AsyncSession = Depends(get_db)):
    # 从数据库查询用户
    result = await db.execute(select(User).where(User.username == user.username))
    stored_user = result.scalar_one_or_none()
    
    if not stored_user:
        raise HTTPException(status_code=401, detail="用户名或密码错误")
    
    if not verify_password(user.password, stored_user.password_hash):
        raise HTTPException(status_code=401, detail="用户名或密码错误")
    
    # 生成token并创建会话
    token = str(uuid.uuid4())
    expires_at = datetime.utcnow() + timedelta(days=7)  # 7天过期
    
    new_session = Session(
        token=token,
        username=user.username,
        created_at=datetime.utcnow(),
        expires_at=expires_at
    )
    db.add(new_session)
    await db.commit()
    
    return {"token": token, "username": user.username}

class AIRequest(BaseModel):
    document_id: str
    selected_text: str
    action: str  # "rewrite" 或 "continue"

class CrossValidateRequest(BaseModel):
    document_id: str
    selected_text: str
    selection_range: Optional[Dict[str, int]] = None
    enable_external_search: bool = False
    external_search_scope: Optional[str] = None
    enable_data_api: bool = False
    data_api_name: Optional[str] = None
    enable_business_system: bool = False
    business_system_name: Optional[str] = None
    enable_knowledge_doc: bool = False
    knowledge_doc_name: Optional[str] = None
    save_result: bool = False

class PrevisitReportRequest(BaseModel):
    """尽调助手应用-访前报告生成请求"""
    company_name: str
    industry: Optional[str] = None
    requirements: Optional[str] = None

class InformationCheckRequest(BaseModel):
    """信息检核请求"""
    document_id: str
    selected_text: Optional[str] = None  # 选中的文本，如果为空则检核全文

class RobotCommentActionRequest(BaseModel):
    """Robot评论操作请求"""
    comment_id: str
    action: str  # "update", "revoke", "hide"  # 其他补充说明或关键信息

class PrevisitBatchResult(BaseModel):
    total_rows: int
    success_count: int
    failed_count: int
    documents: List[Dict]

class DocumentShareCreate(BaseModel):
    document_id: str
    shared_with: str  # 被分享的用户名

class DocumentShareRemove(BaseModel):
    document_id: str
    shared_with: str  # 要移除分享的用户名

# 文档API
@app.get("/api/documents")
async def get_documents(
    group_by: Optional[str] = None,  # "company" 或 "creator"
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """获取用户可访问的所有文档列表，支持按公司名或创建者分组"""
    # 获取用户可访问的文档
    docs = await get_user_accessible_documents(db, username)
    # 仅保留访前报告（标题包含“访前报告”）
    docs = [d for d in docs if d.title and "访前报告" in d.title]
    # 按更新时间排序
    docs = sorted(docs, key=lambda d: d.updated_at, reverse=True)
    
    documents_list = []
    for doc in docs:
        documents_list.append({
            "id": doc.id,
            "title": doc.title,
            "content": doc.content,
            "company_name": doc.company_name or "",
            "creator": doc.creator or "",
            "created_at": doc.created_at.isoformat(),
            "updated_at": doc.updated_at.isoformat()
        })
    
    # 如果指定了分组方式，则按分组组织数据
    if group_by == "company":
        grouped = {}
        for doc in documents_list:
            company = doc["company_name"] or "未分类"
            if company not in grouped:
                grouped[company] = []
            grouped[company].append(doc)
        return {"grouped": grouped, "group_by": "company"}
    elif group_by == "creator":
        grouped = {}
        for doc in documents_list:
            creator = doc["creator"] or "未分类"
            if creator not in grouped:
                grouped[creator] = []
            grouped[creator].append(doc)
        return {"grouped": grouped, "group_by": "creator"}
    else:
        # 默认返回平铺列表
        return {"documents": documents_list}

@app.get("/api/documents/{document_id}")
async def get_document(
    document_id: str,
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """获取单个文档"""
    # 检查权限
    if not await check_document_access(db, document_id, username):
        raise HTTPException(status_code=403, detail="无权访问此文档")
    
    result = await db.execute(
        select(Document)
        .where(Document.id == document_id)
        .options(selectinload(Document.comments))
    )
    doc = result.scalar_one_or_none()
    
    if not doc:
        raise HTTPException(status_code=404, detail="文档不存在")
    
    # 构建评论树形结构
    comments_tree = build_comment_tree(doc.comments)
    
    return {
        "id": doc.id,
        "title": doc.title,
        "content": doc.content,
        "company_name": doc.company_name or "",
        "creator": doc.creator or "",
        "created_at": doc.created_at.isoformat(),
        "updated_at": doc.updated_at.isoformat(),
        "comments": comments_tree
    }

@app.post("/api/documents")
async def create_document(
    doc: DocumentCreate, 
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """创建新文档"""
    doc_id = str(uuid.uuid4())
    now = datetime.utcnow()
    
    # 如果标题为空或未指定，使用默认格式：公司名-访前报告-创建时间
    if not doc.title or doc.title.strip() == "":
        company = doc.company_name or "未命名公司"
        title = f"{company}-访前报告-{now.strftime('%Y%m%d')}"
    else:
        title = doc.title
    
    new_doc = Document(
        id=doc_id,
        title=title,
        content=doc.content,
        company_name=doc.company_name,
        creator=doc.creator or username,  # 如果没有指定创建者，使用当前登录用户
        created_at=now,
        updated_at=now
    )
    db.add(new_doc)
    await db.commit()
    await db.refresh(new_doc)
    
    return {
        
        "id": new_doc.id,
        "title": new_doc.title,
        "content": new_doc.content,
        "company_name": new_doc.company_name or "",
        "creator": new_doc.creator or "",
        "created_at": new_doc.created_at.isoformat(),
        "updated_at": new_doc.updated_at.isoformat()
    }

def _generate_diligence_report_template(
    customer_info: Dict,
    loan_product_name: str,
    amount_text: str,
    now: datetime
) -> str:
    """生成详细的尽调报告HTML模板"""
    company_name = customer_info.get('companyName', '')
    industry = customer_info.get('industry', '')
    industry_text = industry.split(' ', 1)[-1] if ' ' in industry else (industry or '综合类')
    
    # 基本信息（确保所有字段都有值，避免空字符串）
    unified_social_credit_code = customer_info.get('unifiedSocialCreditCode') or '待补充'
    legal_representative = customer_info.get('legalRepresentative') or '待补充'
    registered_address = customer_info.get('registeredAddress') or '待补充'
    registered_capital = customer_info.get('registeredCapital') or '待补充'
    establishment_date = customer_info.get('establishmentDate') or '待补充'
    business_scope = customer_info.get('businessScope') or '待补充'
    contact_person = customer_info.get('contactPerson') or '待补充'
    contact_phone = customer_info.get('contactPhone') or '待补充'
    contact_email = customer_info.get('contactEmail') or '待补充'
    
    # 授信信息（确保所有字段都有值）
    loan_tenor = customer_info.get('loanTenor') or '待补充'
    loan_method = customer_info.get('loanMethod') or '待补充'
    loan_rate = customer_info.get('loanRate') or ''
    application_mode = customer_info.get('applicationMode') or '待补充'
    
    # 担保人信息
    guarantor_company_name = customer_info.get('guarantorCompanyName', '')
    
    # 时间信息
    year = now.year
    month = now.month
    date_str = now.strftime('%Y-%m-%d')
    
    # 生成模拟财务数据（实际应来自真实数据源）
    revenue_y1 = year - 2
    revenue_y2 = year - 1
    revenue_y3 = year
    revenue1 = 50.0
    revenue2 = 65.0
    revenue3 = 80.0
    profit1 = 5.0
    profit2 = 7.5
    profit3 = 10.0
    total_assets = 200.0
    total_liabilities = 120.0
    debt_ratio = 60.0
    liquidity_ratio = 1.5
    quick_ratio = 1.2
    gross_margin = 35.0
    net_margin = 12.5
    roe = 15.0
    cashflow = 15.0
    
    # 企业基本情况表格
    company_table = (
        "<div style=\"margin:8px 0 12px 0;font-size:13px;line-height:1.6;\">"
        "<strong>企业基本信息：</strong><br/>"
        f"- 公司名称：{company_name}<br/>"
        f"- 统一社会信用代码：{unified_social_credit_code}<br/>"
        f"- 成立时间：{establishment_date}；注册资本：{registered_capital}<br/>"
        f"- 法定代表人：{legal_representative}；企业类型：待补充<br/>"
        f"- 注册地址：{registered_address}<br/>"
        f"- 所属行业：{industry_text}；经营范围：{business_scope[:50] + '...' if len(business_scope) > 50 else business_scope}<br/>"
        f"- 联系人：{contact_person}；联系电话：{contact_phone}；联系邮箱：{contact_email or '待补充'}"
        "</div>"
    )
    
    # 财务指标表格
    financial_table = (
        "<div style=\"margin:8px 0 12px 0;font-size:13px;line-height:1.6;\">"
        "<strong>财务指标概览（示意）：</strong>"
        "<ul style=\"margin:4px 0 0 16px;padding:0;\">"
        f"<li>营业总收入（亿元）：{revenue_y1}年 {revenue1:.1f}；{revenue_y2}年 {revenue2:.1f}；预计{revenue_y3}年 {revenue3:.1f}。关注：保持增长趋势，需关注订单兑现。</li>"
        f"<li>净利润（亿元）：{profit1:.1f}/{profit2:.1f}/{profit3:.1f}。关注：盈利能力稳步提升。</li>"
        f"<li>毛利率（%）：{gross_margin-2:.1f}/{gross_margin-1:.1f}/{gross_margin:.1f}。关注：成本波动对毛利的影响。</li>"
        f"<li>净利率（%）：{net_margin-1:.1f}/{net_margin:.1f}/{net_margin+1:.1f}。关注：盈利质量。</li>"
        f"<li>净资产收益率（%）：{roe-2:.1f}/{roe-1:.1f}/{roe:.1f}。关注：资产使用效率。</li>"
        f"<li>资产负债率（%）：{debt_ratio+2:.1f}/{debt_ratio+1:.1f}/{debt_ratio:.1f}。关注：债务结构。</li>"
        f"<li>流动比率：{liquidity_ratio-0.1:.2f}/{liquidity_ratio:.2f}/{liquidity_ratio+0.1:.2f}。关注：短期偿债能力。</li>"
        f"<li>速动比率：{quick_ratio-0.1:.2f}/{quick_ratio:.2f}/{quick_ratio+0.1:.2f}。关注：安全阈值。</li>"
        f"<li>经营活动现金流净额（亿元）：{cashflow-3:.1f}/{cashflow-1:.1f}/{cashflow:.1f}。关注：现金流质量。</li>"
        "</ul>"
        "</div>"
    )
    
    # 授信方案表格
    credit_table = (
        "<div style=\"margin:8px 0 12px 0;font-size:13px;line-height:1.6;\">"
        "<strong>授信方案：</strong>"
        "<ul style=\"margin:4px 0 0 16px;padding:0;\">"
        f"<li>授信产品：{loan_product_name}</li>"
        f"<li>申报金额：{amount_text}</li>"
        f"<li>授信期限：{loan_tenor}</li>"
        f"<li>发生方式：{loan_method}</li>"
        f"<li>贷款利率：{loan_rate + '%（年化）' if loan_rate else '待补充'}</li>"
        f"<li>申报模式：{application_mode}</li>"
        "<li>资金用途：日常经营周转、业务拓展等</li>"
        "<li>还款方式：按月付息，到期还本</li>"
        "</ul>"
        "</div>"
    )
    
    # 担保信息表格
    if guarantor_company_name:
        guarantee_table = (
            "<div style=\"margin:8px 0 12px 0;font-size:13px;line-height:1.6;\">"
            "<strong>担保信息：</strong>"
            "<ul style=\"margin:4px 0 0 16px;padding:0;\">"
            f"<li>担保人名称：{guarantor_company_name}</li>"
            "<li>担保方式：连带责任保证</li>"
            f"<li>担保金额：{amount_text}</li>"
            "</ul>"
            "</div>"
        )
    else:
        guarantee_table = (
            "<div style=\"margin:8px 0 12px 0;font-size:13px;line-height:1.6;\">"
            "<strong>担保信息：</strong>"
            "<ul style=\"margin:4px 0 0 16px;padding:0;\">"
            "<li>担保安排：待补充担保人信息或抵质押物信息</li>"
            "</ul>"
            "</div>"
        )
    
    # 风险识别表格
    risk_table = (
        "<div style=\"margin:8px 0 12px 0;font-size:13px;line-height:1.6;\">"
        "<strong>主要风险与缓释：</strong>"
        "<ul style=\"margin:4px 0 0 16px;padding:0;\">"
        f"<li>行业风险（中）：{industry_text}行业景气度与宏观政策变化可能引发需求波动；缓释：持续跟踪政策与市场动态。</li>"
        "<li>经营风险（中）：客户集中度较高，应收账款占比较大；缓释：加强应收账款管理，建立客户信用评估机制。</li>"
        f"<li>财务风险（中）：资产负债率{debt_ratio:.1f}%，需关注外部融资节奏和现金流；缓释：定期监控财务指标，确保偿债能力。</li>"
        f"<li>担保风险（{'中' if guarantor_company_name else '高'}）：{'担保人资质需进一步核实' if guarantor_company_name else '缺少有效担保措施'}；缓释：{'核实担保人经营状况和担保能力' if guarantor_company_name else '建议补充担保人或抵质押物'}。</li>"
        "</ul>"
        "</div>"
    )
    
    # 综合意见表格
    summary_table = (
        "<div style=\"margin:8px 0 12px 0;font-size:13px;line-height:1.6;\">"
        "<strong>综合意见：</strong>"
        "<ul style=\"margin:4px 0 0 16px;padding:0;\">"
        f"<li>授信额度：{amount_text}</li>"
        f"<li>授信期限：{loan_tenor}</li>"
        f"<li>担保方式：{'连带责任保证' if guarantor_company_name else '待补充'}</li>"
        "<li>放款条件：1) 提供完整授信申请材料；2) 落实担保措施；3) 签署相关合同文件。</li>"
        "<li>贷后管理：1) 定期监控经营与财务；2) 关注行业政策变化；3) 加强资金用途监管。</li>"
        "</ul>"
        "</div>"
    )
    
    template = f"""
<h1 style="margin-bottom: 8px;text-align:center;">尽调报告 - {company_name}</h1>
<p style="color:#666;font-size:12px;margin-top:0;margin-bottom:16px;text-align:center;">
  <strong>注意：</strong>本报告为 AI 生成，仅供参考，不能替代正式尽职调查流程。
</p>
<p style="text-align:center;margin-bottom:20px;">
  <span style="margin-right:20px;">报告生成时间：{date_str}</span>
  <span style="margin-right:20px;">授信产品：{loan_product_name}</span>
  <span>申报金额：{amount_text}</span>
</p>

<h2 style="margin-top:24px;margin-bottom:12px;border-bottom:2px solid #333;padding-bottom:8px;">一、企业基本情况</h2>
{company_table}
<p style="margin-top:12px;margin-bottom:8px;"><strong>股权结构：</strong>待补充股东信息及股权比例</p>
<p style="margin-top:8px;margin-bottom:8px;"><strong>管理团队：</strong>待补充核心管理团队背景及从业经验</p>
<p style="margin-top:8px;margin-bottom:12px;"><strong>组织架构：</strong>待补充企业组织架构及分支机构情况</p>

<h2 style="margin-top:24px;margin-bottom:12px;border-bottom:2px solid #333;padding-bottom:8px;">二、行业与竞争</h2>
<h3 style="margin-top:12px;margin-bottom:8px;">2.1 行业现状</h3>
<p style="margin-top:0;margin-bottom:8px;">
  {industry_text}行业受宏观政策和属地专项资金支持，呈现"提质增效+绿色转型"双重主线。近年来，数字化转型、智能化和跨境协同是阶段性投资重点，头部企业通过资本运作整合上下游。
</p>
<h3 style="margin-top:12px;margin-bottom:8px;">2.2 竞争格局</h3>
<p style="margin-top:0;margin-bottom:8px;">
  行业内存在3-5家头部企业，在关键客户上存在直接竞争。{company_name}在区域市场具有一定影响力，市场份额约10-15%。行业集中度中等，新进入者门槛较高。
</p>
<h3 style="margin-top:12px;margin-bottom:8px;">2.3 行业前景</h3>
<p style="margin-top:0;margin-bottom:12px;">
  预计未来3-5年行业复合增长率维持在12-15%以上。政策端持续引导绿色与数字化升级，为行业发展提供结构性机会。多家券商与咨询机构继续给予正面评级，强调数字化能力是突围关键。
</p>

<h2 style="margin-top:24px;margin-bottom:12px;border-bottom:2px solid #333;padding-bottom:8px;">三、经营与财务</h2>
<h3 style="margin-top:12px;margin-bottom:8px;">3.1 经营状况</h3>
<p style="margin-top:0;margin-bottom:8px;">
  {company_name}近年来经营状况良好，营业收入持续增长。近三年营业收入从{revenue_y1}年的{revenue1:.1f}亿元增长至{revenue_y2}年的{revenue2:.1f}亿元，预计{revenue_y3}年将达到{revenue3:.1f}亿元，年均复合增长率约18-20%。
</p>
<p style="margin-top:8px;margin-bottom:8px;">
  公司主营业务聚焦{industry_text}领域，形成研发、生产、销售、服务一体化价值链。主要客户覆盖央国企、区域龙头企业及核心渠道伙伴，订单稳定度较高。
</p>
<h3 style="margin-top:12px;margin-bottom:8px;">3.2 财务状况</h3>
{financial_table}
<p style="color:#666;font-size:12px;margin-top:8px;margin-bottom:12px;">
  <strong>说明：</strong>以上财务数据为示意性数据，正式报告应以企业审计报表及行内系统数据为准。
</p>
<h3 style="margin-top:12px;margin-bottom:8px;">3.3 现金流分析</h3>
<p style="margin-top:0;margin-bottom:8px;">
  公司经营活动现金流持续为正，{revenue_y2}年经营活动产生的现金流量净额约{cashflow:.1f}亿元，为债务偿还提供了有力保障。应收账款周转天数约75天，需结合核心客户回款计划动态跟踪。
</p>

<h2 style="margin-top:24px;margin-bottom:12px;border-bottom:2px solid #333;padding-bottom:8px;">四、授信需求与用途</h2>
{credit_table}
<p style="margin-top:12px;margin-bottom:8px;"><strong>资金用途说明：</strong></p>
<ul style="margin-top:0;margin-bottom:12px;padding-left:20px;">
  <li>日常经营周转：用于支付供应商货款、员工薪酬等日常经营支出</li>
  <li>业务拓展：支持新项目投资、市场开拓等业务发展需要</li>
  <li>设备采购：用于生产设备更新、技术改造等资本性支出</li>
</ul>

<h2 style="margin-top:24px;margin-bottom:12px;border-bottom:2px solid #333;padding-bottom:8px;">五、风险识别与缓释</h2>
{risk_table}
{guarantee_table}
<p style="margin-top:12px;margin-bottom:8px;"><strong>风险缓释措施：</strong></p>
<ul style="margin-top:0;margin-bottom:12px;padding-left:20px;">
  <li>建立定期监控机制，跟踪企业经营状况和财务指标变化</li>
  <li>加强资金用途监管，确保授信资金按约定用途使用</li>
  <li>落实担保措施，{'核实担保人经营状况和担保能力' if guarantor_company_name else '建议补充担保人或抵质押物'}</li>
  <li>关注行业政策变化和市场动态，及时调整授信策略</li>
</ul>

<h2 style="margin-top:24px;margin-bottom:12px;border-bottom:2px solid #333;padding-bottom:8px;">六、综合意见</h2>
{summary_table}
<p style="margin-top:12px;margin-bottom:8px;"><strong>授信建议：</strong></p>
<p style="margin-top:0;margin-bottom:8px;">
  综合以上分析，建议给予{company_name}授信额度{amount_text}，期限{loan_tenor}。企业基本面良好，经营状况稳定，财务状况稳健，具备一定的偿债能力。建议在落实担保措施的前提下，可考虑给予授信支持。
</p>
<p style="margin-top:8px;margin-bottom:8px;"><strong>放款建议：</strong></p>
<ul style="margin-top:0;margin-bottom:12px;padding-left:20px;">
  <li>提供完整的授信申请材料，包括但不限于：营业执照、财务报表、经营许可证等</li>
  <li>落实担保措施，{'与担保人签署担保合同' if guarantor_company_name else '补充担保人或抵质押物'}</li>
  <li>签署授信合同、借款合同等相关法律文件</li>
  <li>建立资金用途监管机制，确保资金按约定用途使用</li>
</ul>
<p style="margin-top:8px;margin-bottom:12px;"><strong>贷后管理要求：</strong></p>
<ul style="margin-top:0;margin-bottom:12px;padding-left:20px;">
  <li>定期监控企业经营状况和财务指标，每季度至少进行一次现场检查</li>
  <li>关注行业政策变化和市场动态，及时评估对企业经营的影响</li>
  <li>加强资金用途监管，确保授信资金按约定用途使用</li>
  <li>建立风险预警机制，发现风险信号及时采取应对措施</li>
</ul>

<p style="margin-top:24px;padding-top:12px;border-top:1px solid #ddd;color:#666;font-size:12px;">
  <strong>报告说明：</strong>本报告基于企业提供的信息和公开资料生成，部分数据为示意性数据。正式授信决策应以完整的尽职调查、审计报告和行内系统数据为准。
</p>
"""
    
    return template

def _generate_previsit_template(
    company_name: str,
    industry: Optional[str],
    requirements: Optional[str]
) -> str:
    """在未配置 OpenAI 时，输出符合《合并框架》要求的访前报告 HTML"""
    industry_text = industry or "综合类"
    req_text = requirements or "结合授信方案与风险偏好，对企业基本面、财务状况、担保安排等进行全面了解。"
    now = datetime.utcnow()
    year = now.year
    month = now.month
    quarter = (month - 1) // 3 + 1

    capital = 10
    employees = 1000
    region_count = 10
    market_scope = "全国重点城市"
    core_business = f"{industry_text}相关主营业务"
    industry_position = "行业内具有一定影响力"
    market_share = 10.5
    revenue_year1 = year - 2
    revenue_year2 = year - 1
    revenue1 = 50
    revenue2 = 80
    growth_rate = 18.5
    main_business_ratio = 45.2
    profit_year1 = year - 2
    profit_year2 = year - 1
    profit_year3 = year
    profit1 = 5
    profit2 = 7
    profit3 = 9
    gross_margin = 40.0
    net_margin = 15.0
    roe = 18.0
    financial_date = f"{year}年{month}月"
    total_assets = 200
    total_liabilities = 120
    debt_ratio = 45.0
    industry_debt_ratio = 52.0
    liquidity_ratio = 1.8
    quick_ratio = 1.5
    cashflow_year = year - 1
    cashflow = 20
    receivable_turnover = 8.0
    inventory_turnover = 11.0
    asset_turnover = 0.8
    market_trend1 = "数字化转型"
    market_trend2 = "智能化升级"
    forecast_period = 3
    market_growth_rate = 15.0
    management_experience = 15
    credit_purpose1 = "日常经营周转"
    credit_purpose2 = "业务拓展"
    guarantee_method = "信用+保证"
    repayment_method = "按月付息，到期还本"

    credit_code = "91310000MA1F8X2Y9Q"
    established_date = f"{year - 12}年05月"
    registered_capital = f"{capital}亿元"
    company_type = "股份有限公司（非上市）"
    company_status = "存续（在营、开业、在册）"
    legal_person = "李志强"
    address = "上海市浦东新区世纪大道866号"
    main_business_desc = f"围绕{core_business}，形成研发、生产、销售、服务一体化价值链"
    company_tags = "核心客户,集团客户,数字化转型,绿色低碳"
    tech_capability = "拥有数字化运营中台、智能制造中心以及30+发明专利"

    upstream_feature = "关键原材料来自头部供应商，签有年度框架协议；价格波动由价格联动条款约束"
    downstream_feature = "客户覆盖央国企、区域龙头企业及核心渠道伙伴，订单稳定度高"
    group_profile = "若涉及集团业务，以行内最新集团名单为准，当前集团层面资产管理规模约1200亿元"
    branch_network = "在21个城市设有研发/销售/服务机构，长三角和粤港澳大湾区占比超过60%"

    talent_scale = f"员工总数约{employees}人，其中研发及技术人员占比32%，核心团队平均从业{management_experience}年"
    leadership_profile = f"董事长{legal_person}具备投行背景，核心高管来自{industry_text}头部企业"

    bank_deposit = 32.5
    bank_loan = 18.6
    bank_credit = 26.0
    settlement_amount = 185.4
    settlement_count = 3_200
    intl_settlement = 9.8
    payroll_amount = 6.2
    payroll_count = 1_500
    payroll_people = 4_800
    eva = "A-"
    sticky_level = "高粘性客户"
    sticky_score = 86

    equity_structure = "创始团队持股55%，两家产业基金合计持股30%，员工持股平台持股15%"
    external_financing = "近三年完成B轮与C轮股权融资，并与战略投资人签订优先回购与业绩对赌条款"

    public_sentiments = [
        "2024-09：参与上海市数字经济示范项目，获多家媒体正面报道",
        "2024-05：个别供应商因延期交付被媒体关注，公司已启动替代方案",
    ]
    legal_cases = "近12个月内无重大败诉案件，在审经济纠纷2起均金额可控"
    bidding_info = "全国公共资源平台披露年度中标项目38个，金额合计约23亿元"
    innovation_label = "具备国家级专精特新“小巨人”及高新技术企业资质"
    major_projects = "正在推进“智能制造一体化基地”与“海外交付服务中心”两个重点项目"
    partners_info = "与央企龙头X集团、全球Top3供应商达成联合解决方案合作"

    financial_rows = [
        ("营业总收入（亿元）", revenue1 - 5, revenue1, revenue2, "保持两位数增长，需关注订单兑现"),
        ("归母净利润（亿元）", profit1, profit2, profit3, "盈利能力稳步提升"),
        ("毛利率（%）", gross_margin - 2, gross_margin - 1, gross_margin, "关注成本波动对毛利的影响"),
        ("资产负债率（%）", debt_ratio + 2, debt_ratio + 1, debt_ratio, "债务结构稳健但需关注外部融资节奏"),
        ("速动比率", quick_ratio - 0.1, quick_ratio, quick_ratio + 0.1, "维持在安全阈值以上"),
        ("经营活动现金流净额（亿元）", cashflow - 3, cashflow - 1, cashflow, "现金流质量良好，需结合回款周期"),
    ]

    risk_items = [
        ("高", f"{industry_text}景气度与宏观政策变化可能引发需求波动和价格压力"),
        ("中", "核心客户集中度较高，应收账款占比较大，需关注回款节奏"),
        ("中", "境外供应链仍受地缘和运输不确定性影响"),
    ]
    risk_list_html = "".join(
        f"<li><strong>优先级：{level}</strong>——{desc}</li>" for level, desc in risk_items
    )

    focus_items = [
        {
            "topic": "资金链与现金流",
            "question": "近期是否存在大额资本开支或股权投资安排？现金流保障措施有哪些？",
            "goal": "核实经营现金流、融资安排与授信用途的匹配度",
        },
        {
            "topic": "订单与客户集中度",
            "question": "前五大客户收入占比、续约情况以及账期变化？是否有掉单风险？",
            "goal": "验证客户结构稳定度和应收账款回收计划",
        },
        {
            "topic": "担保与风险缓释",
            "question": "现有担保及抵质押物覆盖情况？集团内部是否提供增信措施？",
            "goal": "评估风险缓释手段是否充足且可执行",
        },
    ]
    focus_detail_list = "".join(
        f"<li><strong>{item['topic']}：</strong>{item['goal']}</li>" for item in focus_items
    )

    analysis_points = [
        ("资产负债率", f"{debt_ratio}% ，整体低于行业平均水平{industry_debt_ratio}%"),
        ("存货周转天数", "保持在45天左右，数字化仓储帮助压缩库存"),
        ("应收账款周转天数", "约75天，需结合核心客户回款计划动态跟踪"),
        ("收入增长率", f"{growth_rate}% ，新增业务与海外市场贡献明显"),
        ("毛利率", f"{gross_margin}% ，受原材料价格联动影响较小"),
        ("经营现金流量净额", f"{cashflow}亿元，持续覆盖资本开支与债务偿还"),
    ]
    analysis_points_html = "".join(
        f"<li><strong>{title}：</strong>{desc}</li>" for title, desc in analysis_points
    )
    public_sentiments_html = "".join(f"<li>{item}</li>" for item in public_sentiments)

    company_table = (
        "<div style=\"margin:4px 0 8px 0;font-size:13px;line-height:1.6;\">"
        "<strong>公司基本信息：</strong><br/>"
        f"- 公司名：{company_name}<br/>"
        f"- 统一社会信用代码：{credit_code}<br/>"
        f"- 成立时间：{established_date}；注册资本：{registered_capital}<br/>"
        f"- 人员规模：{employees}人；企业类型：{company_type}<br/>"
        f"- 企业状态：{company_status}；法人代表：{legal_person}<br/>"
        f"- 注册地址：{address}<br/>"
        f"- 行业分类：{industry_text}；主营业务：{main_business_desc}<br/>"
        f"- 企业标签：{company_tags}"
        "</div>"
    )

    up_down_table = (
        "<div style=\"margin:4px 0 8px 0;font-size:13px;line-height:1.6;\">"
        "<strong>上下游特征：</strong>"
        "<ul style=\"margin:4px 0 0 16px;padding:0;\">"
        f"<li>上游：{upstream_feature}</li>"
        f"<li>下游：{downstream_feature}</li>"
        "</ul>"
        "</div>"
    )

    financial_table = (
        "<div style=\"margin:4px 0 8px 0;font-size:13px;line-height:1.6;\">"
        f"<strong>财务指标（{year-2}-{year}，示意）：</strong>"
        "<ul style=\"margin:4px 0 0 16px;padding:0;\">"
        + "".join(
            f"<li>{name}：{year-2}年 {v1}；{year-1}年 {v2}；{year}年 {v3}。关注：{note}。</li>"
            for name, v1, v2, v3, note in financial_rows
        )
        + "</ul>"
        "</div>"
    )

    focus_table_html = (
        "<div style=\"margin:4px 0 12px 0;font-size:13px;line-height:1.6;\">"
        "<strong>访谈提纲：</strong>"
        "<ul style=\"margin:4px 0 0 16px;padding:0;\">"
        + "".join(
            f"<li><strong>{item['topic']}：</strong>访谈问题：{item['question']}；核实目标：{item['goal']}。</li>"
            for item in focus_items
        )
        + "</ul>"
        "</div>"
    )

    template = f"""
<h1 style="margin-bottom: 8px;">拜访前报告 - {company_name}</h1>
<p style="color:#666;font-size:12px;margin-top:0;margin-bottom:16px;">
  <strong>注意：</strong>本报告为 AI 生成，仅供参考，不能替代正式尽职调查流程。
</p>

<h2 style="margin-top:16px;margin-bottom:8px;">一、要点总结</h2>
<h3 style="margin-top:8px;margin-bottom:4px;">1. 公司情况介绍</h3>
<p style="margin-top:0;margin-bottom:8px;">
  {company_name}成立于{established_date}，注册资本{registered_capital}，聚焦{industry_text}赛道，当前在全国{region_count}个重点城市运营，业务覆盖{market_scope}，在行业内保持{industry_position}。<sup class="citation-mark" data-citation="1">[1]</sup>
</p>

<h3 style="margin-top:8px;margin-bottom:4px;">2. 行业情况介绍</h3>
<p style="margin-top:0;margin-bottom:8px;">
  {industry_text}行业在{market_trend1}、{market_trend2}驱动下保持约{market_growth_rate}%的增长，政策端持续引导绿色与数字化升级，预计未来{forecast_period}年仍有结构性机会。<sup class="citation-mark" data-citation="2">[2]</sup>
</p>

<h3 style="margin-top:8px;margin-bottom:4px;">3. 风险提示</h3>
<ol style="padding-left:20px;margin-top:0;margin-bottom:8px;">
  {risk_list_html}
</ol>

<h3 style="margin-top:8px;margin-bottom:4px;">4. 尽调关注要点（含访谈提纲）</h3>
<br/>
{focus_table_html}

<h2 style="margin-top:8px;margin-bottom:8px;">二、详细分析</h2>

<h3 style="margin-top:8px;margin-bottom:4px;">（一）公司基本概况<sup class="citation-mark" data-citation="1">[1]</sup></h3>
{company_table}
<p style="margin:0 0 4px 0;"><strong>技术能力：</strong>{tech_capability}</p>

<h3 style="margin-top:8px;margin-bottom:4px;">（二）企业上下游情况<sup class="citation-mark" data-citation="1">[1]</sup></h3>
{up_down_table}
<p style="margin:0 0 4px 0;"><strong>集团情况：</strong>{group_profile}</p>
<p style="margin:0 0 8px 0;"><strong>分支机构：</strong>{branch_network}</p>

<h3 style="margin-top:8px;margin-bottom:4px;">（三）人员背景<sup class="citation-mark" data-citation="1">[1]</sup></h3>
<p style="margin:0 0 8px 0;">{talent_scale}；{leadership_profile}。</p>

<h3 style="margin-top:8px;margin-bottom:4px;">（四）行业分析<sup class="citation-mark" data-citation="2">[2]</sup></h3>
<ul style="margin-top:0;margin-bottom:8px;padding-left:20px;">
  <li><strong>行业现状：</strong>{industry_text}行业受宏观政策和属地专项资金支持，呈现“提质增效+绿色转型”双重主线。</li>
  <li><strong>行业动态：</strong>数字化、智能化和跨境协同是阶段性投资重点，头部企业通过资本运作整合上下游。</li>
  <li><strong>行业龙头动态：</strong>龙头企业加速海外布局，强化供应链掌控。</li>
  <li><strong>主要竞争对手：</strong>区域内有3家头部企业在关键客户上存在直接竞争。</li>
  <li><strong>行业前景：</strong>预计未来{forecast_period}年复合增长率维持在{market_growth_rate}%以上。</li>
  <li><strong>外部机构观点：</strong>多家券商与咨询机构继续给予正面评级，强调数字化能力是突围关键。</li>
</ul>

<h3 style="margin-top:8px;margin-bottom:4px;">（五）行内合作情况<sup class="citation-mark" data-citation="3">[3]</sup></h3>
<ul style="margin-top:0;margin-bottom:8px;padding-left:20px;">
  <li>存款余额：约{bank_deposit}亿元；贷款余额：约{bank_loan}亿元；授信额度：约{bank_credit}亿元。</li>
  <li>主动交易结算金额/笔数：{settlement_amount}亿元 / {settlement_count}笔；国际结算量：约{intl_settlement}亿美元。</li>
  <li>是否网银客户：是；行内前5大交易对手集中在供应链核心企业。</li>
  <li>工资代发：金额约{payroll_amount}亿元，笔数{payroll_count}笔，覆盖{payroll_people}人。</li>
  <li>EVA：{eva}；中收贡献持续提升；粘性等级：{sticky_level}，粘性评分：{sticky_score}分。</li>
</ul>

<h3 style="margin-top:8px;margin-bottom:4px;">（六）外部融资和资本运作情况<sup class="citation-mark" data-citation="4">[4]</sup></h3>
<p style="margin:0 0 4px 0;"><strong>股权结构：</strong>{equity_structure}</p>
<p style="margin:0 0 8px 0;"><strong>外部投融资：</strong>{external_financing}</p>

<h3 style="margin-top:8px;margin-bottom:4px;">（七）近期舆情与司法信息<sup class="citation-mark" data-citation="5">[5]</sup></h3>
<ul style="margin-top:0;margin-bottom:8px;padding-left:20px;">
  {public_sentiments_html}
  <li>司法涉诉：{legal_cases}</li>
</ul>

<h3 style="margin-top:8px;margin-bottom:4px;">（八）近期公开信息与合作<sup class="citation-mark" data-citation="6">[6]</sup></h3>
<ul style="margin-top:0;margin-bottom:8px;padding-left:20px;">
  <li>招投标信息：{bidding_info}</li>
  <li>科创标签：{innovation_label}</li>
  <li>重大科研成果 / 专利：持续新增5项发明专利，聚焦智能算法与绿色工艺。</li>
  <li>重点或大规模项目：{major_projects}</li>
  <li>龙头企业合作信息：{partners_info}</li>
</ul>

<h3 style="margin-top:8px;margin-bottom:4px;">（九）财务信息与关键指标<sup class="citation-mark" data-citation="7">[7]</sup></h3>
{financial_table}
<p style="color:#666;font-size:12px;margin:0 0 8px 0;">以上为示意性估算数据，用于提示分析维度，正式报告应以企业审计报表及行内系统数据为准。</p>

<h3 style="margin-top:8px;margin-bottom:4px;">（十）分析总结</h3>
<ul style="margin-top:0;margin-bottom:8px;padding-left:20px;">
  {analysis_points_html}
</ul>

<h3 style="margin-top:8px;margin-bottom:4px;">（十一）风险提示</h3>
<ol style="margin-top:0;margin-bottom:8px;padding-left:20px;">
  {risk_list_html}
</ol>

<h3 style="margin-top:8px;margin-bottom:4px;">（十二）尽调关注要点</h3>
<ul style="margin-top:0;margin-bottom:8px;padding-left:20px;">
  {focus_detail_list}
</ul>

<h3 style="margin-top:8px;margin-bottom:4px;">（十三）访谈提纲</h3>
{focus_table_html}

<h3 style="margin-top:8px;margin-bottom:4px;">参考资料与数据来源</h3>
<ol style="margin-top:0;margin-bottom:12px;padding-left:20px;font-size:12px;color:#666;">
  <li>[1] 国家企业信用信息公示系统及工商登记资料。</li>
  <li>[2] 行业协会、券商研究报告及主流咨询机构公开行业研究。</li>
  <li>[3] 本行公司金融业务系统与交易结算系统统计数据。</li>
  <li>[4] 企业公开年报、股权融资公告及信用评级报告。</li>
  <li>[5] 主流媒体公开报道、司法裁判文书网及舆情监测系统。</li>
  <li>[6] 公共资源交易平台、专精特新 / 科创板等官方公示渠道。</li>
  <li>[7] 经审计财务报表、券商 / 数据库整理的财务指标统计。</li>
</ol>

<!-- 角标引用定义（用于前端解析） -->
<p style="display:none;">
[^1]: 国家企业信用信息公示系统及工商登记资料。
[^2]: 行业协会、券商研究报告及主流咨询机构公开行业研究。
[^3]: 本行公司金融业务系统与交易结算系统统计数据。
[^4]: 企业公开年报、股权融资公告及信用评级报告。
[^5]: 主流媒体公开报道、司法裁判文书网及舆情监测系统。
[^6]: 公共资源交易平台、专精特新 / 科创板等官方公示渠道。
[^7]: 经审计财务报表、券商 / 数据库整理的财务指标统计。
</p>
"""

    return template

@app.post("/api/previsit_report")
async def generate_previsit_report(
    request: PrevisitReportRequest,
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """
    根据公司名称和行业生成一份访前报告，并按照文档管理逻辑入库。
    - 如果已配置 OpenAI，则调用大模型生成内容
    - 否则使用内置模板生成基础报告
    """
    company_name = request.company_name.strip()
    if not company_name:
        raise HTTPException(status_code=400, detail="公司名称不能为空")

    now = datetime.utcnow()

    # 生成报告内容
    content: str
    if client:
        try:
            industry_text = request.industry or "未明确行业"
            extra_req = request.requirements or "无特别补充说明，请结合银行授信尽调的通用要求生成。"
            prompt = (
                "你是一名熟悉银企授信的商业银行尽职调查助手，请依据《拜访前报告》合并框架生成 HTML 内容，并满足以下排版规则：\n"
                "1. 使用 <h1>/<h2>/<h3> 等标签组织标题层级，顶部包含《拜访前报告 - 公司名称》以及“注意：本报告内容由AI生成...”提醒。\n"
                "2. “要点总结”下设四个子段（公司情况介绍、行业情况介绍、风险提示、尽调关注要点与访谈提纲），其中风险提示需列出至少3条并标注优先级，访谈提纲使用纯文本或列表呈现关注点/访谈问题/核实目标（禁止表格）。\n"
                "3. 进入“详细分析”后，按顺序输出：公司基本概况（用段落或列表列示公司名、统一社会信用代码、成立时间、注册资本、人员规模、企业类型、企业状态、法人、注册地址、行业分类、主营业务、企业标签、技术能力），企业上下游情况（列表描述上游/下游），人员背景，行业分析，行内合作情况，外部融资和资本运作情况，近期舆情，近期公开信息，财务信息（用列表列示指标/2022/2023/2024/关注重点），分析总结，风险提示，尽调关注要点，访谈提纲（同上，仅用文本和列表，不使用<table>），额外说明（权限控制、双版本报告、缺失章节处理、数据准确性要求）。\n"
                "4. 文中引用需使用 <sup class=\"citation-mark\" data-citation=\"n\">[n]</sup> 角标格式（n为1-7的数字），并在文末“参考资料与数据来源”章节列出对应的引用说明，格式为：<ol><li>[1] 引用内容</li>...</ol>。同时在文末添加隐藏的 Markdown 格式引用定义：<p style=\"display:none;\">[^1]: 引用内容\n[^2]: 引用内容\n...</p>。\n"
                "5. 如信息不足，需提供可执行的补充说明，避免出现“暂无数据”，整体语气客观专业，便于直接用于内部底稿。\n\n"
                f"公司名称：{company_name}\n"
                f"所属行业：{industry_text}\n"
                f"补充说明：{extra_req}\n"
            )

            response = client.ChatCompletion.create(
                model="gpt-3.5-turbo",
                messages=[
                    {"role": "system", "content": "你是一名熟悉银企授信的商业银行尽职调查助手。"},
                    {"role": "user", "content": prompt},
                ],
                max_tokens=1500,
                temperature=0.6,
            )
            content = response.choices[0].message.content
        except Exception as e:
            # 出现异常时回退到内置模板，保证功能可用
            print(f"调用 OpenAI 生成访前报告失败，回退到模板：{e}")
            content = _generate_previsit_template(company_name, request.industry, request.requirements)
    else:
        # 未配置 OpenAI，使用规则模板
        content = _generate_previsit_template(company_name, request.industry, request.requirements)

    # 标题沿用创建文档的默认规则
    title = f"{company_name}-访前报告-{now.strftime('%Y%m%d')}"
    doc_id = str(uuid.uuid4())

    new_doc = Document(
        id=doc_id,
        title=title,
        content=content,
        company_name=company_name,
        creator=username,
        created_at=now,
        updated_at=now,
    )

    db.add(new_doc)
    await db.commit()
    await db.refresh(new_doc)

    result = {
        "id": new_doc.id,
        "title": new_doc.title,
        "content": new_doc.content,
        "company_name": new_doc.company_name or "",
        "creator": new_doc.creator or "",
        "created_at": new_doc.created_at.isoformat(),
        "updated_at": new_doc.updated_at.isoformat(),
    }
    
    if AUTO_INFO_CHECK_AFTER_CREATE:
        try:
            await check_information_consistency(db, new_doc.id, company_name, None)
        except Exception as e:
            print(f"自动信息检核失败: {e}")
    
    return result

@app.get("/api/previsit_report/template")
async def download_previsit_template():
    """
    下载尽调访前报告批量生成模板（Excel），包含公司名称、所属行业两列
    """
    wb = Workbook()
    ws = wb.active
    ws.title = "批量访前报告模板"
    ws.append(["公司名称（必填）", "所属行业（选填）"])

    stream = io.BytesIO()
    wb.save(stream)
    stream.seek(0)

    return StreamingResponse(
        stream,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )

@app.post("/api/previsit_report/batch", response_model=PrevisitBatchResult)
async def batch_generate_previsit_reports(
    file: UploadFile = File(...),
    requirements: Optional[str] = None,
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db),
):
    """
    通过上传 Excel 模板批量生成访前报告。
    - 文件格式：xlsx
    - 表头第一行为：公司名称（必填）、所属行业（选填）
    """
    if not file.filename.lower().endswith((".xlsx", ".xlsm")):
        raise HTTPException(status_code=400, detail="仅支持上传 .xlsx / .xlsm 格式的Excel文件")

    try:
        content = await file.read()
        wb = load_workbook(filename=io.BytesIO(content), read_only=True, data_only=True)
    except Exception:
        raise HTTPException(status_code=400, detail="无法读取Excel文件，请确认文件格式正确")

    ws = wb.active

    total_rows = 0
    success_count = 0
    documents: List[Dict] = []

    # 从第二行开始读取数据
    for idx, row in enumerate(ws.iter_rows(min_row=2, values_only=True), start=2):
        company_cell = row[0] if len(row) > 0 else None
        industry_cell = row[1] if len(row) > 1 else None

        # 跳过完全空行
        if (company_cell is None or str(company_cell).strip() == "") and \
           (industry_cell is None or str(industry_cell).strip() == ""):
            continue

        total_rows += 1

        company_name = str(company_cell).strip() if company_cell is not None else ""
        if not company_name:
            # 公司名称为空，跳过
            continue

        industry_name = str(industry_cell).strip() if industry_cell is not None else None

        now = datetime.utcnow()

        try:
            # 生成报告内容（使用与单条生成相同的模板逻辑）
            content_html = _generate_previsit_template(
                company_name=company_name,
                industry=industry_name,
                requirements=requirements,
            )

            title = f"{company_name}-访前报告-{now.strftime('%Y%m%d')}"
            doc_id = str(uuid.uuid4())

            new_doc = Document(
                id=doc_id,
                title=title,
                content=content_html,
                company_name=company_name,
                creator=username,  # 批量生成的报告创建人为当前登录用户
                created_at=now,
                updated_at=now,
            )

            db.add(new_doc)
            await db.flush()  # 不立即提交，减少事务开销

            success_count += 1
            documents.append({
                "id": new_doc.id,
                "title": new_doc.title,
                "company_name": new_doc.company_name or "",
                "creator": new_doc.creator or "",
                "created_at": new_doc.created_at.isoformat(),
                "updated_at": new_doc.updated_at.isoformat(),
            })
        except Exception as e:
            # 单行出错不影响整体，跳过并继续
            print(f"批量生成访前报告时，第{idx}行处理失败：{e}")
            continue

    await db.commit()

    failed_count = max(total_rows - success_count, 0)

    return PrevisitBatchResult(
        total_rows=total_rows,
        success_count=success_count,
        failed_count=failed_count,
        documents=documents,
    )

@app.put("/api/documents/{document_id}")
async def update_document(
    document_id: str,
    doc: DocumentUpdate,
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """更新文档"""
    # 检查权限
    if not await check_document_access(db, document_id, username):
        raise HTTPException(status_code=403, detail="无权编辑此文档")
    
    result = await db.execute(select(Document).where(Document.id == document_id))
    existing_doc = result.scalar_one_or_none()
    
    if not existing_doc:
        raise HTTPException(status_code=404, detail="文档不存在")
    
    if doc.content is not None:
        existing_doc.content = doc.content
    if doc.title is not None:
        existing_doc.title = doc.title
    if doc.company_name is not None:
        existing_doc.company_name = doc.company_name
    existing_doc.updated_at = datetime.utcnow()
    
    await db.commit()
    await db.refresh(existing_doc)
    
    return {
        "id": existing_doc.id,
        "title": existing_doc.title,
        "content": existing_doc.content,
        "company_name": existing_doc.company_name or "",
        "creator": existing_doc.creator or "",
        "created_at": existing_doc.created_at.isoformat(),
        "updated_at": existing_doc.updated_at.isoformat()
    }

@app.delete("/api/documents/{document_id}")
async def delete_document(
    document_id: str,
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """删除文档（只有创建者可以删除）"""
    result = await db.execute(select(Document).where(Document.id == document_id))
    existing_doc = result.scalar_one_or_none()
    
    if not existing_doc:
        raise HTTPException(status_code=404, detail="文档不存在")
    
    # 只有创建者可以删除
    if existing_doc.creator != username:
        raise HTTPException(status_code=403, detail="只有创建者可以删除文档")
    
    await db.delete(existing_doc)
    await db.commit()
    
    return {"message": "文档已删除", "id": document_id}

def comment_to_dict(comment: Comment) -> Dict:
    """将评论对象转换为字典"""
    position = None
    if comment.position:
        try:
            position = json.loads(comment.position) if isinstance(comment.position, str) else comment.position
        except:
            position = None
    
    result = {
        "id": comment.id,
        "index": comment.index,
        "selected_text": comment.selected_text,
        "comment": comment.comment,
        "position": position,
        "created_at": comment.created_at.isoformat(),
        "username": comment.username,
        "parent_id": comment.parent_id
    }
    
    # 添加robot评论相关字段
    if hasattr(comment, 'is_robot'):
        result["is_robot"] = comment.is_robot
    if hasattr(comment, 'robot_action'):
        result["robot_action"] = comment.robot_action
    if hasattr(comment, 'robot_field'):
        result["robot_field"] = comment.robot_field
    if hasattr(comment, 'robot_old_value'):
        result["robot_old_value"] = comment.robot_old_value
    if hasattr(comment, 'robot_new_value'):
        result["robot_new_value"] = comment.robot_new_value
    if hasattr(comment, 'robot_status'):
        result["robot_status"] = comment.robot_status
    
    return result

def build_comment_tree(comments: List[Comment]) -> List[Dict]:
    """构建评论树形结构"""
    # 将评论转换为字典
    comments_dict = {c.id: comment_to_dict(c) for c in comments}
    
    # 构建树形结构
    tree = []
    for comment in comments:
        if comment.parent_id is None:  # 主评论
            comment_dict = comments_dict[comment.id]
            comment_dict["replies"] = []
            tree.append(comment_dict)
    
    # 添加回复到对应的主评论
    for comment in comments:
        if comment.parent_id is not None:  # 回复
            reply_dict = comments_dict[comment.id]
            reply_dict["replies"] = []
            # 找到父评论并添加回复
            parent = find_parent_in_tree(tree, comment.parent_id)
            if parent:
                parent["replies"].append(reply_dict)
    
    return tree

def find_parent_in_tree(tree: List[Dict], parent_id: str) -> Optional[Dict]:
    """在树中查找父评论"""
    for comment in tree:
        if comment["id"] == parent_id:
            return comment
        if "replies" in comment:
            found = find_parent_in_tree(comment["replies"], parent_id)
            if found:
                return found
    return None

# 评论API
@app.post("/api/comments")
async def create_comment(
    comment: CommentCreate, 
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """创建评论或回复"""
    doc_id = comment.document_id
    
    # 检查权限
    if not await check_document_access(db, doc_id, username):
        raise HTTPException(status_code=403, detail="无权评论此文档")
    
    # 检查文档是否存在
    doc_result = await db.execute(select(Document).where(Document.id == doc_id))
    document = doc_result.scalar_one_or_none()
    if not document:
        raise HTTPException(status_code=404, detail="文档不存在")
    
    # 仅支持尽调报告文档
    if not document.title or "尽调报告" not in document.title:
        raise HTTPException(status_code=400, detail="仅支持对尽调报告进行机器初审")
    
    # 处理位置信息（转换为 JSON 字符串）
    position_str = None
    if comment.position:
        position_str = json.dumps(comment.position) if isinstance(comment.position, dict) else str(comment.position)
    
    comment_id = str(uuid.uuid4())
    
    # 如果是回复
    if comment.parent_id:
        # 检查父评论是否存在
        parent_result = await db.execute(select(Comment).where(Comment.id == comment.parent_id))
        parent_comment = parent_result.scalar_one_or_none()
        if not parent_comment:
            raise HTTPException(status_code=404, detail="父评论不存在")
        
        # 创建回复（回复没有 index）
        new_comment = Comment(
            id=comment_id,
            document_id=doc_id,
            parent_id=comment.parent_id,
            index=None,
            selected_text=None,
            comment=comment.comment,
            position=position_str,
            username=username,
            created_at=datetime.utcnow()
        )
    else:
        # 创建主评论，计算索引
        result = await db.execute(
            select(func.max(Comment.index))
            .where(Comment.document_id == doc_id)
            .where(Comment.parent_id.is_(None))
        )
        max_index = result.scalar() or 0
        comment_index = max_index + 1
        
        new_comment = Comment(
            id=comment_id,
            document_id=doc_id,
            parent_id=None,
            index=comment_index,
            selected_text=comment.selected_text,
            comment=comment.comment,
            position=position_str,
            username=username,
            created_at=datetime.utcnow()
        )
    
    db.add(new_comment)
    await db.commit()
    await db.refresh(new_comment)
    
    # 解析评论中的@用户名并创建通知
    # 匹配格式：@username 或 @用户名（支持中英文）
    mention_pattern = r'@([a-zA-Z0-9_\u4e00-\u9fa5]+)'
    mentioned_usernames = re.findall(mention_pattern, comment.comment)
    
    if mentioned_usernames:
        # 获取文档的有权限用户列表（创建者 + 被分享的用户）
        accessible_users = []
        if document.creator:
            accessible_users.append(document.creator)
        
        shares_result = await db.execute(
            select(DocumentShare.shared_with)
            .where(DocumentShare.document_id == doc_id)
        )
        shared_users = shares_result.scalars().all()
        for shared_user in shared_users:
            if shared_user not in accessible_users:
                accessible_users.append(shared_user)
        
        # 为被@的用户创建通知（只通知有权限的用户，且不通知自己）
        for mentioned_username in mentioned_usernames:
            if mentioned_username in accessible_users and mentioned_username != username:
                # 检查用户是否存在
                user_result = await db.execute(select(User).where(User.username == mentioned_username))
                mentioned_user = user_result.scalar_one_or_none()
                if mentioned_user:
                    # 创建通知
                    notification_id = str(uuid.uuid4())
                    notification_message = f"{username} 在文档《{document.title}》的评论中@了您"
                    new_notification = Notification(
                        id=notification_id,
                        user_id=mentioned_username,
                        document_id=doc_id,
                        notification_type="comment_mention",
                        message=notification_message,
                        is_read=0,
                        created_at=datetime.utcnow()
                    )
                    db.add(new_notification)
                    
                    # 通过WebSocket发送实时通知（如果用户在线）
                    await sio.emit('new_notification', {
                        'notification_id': notification_id,
                        'message': notification_message,
                        'document_id': doc_id,
                        'document_title': document.title,
                        'created_at': new_notification.created_at.isoformat()
                    }, room=f"user_{mentioned_username}")
        
        await db.commit()
    
    # 转换为字典格式用于返回和广播
    comment_data = comment_to_dict(new_comment)
    if new_comment.parent_id is None:
        comment_data["replies"] = []
    else:
        comment_data["replies"] = []
    
    # 通过WebSocket广播新评论
    await broadcast_comment(doc_id, comment_data)
    
    return comment_data

@app.get("/api/documents/{document_id}/comments")
async def get_comments(
    document_id: str,
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """获取文档的所有评论"""
    # 检查权限
    if not await check_document_access(db, document_id, username):
        raise HTTPException(status_code=403, detail="无权访问此文档")
    
    # 检查文档是否存在
    doc_result = await db.execute(select(Document).where(Document.id == document_id))
    document = doc_result.scalar_one_or_none()
    if not document:
        raise HTTPException(status_code=404, detail="文档不存在")
    
    # 获取所有评论
    result = await db.execute(
        select(Comment)
        .where(Comment.document_id == document_id)
        .order_by(Comment.index.asc().nullslast(), Comment.created_at.asc())
    )
    comments = result.scalars().all()
    
    # 构建树形结构
    comments_tree = build_comment_tree(comments)
    
    return {"comments": comments_tree}

@app.delete("/api/comments/{comment_id}")
async def delete_comment(
    comment_id: str,
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """删除评论"""
    # 获取评论
    result = await db.execute(select(Comment).where(Comment.id == comment_id))
    comment = result.scalar_one_or_none()
    
    if not comment:
        raise HTTPException(status_code=404, detail="评论不存在")
    
    # 检查权限
    if not await check_document_access(db, comment.document_id, username):
        raise HTTPException(status_code=403, detail="无权删除此评论")
    
    # 删除评论（级联删除回复）
    await db.delete(comment)
    await db.commit()
    
    return {"message": "评论已删除", "comment_id": comment_id}

class CommentPositionUpdate(BaseModel):
    position: Dict[str, int]  # { start: int, end: int }

@app.put("/api/comments/{comment_id}/position")
async def update_comment_position(
    comment_id: str,
    position_update: CommentPositionUpdate,
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """更新评论位置"""
    # 获取评论
    result = await db.execute(select(Comment).where(Comment.id == comment_id))
    comment = result.scalar_one_or_none()
    
    if not comment:
        raise HTTPException(status_code=404, detail="评论不存在")
    
    # 检查权限
    if not await check_document_access(db, comment.document_id, username):
        raise HTTPException(status_code=403, detail="无权更新此评论")
    
    # 更新位置信息
    position_str = json.dumps(position_update.position) if isinstance(position_update.position, dict) else str(position_update.position)
    comment.position = position_str
    await db.commit()
    await db.refresh(comment)
    
    return {"message": "评论位置已更新", "comment_id": comment_id, "position": position_update.position}

# 分享API
@app.post("/api/documents/{document_id}/share")
async def share_document(
    document_id: str,
    share_data: DocumentShareCreate,
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """分享文档给指定用户"""
    # 检查文档是否存在
    doc_result = await db.execute(select(Document).where(Document.id == document_id))
    document = doc_result.scalar_one_or_none()
    if not document:
        raise HTTPException(status_code=404, detail="文档不存在")
    
    # 只有创建者可以分享
    if document.creator != username:
        raise HTTPException(status_code=403, detail="只有创建者可以分享文档")
    
    # 不能分享给自己
    if share_data.shared_with == username:
        raise HTTPException(status_code=400, detail="不能分享给自己")
    
    # 检查被分享用户是否存在
    user_result = await db.execute(select(User).where(User.username == share_data.shared_with))
    shared_user = user_result.scalar_one_or_none()
    if not shared_user:
        raise HTTPException(status_code=404, detail="被分享用户不存在")
    
    # 检查是否已经分享过
    existing_share = await db.execute(
        select(DocumentShare).where(
            DocumentShare.document_id == document_id,
            DocumentShare.shared_with == share_data.shared_with
        )
    )
    if existing_share.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="该文档已分享给该用户")
    
    # 创建分享记录
    share_id = str(uuid.uuid4())
    new_share = DocumentShare(
        id=share_id,
        document_id=document_id,
        shared_with=share_data.shared_with,
        shared_by=username,
        created_at=datetime.utcnow()
    )
    db.add(new_share)
    
    # 创建通知记录
    notification_id = str(uuid.uuid4())
    notification_message = f"{username} 分享了文档《{document.title}》给您"
    new_notification = Notification(
        id=notification_id,
        user_id=share_data.shared_with,
        document_id=document_id,
        notification_type="document_shared",
        message=notification_message,
        is_read=0,
        created_at=datetime.utcnow()
    )
    db.add(new_notification)
    
    await db.commit()
    await db.refresh(new_share)
    
    # 通过WebSocket发送实时通知（如果用户在线）
    await sio.emit('new_notification', {
        'notification_id': notification_id,
        'message': notification_message,
        'document_id': document_id,
        'document_title': document.title,
        'created_at': new_notification.created_at.isoformat()
    }, room=f"user_{share_data.shared_with}")
    
    return {
        "id": new_share.id,
        "document_id": new_share.document_id,
        "shared_with": new_share.shared_with,
        "shared_by": new_share.shared_by,
        "created_at": new_share.created_at.isoformat()
    }

@app.delete("/api/documents/{document_id}/share/{shared_with}")
async def remove_share(
    document_id: str,
    shared_with: str,
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """取消分享"""
    # 检查文档是否存在
    doc_result = await db.execute(select(Document).where(Document.id == document_id))
    document = doc_result.scalar_one_or_none()
    if not document:
        raise HTTPException(status_code=404, detail="文档不存在")
    
    # 只有创建者可以取消分享
    if document.creator != username:
        raise HTTPException(status_code=403, detail="只有创建者可以取消分享")
    
    # 查找分享记录
    share_result = await db.execute(
        select(DocumentShare).where(
            DocumentShare.document_id == document_id,
            DocumentShare.shared_with == shared_with
        )
    )
    share = share_result.scalar_one_or_none()
    if not share:
        raise HTTPException(status_code=404, detail="分享记录不存在")
    
    await db.delete(share)
    await db.commit()
    
    return {"message": "已取消分享", "document_id": document_id, "shared_with": shared_with}

@app.get("/api/documents/{document_id}/shares")
async def get_document_shares(
    document_id: str,
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """获取文档的分享列表"""
    # 检查文档是否存在
    doc_result = await db.execute(select(Document).where(Document.id == document_id))
    document = doc_result.scalar_one_or_none()
    if not document:
        raise HTTPException(status_code=404, detail="文档不存在")
    
    # 只有创建者可以查看分享列表
    if document.creator != username:
        raise HTTPException(status_code=403, detail="只有创建者可以查看分享列表")
    
    # 获取所有分享记录
    shares_result = await db.execute(
        select(DocumentShare)
        .where(DocumentShare.document_id == document_id)
        .order_by(DocumentShare.created_at.desc())
    )
    shares = shares_result.scalars().all()
    
    shares_list = []
    for share in shares:
        shares_list.append({
            "id": share.id,
            "document_id": share.document_id,
            "shared_with": share.shared_with,
            "shared_by": share.shared_by,
            "created_at": share.created_at.isoformat()
        })
    
    return {"shares": shares_list}

@app.get("/api/users")
async def get_users(
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """获取所有用户列表（用于分享时选择）"""
    result = await db.execute(select(User).order_by(User.username))
    users = result.scalars().all()
    
    users_list = []
    for user in users:
        users_list.append({
            "username": user.username,
            "created_at": user.created_at.isoformat()
        })
    
    return {"users": users_list}

@app.get("/api/documents/{document_id}/accessible-users")
async def get_document_accessible_users(
    document_id: str,
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """获取文档的有权限用户列表（用于@用户选择）"""
    # 检查文档是否存在
    doc_result = await db.execute(select(Document).where(Document.id == document_id))
    document = doc_result.scalar_one_or_none()
    if not document:
        raise HTTPException(status_code=404, detail="文档不存在")
    
    # 检查当前用户是否有权限访问文档
    if not await check_document_access(db, document_id, username):
        raise HTTPException(status_code=403, detail="无权访问此文档")
    
    # 获取有权限的用户列表（创建者 + 被分享的用户）
    accessible_users = []
    
    # 添加创建者
    if document.creator:
        accessible_users.append(document.creator)
    
    # 添加被分享的用户
    shares_result = await db.execute(
        select(DocumentShare.shared_with)
        .where(DocumentShare.document_id == document_id)
    )
    shared_users = shares_result.scalars().all()
    for shared_user in shared_users:
        if shared_user not in accessible_users:
            accessible_users.append(shared_user)
    
    # 获取用户详细信息
    users_list = []
    for user_name in accessible_users:
        user_result = await db.execute(select(User).where(User.username == user_name))
        user = user_result.scalar_one_or_none()
        if user:
            users_list.append({
                "username": user.username,
                "created_at": user.created_at.isoformat()
            })
    
    return {"users": users_list}

# 通知API
@app.get("/api/notifications")
async def get_notifications(
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """获取当前用户的所有通知"""
    result = await db.execute(
        select(Notification)
        .where(Notification.user_id == username)
        .order_by(Notification.created_at.desc())
    )
    notifications = result.scalars().all()
    
    notifications_list = []
    for notification in notifications:
        # 获取文档信息
        doc_result = await db.execute(select(Document).where(Document.id == notification.document_id))
        document = doc_result.scalar_one_or_none()
        
        notifications_list.append({
            "id": notification.id,
            "user_id": notification.user_id,
            "document_id": notification.document_id,
            "document_title": document.title if document else "未知文档",
            "notification_type": notification.notification_type,
            "message": notification.message,
            "is_read": notification.is_read,
            "created_at": notification.created_at.isoformat()
        })
    
    return {"notifications": notifications_list}

@app.get("/api/notifications/unread-count")
async def get_unread_notification_count(
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """获取当前用户未读通知数量"""
    result = await db.execute(
        select(func.count(Notification.id))
        .where(
            Notification.user_id == username,
            Notification.is_read == 0
        )
    )
    count = result.scalar() or 0
    return {"unread_count": count}

@app.put("/api/notifications/{notification_id}/read")
async def mark_notification_as_read(
    notification_id: str,
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """标记通知为已读"""
    result = await db.execute(
        select(Notification).where(
            Notification.id == notification_id,
            Notification.user_id == username
        )
    )
    notification = result.scalar_one_or_none()
    if not notification:
        raise HTTPException(status_code=404, detail="通知不存在")
    
    notification.is_read = 1
    await db.commit()
    
    return {"message": "通知已标记为已读", "notification_id": notification_id}

@app.put("/api/notifications/read-all")
async def mark_all_notifications_as_read(
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """标记所有通知为已读"""
    result = await db.execute(
        select(Notification).where(
            Notification.user_id == username,
            Notification.is_read == 0
        )
    )
    notifications = result.scalars().all()
    
    for notification in notifications:
        notification.is_read = 1
    
    await db.commit()
    
    return {"message": "所有通知已标记为已读", "count": len(notifications)}

# AI改写API
@app.post("/api/ai/process")
async def process_with_ai(request: AIRequest):
    if not client:
        raise HTTPException(status_code=503, detail="AI服务未配置，请设置OPENAI_API_KEY环境变量")
    
    try:
        if request.action == "rewrite":
            prompt = f"请改写以下文本，保持原意但使表达更清晰、流畅：\n\n{request.selected_text}"
        elif request.action == "continue":
            prompt = f"请续写以下文本，保持风格一致：\n\n{request.selected_text}"
        else:
            raise HTTPException(status_code=400, detail="不支持的操作")
        
        # 兼容旧版 OpenAI API (v0.28)
        response = client.ChatCompletion.create(
            model="gpt-3.5-turbo",
            messages=[
                {"role": "system", "content": "你是一个专业的文本编辑助手。"},
                {"role": "user", "content": prompt}
            ],
            max_tokens=500,
            temperature=0.7
        )
        
        result = response.choices[0].message.content
        
        return {
            "result": result,
            "action": request.action
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI处理失败: {str(e)}")

@app.post("/api/cross_validate")
async def cross_validate_text(
    request: CrossValidateRequest,
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """执行交叉验证（模拟），可选择保存为机器人评论"""
    document_id = request.document_id
    
    if not await check_document_access(db, document_id, username):
        raise HTTPException(status_code=403, detail="无权访问此文档")
    
    # 汇总选择的来源
    sources = []
    if request.enable_external_search:
        scope = request.external_search_scope.strip() if request.external_search_scope else "公开网站"
        sources.append(f"外部搜索（{scope}）")
    if request.enable_data_api:
        api_name = request.data_api_name.strip() if request.data_api_name else "内部数据接口"
        sources.append(f"数据接口（{api_name}）")
    if request.enable_business_system:
        system_name = request.business_system_name.strip() if request.business_system_name else "业务系统"
        sources.append(f"业务系统（{system_name}）")
    if request.enable_knowledge_doc:
        doc_name = request.knowledge_doc_name.strip() if request.knowledge_doc_name else "知识库文档"
        sources.append(f"知识库（{doc_name}）")
    
    if not sources:
        raise HTTPException(status_code=400, detail="请至少选择一个交叉验证来源")
    
    snippet = request.selected_text[:80] + ("..." if len(request.selected_text) > 80 else "")
    sources_text = "、".join(sources)
    
    summary = (
        f"针对选中内容「{snippet}」执行交叉验证，参考了{sources_text}等渠道。"
        " 模拟结果显示信息一致性较高，建议结合原始材料保留关键结论，并持续关注最新数据。"
    )
    
    result = {
        "summary": summary,
        "used_sources": sources,
        "saved_comment_id": None
    }
    
    if request.save_result:
        # 创建机器人评论
        position_str = None
        if request.selection_range:
            try:
                position_str = json.dumps(request.selection_range)
            except Exception:
                position_str = None
        
        result_index = await db.execute(
            select(func.max(Comment.index))
            .where(Comment.document_id == document_id)
            .where(Comment.parent_id.is_(None))
        )
        max_index = result_index.scalar() or 0
        comment_index = max_index + 1
        
        comment = Comment(
            id=str(uuid.uuid4()),
            document_id=document_id,
            parent_id=None,
            index=comment_index,
            selected_text=request.selected_text,
            comment=summary,
            position=position_str,
            username="robot",
            created_at=datetime.utcnow()
        )
        db.add(comment)
        await db.commit()
        await db.refresh(comment)
        result["saved_comment_id"] = comment.id
    
    return result

# WebSocket连接管理
@sio.on('connect')
async def connect(sid, environ):
    print(f"客户端连接: {sid}")

@sio.on('disconnect')
async def disconnect(sid):
    print(f"客户端断开: {sid}")
    # 清理连接
    for doc_id, connections in list(active_connections.items()):
        if sid in connections:
            active_connections[doc_id].remove(sid)
            if not active_connections[doc_id]:
                del active_connections[doc_id]

@sio.on('join_user_room')
async def join_user_room(sid, data):
    """用户加入自己的房间，用于接收通知"""
    username = data.get('username')
    if username:
        room_name = f"user_{username}"
        await sio.enter_room(sid, room_name)
        await sio.emit('user_room_joined', {'username': username}, room=sid)

@sio.on('join_document')
async def join_document(sid, data):
    doc_id = data.get('document_id')
    if doc_id:
        if doc_id not in active_connections:
            active_connections[doc_id] = []
        if sid not in active_connections[doc_id]:
            active_connections[doc_id].append(sid)
        await sio.emit('document_joined', {'document_id': doc_id}, room=sid)

@sio.on('document_change')
async def handle_document_change(sid, data):
    doc_id = data.get('document_id')
    content = data.get('content')
    
    # 使用数据库更新文档
    async with AsyncSessionLocal() as db:
        result = await db.execute(select(Document).where(Document.id == doc_id))
        document = result.scalar_one_or_none()
        
        if document:
            document.content = content
            document.updated_at = datetime.utcnow()
            await db.commit()
            
            # 广播给同一文档的其他用户
            if doc_id in active_connections:
                for connection_sid in active_connections[doc_id]:
                    if connection_sid != sid:
                        await sio.emit('document_updated', {
                            'document_id': doc_id,
                            'content': content
                        }, room=connection_sid)

async def broadcast_comment(doc_id: str, comment: Dict):
    """广播新评论给所有连接的用户"""
    if doc_id in active_connections:
        for sid in active_connections[doc_id]:
            await sio.emit('new_comment', {
                'document_id': doc_id,
                'comment': comment
            }, room=sid)

def extract_text_from_html(html_content: str) -> str:
    """从HTML内容中提取纯文本"""
    import re
    # 移除HTML标签
    text = re.sub(r'<[^>]+>', '', html_content)
    # 解码HTML实体
    text = text.replace('&nbsp;', ' ').replace('&amp;', '&').replace('&lt;', '<').replace('&gt;', '>')
    return text.strip()

def extract_company_info(text: str) -> Dict[str, Optional[str]]:
    """从文本中提取公司信息"""
    info = {}
    
    # 提取行业
    industry_patterns = [
        r'所属行业[：:]\s*([^\n，,。]+)',
        r'行业[：:]\s*([^\n，,。]+)',
        r'([^，,。\n]+)(?:行业|企业)',
    ]
    for pattern in industry_patterns:
        match = re.search(pattern, text)
        if match:
            info['industry'] = match.group(1).strip()
            break
    
    # 提取注册资本
    capital_patterns = [
        r'注册资本[：:]\s*([^\n，,。]+)',
        r'注册资本[为是]\s*([^\n，,。]+)',
    ]
    for pattern in capital_patterns:
        match = re.search(pattern, text)
        if match:
            info['registered_capital'] = match.group(1).strip()
            break
    
    # 提取成立日期
    date_patterns = [
        r'成立于\s*(\d{4})年',
        r'成立日期[：:]\s*(\d{4}[-年]\d{1,2}[-月]\d{1,2}[日]?)',
    ]
    for pattern in date_patterns:
        match = re.search(pattern, text)
        if match:
            info['establishment_date'] = match.group(1).strip()
            break
    
    # 提取法定代表人
    legal_patterns = [
        r'法定代表人[：:]\s*([^\n，,。]+)',
        r'法人[：:]\s*([^\n，,。]+)',
    ]
    for pattern in legal_patterns:
        match = re.search(pattern, text)
        if match:
            info['legal_representative'] = match.group(1).strip()
            break
    
    # 提取员工数量
    employee_patterns = [
        r'员工[总数约]?\s*(\d+)[人万]?',
        r'员工数量[：:]\s*(\d+)[人万]?',
    ]
    for pattern in employee_patterns:
        match = re.search(pattern, text)
        if match:
            info['employee_count'] = match.group(1).strip()
            break
    
    # 提取营业收入
    revenue_patterns = [
        r'营业收入[约]?\s*([^\n，,。]+)',
        r'营收[约]?\s*([^\n，,。]+)',
    ]
    for pattern in revenue_patterns:
        match = re.search(pattern, text)
        if match:
            info['revenue'] = match.group(1).strip()
            break
    
    return info

async def check_information_consistency(
    db: AsyncSession,
    document_id: str,
    company_name: str,
    selected_text: Optional[str] = None
) -> List[Dict]:
    """检查信息一致性并创建robot评论"""
    # 获取文档
    doc_result = await db.execute(select(Document).where(Document.id == document_id))
    document = doc_result.scalar_one_or_none()
    if not document:
        return []
    
    # 获取或创建客户视图
    cv_result = await db.execute(
        select(CustomerView).where(CustomerView.company_name == company_name)
    )
    customer_view = cv_result.scalar_one_or_none()
    
    if not customer_view:
        # 创建新的客户视图，并设置一些模拟数据以便测试不一致情况
        customer_view = CustomerView(
            id=str(uuid.uuid4()),
            company_name=company_name,
            industry="制造业",  # 模拟数据
            registered_capital="5000万元",  # 模拟数据
            establishment_date="2010年",  # 模拟数据
            legal_representative="张三",  # 模拟数据
            employee_count="200",  # 模拟数据
            revenue="1.5亿元",  # 模拟数据
            created_at=datetime.utcnow(),
            updated_at=datetime.utcnow()
        )
        db.add(customer_view)
        await db.commit()
        await db.refresh(customer_view)
    else:
        # 如果客户视图已存在但某些字段为空，也设置一些模拟数据
        if not customer_view.industry:
            customer_view.industry = "制造业"
        if not customer_view.registered_capital:
            customer_view.registered_capital = "5000万元"
        if not customer_view.establishment_date:
            customer_view.establishment_date = "2010年"
        if not customer_view.legal_representative:
            customer_view.legal_representative = "张三"
        if not customer_view.employee_count:
            customer_view.employee_count = "200"
        if not customer_view.revenue:
            customer_view.revenue = "1.5亿元"
        await db.commit()
        await db.refresh(customer_view)
    
    # 提取文档中的信息
    text_to_check = selected_text if selected_text else document.content
    text_content = extract_text_from_html(text_to_check)
    doc_info = extract_company_info(text_content)
    
    # 对比并创建robot评论
    inconsistencies = []
    field_mapping = {
        'industry': '所属行业',
        'registered_capital': '注册资本',
        'establishment_date': '成立日期',
        'legal_representative': '法定代表人',
        'employee_count': '员工数量',
        'revenue': '营业收入',
    }
    
    # 获取该文档已存在的robot评论（按字段分组）
    existing_robot_comments_result = await db.execute(
        select(Comment)
        .where(Comment.document_id == document_id)
        .where(Comment.is_robot == 1)
        .where(Comment.parent_id.is_(None))
        .where(Comment.robot_status != 'hidden')
    )
    existing_robot_comments = existing_robot_comments_result.scalars().all()
    
    # 按字段建立索引，方便查找
    existing_comments_by_field: Dict[str, Comment] = {}
    for comment in existing_robot_comments:
        robot_field = getattr(comment, 'robot_field', None)
        if robot_field:
            existing_comments_by_field[robot_field] = comment
    
    # 计算主评论索引
    result = await db.execute(
        select(func.max(Comment.index))
        .where(Comment.document_id == document_id)
        .where(Comment.parent_id.is_(None))
    )
    max_index = result.scalar() or 0
    
    for field, field_name in field_mapping.items():
        doc_value = doc_info.get(field)
        cv_value = getattr(customer_view, field, None)
        
        # 为了测试，如果文档中没有提取到值，但客户视图中有模拟数据，也创建一个测试提醒
        # 这样即使文档内容提取失败，也能看到robot评论的效果
        if not doc_value and cv_value:
            # 文档中没有提取到值，但客户视图中有值，创建一个测试提醒
            doc_value = f"[文档中未找到{field_name}]"  # 使用占位符表示文档中未找到
        
        # 只有当文档中有值（或占位符）且与客户视图不一致时才创建提醒
        if doc_value and cv_value and doc_value != cv_value:
            # 检查是否已存在相同字段的robot评论
            existing_comment = existing_comments_by_field.get(field)
            
            if existing_comment:
                # 已存在相同字段的评论，检查值是否相同
                existing_old_value = getattr(existing_comment, 'robot_old_value', None)
                existing_new_value = getattr(existing_comment, 'robot_new_value', None)
                existing_status = getattr(existing_comment, 'robot_status', 'pending')
                
                # 如果值相同且状态为pending，不重复创建
                if (existing_old_value == cv_value and 
                    existing_new_value == doc_value and 
                    existing_status == 'pending'):
                    # 值相同，不重复创建，但记录到不一致列表中
                    inconsistencies.append({
                        "field": field,
                        "field_name": field_name,
                        "old_value": cv_value,
                        "new_value": doc_value,
                        "existing": True
                    })
                    continue
                # 如果值不同，更新现有评论
                elif existing_status == 'pending':
                    # 更新现有评论的值和内容
                    existing_comment.robot_old_value = cv_value
                    existing_comment.robot_new_value = doc_value
                    existing_comment.comment = f"信息不一致提醒：{field_name}在文档中为「{doc_value}」，但在客户视图中为「{cv_value}」。"
                    # 不创建新评论，只更新现有评论
                    inconsistencies.append({
                        "field": field,
                        "field_name": field_name,
                        "old_value": cv_value,
                        "new_value": doc_value,
                        "updated": True
                    })
                    continue
            
            # 不存在或需要创建新评论
            # 计算新评论的索引（只统计新创建的，不包括已存在或更新的）
            new_comments_count = len([c for c in inconsistencies if not c.get('existing') and not c.get('updated')])
            comment_index = max_index + new_comments_count + 1
            comment_id = str(uuid.uuid4())
            
            comment_text = f"信息不一致提醒：{field_name}在文档中为「{doc_value}」，但在客户视图中为「{cv_value}」。"
            
            new_comment = Comment(
                id=comment_id,
                document_id=document_id,
                parent_id=None,
                index=comment_index,
                selected_text=None,
                comment=comment_text,
                position=None,
                username="robot",
                is_robot=1,
                robot_action="update",
                robot_field=field,
                robot_old_value=cv_value,
                robot_new_value=doc_value,
                robot_status="pending",
                created_at=datetime.utcnow()
            )
            db.add(new_comment)
            inconsistencies.append({
                "field": field,
                "field_name": field_name,
                "old_value": cv_value,
                "new_value": doc_value
            })
    
    if inconsistencies:
        await db.commit()
        # 广播新创建或更新的评论（不包括已存在的）
        for inconsistency in inconsistencies:
            # 跳过已存在的评论（不需要广播）
            if inconsistency.get('existing'):
                continue
            
            try:
                comment_result = await db.execute(
                    select(Comment)
                    .where(Comment.document_id == document_id)
                    .where(Comment.robot_field == inconsistency['field'])
                    .where(Comment.is_robot == 1)
                    .order_by(Comment.created_at.desc())
                )
                comment = comment_result.scalar_one_or_none()
                if comment:
                    comment_data = comment_to_dict(comment)
                    comment_data["replies"] = []
                    await broadcast_comment(document_id, comment_data)
            except Exception as e:
                print(f"广播评论失败: {e}")
                # 继续处理其他评论，不中断流程
    
    return inconsistencies

# 信息检核API
@app.post("/api/information-check")
async def information_check(
    request: InformationCheckRequest,
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """信息检核：对比文档内容与客户视图的一致性"""
    try:
        # 检查文档是否存在
        doc_result = await db.execute(select(Document).where(Document.id == request.document_id))
        document = doc_result.scalar_one_or_none()
        if not document:
            raise HTTPException(status_code=404, detail="文档不存在")
        
        # 检查权限
        if not await check_document_access(db, request.document_id, username):
            raise HTTPException(status_code=403, detail="无权访问此文档")
        
        if not document.company_name:
            raise HTTPException(status_code=400, detail="文档未关联公司名称，无法进行信息检核")
        
        inconsistencies = await check_information_consistency(
            db,
            request.document_id,
            document.company_name,
            request.selected_text
        )
        
        # 统计新创建或更新的不一致数量（不包括已存在的）
        new_or_updated_count = len([inc for inc in inconsistencies if not inc.get('existing')])
        
        return {
            "inconsistencies": inconsistencies,
            "count": len(inconsistencies),
            "new_or_updated_count": new_or_updated_count
        }
    except HTTPException:
        # 重新抛出 HTTP 异常
        raise
    except Exception as e:
        # 捕获其他异常并返回友好的错误信息
        print(f"信息检核失败: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"信息检核失败: {str(e)}")

# Robot评论操作API
@app.post("/api/robot-comment-action")
async def robot_comment_action(
    request: RobotCommentActionRequest,
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """处理robot评论的操作（更新/撤销/不显示）"""
    # 获取评论
    comment_result = await db.execute(select(Comment).where(Comment.id == request.comment_id))
    comment = comment_result.scalar_one_or_none()
    if not comment:
        raise HTTPException(status_code=404, detail="评论不存在")
    
    # 检查是否是robot评论（兼容旧数据）
    is_robot = getattr(comment, 'is_robot', 0)
    if is_robot != 1:
        raise HTTPException(status_code=400, detail="该评论不是robot评论")
    
    # 检查权限
    if not await check_document_access(db, comment.document_id, username):
        raise HTTPException(status_code=403, detail="无权操作此评论")
    
    # 获取文档和客户视图
    doc_result = await db.execute(select(Document).where(Document.id == comment.document_id))
    document = doc_result.scalar_one_or_none()
    if not document or not document.company_name:
        raise HTTPException(status_code=400, detail="文档未关联公司名称")
    
    cv_result = await db.execute(
        select(CustomerView).where(CustomerView.company_name == document.company_name)
    )
    customer_view = cv_result.scalar_one_or_none()
    if not customer_view:
        raise HTTPException(status_code=404, detail="客户视图不存在")
    
    # 安全获取robot相关字段
    robot_field = getattr(comment, 'robot_field', None)
    robot_old_value = getattr(comment, 'robot_old_value', None)
    robot_new_value = getattr(comment, 'robot_new_value', None)
    robot_status = getattr(comment, 'robot_status', 'pending')
    
    if request.action == "update":
        # 更新客户视图字段
        if robot_status == "updated":
            raise HTTPException(status_code=400, detail="该字段已更新，无需重复更新")
        
        if not robot_field or not robot_new_value:
            raise HTTPException(status_code=400, detail="缺少必要的字段信息")
        
        setattr(customer_view, robot_field, robot_new_value)
        customer_view.updated_at = datetime.utcnow()
        comment.robot_status = "updated"
        await db.commit()
        
        return {"message": "客户视图字段已更新", "status": "updated"}
    
    elif request.action == "revoke":
        # 撤销更新
        if robot_status == "updated":
            # 回滚到旧值
            if robot_field and robot_old_value is not None:
                setattr(customer_view, robot_field, robot_old_value)
                customer_view.updated_at = datetime.utcnow()
        comment.robot_status = "revoked"
        await db.commit()
        
        return {"message": "更新已撤销", "status": "revoked"}
    
    elif request.action == "hide":
        # 不显示 => 直接删除评论
        await db.delete(comment)
        await db.commit()
        
        return {"message": "评论已删除", "status": "deleted"}
    
    else:
        raise HTTPException(status_code=400, detail="无效的操作类型")

# 获取客户视图API
@app.get("/api/customer-view/{company_name}")
async def get_customer_view(
    company_name: str,
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """获取客户视图信息"""
    cv_result = await db.execute(
        select(CustomerView).where(CustomerView.company_name == company_name)
    )
    customer_view = cv_result.scalar_one_or_none()
    
    if not customer_view:
        return {
            "company_name": company_name,
            "exists": False
        }
    
    return {
        "id": customer_view.id,
        "company_name": customer_view.company_name,
        "industry": customer_view.industry,
        "registered_capital": customer_view.registered_capital,
        "establishment_date": customer_view.establishment_date,
        "legal_representative": customer_view.legal_representative,
        "registered_address": customer_view.registered_address,
        "business_scope": customer_view.business_scope,
        "employee_count": customer_view.employee_count,
        "revenue": customer_view.revenue,
        "profit": customer_view.profit,
        "total_assets": customer_view.total_assets,
        "total_liabilities": customer_view.total_liabilities,
        "created_at": customer_view.created_at.isoformat(),
        "updated_at": customer_view.updated_at.isoformat(),
        "exists": True
    }

# 文件上传目录
UPLOAD_DIR = os.path.join(os.path.dirname(__file__), "uploads", "diligence_files")
os.makedirs(UPLOAD_DIR, exist_ok=True)

# 文件类别映射
FILE_CATEGORY_LABELS = {
    'applicant_registration': '申请人注册登记证书',
    'applicant_annual_return': '申请人周年申报表',
    'applicant_financial_single': '近3年及即期申请人单体财务报表',
    'applicant_financial_consolidated': '近3年及即期申请人合并财务报表',
    'applicant_articles': '申请人企业章程',
    'applicant_bank_statement': '近3个月申请人主要结算行对账单',
    'applicant_shareholder_odi': '申请人股东名册与ODI证书',
    'applicant_credit_authorization': '申请人企业信用综合查询授权书',
    'applicant_financing_detail': '申请人融资明细表',
    'applicant_related_companies': '申请人关联企业表',
    'applicant_customer_supplier': '申请人主要上下游客户清单',
    'applicant_supply_contract': '申请人主要供销合同',
    'applicant_credit_application': '申请人授信申请书',
    'guarantor_business_license': '担保人营业执照',
    'guarantor_legal_id': '担保人法人身份证复印件',
    'guarantor_articles': '担保人工商调档版章程',
    'guarantor_customer_supplier': '担保人主要上下游客户清单',
    'guarantor_supply_contract': '担保人主要供销客户的购销合同',
    'guarantor_financial_consolidated': '近3年及即期担保人合并报表',
    'guarantor_bank_statement': '近3个月担保人企业主要结算银行对账单',
    'guarantor_tax_certificate': '担保人近1年及即期主要税种完税纳税凭证及增值税纳税申报表',
    'guarantor_financing_related': '担保人融资明细表和关联企业表',
    'guarantor_credit_authorization': '担保人企业信用综合查询授权书',
}

class DiligenceFileUploadRequest(BaseModel):
    category_id: str

class DiligenceReportSaveRequest(BaseModel):
    customerInfo: Dict
    fileUploads: List[Dict[str, str]]  # [{categoryId: str, fileId: str}]

class DiligenceAutoReviewRequest(BaseModel):
    """尽调报告机器初审请求"""
    requirements: Optional[str] = None  # 可选补充需求/关注点

@app.post("/api/diligence-report/upload")
async def upload_diligence_file(
    file: UploadFile = File(...),
    category_id: str = Form(...),
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """上传尽调文件"""
    if not category_id:
        raise HTTPException(status_code=400, detail="缺少文件类别ID")
    
    if category_id not in FILE_CATEGORY_LABELS:
        raise HTTPException(status_code=400, detail="无效的文件类别ID")
    
    # 生成唯一文件名
    file_id = str(uuid.uuid4())
    file_ext = os.path.splitext(file.filename)[1] or ''
    safe_filename = f"{file_id}{file_ext}"
    file_path = os.path.join(UPLOAD_DIR, safe_filename)
    
    # 保存文件
    try:
        with open(file_path, "wb") as f:
            content = await file.read()
            f.write(content)
            file_size = len(content)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"文件保存失败: {str(e)}")
    
    # 保存文件记录到数据库
    new_file = DiligenceFile(
        id=file_id,
        file_name=file.filename,
        file_path=file_path,
        file_size=file_size,
        category_id=category_id,
        category_label=FILE_CATEGORY_LABELS[category_id],
        uploader=username,
        created_at=datetime.utcnow()
    )
    db.add(new_file)
    await db.commit()
    await db.refresh(new_file)
    
    return {
        "file_id": file_id,
        "file_name": file.filename,
        "category_id": category_id,
        "category_label": FILE_CATEGORY_LABELS[category_id],
        "file_size": file_size,
    }

@app.post("/api/diligence-report/upload-package")
async def upload_diligence_package(
    file: UploadFile = File(...),
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """上传尽调材料压缩包（仅保存原文件）"""
    if not file.filename.lower().endswith(".zip"):
        raise HTTPException(status_code=400, detail="仅支持上传 .zip 压缩包")
    
    file_id = str(uuid.uuid4())
    safe_filename = f"{file_id}.zip"
    file_path = os.path.join(UPLOAD_DIR, safe_filename)
    
    try:
        with open(file_path, "wb") as f:
            content = await file.read()
            f.write(content)
            file_size = len(content)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"压缩包保存失败: {str(e)}")
    
    # 使用特殊类别标记
    new_file = DiligenceFile(
        id=file_id,
        file_name=file.filename,
        file_path=file_path,
        file_size=file_size,
        category_id="zip_package",
        category_label="尽调材料压缩包",
        uploader=username,
        created_at=datetime.utcnow()
    )
    db.add(new_file)
    await db.commit()
    await db.refresh(new_file)
    
    return {
        "file_id": file_id,
        "file_name": file.filename,
        "category_id": "zip_package",
        "category_label": "尽调材料压缩包",
        "file_size": file_size,
        "message": "压缩包上传成功",
    }

@app.post("/api/diligence-report/save")
async def save_diligence_report(
    request: DiligenceReportSaveRequest,
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """保存尽调报告信息"""
    customer_info = request.customerInfo
    
    if not customer_info.get('companyName'):
        raise HTTPException(status_code=400, detail="申请人公司名称不能为空")
    
    # 创建尽调报告记录
    report_id = str(uuid.uuid4())
    now = datetime.utcnow()
    
    new_report = DiligenceReport(
        id=report_id,
        company_name=customer_info.get('companyName', ''),
        unified_social_credit_code=customer_info.get('unifiedSocialCreditCode'),
        legal_representative=customer_info.get('legalRepresentative'),
        registered_address=customer_info.get('registeredAddress'),
        registered_capital=customer_info.get('registeredCapital'),
        establishment_date=customer_info.get('establishmentDate'),
        business_scope=customer_info.get('businessScope'),
        industry=customer_info.get('industry'),
        contact_person=customer_info.get('contactPerson'),
        contact_phone=customer_info.get('contactPhone'),
        contact_email=customer_info.get('contactEmail'),
        guarantor_company_name=customer_info.get('guarantorCompanyName'),
        guarantor_unified_social_credit_code=customer_info.get('guarantorUnifiedSocialCreditCode'),
        guarantor_legal_representative=customer_info.get('guarantorLegalRepresentative'),
        guarantor_registered_address=customer_info.get('guarantorRegisteredAddress'),
        guarantor_contact_person=customer_info.get('guarantorContactPerson'),
        guarantor_contact_phone=customer_info.get('guarantorContactPhone'),
        guarantor_contact_email=customer_info.get('guarantorContactEmail'),
        creator=username,
        created_at=now,
        updated_at=now
    )
    db.add(new_report)
    
    # 关联文件
    for file_upload in request.fileUploads:
        category_id = file_upload.get('categoryId')
        file_id = file_upload.get('fileId')
        
        if not category_id or not file_id:
            continue
        
        # 验证文件是否存在
        file_result = await db.execute(select(DiligenceFile).where(DiligenceFile.id == file_id))
        file_record = file_result.scalar_one_or_none()
        if not file_record:
            continue
        
        # 创建关联记录
        report_file = DiligenceReportFile(
            id=str(uuid.uuid4()),
            report_id=report_id,
            file_id=file_id,
            category_id=category_id
        )
        db.add(report_file)
    
    await db.commit()
    await db.refresh(new_report)
    
    return {
        "report_id": report_id,
        "message": "尽调报告保存成功"
    }

@app.post("/api/diligence-report/generate")
async def generate_diligence_report(
    request: DiligenceReportSaveRequest,
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """生成尽调报告并创建文档"""
    customer_info = request.customerInfo
    
    if not customer_info.get('companyName'):
        raise HTTPException(status_code=400, detail="申请人公司名称不能为空")
    
    now = datetime.utcnow()
    
    # 获取授信产品名称
    loan_product_map = {
        'fixed_asset': '固定资产贷款',
        'working_capital': '流动资金贷款',
        'supply_chain': '供应链贷款',
        'trade_finance': '贸易融资',
        'bill_pool': '票据池',
        'guarantee': '保函',
        'tech_incubation': '科创孵化贷',
    }
    loan_product = customer_info.get('loanProduct', '')
    loan_product_name = loan_product_map.get(loan_product, loan_product or '未指定产品')
    
    # 获取额度
    application_amount = customer_info.get('applicationAmount', '')
    amount_text = f"{application_amount}万元" if application_amount else "未指定额度"
    
    # 生成文档标题：尽调报告-申请人公司名-授信产品名-额度-时间（包含"尽调报告"以便在列表中显示）
    company_name = customer_info.get('companyName', '')
    time_str = now.strftime('%Y%m%d')
    doc_title = f"尽调报告-{company_name}-{loan_product_name}-{amount_text}-{time_str}"
    
    # 生成详细的尽调报告内容
    content = _generate_diligence_report_template(
        customer_info=customer_info,
        loan_product_name=loan_product_name,
        amount_text=amount_text,
        now=now
    )
    
    # 创建文档
    doc_id = str(uuid.uuid4())
    new_doc = Document(
        id=doc_id,
        title=doc_title,
        content=content,
        company_name=company_name,
        creator=username,
        created_at=now,
        updated_at=now,
    )
    db.add(new_doc)
    
    # 创建尽调报告记录
    report_id = str(uuid.uuid4())
    new_report = DiligenceReport(
        id=report_id,
        company_name=company_name,
        unified_social_credit_code=customer_info.get('unifiedSocialCreditCode'),
        legal_representative=customer_info.get('legalRepresentative'),
        registered_address=customer_info.get('registeredAddress'),
        registered_capital=customer_info.get('registeredCapital'),
        establishment_date=customer_info.get('establishmentDate'),
        business_scope=customer_info.get('businessScope'),
        industry=customer_info.get('industry'),
        contact_person=customer_info.get('contactPerson'),
        contact_phone=customer_info.get('contactPhone'),
        contact_email=customer_info.get('contactEmail'),
        guarantor_company_name=customer_info.get('guarantorCompanyName'),
        guarantor_unified_social_credit_code=customer_info.get('guarantorUnifiedSocialCreditCode'),
        guarantor_legal_representative=customer_info.get('guarantorLegalRepresentative'),
        guarantor_registered_address=customer_info.get('guarantorRegisteredAddress'),
        guarantor_contact_person=customer_info.get('guarantorContactPerson'),
        guarantor_contact_phone=customer_info.get('guarantorContactPhone'),
        guarantor_contact_email=customer_info.get('guarantorContactEmail'),
        creator=username,
        created_at=now,
        updated_at=now
    )
    db.add(new_report)
    
    # 关联文件
    for file_upload in request.fileUploads:
        category_id = file_upload.get('categoryId')
        file_id = file_upload.get('fileId')
        
        if not category_id or not file_id:
            continue
        
        # 验证文件是否存在
        file_result = await db.execute(select(DiligenceFile).where(DiligenceFile.id == file_id))
        file_record = file_result.scalar_one_or_none()
        if not file_record:
            continue
        
        # 创建关联记录
        report_file = DiligenceReportFile(
            id=str(uuid.uuid4()),
            report_id=report_id,
            file_id=file_id,
            category_id=category_id
        )
        db.add(report_file)
    
    await db.commit()
    await db.refresh(new_doc)
    await db.refresh(new_report)
    
    return {
        "id": doc_id,
        "title": doc_title,
        "report_id": report_id,
        "message": "尽调报告生成成功"
    }


@app.post("/api/diligence-report/{doc_id}/auto-review")
async def auto_review_diligence_report(
    doc_id: str,
    request: DiligenceAutoReviewRequest,
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """
    对尽调报告进行机器初审，生成专业评审意见并写入评论区
    """
    # 权限校验
    if not await check_document_access(db, doc_id, username):
        raise HTTPException(status_code=403, detail="无权查看或审查此报告")
    
    # 获取文档
    doc_result = await db.execute(select(Document).where(Document.id == doc_id))
    document = doc_result.scalar_one_or_none()
    if not document:
        raise HTTPException(status_code=404, detail="文档不存在")
    
    content = document.content or ""
    title = document.title or "尽调报告"
    company = document.company_name or "未命名企业"
    extra_req = request.requirements or "请从专业授信评审角度给出重点关注点、风险提示、需补充资料与授信建议，输出条目化的意见。"
    
    # 调用大模型生成评审意见
    review_text: str
    if client:
        try:
            prompt = (
                "你是一名商业银行公司金融授信评审专家，现在需要对一份尽调报告做机器初审。\n"
                "请阅读以下报告内容，输出精炼的评审意见，要求：\n"
                "1) 以项目符号列出3-6条专业意见，覆盖关键风险、关注点、需补充资料、授信/担保建议。\n"
                "2) 用简洁中文表达，避免客套语和重复描述；无需HTML表格，使用纯文本/列表。\n"
                "3) 如信息不足，给出可执行的补充说明。\n"
                f"附加要求：{extra_req}\n\n"
                f"报告标题：{title}\n"
                f"企业名称：{company}\n"
                "报告全文如下：\n"
                f"{content[:8000]}"  # 截断，避免超长
            )
            response = client.ChatCompletion.create(
                model="gpt-3.5-turbo",
                messages=[
                    {"role": "system", "content": "你是一名严谨的商业银行授信评审专家。"},
                    {"role": "user", "content": prompt},
                ],
                max_tokens=600,
                temperature=0.4,
            )
            review_text = response.choices[0].message.content.strip()
        except Exception as e:
            print(f"调用 OpenAI 生成尽调报告初审意见失败，使用默认模板：{e}")
            review_text = ""
    else:
        review_text = ""
    
    # 模板兜底
    if not review_text:
        review_text = (
            f"机器初审意见（基于报告《{title}》）：\n"
            "- 报告完整性：请核对财务数据来源及更新时点，补充近期审计报表/银行流水。\n"
            "- 经营与现金流：关注核心客户回款节奏、应收账款占比与坏账计提；提供近12个月现金流明细。\n"
            "- 担保与增信：如有担保人，请补充资质与覆盖率；如无，请评估抵质押物或增信措施。\n"
            "- 行业与合规：结合行业景气和政策变动评估订单稳定性，关注潜在合规/舆情风险。\n"
            "- 授信建议：在补齐资料并验证现金流与担保安排后，可结合风险偏好确定额度与期限。"
        )
    
    # 写入评论（robot）
    result_index = await db.execute(
        select(func.max(Comment.index))
        .where(Comment.document_id == doc_id)
        .where(Comment.parent_id.is_(None))
    )
    max_index = result_index.scalar() or 0
    comment_index = max_index + 1
    
    robot_comment = Comment(
        id=str(uuid.uuid4()),
        document_id=doc_id,
        parent_id=None,
        index=comment_index,
        selected_text=None,
        comment=review_text,
        position=None,
        username="初审助手",
        is_robot=1,
        robot_action="review",
        robot_status="pending",
        created_at=datetime.utcnow()
    )
    db.add(robot_comment)
    await db.commit()
    await db.refresh(robot_comment)
    
    return {
        "comment_id": robot_comment.id,
        "comment": review_text,
        "created_at": robot_comment.created_at.isoformat(),
        "message": "机器初审意见已生成并添加到评论区"
    }

@app.get("/api/diligence-reports")
async def get_diligence_reports(
    group_by: Optional[str] = None,  # "company" 或 "creator"
    username: str = Depends(get_username_from_token),
    db: AsyncSession = Depends(get_db)
):
    """获取尽调报告文档列表（仅返回标题包含"尽调报告"的文档）"""
    # 获取用户创建的文档或分享给用户的文档
    user_docs_query = select(Document).where(Document.creator == username)
    
    shared_docs_query = (
        select(Document)
        .join(DocumentShare, Document.id == DocumentShare.document_id)
        .where(DocumentShare.shared_with == username)
    )
    
    # 合并查询结果
    user_result = await db.execute(user_docs_query)
    user_docs = user_result.scalars().all()
    
    shared_result = await db.execute(shared_docs_query)
    shared_docs = shared_result.scalars().all()
    
    # 合并并去重，只保留标题包含"尽调报告"的文档
    all_docs = []
    seen_ids = set()
    for doc in list(user_docs) + list(shared_docs):
        if doc.id not in seen_ids and "尽调报告" in doc.title:
            all_docs.append(doc)
            seen_ids.add(doc.id)
    
    if group_by == "company":
        grouped = {}
        for doc in all_docs:
            company = doc.company_name or "未分类"
            if company not in grouped:
                grouped[company] = []
            grouped[company].append({
                "id": doc.id,
                "title": doc.title,
                "company_name": doc.company_name,
                "creator": doc.creator,
                "updated_at": doc.updated_at.isoformat(),
            })
        return {"grouped": grouped}
    elif group_by == "creator":
        grouped = {}
        for doc in all_docs:
            creator = doc.creator or "未分类"
            if creator not in grouped:
                grouped[creator] = []
            grouped[creator].append({
                "id": doc.id,
                "title": doc.title,
                "company_name": doc.company_name,
                "creator": doc.creator,
                "updated_at": doc.updated_at.isoformat(),
            })
        return {"grouped": grouped}
    else:
        documents = [
            {
                "id": doc.id,
                "title": doc.title,
                "company_name": doc.company_name,
                "creator": doc.creator,
                "updated_at": doc.updated_at.isoformat(),
            }
            for doc in all_docs
        ]
        return {"documents": documents}

@app.get("/api/diligence-report/template")
async def download_diligence_template():
    """下载尽调材料模板（空白文件夹结构）"""
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as zipf:
        zipf.writestr("README.txt", "请按对应文件夹放置材料后打包上传（保持名称不变）。\n")
        for category_id, label in FILE_CATEGORY_LABELS.items():
            folder = f"{label}/"
            zipf.writestr(folder, "")
    buffer.seek(0)
    return StreamingResponse(
        buffer,
        media_type="application/zip",
        headers={"Content-Disposition": "attachment; filename=尽调材料模板.zip"}
    )

@app.on_event("startup")
async def startup_event():
    """应用启动时初始化数据库"""
    # 先运行迁移（如果需要）
    await migrate_database_if_needed()
    # 然后初始化数据库（创建新表）
    await init_db()
    print("数据库初始化完成")

async def migrate_database_if_needed():
    """检查并迁移数据库，添加缺失的列"""
    import sqlite3
    from pathlib import Path
    from database import DB_PATH
    
    if not Path(DB_PATH).exists():
        return  # 数据库不存在，将在init_db中创建
    
    try:
        conn = sqlite3.connect(DB_PATH)
        cursor = conn.cursor()
        
        # 检查 documents 表的列
        cursor.execute("PRAGMA table_info(documents)")
        columns = [row[1] for row in cursor.fetchall()]
        
        # 检查并添加 company_name 列
        if 'company_name' not in columns:
            print("迁移数据库: 添加 company_name 列...")
            cursor.execute("ALTER TABLE documents ADD COLUMN company_name VARCHAR(255)")
            conn.commit()
        
        # 检查并添加 creator 列
        if 'creator' not in columns:
            print("迁移数据库: 添加 creator 列...")
            cursor.execute("ALTER TABLE documents ADD COLUMN creator VARCHAR(50)")
            conn.commit()
        
        # 检查 comments 表的列
        cursor.execute("PRAGMA table_info(comments)")
        comment_columns = [row[1] for row in cursor.fetchall()]
        
        # 检查并添加 robot 相关列
        if 'is_robot' not in comment_columns:
            print("迁移数据库: 添加 comments.is_robot 列...")
            cursor.execute("ALTER TABLE comments ADD COLUMN is_robot INTEGER DEFAULT 0")
            conn.commit()
        
        if 'robot_action' not in comment_columns:
            print("迁移数据库: 添加 comments.robot_action 列...")
            cursor.execute("ALTER TABLE comments ADD COLUMN robot_action VARCHAR(50)")
            conn.commit()
        
        if 'robot_field' not in comment_columns:
            print("迁移数据库: 添加 comments.robot_field 列...")
            cursor.execute("ALTER TABLE comments ADD COLUMN robot_field VARCHAR(100)")
            conn.commit()
        
        if 'robot_old_value' not in comment_columns:
            print("迁移数据库: 添加 comments.robot_old_value 列...")
            cursor.execute("ALTER TABLE comments ADD COLUMN robot_old_value TEXT")
            conn.commit()
        
        if 'robot_new_value' not in comment_columns:
            print("迁移数据库: 添加 comments.robot_new_value 列...")
            cursor.execute("ALTER TABLE comments ADD COLUMN robot_new_value TEXT")
            conn.commit()
        
        if 'robot_status' not in comment_columns:
            print("迁移数据库: 添加 comments.robot_status 列...")
            cursor.execute("ALTER TABLE comments ADD COLUMN robot_status VARCHAR(50) DEFAULT 'pending'")
            conn.commit()
        
        # 检查 customer_views 表是否存在
        cursor.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='customer_views'")
        if not cursor.fetchone():
            print("迁移数据库: customer_views 表不存在，将在init_db中创建")
        
        # 创建索引（如果不存在）
        try:
            cursor.execute("CREATE INDEX IF NOT EXISTS ix_documents_company_name ON documents(company_name)")
            cursor.execute("CREATE INDEX IF NOT EXISTS ix_documents_creator ON documents(creator)")
            conn.commit()
        except:
            pass  # 索引可能已存在
        
        conn.close()
        print("数据库迁移完成")
    except Exception as e:
        print(f"数据库迁移时出错: {e}")
        # 不阻止启动，让init_db处理

@app.on_event("shutdown")
async def shutdown_event():
    """应用关闭时清理资源"""
    pass

async def root():
    return {"message": "协作文档编辑器API"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(socket_app, host="0.0.0.0", port=8080)

