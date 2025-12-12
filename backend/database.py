"""
数据库配置和模型
"""
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy.orm import declarative_base, relationship
from sqlalchemy import Column, String, DateTime, Integer, Text, ForeignKey, UniqueConstraint
from datetime import datetime
import os
import json

# 数据库文件路径
DB_PATH = os.path.join(os.path.dirname(__file__), "app.db")
DATABASE_URL = f"sqlite+aiosqlite:///{DB_PATH}"

# 创建异步引擎
engine = create_async_engine(
    DATABASE_URL,
    echo=False,
    future=True
)

# 创建异步会话工厂
AsyncSessionLocal = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False
)

# 声明基类
Base = declarative_base()


class User(Base):
    """用户表"""
    __tablename__ = "users"
    
    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(50), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)


class Session(Base):
    """会话表"""
    __tablename__ = "sessions"
    
    id = Column(Integer, primary_key=True, index=True)
    token = Column(String(255), unique=True, index=True, nullable=False)
    username = Column(String(50), nullable=False, index=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    expires_at = Column(DateTime, nullable=True)


class Document(Base):
    """文档表"""
    __tablename__ = "documents"
    
    id = Column(String(36), primary_key=True, index=True)  # UUID 字符串
    title = Column(String(255), nullable=False)
    content = Column(Text, default="", nullable=False)
    company_name = Column(String(255), nullable=True, index=True)  # 公司名
    creator = Column(String(50), nullable=True, index=True)  # 创建者
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)
    
    # 关联评论
    comments = relationship("Comment", back_populates="document", cascade="all, delete-orphan", order_by="Comment.index")
    # 关联分享
    shares = relationship("DocumentShare", back_populates="document", cascade="all, delete-orphan")


class Comment(Base):
    """评论表"""
    __tablename__ = "comments"
    
    id = Column(String(36), primary_key=True, index=True)  # UUID 字符串
    document_id = Column(String(36), ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True)
    parent_id = Column(String(36), ForeignKey("comments.id", ondelete="CASCADE"), nullable=True, index=True)
    index = Column(Integer, nullable=True)  # 主评论的索引，回复为 None
    selected_text = Column(Text, nullable=True)  # 选中的文本
    comment = Column(Text, nullable=False)  # 评论内容
    position = Column(Text, nullable=True)  # JSON 格式的位置信息
    username = Column(String(50), nullable=False)  # 评论者用户名，robot评论为"robot"
    is_robot = Column(Integer, default=0, nullable=False)  # 是否为robot评论：0-否，1-是
    robot_action = Column(String(50), nullable=True)  # robot评论的操作类型：update/revoke/hide
    robot_field = Column(String(100), nullable=True)  # robot评论对应的客户视图字段名
    robot_old_value = Column(Text, nullable=True)  # robot评论对应的旧值
    robot_new_value = Column(Text, nullable=True)  # robot评论对应的新值
    robot_status = Column(String(50), default="pending", nullable=False)  # robot评论状态：pending/updated/revoked/hidden
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    
    # 关联关系
    document = relationship("Document", back_populates="comments")
    parent = relationship("Comment", remote_side=[id], backref="replies")


class DocumentShare(Base):
    """文档分享表"""
    __tablename__ = "document_shares"
    
    id = Column(String(36), primary_key=True, index=True)  # UUID 字符串
    document_id = Column(String(36), ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True)
    shared_with = Column(String(50), nullable=False, index=True)  # 被分享的用户名
    shared_by = Column(String(50), nullable=False)  # 分享者用户名
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    
    # 关联关系
    document = relationship("Document", back_populates="shares")
    
    # 唯一约束：同一文档不能重复分享给同一用户
    __table_args__ = (
        UniqueConstraint('document_id', 'shared_with', name='uq_document_share'),
    )


class Notification(Base):
    """消息通知表"""
    __tablename__ = "notifications"
    
    id = Column(String(36), primary_key=True, index=True)  # UUID 字符串
    user_id = Column(String(50), nullable=False, index=True)  # 接收通知的用户名
    document_id = Column(String(36), ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True)
    notification_type = Column(String(50), nullable=False, default="document_shared")  # 通知类型
    message = Column(Text, nullable=False)  # 通知消息内容
    is_read = Column(Integer, default=0, nullable=False)  # 是否已读：0-未读，1-已读
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    
    # 关联关系
    document = relationship("Document")


class CustomerView(Base):
    """客户视图表"""
    __tablename__ = "customer_views"
    
    id = Column(String(36), primary_key=True, index=True)  # UUID 字符串
    company_name = Column(String(255), nullable=False, index=True, unique=True)  # 公司名称（唯一）
    industry = Column(String(255), nullable=True)  # 所属行业
    registered_capital = Column(String(100), nullable=True)  # 注册资本
    establishment_date = Column(String(50), nullable=True)  # 成立日期
    legal_representative = Column(String(100), nullable=True)  # 法定代表人
    registered_address = Column(Text, nullable=True)  # 注册地址
    business_scope = Column(Text, nullable=True)  # 经营范围
    employee_count = Column(String(50), nullable=True)  # 员工数量
    revenue = Column(String(100), nullable=True)  # 营业收入
    profit = Column(String(100), nullable=True)  # 净利润
    total_assets = Column(String(100), nullable=True)  # 总资产
    total_liabilities = Column(String(100), nullable=True)  # 总负债
    # 可以继续添加其他字段
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)


class DiligenceFile(Base):
    """尽调文件表"""
    __tablename__ = "diligence_files"
    
    id = Column(String(36), primary_key=True, index=True)  # UUID 字符串
    file_name = Column(String(255), nullable=False)  # 原始文件名
    file_path = Column(String(500), nullable=False)  # 文件存储路径
    file_size = Column(Integer, nullable=False)  # 文件大小（字节）
    category_id = Column(String(100), nullable=False, index=True)  # 文件类别ID
    category_label = Column(String(255), nullable=False)  # 文件类别标签
    uploader = Column(String(50), nullable=False, index=True)  # 上传者用户名
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    
    # 关联关系
    reports = relationship("DiligenceReportFile", back_populates="file", cascade="all, delete-orphan")


class DiligenceReport(Base):
    """尽调报告表"""
    __tablename__ = "diligence_reports"
    
    id = Column(String(36), primary_key=True, index=True)  # UUID 字符串
    company_name = Column(String(255), nullable=False, index=True)  # 申请人公司名称
    unified_social_credit_code = Column(String(100), nullable=True)  # 统一社会信用代码
    legal_representative = Column(String(100), nullable=True)  # 法定代表人
    registered_address = Column(Text, nullable=True)  # 注册地址
    registered_capital = Column(String(100), nullable=True)  # 注册资本
    establishment_date = Column(String(50), nullable=True)  # 成立日期
    business_scope = Column(Text, nullable=True)  # 经营范围
    industry = Column(String(255), nullable=True)  # 所属行业
    contact_person = Column(String(100), nullable=True)  # 联系人
    contact_phone = Column(String(50), nullable=True)  # 联系电话
    contact_email = Column(String(255), nullable=True)  # 联系邮箱
    
    # 担保人信息
    guarantor_company_name = Column(String(255), nullable=True)  # 担保人公司名称
    guarantor_unified_social_credit_code = Column(String(100), nullable=True)  # 担保人统一社会信用代码
    guarantor_legal_representative = Column(String(100), nullable=True)  # 担保人法定代表人
    guarantor_registered_address = Column(Text, nullable=True)  # 担保人注册地址
    guarantor_contact_person = Column(String(100), nullable=True)  # 担保人联系人
    guarantor_contact_phone = Column(String(50), nullable=True)  # 担保人联系电话
    guarantor_contact_email = Column(String(255), nullable=True)  # 担保人联系邮箱
    
    creator = Column(String(50), nullable=False, index=True)  # 创建者用户名
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow, nullable=False)
    
    # 关联关系
    files = relationship("DiligenceReportFile", back_populates="report", cascade="all, delete-orphan")


class DiligenceReportFile(Base):
    """尽调报告文件关联表"""
    __tablename__ = "diligence_report_files"
    
    id = Column(String(36), primary_key=True, index=True)  # UUID 字符串
    report_id = Column(String(36), ForeignKey("diligence_reports.id", ondelete="CASCADE"), nullable=False, index=True)
    file_id = Column(String(36), ForeignKey("diligence_files.id", ondelete="CASCADE"), nullable=False, index=True)
    category_id = Column(String(100), nullable=False)  # 文件类别ID
    
    # 关联关系
    report = relationship("DiligenceReport", back_populates="files")
    file = relationship("DiligenceFile", back_populates="reports")
    
    # 唯一约束：同一报告不能重复关联同一文件
    __table_args__ = (
        UniqueConstraint('report_id', 'file_id', name='uq_report_file'),
    )


async def init_db():
    """初始化数据库，创建所有表"""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


async def get_db():
    """获取数据库会话"""
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()

