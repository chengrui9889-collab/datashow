"""
数据库模型定义
使用SQLAlchemy ORM实现数据表结构和关联关系
"""
from datetime import datetime
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import Index

db = SQLAlchemy()


class Group(db.Model):
    """小组信息表"""
    __tablename__ = 'groups'
    
    id = db.Column(db.Integer, primary_key=True, autoincrement=True, comment='小组编号')
    name = db.Column(db.String(50), unique=True, nullable=False, index=True, comment='小组名称')
    slogan = db.Column(db.String(200), comment='小组口号')
    avatar = db.Column(db.String(255), comment='小组头像路径')
    school = db.Column(db.String(100), comment='学校')
    created_at = db.Column(db.DateTime, default=datetime.now, comment='创建时间')
    updated_at = db.Column(db.DateTime, default=datetime.now, onupdate=datetime.now, comment='更新时间')
    
    # 关联关系
    members = db.relationship('Person', backref='group', lazy='dynamic', cascade='all, delete-orphan')
    work_records = db.relationship('WorkRecord', backref='group', lazy='dynamic')
    
    def to_dict(self):
        """转换为字典格式"""
        return {
            'id': self.id,
            'name': self.name,
            'slogan': self.slogan or '',
            'avatar': self.avatar or '',
            'school': self.school or '',
            'created_at': self.created_at.strftime('%Y-%m-%d %H:%M:%S') if self.created_at else '',
            'updated_at': self.updated_at.strftime('%Y-%m-%d %H:%M:%S') if self.updated_at else ''
        }


class Person(db.Model):
    """人员信息表"""
    __tablename__ = 'persons'
    
    id = db.Column(db.Integer, primary_key=True, autoincrement=True, comment='人员编号')
    name = db.Column(db.String(50), nullable=False, index=True, comment='姓名')
    group_id = db.Column(db.Integer, db.ForeignKey('groups.id', ondelete='SET NULL'), nullable=True, index=True, comment='关联小组ID')
    school = db.Column(db.String(100), comment='学校')
    is_active = db.Column(db.Boolean, default=True, index=True, comment='在职状态')
    entry_date = db.Column(db.Date, comment='进入日期')
    exit_date = db.Column(db.Date, nullable=True, comment='退出日期')
    avatar = db.Column(db.String(255), comment='头像路径')
    created_at = db.Column(db.DateTime, default=datetime.now, comment='创建时间')
    updated_at = db.Column(db.DateTime, default=datetime.now, onupdate=datetime.now, comment='更新时间')
    
    # 关联关系
    work_records = db.relationship('WorkRecord', backref='person', lazy='dynamic', cascade='all, delete-orphan', passive_deletes=True)
    
    # 索引
    __table_args__ = (
        Index('idx_person_name_group', 'name', 'group_id'),
    )
    
    def to_dict(self):
        """转换为字典格式"""
        return {
            'id': self.id,
            'name': self.name,
            'group_id': self.group_id,
            'group_name': self.group.name if self.group else '',
            'school': self.school or '',
            'is_active': self.is_active,
            'entry_date': self.entry_date.strftime('%Y-%m-%d') if self.entry_date else '',
            'exit_date': self.exit_date.strftime('%Y-%m-%d') if self.exit_date else '',
            'avatar': self.avatar or '',
            'created_at': self.created_at.strftime('%Y-%m-%d %H:%M:%S') if self.created_at else '',
            'updated_at': self.updated_at.strftime('%Y-%m-%d %H:%M:%S') if self.updated_at else ''
        }


class WorkRecord(db.Model):
    """作业记录表"""
    __tablename__ = 'work_records'
    
    id = db.Column(db.Integer, primary_key=True, autoincrement=True, comment='记录ID')
    date = db.Column(db.Date, nullable=False, index=True, comment='日期')
    person_id = db.Column(db.Integer, db.ForeignKey('persons.id', ondelete='CASCADE'), nullable=False, index=True, comment='人员ID')
    group_id = db.Column(db.Integer, db.ForeignKey('groups.id', ondelete='SET NULL'), nullable=True, index=True, comment='小组ID')
    project = db.Column(db.String(100), comment='项目名称')
    role = db.Column(db.String(50), comment='角色')
    target_amount = db.Column(db.Integer, default=0, comment='目标作业量')
    actual_amount = db.Column(db.Integer, default=0, comment='实际作业量')
    work_duration = db.Column(db.Float, default=0.0, comment='作业时长（小时）')
    points = db.Column(db.Integer, default=0, comment='积分')
    created_at = db.Column(db.DateTime, default=datetime.now, comment='创建时间')
    updated_at = db.Column(db.DateTime, default=datetime.now, onupdate=datetime.now, comment='更新时间')
    
    # 索引
    __table_args__ = (
        Index('idx_work_date_person', 'date', 'person_id'),
        Index('idx_work_date_group', 'date', 'group_id'),
    )
    
    def to_dict(self):
        """转换为字典格式"""
        return {
            'id': self.id,
            'date': self.date.strftime('%Y-%m-%d') if self.date else '',
            'person_id': self.person_id,
            'person_name': self.person.name if self.person else '',
            'person_school': self.person.school if self.person and self.person.school else '',
            'group_id': self.group_id,
            'group_name': self.group.name if self.group else '',
            'group_school': self.group.school if self.group and self.group.school else '',
            'project': self.project or '',
            'role': self.role or '',
            'target_amount': self.target_amount,
            'actual_amount': self.actual_amount,
            'work_duration': self.work_duration,
            'points': self.points,
            'created_at': self.created_at.strftime('%Y-%m-%d %H:%M:%S') if self.created_at else '',
            'updated_at': self.updated_at.strftime('%Y-%m-%d %H:%M:%S') if self.updated_at else ''
        }


class User(db.Model):
    """系统用户表"""
    __tablename__ = 'users'

    id = db.Column(db.Integer, primary_key=True, autoincrement=True, comment='用户ID')
    username = db.Column(db.String(50), unique=True, nullable=False, index=True, comment='账号')
    password_hash = db.Column(db.String(255), nullable=False, default='', comment='密码哈希（可留空）')
    name = db.Column(db.String(100), comment='姓名')
    school = db.Column(db.String(100), comment='学校')
    onsite_leader = db.Column(db.String(100), comment='现场负责人')
    sales_leader = db.Column(db.String(100), comment='销售负责人')
    sales_email = db.Column(db.String(100), comment='销售负责人邮箱')
    email = db.Column(db.String(100), comment='现场负责人邮箱')
    school_contacts = db.Column(db.Text, comment='校方联系人列表（JSON数组：[{name,email}]）')
    created_at = db.Column(db.DateTime, default=datetime.now, comment='创建时间')
    updated_at = db.Column(db.DateTime, default=datetime.now, onupdate=datetime.now, comment='更新时间')

    def to_dict(self):
        import json
        contacts = []
        try:
            if self.school_contacts:
                contacts = json.loads(self.school_contacts)
                if not isinstance(contacts, list):
                    contacts = []
        except Exception:
            contacts = []
        return {
            'id': self.id,
            'username': self.username,
            'name': self.name or '',
            'school': self.school or '',
            'onsite_leader': self.onsite_leader or '',
            'sales_leader': self.sales_leader or '',
            'sales_email': self.sales_email or '',
            'email': self.email or '',
            'school_contacts': contacts,
            # 前端操作依赖该字段：当密码哈希为空时视为禁用
            'disabled': (not bool(self.password_hash)),
            'created_at': self.created_at.strftime('%Y-%m-%d %H:%M:%S') if self.created_at else '',
            'updated_at': self.updated_at.strftime('%Y-%m-%d %H:%M:%S') if self.updated_at else ''
        }


class AttendanceReport(db.Model):
    __tablename__ = 'attendance_reports'
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    date = db.Column(db.Date, nullable=False, index=True)
    school = db.Column(db.String(100), nullable=True, index=True)
    should_count = db.Column(db.Integer, default=0)
    actual_count = db.Column(db.Integer, default=0)
    train_count = db.Column(db.Integer, default=0, comment='培训人数')
    leave_count = db.Column(db.Integer, default=0, comment='请假人数')
    rest_count = db.Column(db.Integer, default=0, comment='调休人数')
    exit_count = db.Column(db.Integer, default=0, comment='退出人数')
    late_count = db.Column(db.Integer, default=0, comment='迟到人数')

    absent_count = db.Column(db.Integer, default=0, comment='旷工人数')
    created_at = db.Column(db.DateTime, default=datetime.now)
    updated_at = db.Column(db.DateTime, default=datetime.now, onupdate=datetime.now)
    __table_args__ = (
        Index('idx_attendance_date_school', 'date', 'school'),
    )
    def to_dict(self):
        return {
            'id': self.id,
            'date': self.date.strftime('%Y-%m-%d') if self.date else '',
            'school': self.school,
            'should_count': self.should_count,
            'actual_count': self.actual_count,
            'train_count': self.train_count,
            'leave_count': self.leave_count,
            'rest_count': self.rest_count,
            'exit_count': self.exit_count,
            'late_count': self.late_count,

            'absent_count': self.absent_count,
            'created_at': self.created_at.strftime('%Y-%m-%d %H:%M:%S') if self.created_at else '',
            'updated_at': self.updated_at.strftime('%Y-%m-%d %H:%M:%S') if self.updated_at else ''
        }


class LossRecord(db.Model):
    __tablename__ = 'loss_records'
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    date = db.Column(db.Date, nullable=False, index=True)
    school = db.Column(db.String(100), nullable=True, index=True)
    person_name = db.Column(db.String(100), nullable=False, index=True)
    type = db.Column(db.String(50), nullable=False, index=True)
    person_days = db.Column(db.Float, default=0.0)
    detail = db.Column(db.String(200), default='')
    created_at = db.Column(db.DateTime, default=datetime.now)
    updated_at = db.Column(db.DateTime, default=datetime.now, onupdate=datetime.now)
    __table_args__ = (
        Index('idx_loss_date_school_type', 'date', 'school', 'type'),
    )
    def to_dict(self):
        return {
            'id': self.id,
            'date': self.date.strftime('%Y-%m-%d') if self.date else '',
            'school': self.school,
            'person_name': self.person_name,
            'type': self.type,
            'person_days': self.person_days,
            'detail': self.detail or '',
            'created_at': self.created_at.strftime('%Y-%m-%d %H:%M:%S') if self.created_at else '',
            'updated_at': self.updated_at.strftime('%Y-%m-%d %H:%M:%S') if self.updated_at else ''
        }


class OrderItem(db.Model):
    __tablename__ = 'order_items'
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    settle_month = db.Column(db.String(7), nullable=False, index=True)
    client = db.Column(db.String(100), nullable=False, index=True)
    project_level1 = db.Column(db.String(100), nullable=False)
    project_level2 = db.Column(db.String(100), nullable=False)
    role = db.Column(db.String(20), nullable=False)
    unit = db.Column(db.String(20), nullable=False)
    standard = db.Column(db.Integer, default=0)
    unit_rate = db.Column(db.Float, default=1.0)
    amount = db.Column(db.Float, default=0.0)
    school = db.Column(db.String(100), nullable=True, index=True)
    created_at = db.Column(db.DateTime, default=datetime.now)
    updated_at = db.Column(db.DateTime, default=datetime.now, onupdate=datetime.now)
    __table_args__ = (
        Index('idx_order_month_client', 'settle_month', 'client'),
    )
    def to_dict(self):
        return {
            'id': self.id,
            'settle_month': self.settle_month,
            'client': self.client,
            'project_level1': self.project_level1,
            'project_level2': self.project_level2,
            'role': self.role,
            'unit': self.unit,
            'standard': self.standard,
            'school': self.school,
            'created_at': self.created_at.strftime('%Y-%m-%d %H:%M:%S') if self.created_at else '',
            'updated_at': self.updated_at.strftime('%Y-%m-%d %H:%M:%S') if self.updated_at else ''
        }


class AuditLog(db.Model):
    __tablename__ = 'audit_logs'
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    user_name = db.Column(db.String(50), nullable=False)
    action = db.Column(db.String(50), nullable=False)
    module = db.Column(db.String(50), nullable=False)
    detail = db.Column(db.String(255), default='')
    created_at = db.Column(db.DateTime, default=datetime.now)
    def to_dict(self):
        return {
            'id': self.id,
            'user_name': self.user_name,
            'action': self.action,
            'module': self.module,
            'detail': self.detail or '',
            'created_at': self.created_at.strftime('%Y-%m-%d %H:%M:%S') if self.created_at else ''
        }


class EmailContact(db.Model):
    __tablename__ = 'email_contacts'
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    name = db.Column(db.String(100), nullable=False, index=True)
    department = db.Column(db.String(100))
    position = db.Column(db.String(100))
    email = db.Column(db.String(120), nullable=False, index=True)
    recipient_type = db.Column(db.String(20), nullable=False)
    school = db.Column(db.String(100), nullable=True, index=True)
    is_active = db.Column(db.Boolean, default=True, nullable=False, index=True, comment='是否启用邮件发送')
    created_by = db.Column(db.Integer, db.ForeignKey('users.id'))
    created_at = db.Column(db.DateTime, default=datetime.now)
    updated_at = db.Column(db.DateTime, default=datetime.now, onupdate=datetime.now)
    def to_dict(self):
        return {
            'id': self.id,
            'name': self.name,
            'department': self.department or '',
            'position': self.position or '',
            'email': self.email,
            'recipient_type': self.recipient_type,
            'school': self.school,
            'is_active': self.is_active,
            'created_by': self.created_by,
            'created_at': self.created_at.strftime('%Y-%m-%d %H:%M:%S') if self.created_at else '',
            'updated_at': self.updated_at.strftime('%Y-%m-%d %H:%M:%S') if self.updated_at else ''
        }


class EmailHistory(db.Model):
    __tablename__ = 'email_history'
    id = db.Column(db.Integer, primary_key=True, autoincrement=True)
    subject = db.Column(db.String(255), nullable=False)
    recipients = db.Column(db.Text, comment='收件人列表(JSON)')
    cc_recipients = db.Column(db.Text, comment='抄送人列表(JSON)')
    content = db.Column(db.Text, comment='邮件内容')
    status = db.Column(db.String(20), nullable=False, default='pending', index=True)
    error_message = db.Column(db.Text)
    sent_by = db.Column(db.Integer, db.ForeignKey('users.id'))
    sent_at = db.Column(db.DateTime, default=datetime.now, index=True)
    created_at = db.Column(db.DateTime, default=datetime.now)
    
    def to_dict(self):
        return {
            'id': self.id,
            'subject': self.subject,
            'recipients': self.recipients,
            'cc_recipients': self.cc_recipients or '',
            'status': self.status,
            'error_message': self.error_message or '',
            'sent_by': self.sent_by,
            'sent_at': self.sent_at.strftime('%Y-%m-%d %H:%M:%S') if self.sent_at else '',
            'created_at': self.created_at.strftime('%Y-%m-%d %H:%M:%S') if self.created_at else ''
        }
