"""
Flask主应用
实现RESTful API接口，支持前后端分离架构
"""
import os
import json
from datetime import datetime, date, timedelta
from pathlib import Path
from flask import Flask, request, jsonify, send_from_directory, redirect, session, Response, send_file
from functools import wraps
from sqlalchemy import and_
from flask_cors import CORS
from werkzeug.utils import secure_filename
from werkzeug.security import generate_password_hash, check_password_hash
import pandas as pd
from models import db, Group, Person, WorkRecord, User, AttendanceReport, LossRecord, OrderItem, AuditLog, EmailContact
import secrets
import string
from config import Config
from sqlalchemy import event
from sqlalchemy.engine import Engine
import io
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.mime.base import MIMEBase
from email import encoders
import base64
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

app = Flask(__name__)
app.config.from_object(Config)

# 项目根目录
BASE_DIR = Path(__file__).resolve().parent

# 启用CORS支持前后端分离
# 允许凭据并支持外部网络访问
# 生产环境下应配置具体的允许来源，避免安全风险
CORS(
    app,
    resources={
        r"/api/*": {
            "origins": "*",  # 允许所有来源,生产环境建议配置具体域名
            "supports_credentials": True,
            "allow_headers": ["Content-Type", "Authorization"],
            "methods": ["GET", "POST", "PUT", "DELETE", "OPTIONS"]
        }
    },
    supports_credentials=True,
)

# Session配置 - 支持外部网络访问
# 生产环境建议启用HTTPS并设置SESSION_COOKIE_SECURE=True
app.config['SESSION_COOKIE_SAMESITE'] = 'Lax'  # 允许跨站Cookie传递
app.config['SESSION_COOKIE_HTTPONLY'] = True  # 防止XSS攻击
app.config['SESSION_COOKIE_SECURE'] = False  # HTTP环境设为False,HTTPS环境应设为True
app.config['PERMANENT_SESSION_LIFETIME'] = timedelta(days=7)  # Session有效期7天

# 初始化数据库
db.init_app(app)

# 确保上传目录存在
UPLOAD_FOLDER = Path(app.config['UPLOAD_FOLDER'])
UPLOAD_FOLDER.mkdir(exist_ok=True)
(UPLOAD_FOLDER / 'avatars').mkdir(exist_ok=True)
(UPLOAD_FOLDER / 'group_avatars').mkdir(exist_ok=True)


def allowed_file(filename):
    """检查文件扩展名是否允许"""
    return '.' in filename and \
           filename.rsplit('.', 1)[1].lower() in app.config['ALLOWED_EXTENSIONS']


def save_uploaded_file(file, subfolder='avatars'):
    if not file or not (file.filename or '').strip():
        return None
    orig = file.filename
    ext = Path(orig).suffix.lower()
    ext_no_dot = ext[1:] if ext.startswith('.') else ext
    if ext_no_dot not in app.config['ALLOWED_EXTENSIONS']:
        return None
    timestamp = datetime.now().strftime('%Y%m%d%H%M%S')
    random_part = secrets.token_hex(4)
    filename = f"{timestamp}_{random_part}{ext}"
    filepath = UPLOAD_FOLDER / subfolder / filename
    file.save(str(filepath))
    return f"uploads/{subfolder}/{filename}"

def log_action(module, action, detail=''):
    u = get_session_user()
    name = (u.get('username') if u else 'anonymous') if u else 'anonymous'
    try:
        db.session.add(AuditLog(user_name=name, action=action, module=module, detail=detail))
        db.session.commit()
    except Exception:
        db.session.rollback()

def effective_school():
    return (current_school() or (app.config.get('DEFAULT_SCHOOL') or '').strip())

def parse_date_flexible(v):
    if v is None:
        return None
    if isinstance(v, date):
        return v
    if isinstance(v, datetime):
        return v.date()
    try:
        ts = pd.to_datetime(v, errors='coerce')
        if getattr(pd, 'isna')(ts):
            if isinstance(v, str):
                s = v.strip()
                if not s:
                    return None
                s2 = s.replace('/', '-').replace('.', '-')
                ts2 = pd.to_datetime(s2, errors='coerce')
                if getattr(pd, 'isna')(ts2):
                    return None
                return ts2.date()
            return None
        return ts.date()
    except Exception:
        return None


def calculate_points(work_date, project, role, actual_amount, school):
    """
    自动计算积分
    规则：根据填写日期、项目、角色在订单管理中匹配标效，再用实际量除以标效*500
    
    Args:
        work_date: 作业日期（date对象）
        project: 项目名称（对应订单的二级项目 project_level2）
        role: 角色
        actual_amount: 实际作业量
        school: 学校（保留参数但不用于匹配）
    
    Returns:
        int: 计算出的积分，如果找不到匹配的标效则返回0
    """
    try:
        if not work_date or not project or not role or not actual_amount:
            return 0
        
        # 将日期转换为月份格式 YYYY-MM
        month = work_date.strftime('%Y-%m')
        
        # 在订单管理中查找匹配的标效
        # 匹配条件：月份、二级项目、角色（不包含学校）
        order = OrderItem.query.filter(
            OrderItem.settle_month == month,
            OrderItem.project_level2 == project,
            OrderItem.role == role
        ).first()
        
        if not order or not order.standard or order.standard <= 0:
            return 0
        
        # 计算积分：实际量 / 标效 * 500
        points = (actual_amount / order.standard) * 500
        return int(round(points))
    except Exception as e:
        print(f'积分计算错误: {str(e)}')
        return 0


def recalculate_work_records_points(settle_month=None, project_level2=None, role=None):
    """
    重新计算相关作业记录的积分
    
    Args:
        settle_month: 结算月份（YYYY-MM格式），为None时匹配所有月份
        project_level2: 二级项目名称，为None时匹配所有项目
        role: 角色，为None时匹配所有角色
    
    Returns:
        dict: 包含重新计算的记录数量和更新结果
    """
    try:
        # 构建查询条件
        query_conditions = []
        if settle_month:
            # 将月份转换为该月的日期范围
            year_month = settle_month.split('-')
            if len(year_month) == 2:
                year, month = int(year_month[0]), int(year_month[1])
                # 获取该月的第一天和最后一天
                from datetime import date, timedelta
                first_day = date(year, month, 1)
                if month == 12:
                    last_day = date(year + 1, 1, 1) - timedelta(days=1)
                else:
                    last_day = date(year, month + 1, 1) - timedelta(days=1)
                query_conditions.append(WorkRecord.date >= first_day)
                query_conditions.append(WorkRecord.date <= last_day)
        
        if project_level2:
            query_conditions.append(WorkRecord.project == project_level2)
        
        if role:
            query_conditions.append(WorkRecord.role == role)
        
        # 查询需要重新计算的作业记录
        if query_conditions:
            work_records = WorkRecord.query.filter(*query_conditions).all()
        else:
            work_records = WorkRecord.query.all()
        
        updated_count = 0
        errors = []
        
        for record in work_records:
            try:
                # 重新计算积分
                new_points = calculate_points(
                    work_date=record.date,
                    project=record.project,
                    role=record.role,
                    actual_amount=record.actual_amount,
                    school=record.person.school if record.person else None
                )
                
                # 如果积分有变化，则更新
                if record.points != new_points:
                    old_points = record.points
                    record.points = new_points
                    db.session.add(record)
                    updated_count += 1
                    print(f'积分更新: 记录ID={record.id}, 原积分={old_points}, 新积分={new_points}')
            
            except Exception as e:
                error_msg = f'记录ID={record.id} 更新失败: {str(e)}'
                errors.append(error_msg)
                print(error_msg)
        
        # 提交所有更新
        if updated_count > 0:
            db.session.commit()
            print(f'成功更新 {updated_count} 条作业记录的积分')
        
        return {
            'success': True,
            'updated_count': updated_count,
            'total_records': len(work_records),
            'errors': errors
        }
        
    except Exception as e:
        db.session.rollback()
        error_msg = f'重新计算积分失败: {str(e)}'
        print(error_msg)
        return {
            'success': False,
            'error': error_msg,
            'updated_count': 0,
            'total_records': 0,
            'errors': [error_msg]
        }


def get_session_user():
    """获取当前会话用户字典"""
    user = session.get('user')
    if isinstance(user, dict):
        return user
    if isinstance(user, str) and user:  # 旧版本仅存username，视为admin
        return {'username': user, 'role': 'admin', 'school': ''}
    return None


def is_admin():
    u = get_session_user()
    return bool(u and u.get('role') == 'admin')


def current_school():
    u = get_session_user()
    return (u.get('school') or '').strip() if u else ''


def login_required(f):
    """登录校验装饰器：未登录返回401"""
    @wraps(f)
    def wrapper(*args, **kwargs):
        if not get_session_user():
            return jsonify({'success': False, 'message': '未登录或权限不足'}), 401
        return f(*args, **kwargs)
    return wrapper


def admin_required(f):
    """管理员校验装饰器：需admin角色"""
    @wraps(f)
    def wrapper(*args, **kwargs):
        u = get_session_user()
        if not u or u.get('role') != 'admin':
            return jsonify({'success': False, 'message': '仅管理员可操作'}), 401
        return f(*args, **kwargs)
    return wrapper


# ==================== 认证相关 API ====================

@app.route('/api/auth/login', methods=['POST'])
def auth_login():
    """登录，支持管理员与普通用户"""
    try:
        data = request.get_json() if request.is_json else request.form.to_dict()
        username = (data.get('username') or '').strip()
        password = (data.get('password') or '').strip()
        if not username or not password:
            return jsonify({'success': False, 'message': '用户名或密码不能为空'}), 400

        # 管理员账户（来自配置）
        if username == app.config.get('ADMIN_USERNAME') and password == app.config.get('ADMIN_PASSWORD'):
            session['user'] = {
                'username': username,
                'role': 'admin',
                'name': '管理员',
                'school': ''
            }
            return jsonify({'success': True, 'message': '登录成功', 'data': session['user']})

        # 普通用户账户（数据库）
        user = User.query.filter_by(username=username).first()
        if not user:
            return jsonify({'success': False, 'message': '用户名或密码错误'}), 401
        # 当密码哈希为空时视为禁用账户
        if not user.password_hash:
            return jsonify({'success': False, 'message': '账户已禁用，请联系管理员'}), 403
        if not check_password_hash(user.password_hash, password):
            return jsonify({'success': False, 'message': '用户名或密码错误'}), 401

        session['user'] = {
            'username': user.username,
            'role': 'user',
            'name': user.name or '',
            'school': user.school or '',
            'onsite_leader': user.onsite_leader or ''
        }
        return jsonify({'success': True, 'message': '登录成功', 'data': session['user']})
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500

 
 
 
@app.route('/api/auth/logout', methods=['POST'])
def auth_logout():
    """注销登录，清除会话"""
    session.clear()
    return jsonify({'success': True, 'message': '已退出登录'})


@app.route('/api/auth/me', methods=['GET'])
def auth_me():
    """获取当前登录用户信息"""
    u = get_session_user()
    if not u:
        return jsonify({'success': False, 'message': '未登录'}), 401
    return jsonify({'success': True, 'data': u})


# ==================== 小组信息管理 API ====================

@app.route('/api/groups', methods=['GET'])
def get_groups():
    """获取所有小组列表（支持学校筛选）"""
    try:
        school = request.args.get('school', '').strip()
        query = Group.query
        
        # 若登录为普通用户，则仅返回其学校的小组
        if get_session_user() and not is_admin():
            query = query.filter(Group.school == current_school())
        elif school:  # 管理员支持学校筛选
            query = query.filter(Group.school == school)
        
        groups = query.order_by(Group.id).all()
        return jsonify({
            'success': True,
            'data': [g.to_dict() for g in groups],
            'total': len(groups)
        })
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500


@app.route('/api/groups/<int:group_id>', methods=['GET'])
def get_group(group_id):
    """获取单个小组信息"""
    try:
        group = Group.query.get_or_404(group_id)
        # 登录普通用户仅能查看本校小组详情
        if get_session_user() and not is_admin():
            if (group.school or '') != current_school():
                return jsonify({'success': False, 'message': '无权访问其他学校数据'}), 403
        return jsonify({'success': True, 'data': group.to_dict()})
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500


@app.route('/api/groups', methods=['POST'])
@login_required
def create_group():
    """创建新小组"""
    try:
        # 支持FormData和JSON两种格式
        if request.is_json:
            data = request.get_json()
        else:
            data = request.form.to_dict()
        
        name = data.get('name', '').strip()
        
        if not name:
            return jsonify({'success': False, 'message': '小组名称不能为空'}), 400
        
        # 检查名称是否已存在
        if Group.query.filter_by(name=name).first():
            return jsonify({'success': False, 'message': '小组名称已存在'}), 400
        
        group = Group(
            name=name,
            slogan=data.get('slogan', '').strip(),
            school=(data.get('school') or '').strip()
        )

        # 普通用户创建强制归属当前学校
        if not is_admin():
            group.school = current_school()
        
        # 处理头像上传
        if 'avatar' in request.files:
            avatar_file = request.files['avatar']
            avatar_path = save_uploaded_file(avatar_file, 'group_avatars')
            if avatar_path:
                group.avatar = avatar_path
        
        db.session.add(group)
        db.session.commit()
        
        return jsonify({'success': True, 'data': group.to_dict(), 'message': '创建成功'}), 201
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500


@app.route('/api/groups/<int:group_id>', methods=['PUT'])
@login_required
def update_group(group_id):
    """更新小组信息"""
    try:
        group = Group.query.get_or_404(group_id)

        # 普通用户仅能修改本校小组
        if not is_admin() and (group.school or '') != current_school():
            return jsonify({'success': False, 'message': '无权修改其他学校数据'}), 403
        
        # 支持FormData和JSON两种格式
        if request.is_json:
            data = request.get_json()
        else:
            data = request.form.to_dict()
        
        # 更新名称
        if 'name' in data:
            new_name = data['name'].strip()
            if new_name and new_name != group.name:
                if Group.query.filter_by(name=new_name).first():
                    return jsonify({'success': False, 'message': '小组名称已存在'}), 400
                group.name = new_name
        
        # 更新口号
        if 'slogan' in data:
            group.slogan = data['slogan'].strip()
        # 更新学校：普通用户无权修改学校归属
        if 'school' in data:
            if is_admin():
                group.school = (data.get('school') or '').strip()
        
        # 处理头像上传
        if 'avatar' in request.files:
            avatar_file = request.files['avatar']
            avatar_path = save_uploaded_file(avatar_file, 'group_avatars')
            if avatar_path:
                # 删除旧头像
                if group.avatar:
                    old_path = Path(group.avatar)
                    if old_path.exists():
                        old_path.unlink()
                group.avatar = avatar_path
        
        db.session.commit()
        return jsonify({'success': True, 'data': group.to_dict(), 'message': '更新成功'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500


@app.route('/api/groups/<int:group_id>', methods=['DELETE'])
@login_required
def delete_group(group_id):
    """删除小组"""
    try:
        group = Group.query.get_or_404(group_id)
        
        # 删除关联的头像文件
        if group.avatar:
            avatar_path = Path(group.avatar)
            if avatar_path.exists():
                avatar_path.unlink()
        
        db.session.delete(group)
        db.session.commit()
        
        return jsonify({'success': True, 'message': '删除成功'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500


# ==================== 人员信息管理 API ====================

@app.route('/api/persons', methods=['GET'])
def get_persons():
    """获取人员列表（支持分页和筛选）"""
    try:
        page = request.args.get('page', 1, type=int)
        per_page = request.args.get('per_page', Config.ITEMS_PER_PAGE, type=int)
        is_active = request.args.get('is_active', type=str)
        group_id = request.args.get('group_id', type=int)
        school = request.args.get('school', '').strip()
        search = request.args.get('search', '').strip()
        
        query = Person.query

        # 登录普通用户仅能查看本校人员
        if get_session_user() and not is_admin():
            query = query.filter(Person.school == current_school())
        
        # 筛选条件
        if is_active is not None:
            query = query.filter(Person.is_active == (is_active.lower() == 'true'))
        if group_id:
            query = query.filter(Person.group_id == group_id)
        if school:
            query = query.filter(Person.school == school)
        if search:
            query = query.filter(Person.name.like(f'%{search}%'))
        
        pagination = query.order_by(Person.id.desc()).paginate(
            page=page, per_page=per_page, error_out=False
        )
        
        return jsonify({
            'success': True,
            'data': [p.to_dict() for p in pagination.items],
            'pagination': {
                'page': page,
                'per_page': per_page,
                'total': pagination.total,
                'pages': pagination.pages
            }
        })
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500


@app.route('/api/persons/<int:person_id>', methods=['GET'])
def get_person(person_id):
    """获取单个人员信息"""
    try:
        person = Person.query.get_or_404(person_id)
        if get_session_user() and not is_admin():
            if (person.school or '') != current_school():
                return jsonify({'success': False, 'message': '无权访问其他学校数据'}), 403
        return jsonify({'success': True, 'data': person.to_dict()})
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500


@app.route('/api/persons', methods=['POST'])
@login_required
def create_person():
    """添加新人员"""
    try:
        # 支持FormData和JSON两种格式
        if request.is_json:
            data = request.get_json()
        else:
            data = request.form.to_dict()
        
        name = data.get('name', '').strip()
        
        if not name:
            return jsonify({'success': False, 'message': '姓名不能为空'}), 400
        
        # 解析日期
        entry_date = None
        if data.get('entry_date'):
            try:
                entry_date = datetime.strptime(data['entry_date'], '%Y-%m-%d').date()
            except:
                pass
        
        exit_date = None
        if data.get('exit_date'):
            try:
                exit_date = datetime.strptime(data['exit_date'], '%Y-%m-%d').date()
            except:
                pass
        
        # 处理group_id
        group_id = data.get('group_id')
        if group_id == '' or group_id is None:
            group_id = None
        else:
            try:
                group_id = int(group_id)
            except:
                group_id = None
        
        # 处理is_active
        is_active = data.get('is_active', True)
        if isinstance(is_active, str):
            is_active = is_active.lower() in ('true', '1', 'yes')
        
        # 解析学校输入（管理员可指定，普通用户稍后强制为当前学校）
        school_input = (data.get('school') or '').strip()

        # 普通用户创建人员需保证小组属于本校
        if group_id:
            group = Group.query.get(group_id)
            if not group:
                return jsonify({'success': False, 'message': '关联小组不存在'}), 400
            if not is_admin() and (group.school or '') != current_school():
                return jsonify({'success': False, 'message': '无权将人员关联到其他学校小组'}), 403
            # 管理员创建时，若提供的人员学校与小组学校不一致，提示错误
            if is_admin():
                g_school = (group.school or '').strip()
                p_school = (school_input or '').strip()
                if g_school and p_school and g_school != p_school:
                    return jsonify({'success': False, 'message': f'人员学校（{p_school}）与所属小组学校（{g_school}）不一致，请修正'}), 400

        person = Person(
            name=name,
            group_id=group_id,
            school=school_input,
            is_active=is_active,
            entry_date=entry_date,
            exit_date=exit_date
        )

        # 普通用户创建强制归属当前学校
        if not is_admin():
            person.school = current_school()
        
        # 处理头像上传
        if 'avatar' in request.files:
            avatar_file = request.files['avatar']
            avatar_path = save_uploaded_file(avatar_file, 'avatars')
            if avatar_path:
                person.avatar = avatar_path
        
        db.session.add(person)
        db.session.commit()
        
        return jsonify({'success': True, 'data': person.to_dict(), 'message': '添加成功'}), 201
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500


@app.route('/api/persons/<int:person_id>', methods=['PUT'])
@login_required
def update_person(person_id):
    """更新人员信息"""
    try:
        person = Person.query.get_or_404(person_id)
        if not is_admin() and (person.school or '') != current_school():
            return jsonify({'success': False, 'message': '无权修改其他学校数据'}), 403
        
        # 支持FormData和JSON两种格式
        if request.is_json:
            data = request.get_json()
        else:
            data = request.form.to_dict()
        
        if 'name' in data:
            person.name = data['name'].strip()
        if 'school' in data:
            if is_admin():
                person.school = (data.get('school') or '').strip()
        if 'group_id' in data:
            group_id = data['group_id']
            if group_id == '' or group_id is None:
                person.group_id = None
            else:
                try:
                    gid = int(group_id)
                    if gid:
                        group = Group.query.get(gid)
                        if not group:
                            return jsonify({'success': False, 'message': '关联小组不存在'}), 400
                        if not is_admin() and (group.school or '') != current_school():
                            return jsonify({'success': False, 'message': '无权将人员关联到其他学校小组'}), 403
                        person.group_id = gid
                except:
                    pass
        if 'is_active' in data:
            is_active = data['is_active']
            if isinstance(is_active, str):
                person.is_active = is_active.lower() in ('true', '1', 'yes')
            else:
                person.is_active = bool(is_active)
        if 'entry_date' in data:
            try:
                person.entry_date = datetime.strptime(data['entry_date'], '%Y-%m-%d').date() if data['entry_date'] else None
            except:
                pass
        if 'exit_date' in data:
            try:
                person.exit_date = datetime.strptime(data['exit_date'], '%Y-%m-%d').date() if data['exit_date'] else None
            except:
                pass

        # 管理员更新时，人员学校与所属小组学校需保持一致
        if is_admin() and person.group_id:
            group = Group.query.get(person.group_id)
            if group:
                g_school = (group.school or '').strip()
                p_school = (person.school or '').strip()
                if g_school and p_school and g_school != p_school:
                    return jsonify({'success': False, 'message': f'人员学校（{p_school}）与所属小组学校（{g_school}）不一致，请修正'}), 400
        
        # 处理头像上传
        if 'avatar' in request.files:
            avatar_file = request.files['avatar']
            avatar_path = save_uploaded_file(avatar_file, 'avatars')
            if avatar_path:
                # 删除旧头像
                if person.avatar:
                    old_path = Path(person.avatar)
                    if old_path.exists():
                        old_path.unlink()
                person.avatar = avatar_path
        
        # 如果人员的小组信息被更新，同步更新该人员的所有作业记录的小组信息
        if 'group_id' in data:
            # 获取更新后的小组ID
            new_group_id = person.group_id
            # 更新该人员的所有作业记录的小组ID
            WorkRecord.query.filter_by(person_id=person.id).update({'group_id': new_group_id})
        
        db.session.commit()
        return jsonify({'success': True, 'data': person.to_dict(), 'message': '更新成功'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500


@app.route('/api/persons/<int:person_id>', methods=['DELETE'])
@login_required
def delete_person(person_id):
    """删除人员"""
    try:
        person = Person.query.get_or_404(person_id)
        if not is_admin() and (person.school or '') != current_school():
            return jsonify({'success': False, 'message': '无权删除其他学校数据'}), 403
        
        # 删除头像文件
        if person.avatar:
            avatar_path = Path(person.avatar)
            if avatar_path.exists():
                avatar_path.unlink()
        
        db.session.delete(person)
        db.session.commit()
        
        return jsonify({'success': True, 'message': '删除成功'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/persons/batch-delete', methods=['POST'])
@login_required
def batch_delete_persons():
    """批量删除人员（同时清理头像文件）"""
    try:
        data = request.get_json() or {}
        ids = data.get('ids', [])
        if not ids:
            return jsonify({'success': False, 'message': '请选择要删除的人员'}), 400

        # 查询范围限制到当前学校（普通用户）
        q = Person.query.filter(Person.id.in_(ids))
        if not is_admin():
            q = q.filter((Person.school or '') == current_school())

        persons_to_delete = q.all()
        deleted = 0
        for p in persons_to_delete:
            # 删除头像文件
            if p.avatar:
                avatar_path = Path(p.avatar)
                try:
                    if avatar_path.exists():
                        avatar_path.unlink()
                except Exception:
                    # 忽略文件删除异常，继续数据库删除
                    pass
            db.session.delete(p)
            deleted += 1
        db.session.commit()
        return jsonify({'success': True, 'message': f'成功删除 {deleted} 位人员'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/persons/import-template', methods=['GET'])
@login_required
def persons_import_template():
    """下载人员批量导入模板（CSV）"""
    try:
        import io
        import csv
        output = io.StringIO()
        writer = csv.writer(output)
        # 模板列：姓名、学校（可选）、小组（可选）、在职（是/否）、进入日期、退出日期（可选）、头像文件名（配合zip，可选）
        writer.writerow(['姓名', '学校', '小组', '在职', '进入日期', '退出日期', '头像文件名'])
        writer.writerow(['张三', '第一中学', '一队', '是', '2024-09-01', '', ''])
        writer.writerow(['李四', '第一中学', '', '否', '2023-03-10', '2024-06-30', 'avatar2.png'])
        csv_data = '\ufeff' + output.getvalue()
        output.close()
        from flask import Response
        return Response(
            csv_data,
            mimetype='text/csv; charset=utf-8',
            headers={
                'Content-Disposition': "attachment; filename=persons_template.csv; filename*=UTF-8''%E4%BA%BA%E5%91%98%E5%AF%BC%E5%85%A5%E6%A8%A1%E6%9D%BF.csv"
            }
        )
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/persons/batch-import', methods=['POST'])
@login_required
def batch_import_persons():
    """批量导入人员（支持Excel/CSV）"""
    try:
        if 'file' not in request.files:
            return jsonify({'success': False, 'message': '请选择文件'}), 400
        file = request.files['file']
        if not file.filename:
            return jsonify({'success': False, 'message': '请选择文件'}), 400

        filename = file.filename.lower()
        if filename.endswith('.csv'):
            # 兼容多种 CSV 编码：utf-8 / utf-8-sig / gbk / cp936 / gb2312 / utf-16
            import io
            content = file.read()
            if not content:
                return jsonify({'success': False, 'message': '文件为空'}), 400
            df = None
            last_err = None
            for enc in ['utf-8', 'utf-8-sig', 'gbk', 'cp936', 'gb2312', 'utf-16', 'utf-16le', 'utf-16be']:
                try:
                    text = content.decode(enc)
                    # 自动尝试分隔符（需要 python 引擎）
                    df = pd.read_csv(io.StringIO(text), sep=None, engine='python')
                    break
                except Exception as e:
                    last_err = e
            if df is None:
                # 尝试 chardet（若可用）
                try:
                    import chardet
                    detected = chardet.detect(content)
                    enc = (detected.get('encoding') or '').lower()
                    if enc:
                        text = content.decode(enc, errors='replace')
                        df = pd.read_csv(io.StringIO(text), sep=None, engine='python')
                except Exception as e:
                    last_err = e
            if df is None:
                return jsonify({'success': False, 'message': f'无法识别CSV编码，请保存为UTF-8或GBK后重试。详细错误：{last_err}'}), 400
        elif filename.endswith(('.xlsx', '.xls')):
            df = pd.read_excel(file)
        else:
            return jsonify({'success': False, 'message': '不支持的文件格式，请上传Excel或CSV文件'}), 400

        required_columns = ['姓名']
        missing = [c for c in required_columns if c not in df.columns]
        if missing:
            return jsonify({'success': False, 'message': f'缺少必需的列：{", ".join(missing)}'}), 400

        # 可选列
        col_school = '学校'
        col_group = '小组'
        col_active = '在职'
        col_entry = '进入日期'
        col_exit = '退出日期'
        col_avatar_filename = '头像文件名'

        # 可选：头像压缩包（zip），与"头像文件名"列联动
        avatar_files = {}
        temp_dir = None
        try:
            avatars_zip = request.files.get('avatars_zip')
            if avatars_zip and avatars_zip.filename and avatars_zip.filename.lower().endswith('.zip'):
                import zipfile, shutil
                timestamp = datetime.now().strftime('%Y%m%d%H%M%S_%f')
                temp_dir = UPLOAD_FOLDER / 'tmp_import' / f'avatars_{timestamp}'
                temp_dir.mkdir(parents=True, exist_ok=True)
                with zipfile.ZipFile(avatars_zip.stream) as zf:
                    for info in zf.infolist():
                        if info.is_dir():
                            continue
                        name = Path(info.filename).name
                        if not name:
                            continue
                        ext = Path(name).suffix.lower()
                        ext_no_dot = ext[1:] if ext.startswith('.') else ext
                        if ext_no_dot not in app.config['ALLOWED_EXTENSIONS']:
                            continue
                        stem = Path(name).stem
                        safe_stem = secure_filename(stem) or secrets.token_hex(3)
                        safe_name = f"{safe_stem}{ext}"
                        dest = temp_dir / safe_name
                        with zf.open(info) as src, open(dest, 'wb') as dst:
                            dst.write(src.read())
                        avatar_files[name.lower()] = dest
                        avatar_files[safe_name.lower()] = dest
        except Exception:
            # 压缩包解析失败不影响整体导入；具体匹配失败在逐行阶段提示
            pass

        errors = []
        success_count = 0

        for idx, row in df.iterrows():
            try:
                name = str(row['姓名']).strip()
                if not name:
                    errors.append(f'第 {idx + 2} 行：姓名为空')
                    continue

                # 学校：管理员可指定；普通用户固定为自身学校
                school_val = ''
                if is_admin():
                    school_val_raw = row.get(col_school, '')
                    # 处理pandas读取的NaN值
                    if pd.isna(school_val_raw):
                        school_val = ''
                    else:
                        school_val = str(school_val_raw or '').strip()
                else:
                    school_val = current_school()
                # 若提供了学校，与小组学校需一致（如有小组）

                # 小组：按名称匹配（同名取第一个）
                group_val = row.get(col_group, '')
                # 处理pandas读取的NaN值
                if pd.isna(group_val):
                    group_name = ''
                else:
                    group_name = str(group_val or '').strip()
                group_id = None
                if group_name:
                    # 若管理员导入，允许跨校，但若提供学校且与小组学校不一致，报错
                    g = Group.query.filter(Group.name == group_name).first()
                    if not g:
                        errors.append(f'第 {idx + 2} 行：未找到小组"{group_name}"')
                        continue
                    if school_val and (g.school or '').strip() and (g.school or '').strip() != school_val:
                        errors.append(f'第 {idx + 2} 行：小组学校（{g.school}）与人员学校（{school_val}）不一致')
                        continue
                    group_id = g.id

                # 在职
                active_raw_raw = row.get(col_active, '')
                # 处理pandas读取的NaN值
                if pd.isna(active_raw_raw):
                    active_raw = ''
                else:
                    active_raw = str(active_raw_raw or '').strip()
                is_active = True
                if active_raw:
                    is_active = active_raw in ['是', '在职', 'true', 'True', '1', 'Y', 'y']

                # 日期
                entry_date = parse_date_flexible(row.get(col_entry, None))
                exit_date = parse_date_flexible(row.get(col_exit, None))

                # 普通用户禁止导入其他学校人员
                if not is_admin():
                    if school_val and school_val != current_school():
                        errors.append(f'第 {idx + 2} 行：无权导入其他学校人员')
                        continue

                person = Person(
                    name=name,
                    group_id=group_id,
                    school=school_val or None,
                    is_active=is_active,
                    entry_date=entry_date,
                    exit_date=exit_date
                )
                # 头像处理：通过"头像文件名"从zip中匹配（可选）
                if True:
                    try:
                        avatar_name_raw = row.get(col_avatar_filename, '')
                        # 处理pandas读取的NaN值
                        if pd.isna(avatar_name_raw):
                            avatar_name = ''
                        else:
                            avatar_name = str(avatar_name_raw or '').strip()
                        if avatar_name and avatar_files:
                            import shutil
                            candidates = [avatar_name.lower(), (secure_filename(Path(avatar_name).stem) + (Path(avatar_name).suffix.lower() or '')).lower()]
                            found = None
                            for k in candidates:
                                if k in avatar_files:
                                    found = avatar_files[k]
                                    break
                            if found:
                                timestamp = datetime.now().strftime('%Y%m%d%H%M%S')
                                rnd = secrets.token_hex(4)
                                found_ext = Path(found).suffix.lower()
                                name_ext = Path(avatar_name).suffix.lower()
                                ext = found_ext or name_ext
                                if not ext:
                                    ext = '.png'
                                final_name = f"{timestamp}_{rnd}{ext}"
                                dest = UPLOAD_FOLDER / 'avatars' / final_name
                                shutil.copy2(found, dest)
                                person.avatar = f"uploads/avatars/{final_name}"
                            else:
                                errors.append(f"第 {idx + 2} 行：未在压缩包中找到头像文件\"{avatar_name}\"")
                    except Exception as e:
                        errors.append(f"第 {idx + 2} 行：头像文件匹配失败（{str(e)}）")
                db.session.add(person)
                success_count += 1
            except Exception as e:
                errors.append(f'第 {idx + 2} 行：{str(e)}')

        db.session.commit()
        # 清理临时目录
        try:
            if temp_dir and temp_dir.exists():
                import shutil
                shutil.rmtree(temp_dir, ignore_errors=True)
        except Exception:
            pass
        return jsonify({
            'success': True,
            'message': f'成功导入 {success_count} 位人员',
            'errors': errors
        })
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500

# ==================== 作业记录管理 API ====================

@app.route('/api/work-records', methods=['GET'])
def get_work_records():
    """获取作业记录列表（支持分页和筛选）"""
    try:
        page = request.args.get('page', 1, type=int)
        per_page = request.args.get('per_page', Config.ITEMS_PER_PAGE, type=int)
        person_id = request.args.get('person_id', type=int)
        # 新增：支持按人员姓名筛选
        person_name = (request.args.get('person_name') or '').strip()
        group_id = request.args.get('group_id', type=int)
        start_date = request.args.get('start_date', '').strip()
        end_date = request.args.get('end_date', '').strip()
        school = (request.args.get('school') or '').strip()
        
        query = WorkRecord.query
        joined_person = False

        # 登录普通用户仅能查看本校记录（空学校回退到默认）
        if get_session_user() and not is_admin():
            eff_school = (current_school() or (app.config.get('DEFAULT_SCHOOL') or '').strip())
            query = query.join(Person, WorkRecord.person_id == Person.id).filter(Person.school == eff_school)
            joined_person = True
        elif school and is_admin():
            # 管理员可以按学校筛选
            query = query.join(Person, WorkRecord.person_id == Person.id).filter(Person.school == school)
            joined_person = True
        
        # 筛选条件
        if person_id:
            query = query.filter(WorkRecord.person_id == person_id)
        # 根据人员姓名模糊查询
        if person_name:
            if not joined_person:
                query = query.join(Person, WorkRecord.person_id == Person.id)
                joined_person = True
            query = query.filter(Person.name.like(f'%{person_name}%'))
        if group_id:
            query = query.filter(WorkRecord.group_id == group_id)
        if start_date:
            start = parse_date_flexible(start_date)
            if start:
                query = query.filter(WorkRecord.date >= start)
        if end_date:
            end = parse_date_flexible(end_date)
            if end:
                query = query.filter(WorkRecord.date <= end)
        
        pagination = query.order_by(WorkRecord.date.desc(), WorkRecord.id.desc()).paginate(
            page=page, per_page=per_page, error_out=False
        )
        
        return jsonify({
            'success': True,
            'data': [w.to_dict() for w in pagination.items],
            'pagination': {
                'page': page,
                'per_page': per_page,
                'total': pagination.total,
                'pages': pagination.pages
            }
        })
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/work-records/latest-date', methods=['GET'])
def get_work_records_latest_date():
    """获取作业记录的最新日期"""
    try:
        school = request.args.get('school', '').strip()
        
        query = WorkRecord.query
        
        # 登录普通用户仅能查看本校记录（空学校回退到默认）
        if get_session_user() and not is_admin():
            eff_school = (current_school() or (app.config.get('DEFAULT_SCHOOL') or '').strip())
            query = query.join(Person, WorkRecord.person_id == Person.id).filter(Person.school == eff_school)
        elif school:
            # 管理员可以指定学校
            query = query.join(Person, WorkRecord.person_id == Person.id).filter(Person.school == school)
        
        # 获取最新日期
        latest_record = query.order_by(WorkRecord.date.desc()).first()
        
        if latest_record:
            return jsonify({
                'success': True,
                'data': {
                    'date': latest_record.date.strftime('%Y-%m-%d')
                }
            })
        else:
            # 如果没有记录，返回今天的日期作为默认
            from datetime import datetime
            return jsonify({
                'success': True,
                'data': {
                    'date': datetime.now().strftime('%Y-%m-%d')
                }
            })
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/attendance', methods=['GET'])
@login_required
def attendance_list():
    try:
        page = request.args.get('page', 1, type=int)
        per_page = request.args.get('per_page', Config.ITEMS_PER_PAGE, type=int)
        start_date = request.args.get('start_date', '').strip()
        end_date = request.args.get('end_date', '').strip()
        school = (request.args.get('school') or '').strip()
        q = AttendanceReport.query
        if not is_admin():
            q = q.filter(AttendanceReport.school == effective_school())
        elif school:
            q = q.filter(AttendanceReport.school == school)
        if start_date:
            s = parse_date_flexible(start_date)
            if s:
                q = q.filter(AttendanceReport.date >= s)
        if end_date:
            e = parse_date_flexible(end_date)
            if e:
                q = q.filter(AttendanceReport.date <= e)
        p = q.order_by(AttendanceReport.date.desc(), AttendanceReport.id.desc()).paginate(page=page, per_page=per_page, error_out=False)
        return jsonify({'success': True, 'data': [r.to_dict() for r in p.items], 'pagination': {'page': page, 'per_page': per_page, 'total': p.total, 'pages': p.pages}})
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/attendance', methods=['POST'])
@login_required
def attendance_create():
    try:
        data = request.get_json() if request.is_json else request.form.to_dict()
        d = parse_date_flexible(data.get('date'))
        if not d:
            return jsonify({'success': False, 'message': '日期格式错误'}), 400
        school = (data.get('school') or '').strip()
        if not is_admin():
            school = effective_school()
        if not school:
            return jsonify({'success': False, 'message': '学校不能为空'}), 400
        ints = ['should_count','actual_count','train_count','leave_count','rest_count','exit_count','late_count','absent_count']
        vals = {}
        for k in ints:
            try:
                v = int(data.get(k, 0))
            except:
                return jsonify({'success': False, 'message': f'{k}必须为整数'}), 400
            if v < 0:
                return jsonify({'success': False, 'message': f'{k}必须≥0'}), 400
            vals[k] = v
        if vals['actual_count'] > vals['should_count']:
            return jsonify({'success': False, 'message': '实到人数不能大于应到人数'}), 400
        r = AttendanceReport(date=d, school=school, **vals)
        db.session.add(r)
        db.session.commit()
        log_action('attendance','create',f'id={r.id}')
        return jsonify({'success': True, 'data': r.to_dict(), 'message': '创建成功'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/attendance/<int:rid>', methods=['PUT'])
@login_required
def attendance_update(rid):
    try:
        r = AttendanceReport.query.get_or_404(rid)
        if not is_admin() and r.school != effective_school():
            return jsonify({'success': False, 'message': '无权修改其他学校数据'}), 403
        data = request.get_json() if request.is_json else request.form.to_dict()
        if 'date' in data:
            d = parse_date_flexible(data.get('date'))
            if d:
                r.date = d
        if 'school' in data and is_admin():
            r.school = (data.get('school') or '').strip() or r.school
        ints = ['should_count','actual_count','train_count','leave_count','rest_count','exit_count','late_count','absent_count']
        for k in ints:
            if k in data:
                try:
                    v = int(data.get(k, 0))
                except:
                    return jsonify({'success': False, 'message': f'{k}必须为整数'}), 400
                if v < 0:
                    return jsonify({'success': False, 'message': f'{k}必须≥0'}), 400
                setattr(r, k, v)
        if r.actual_count > r.should_count:
            return jsonify({'success': False, 'message': '实到人数不能大于应到人数'}), 400
        db.session.commit()
        log_action('attendance','update',f'id={r.id}')
        return jsonify({'success': True, 'data': r.to_dict(), 'message': '更新成功'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/attendance/<int:rid>', methods=['DELETE'])
@login_required
def attendance_delete(rid):
    try:
        r = AttendanceReport.query.get_or_404(rid)
        if not is_admin() and r.school != effective_school():
            return jsonify({'success': False, 'message': '无权删除其他学校数据'}), 403
        db.session.delete(r)
        db.session.commit()
        log_action('attendance','delete',f'id={rid}')
        return jsonify({'success': True, 'message': '删除成功'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/attendance/export', methods=['GET'])
@login_required
def attendance_export():
    try:
        start_date = request.args.get('start_date', '').strip()
        end_date = request.args.get('end_date', '').strip()
        school = (request.args.get('school') or '').strip()
        q = AttendanceReport.query
        if not is_admin():
            q = q.filter(AttendanceReport.school == effective_school())
        elif school:
            q = q.filter(AttendanceReport.school == school)
        if start_date:
            s = parse_date_flexible(start_date)
            if s:
                q = q.filter(AttendanceReport.date >= s)
        if end_date:
            e = parse_date_flexible(end_date)
            if e:
                q = q.filter(AttendanceReport.date <= e)
        rows = [r.to_dict() for r in q.order_by(AttendanceReport.date.asc()).all()]
        import io
        import pandas as pd
        df = pd.DataFrame(rows)
        buf = io.BytesIO()
        with pd.ExcelWriter(buf, engine='openpyxl') as writer:
            df.to_excel(writer, index=False, sheet_name='attendance')
        buf.seek(0)
        log_action('attendance','export',f'rows={len(rows)}')
        from flask import Response
        return Response(buf.read(), mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', headers={'Content-Disposition': "attachment; filename=attendance_export.xlsx"})
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/attendance/import-template', methods=['GET'])
@login_required
def attendance_import_template():
    """下载出勤报备批量导入模板"""
    try:
        import io, csv
        output = io.StringIO()
        w = csv.writer(output)
        w.writerow(['日期', '学校', '应到', '实到', '迟到', '旷工'])
        w.writerow(['2025-11-01', '山东外贸职业技术学院', 50, 48, 2, 0])
        w.writerow(['2025/11/02', '山东外贸职业技术学院', 50, 45, 3, 2])
        csv_data = '\ufeff' + output.getvalue()
        output.close()
        from flask import Response
        return Response(
            csv_data,
            mimetype='text/csv; charset=utf-8',
            headers={
                'Content-Disposition': "attachment; filename=attendance_template.csv; filename*=UTF-8''%E5%87%BA%E5%8B%A4%E6%8A%A5%E5%A4%87%E5%AF%BC%E5%85%A5%E6%A8%A1%E6%9D%BF.csv"
            }
        )
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/attendance/batch-import', methods=['POST'])
@login_required
def attendance_batch_import():
    """批量导入出勤报备记录"""
    try:
        file = request.files.get('file')
        if not file:
            return jsonify({'success': False, 'message': '未上传文件'}), 400
        
        # 读取CSV文件，支持多种编码格式
        import pandas as pd
        import chardet
        
        # 读取文件内容用于编码检测
        file_content = file.read()
        
        # 检测文件编码
        detected = chardet.detect(file_content)
        encoding = detected.get('encoding', 'utf-8') if detected and detected.get('confidence', 0) > 0.7 else 'utf-8'
        
        # 如果检测为GB系列编码，优先使用GB18030
        if encoding and encoding.upper().startswith('GB'):
            encoding = 'gb18030'
        
        try:
            # 尝试使用检测到的编码读取
            from io import StringIO
            file_content = file_content.decode(encoding)
            df = pd.read_csv(StringIO(file_content))
        except (UnicodeDecodeError, LookupError):
            # 如果检测失败，尝试常见编码
            for enc in ['utf-8', 'gb18030', 'gbk', 'gb2312', 'iso-8859-1']:
                try:
                    from io import StringIO
                    file_content = file_content.decode(enc)
                    df = pd.read_csv(StringIO(file_content))
                    break
                except:
                    continue
            else:
                return jsonify({'success': False, 'message': '文件编码无法识别，请确保文件为UTF-8或GBK编码'}), 400
        
        # 验证必填列
        required_cols = ['日期', '学校', '应到', '实到', '迟到', '旷工']
        missing_cols = [col for col in required_cols if col not in df.columns]
        if missing_cols:
            return jsonify({'success': False, 'message': f'缺少必填列: {", ".join(missing_cols)}'}), 400
        
        success_count = 0
        error_rows = []
        
        for idx, row in df.iterrows():
            row_num = idx + 2  # Excel行号（从2开始）
            try:
                # 获取数据
                date_str = str(row.get('日期', '')).strip()
                school = str(row.get('学校', '')).strip()
                
                # 数值字段处理，处理NaN值
                try:
                    expected_num = int(row.get('应到', 0))
                    actual_num = int(row.get('实到', 0))
                    late_num = int(row.get('迟到', 0))
                    absent_num = int(row.get('旷工', 0))
                except (ValueError, TypeError):
                    error_rows.append(f'第{row_num}行：数值字段格式错误')
                    continue
                
                # 验证必填字段
                if not date_str or not school:
                    error_rows.append(f'第{row_num}行：日期和学校不能为空')
                    continue
                
                # 解析日期
                try:
                    date = parse_date_flexible(date_str)
                    if not date:
                        error_rows.append(f'第{row_num}行：日期格式错误')
                        continue
                except:
                    error_rows.append(f'第{row_num}行：日期格式错误')
                    continue
                
                # 验证权限
                if not is_admin() and school != effective_school():
                    error_rows.append(f'第{row_num}行：无权为其他学校导入数据')
                    continue
                
                # 计算出勤状态（基于人数统计）
                if actual_num >= expected_num:
                    status = '出勤'
                elif actual_num == 0:
                    status = '缺勤'
                elif late_num > 0:
                    status = '迟到'
                else:
                    status = '出勤'  # 默认出勤
                
                # 生成备注信息
                remark = f"应到{expected_num}人，实到{actual_num}人，迟到{late_num}人，旷工{absent_num}人"
                
                # 创建出勤记录（使用汇总统计模式，不包含person_id字段）
                attendance = AttendanceReport(
                    date=date,
                    school=school,
                    should_count=expected_num,
                    actual_count=actual_num,
                    late_count=late_num,
                    absent_count=absent_num
                )
                db.session.add(attendance)
                success_count += 1
                
            except Exception as e:
                error_rows.append(f'第{row_num}行：{str(e)}')
        
        db.session.commit()
        
        # 记录操作日志
        log_action('attendance', 'batch_import', f'success={success_count}, errors={len(error_rows)}')
        
        return jsonify({
            'success': True,
            'message': f'导入完成：成功{success_count}条，失败{len(error_rows)}条',
            'success_count': success_count,
            'error_count': len(error_rows),
            'errors': error_rows[:10]  # 最多返回10个错误
        })
        
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/work-records/import-template', methods=['GET'])
@login_required
def work_records_import_template():
    try:
        import io, csv
        output = io.StringIO()
        w = csv.writer(output)
        w.writerow(['日期', '学校', '姓名', '项目', '角色', '目标量', '实际量', '时长'])
        w.writerow(['2025-11-01', '山东外贸职业技术学院', '张三', '打字任务', '打字员', 300, 280, 3.5])
        w.writerow(['2025/11/02', '山东外贸职业技术学院', '李四', '翻译任务', '翻译', 200, 210, 2.0])
        csv_data = '\ufeff' + output.getvalue()
        output.close()
        from flask import Response
        return Response(
            csv_data,
            mimetype='text/csv; charset=utf-8',
            headers={
                'Content-Disposition': "attachment; filename=work_records_template.csv; filename*=UTF-8''%E4%BD%9C%E4%B8%9A%E8%AE%B0%E5%BD%95%E5%AF%BC%E5%85%A5%E6%A8%A1%E6%9D%BF.csv"
            }
        )
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500


@app.route('/api/work-records/<int:record_id>', methods=['GET'])
def get_work_record(record_id):
    """获取单个作业记录"""
    try:
        record = WorkRecord.query.get_or_404(record_id)
        if get_session_user() and not is_admin():
            person = Person.query.get(record.person_id)
            if not person or (person.school or '') != current_school():
                return jsonify({'success': False, 'message': '无权访问其他学校数据'}), 403
        return jsonify({'success': True, 'data': record.to_dict()})
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500


@app.route('/api/work-records', methods=['POST'])
@login_required
def create_work_record():
    """添加作业记录"""
    try:
        data = request.get_json()
        
        # 验证必填字段
        if not data.get('date'):
            return jsonify({'success': False, 'message': '日期不能为空'}), 400
        if not data.get('person_id'):
            return jsonify({'success': False, 'message': '人员不能为空'}), 400
        
        # 解析日期
        try:
            record_date = datetime.strptime(data['date'], '%Y-%m-%d').date()
        except:
            return jsonify({'success': False, 'message': '日期格式错误'}), 400
        
        # 获取人员信息以确定小组和学校
        person = Person.query.get(data['person_id'])
        if not person:
            return jsonify({'success': False, 'message': '人员不存在'}), 400
        if not is_admin() and (person.school or '') != current_school():
            return jsonify({'success': False, 'message': '无权为其他学校人员创建记录'}), 403
        
        project = data.get('project', '').strip()
        role = data.get('role', '').strip()
        actual_amount = int(data.get('actual_amount', 0))
        
        # 自动计算积分
        points = calculate_points(
            work_date=record_date,
            project=project,
            role=role,
            actual_amount=actual_amount,
            school=person.school or ''
        )
        
        record = WorkRecord(
            date=record_date,
            person_id=data['person_id'],
            group_id=person.group_id,
            project=project,
            role=role,
            target_amount=int(data.get('target_amount', 0)),
            actual_amount=actual_amount,
            work_duration=float(data.get('work_duration', 0)),
            points=points  # 使用自动计算的积分
        )
        
        db.session.add(record)
        db.session.commit()
        
        return jsonify({'success': True, 'data': record.to_dict(), 'message': '添加成功'}), 201
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500


# ==================== 用户管理 API ====================

@app.route('/api/users', methods=['GET'])
@admin_required
def get_users():
    """获取用户列表（支持分页和搜索）"""
    try:
        page = request.args.get('page', 1, type=int)
        per_page = request.args.get('per_page', Config.ITEMS_PER_PAGE, type=int)
        search = request.args.get('search', '').strip()

        query = User.query
        if search:
            like = f"%{search}%"
            query = query.filter(
                (User.username.like(like)) | (User.name.like(like)) | (User.school.like(like))
            )

        pagination = query.order_by(User.id.desc()).paginate(page=page, per_page=per_page, error_out=False)
        return jsonify({
            'success': True,
            'data': [u.to_dict() for u in pagination.items],
            'pagination': {
                'page': page,
                'per_page': per_page,
                'total': pagination.total,
                'pages': pagination.pages
            }
        })
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500


@app.route('/api/users/<int:user_id>', methods=['GET'])
@admin_required
def get_user(user_id):
    try:
        user = User.query.get_or_404(user_id)
        return jsonify({'success': True, 'data': user.to_dict()})
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500


@app.route('/api/users', methods=['POST'])
@admin_required
def create_user():
    """创建用户"""
    try:
        data = request.get_json() if request.is_json else request.form.to_dict()
        username = (data.get('username') or '').strip()
        name = (data.get('name') or '').strip()
        school = (data.get('school') or '').strip()
        password = (data.get('password') or '').strip()

        if not username:
            return jsonify({'success': False, 'message': '账号不能为空'}), 400
        # 唯一性检查
        if User.query.filter_by(username=username).first():
            return jsonify({'success': False, 'message': '账号已存在'}), 400

        # 若未提供密码，则生成随机密码
        plain_password = ''
        if not password:
            alphabet = string.ascii_letters + string.digits
            plain_password = ''.join(secrets.choice(alphabet) for _ in range(10))
            ph = generate_password_hash(plain_password)
        else:
            ph = generate_password_hash(password)
        user = User(username=username, name=name, school=school, password_hash=ph)
        db.session.add(user)
        db.session.commit()
        resp = {'success': True, 'data': user.to_dict(), 'message': '创建成功'}
        if plain_password:
            resp['plain_password'] = plain_password
        return jsonify(resp), 201
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500


@app.route('/api/users/<int:user_id>', methods=['PUT'])
@admin_required
def update_user(user_id):
    """更新用户"""
    try:
        user = User.query.get_or_404(user_id)
        data = request.get_json() if request.is_json else request.form.to_dict()

        if 'username' in data:
            new_username = (data.get('username') or '').strip()
            if not new_username:
                return jsonify({'success': False, 'message': '账号不能为空'}), 400
            if new_username != user.username and User.query.filter_by(username=new_username).first():
                return jsonify({'success': False, 'message': '账号已存在'}), 400
            user.username = new_username

        if 'name' in data:
            user.name = (data.get('name') or '').strip()
        if 'school' in data:
            user.school = (data.get('school') or '').strip()
            
        # 处理现场负责人相关字段
        if 'onsite_leader' in data:
            user.onsite_leader = (data.get('onsite_leader') or '').strip()
        if 'email' in data:
            user.email = (data.get('email') or '').strip()
            
        # 处理销售负责人相关字段  
        if 'sales_leader' in data:
            user.sales_leader = (data.get('sales_leader') or '').strip()
        if 'sales_email' in data:
            user.sales_email = (data.get('sales_email') or '').strip()
            
        # 处理校方联系人列表
        if 'school_contacts' in data:
            import json
            school_contacts = data.get('school_contacts', [])
            if isinstance(school_contacts, list):
                user.school_contacts = json.dumps(school_contacts, ensure_ascii=False)
            else:
                user.school_contacts = json.dumps([], ensure_ascii=False)

        # 可选密码修改：仅当提供非空密码时更新哈希
        if 'password' in data:
            new_password = (data.get('password') or '').strip()
            if new_password:
                user.password_hash = generate_password_hash(new_password)

        db.session.commit()
        return jsonify({'success': True, 'data': user.to_dict(), 'message': '更新成功'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500


@app.route('/api/users/<int:user_id>', methods=['DELETE'])
@admin_required
def delete_user(user_id):
    """删除用户"""
    try:
        user = User.query.get_or_404(user_id)
        db.session.delete(user)
        db.session.commit()
        return jsonify({'success': True, 'message': '删除成功'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500


# 账户禁用：清空密码哈希（不可登录）
@app.route('/api/users/<int:user_id>/disable', methods=['POST'])
@admin_required
def disable_user(user_id):
    try:
        user = User.query.get_or_404(user_id)
        user.password_hash = ''
        db.session.commit()
        return jsonify({'success': True, 'message': '账户已禁用', 'data': user.to_dict()})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500


# 重置/启用账户：设置新密码（若未提供则随机生成），返回明文以便复制
@app.route('/api/users/<int:user_id>/reset-password', methods=['POST'])
@admin_required
def admin_reset_user_password(user_id):
    try:
        user = User.query.get_or_404(user_id)
        data = request.get_json() if request.is_json else request.form.to_dict()
        new_password = (data.get('password') or '').strip()
        plain_password = new_password
        if not new_password:
            alphabet = string.ascii_letters + string.digits
            plain_password = ''.join(secrets.choice(alphabet) for _ in range(10))
        user.password_hash = generate_password_hash(plain_password)
        db.session.commit()
        return jsonify({'success': True, 'message': '密码已重置', 'data': user.to_dict(), 'plain_password': plain_password})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500


# 普通用户自助修改密码：需提供旧密码与新密码
@app.route('/api/auth/reset-password', methods=['POST'])
@login_required
def user_reset_own_password():
    try:
        u = get_session_user()
        if not u or u.get('role') == 'admin':
            return jsonify({'success': False, 'message': '管理员请在用户管理中重置密码'}), 400
        data = request.get_json() if request.is_json else request.form.to_dict()
        old_password = (data.get('old_password') or '').strip()
        new_password = (data.get('new_password') or '').strip()
        if not old_password or not new_password:
            return jsonify({'success': False, 'message': '旧密码和新密码均不能为空'}), 400
        user = User.query.filter_by(username=u.get('username')).first()
        if not user or not user.password_hash or not check_password_hash(user.password_hash, old_password):
            return jsonify({'success': False, 'message': '旧密码不正确或账户状态异常'}), 400
        user.password_hash = generate_password_hash(new_password)
        db.session.commit()
        return jsonify({'success': True, 'message': '密码已更新'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500

# ==================== 工具与字典数据 API ====================
@app.route('/api/schools', methods=['GET'])
@admin_required
def get_schools():
    """返回系统中出现过的学校去重列表（仅管理员）"""
    try:
        schools = set()
        # 从用户、人员、小组三张表收集学校，去除空值
        user_schools = db.session.query(User.school).distinct().all()
        person_schools = db.session.query(Person.school).distinct().all()
        group_schools = db.session.query(Group.school).distinct().all()
        for row in user_schools + person_schools + group_schools:
            val = (row[0] or '').strip()
            if val:
                schools.add(val)
        data = sorted(list(schools))
        return jsonify({'success': True, 'data': data})
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500

# ==================== 邮件联系人管理 API ====================
@app.route('/api/email-contacts', methods=['GET'])
@admin_required
def get_email_contacts():
    """获取邮件联系人列表（仅管理员）"""
    try:
        from models import EmailContact
        page = int(request.args.get('page', 1))
        per_page = int(request.args.get('per_page', 20))
        school = request.args.get('school', '').strip()
        
        query = EmailContact.query
        if school:
            query = query.filter(EmailContact.school == school)
        
        pagination = query.order_by(EmailContact.created_at.desc()).paginate(
            page=page, per_page=per_page, error_out=False
        )
        
        data = [contact.to_dict() for contact in pagination.items]
        
        # 返回与其他API一致的结构
        return jsonify({
            'success': True,
            'data': data,
            'pagination': {
                'total': pagination.total,
                'page': page,
                'per_page': per_page,
                'pages': pagination.pages
            }
        })
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/email-contacts', methods=['POST'])
@admin_required
def create_email_contact():
    """创建邮件联系人（仅管理员）"""
    try:
        from models import EmailContact
        data = request.get_json() if request.is_json else request.form.to_dict()
        
        name = data.get('name', '').strip()
        email = data.get('email', '').strip()
        school = data.get('school', '').strip()
        recipient_type = data.get('recipient_type', 'to').strip()
        
        if not name or not email:
            return jsonify({'success': False, 'message': '姓名和邮箱为必填项'}), 400
        
        if recipient_type not in ['to', 'cc']:
            return jsonify({'success': False, 'message': '收件类型必须为 to 或 cc'}), 400
        
        contact = EmailContact(
            name=name,
            email=email,
            school=school,
            recipient_type=recipient_type,
            department=data.get('department', '').strip(),
            position=data.get('position', '').strip(),
            created_by=get_session_user().get('id') if get_session_user() else None
        )
        
        db.session.add(contact)
        db.session.commit()
        
        return jsonify({'success': True, 'data': contact.to_dict(), 'message': '创建成功'})
    except Exception as e:
        db.session.rollback()
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/email-contacts/<int:contact_id>', methods=['PUT'])
@admin_required
def update_email_contact(contact_id):
    """更新邮件联系人（仅管理员）"""
    try:
        from models import EmailContact
        contact = EmailContact.query.get_or_404(contact_id)
        data = request.get_json() if request.is_json else request.form.to_dict()
        
        if 'name' in data:
            name = data['name'].strip()
            if not name:
                return jsonify({'success': False, 'message': '姓名不能为空'}), 400
            contact.name = name
        
        if 'email' in data:
            email = data['email'].strip()
            if not email:
                return jsonify({'success': False, 'message': '邮箱不能为空'}), 400
            contact.email = email
        
        if 'school' in data:
            contact.school = data['school'].strip()
        
        if 'recipient_type' in data:
            recipient_type = data['recipient_type'].strip()
            if recipient_type not in ['to', 'cc']:
                return jsonify({'success': False, 'message': '收件类型必须为 to 或 cc'}), 400
            contact.recipient_type = recipient_type
        
        if 'department' in data:
            contact.department = data['department'].strip()
        
        if 'position' in data:
            contact.position = data['position'].strip()
        
        db.session.commit()
        return jsonify({'success': True, 'data': contact.to_dict(), 'message': '更新成功'})
    except Exception as e:
        db.session.rollback()
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/email-contacts/<int:contact_id>', methods=['DELETE'])
@admin_required
def delete_email_contact(contact_id):
    """删除邮件联系人（仅管理员）"""
    try:
        from models import EmailContact
        contact = EmailContact.query.get_or_404(contact_id)
        db.session.delete(contact)
        db.session.commit()
        return jsonify({'success': True, 'message': '删除成功'})
    except Exception as e:
        db.session.rollback()
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/email-contacts/<int:contact_id>/toggle-status', methods=['PUT'])
@admin_required
def toggle_email_contact_status(contact_id):
    """切换邮件联系人启用/禁用状态（仅管理员）"""
    try:
        from models import EmailContact
        contact = EmailContact.query.get_or_404(contact_id)
        contact.is_active = not contact.is_active
        db.session.commit()
        status_text = '启用' if contact.is_active else '禁用'
        return jsonify({
            'success': True, 
            'data': contact.to_dict(), 
            'message': f'联系人已{status_text}'
        })
    except Exception as e:
        db.session.rollback()
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'message': str(e)}), 500


@app.route('/api/work-records/<int:record_id>', methods=['PUT'])
@login_required
def update_work_record(record_id):
    """更新作业记录"""
    try:
        record = WorkRecord.query.get_or_404(record_id)
        # 普通用户仅能修改本校人员的记录
        if not is_admin():
            person = Person.query.get(record.person_id)
            if not person or (person.school or '') != current_school():
                return jsonify({'success': False, 'message': '无权修改其他学校数据'}), 403
        data = request.get_json()
        
        # 记录更新前的值，用于积分重算
        need_recalc_points = False
        
        if 'date' in data:
            try:
                record.date = datetime.strptime(data['date'], '%Y-%m-%d').date()
                need_recalc_points = True
            except:
                return jsonify({'success': False, 'message': '日期格式错误'}), 400
        
        if 'person_id' in data:
            person = Person.query.get(data['person_id'])
            if not person:
                return jsonify({'success': False, 'message': '人员不存在'}), 400
            if not is_admin() and (person.school or '') != current_school():
                return jsonify({'success': False, 'message': '无权将记录关联到其他学校人员'}), 403
            record.person_id = data['person_id']
            record.group_id = person.group_id
            need_recalc_points = True
        
        if 'project' in data:
            record.project = data['project'].strip()
            need_recalc_points = True
        if 'role' in data:
            record.role = data['role'].strip()
            need_recalc_points = True
        if 'target_amount' in data:
            record.target_amount = int(data.get('target_amount', 0))
        if 'actual_amount' in data:
            record.actual_amount = int(data.get('actual_amount', 0))
            need_recalc_points = True
        if 'work_duration' in data:
            record.work_duration = float(data.get('work_duration', 0))
        
        # 如果任何影响积分计算的字段发生变化，重新计算积分
        if need_recalc_points:
            person = Person.query.get(record.person_id)
            if person:
                record.points = calculate_points(
                    work_date=record.date,
                    project=record.project or '',
                    role=record.role or '',
                    actual_amount=record.actual_amount,
                    school=person.school or ''
                )
        
        db.session.commit()
        return jsonify({'success': True, 'data': record.to_dict(), 'message': '更新成功'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500


@app.route('/api/work-records/<int:record_id>', methods=['DELETE'])
@login_required
def delete_work_record(record_id):
    """删除作业记录"""
    try:
        record = WorkRecord.query.get_or_404(record_id)
        if not is_admin():
            person = Person.query.get(record.person_id)
            if not person or (person.school or '') != current_school():
                return jsonify({'success': False, 'message': '无权删除其他学校数据'}), 403
        db.session.delete(record)
        db.session.commit()
        return jsonify({'success': True, 'message': '删除成功'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500


@app.route('/api/work-records/batch-delete', methods=['POST'])
@login_required
def batch_delete_work_records():
    """批量删除作业记录"""
    try:
        data = request.get_json()
        record_ids = data.get('ids', [])
        
        if not record_ids:
            return jsonify({'success': False, 'message': '请选择要删除的记录'}), 400
        
        if is_admin():
            deleted_count = WorkRecord.query.filter(WorkRecord.id.in_(record_ids)).delete(synchronize_session=False)
        else:
            eff_school = (current_school() or (app.config.get('DEFAULT_SCHOOL') or '').strip())
            allowed = db.session.query(WorkRecord.id).join(Person, WorkRecord.person_id == Person.id).filter(Person.school == eff_school, WorkRecord.id.in_(record_ids)).all()
            allowed_ids = [rid for (rid,) in allowed]
            if not allowed_ids:
                return jsonify({'success': False, 'message': '无可删除的记录（学校不匹配）'}), 400
            deleted_count = WorkRecord.query.filter(WorkRecord.id.in_(allowed_ids)).delete(synchronize_session=False)
        db.session.commit()
        
        return jsonify({'success': True, 'message': f'成功删除 {deleted_count} 条记录'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500


@app.route('/api/work-records/batch-import', methods=['POST'])
@login_required
def batch_import_work_records():
    """批量导入作业记录（支持Excel/CSV）"""
    try:
        if 'file' not in request.files:
            return jsonify({'success': False, 'message': '请选择文件'}), 400
        
        file = request.files['file']
        if file.filename == '':
            return jsonify({'success': False, 'message': '请选择文件'}), 400
        
        # 读取文件（CSV做多编码兼容）
        filename = file.filename.lower()
        if filename.endswith('.csv'):
            import io
            content = file.read()
            if not content:
                return jsonify({'success': False, 'message': '文件为空'}), 400
            df = None
            last_err = None
            for enc in ['utf-8', 'utf-8-sig', 'gbk', 'cp936', 'gb2312', 'utf-16', 'utf-16le', 'utf-16be']:
                try:
                    text = content.decode(enc)
                    df = pd.read_csv(io.StringIO(text), sep=None, engine='python')
                    break
                except Exception as e:
                    last_err = e
            if df is None:
                try:
                    import chardet
                    detected = chardet.detect(content)
                    enc = (detected.get('encoding') or '').lower()
                    if enc:
                        text = content.decode(enc, errors='replace')
                        df = pd.read_csv(io.StringIO(text), sep=None, engine='python')
                except Exception as e:
                    last_err = e
            if df is None:
                return jsonify({'success': False, 'message': f'无法识别CSV编码，请保存为UTF-8或GBK后重试。详细错误：{last_err}'}), 400
        elif filename.endswith(('.xlsx', '.xls')):
            df = pd.read_excel(file)
        else:
            return jsonify({'success': False, 'message': '不支持的文件格式，请上传Excel或CSV文件'}), 400
        
        def pick_col(primary, *alts):
            cols = list(df.columns)
            for c in (primary,) + alts:
                if c in cols:
                    return c
            return None
        col_date = pick_col('日期')
        col_name = pick_col('姓名')
        col_school = pick_col('学校')
        col_project = pick_col('项目')
        col_role = pick_col('角色')
        col_target = pick_col('目标量', '目标作业量')
        col_actual = pick_col('实际量', '实际作业量')
        col_duration = pick_col('时长', '作业时长')
        col_points = pick_col('积分')
        core_missing = [n for n,c in [('日期',col_date),('姓名',col_name),('项目',col_project),('目标量/目标作业量',col_target),('实际量/实际作业量',col_actual)] if not c]
        if core_missing:
            return jsonify({'success': False, 'message': '缺少必需的列：' + ', '.join(core_missing)}), 400
        
        errors = []
        success_count = 0
        
        for index, row in df.iterrows():
            try:
                # 解析日期（弹性解析）
                record_date = parse_date_flexible(row.get(col_date))
                if not record_date:
                    errors.append(f'第{index+2}行：日期格式错误或为空')
                    continue
                
                # 查找人员
                person_name = str(row.get(col_name, '')).strip()
                school_val = (str(row.get(col_school, '')).strip() if col_school else '')
                if school_val:
                    person = Person.query.filter(Person.name == person_name, Person.school == school_val).first()
                else:
                    person = Person.query.filter_by(name=person_name).first()
                if not person:
                    if school_val:
                        errors.append(f'第{index+2}行：人员"{person_name}"（学校：{school_val}）不存在')
                    else:
                        errors.append(f'第{index+2}行：人员"{person_name}"不存在')
                    continue
                # 非管理员仅允许导入本校人员记录（空学校回退默认学校），并在人员学校为空时按模板/当前学校补齐
                if not is_admin():
                    eff_school = (current_school() or (app.config.get('DEFAULT_SCHOOL') or '').strip())
                    exp_school = (school_val or eff_school)
                    if exp_school and exp_school != eff_school:
                        errors.append(f'第{index+2}行：模板学校（{exp_school}）与当前学校（{eff_school}）不一致')
                        continue
                    ps = (person.school or '').strip()
                    if not ps:
                        # 补齐为空的人员学校为当前学校
                        person.school = eff_school
                    elif ps != eff_school:
                        errors.append(f'第{index+2}行：人员学校（{ps}）与当前学校（{eff_school}）不一致')
                        continue
                
                # 创建记录
                project = str(row.get(col_project, '')).strip()
                role = str(row.get(col_role, '')).strip() if col_role else ''
                actual_amount = int(row.get(col_actual, 0) or 0)
                
                # 自动计算积分
                points = calculate_points(
                    work_date=record_date,
                    project=project,
                    role=role,
                    actual_amount=actual_amount,
                    school=person.school or ''
                )
                
                record = WorkRecord(
                    date=record_date,
                    person_id=person.id,
                    group_id=person.group_id,
                    project=project,
                    role=role,
                    target_amount=int(row.get(col_target, 0) or 0),
                    actual_amount=actual_amount,
                    work_duration=float(row.get(col_duration, 0) or 0) if col_duration else 0.0,
                    points=points  # 使用自动计算的积分
                )
                
                db.session.add(record)
                success_count += 1
            except Exception as e:
                errors.append(f'第{index+2}行：{str(e)}')
        
        db.session.commit()
        
        return jsonify({
            'success': True,
            'message': f'导入完成：成功 {success_count} 条，失败 {len(errors)} 条',
            'success_count': success_count,
            'error_count': len(errors),
            'errors': errors[:10]
        })
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': f'导入失败：{str(e)}'}), 500


@app.route('/api/work-records/batch-save', methods=['POST'])
@login_required
def batch_save_work_records():
    try:
        data = request.get_json() or {}
        records = data.get('records', [])
        if not isinstance(records, list) or not records:
            return jsonify({'success': False, 'message': '请至少填写1行数据'}), 400

        errors = []
        success_count = 0

        for idx, item in enumerate(records):
            try:
                record_date = parse_date_flexible(item.get('date'))
                if not record_date:
                    errors.append(f'第{idx+1}行：日期格式错误或为空')
                    continue

                person_name = str(item.get('person_name', '')).strip()
                if not person_name:
                    errors.append(f'第{idx+1}行：人员姓名为空')
                    continue

                school_val = (str(item.get('school', '')).strip() if item.get('school') is not None else '')
                person = None
                if school_val:
                    person = Person.query.filter(Person.name == person_name, Person.school == school_val).first()
                if not person:
                    person = Person.query.filter_by(name=person_name).first()
                if not person:
                    if school_val:
                        errors.append(f'第{idx+1}行：人员"{person_name}"（学校：{school_val}）不存在')
                    else:
                        errors.append(f'第{idx+1}行：人员"{person_name}"不存在')
                    continue

                if not is_admin():
                    eff_school = (current_school() or (app.config.get('DEFAULT_SCHOOL') or '').strip())
                    exp_school = (school_val or eff_school)
                    if exp_school and exp_school != eff_school:
                        errors.append(f'第{idx+1}行：学校（{exp_school}）与当前学校（{eff_school}）不一致')
                        continue
                    ps = (person.school or '').strip()
                    if not ps:
                        person.school = eff_school
                    elif ps != eff_school:
                        errors.append(f'第{idx+1}行：人员学校（{ps}）与当前学校（{eff_school}）不一致')
                        continue

                project = str(item.get('project', '')).strip()
                role = str(item.get('role', '')).strip()
                actual_amount = int(item.get('actual_amount', 0) or 0)
                
                # 自动计算积分
                points = calculate_points(
                    work_date=record_date,
                    project=project,
                    role=role,
                    actual_amount=actual_amount,
                    school=person.school or ''
                )
                
                record = WorkRecord(
                    date=record_date,
                    person_id=person.id,
                    group_id=person.group_id,
                    project=project,
                    role=role,
                    target_amount=int(item.get('target_amount', 0) or 0),
                    actual_amount=actual_amount,
                    work_duration=float(item.get('work_duration', 0) or 0),
                    points=points  # 使用自动计算的积分
                )
                db.session.add(record)
                success_count += 1
            except Exception as e:
                errors.append(f'第{idx+1}行：{str(e)}')

        db.session.commit()
        return jsonify({
            'success': True,
            'message': f'保存完成：成功 {success_count} 条，失败 {len(errors)} 条',
            'success_count': success_count,
            'error_count': len(errors),
            'errors': errors[:10]
        })
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': f'保存失败：{str(e)}'}), 500


# ==================== 数据统计 API ====================

@app.route('/api/statistics/dashboard', methods=['GET'])
def get_dashboard_statistics():
    """获取大屏统计数据"""
    try:
        # 日期范围过滤
        start_date = request.args.get('start_date', '').strip()
        end_date = request.args.get('end_date', '').strip()
        start = None
        end = None
        if start_date:
            try:
                start = datetime.strptime(start_date, '%Y-%m-%d').date()
            except:
                start = None
        if end_date:
            try:
                end = datetime.strptime(end_date, '%Y-%m-%d').date()
            except:
                end = None
        wr_filters = []
        if start:
            wr_filters.append(WorkRecord.date >= start)
        if end:
            wr_filters.append(WorkRecord.date <= end)
        # 只统计"制作"角色的数据
        wr_filters.append(WorkRecord.role == '制作')

        # 学校范围过滤：优先使用查询参数，其次使用会话中的学校
        # 管理员若提供 school 参数或其会话包含学校，同样应用过滤；匿名访问可通过 ?school= 指定
        school_param = (request.args.get('school') or '').strip()
        school_session = (current_school() or '').strip() if get_session_user() else ''
        default_school = (app.config.get('DEFAULT_SCHOOL') or '').strip()
        school = school_param or school_session or default_school

        # 整体作业量统计（同时按人员与小组学校过滤）
        total_target_q = db.session.query(db.func.sum(WorkRecord.target_amount))
        total_actual_q = db.session.query(db.func.sum(WorkRecord.actual_amount))
        # 学校过滤通过关联 Person 与 Group 双重限定
        if school:
            total_target_q = total_target_q\
                .join(Person, Person.id == WorkRecord.person_id)\
                .join(Group, Group.id == WorkRecord.group_id)\
                .filter(Person.school == school, Group.school == school)
            total_actual_q = total_actual_q\
                .join(Person, Person.id == WorkRecord.person_id)\
                .join(Group, Group.id == WorkRecord.group_id)\
                .filter(Person.school == school, Group.school == school)
        if wr_filters:
            total_target_q = total_target_q.filter(*wr_filters)
            total_actual_q = total_actual_q.filter(*wr_filters)
        total_target = total_target_q.scalar() or 0
        total_actual = total_actual_q.scalar() or 0
        completion_rate = (total_actual / total_target * 100) if total_target > 0 else 0
        
        # 小组作业量统计（包含头像，同时按人员与小组学校过滤）
        group_stats_q = db.session.query(
            Group.id,
            Group.name,
            Group.slogan.label('slogan'),
            Group.avatar.label('avatar'),
            db.func.sum(WorkRecord.target_amount).label('target'),
            db.func.sum(WorkRecord.actual_amount).label('actual')
        ).join(WorkRecord, Group.id == WorkRecord.group_id)
        # 仅统计本校人员的作业量，且小组也必须属于本校
        group_stats_q = group_stats_q.join(Person, Person.id == WorkRecord.person_id)
        if school:
            group_stats_q = group_stats_q.filter(Person.school == school, Group.school == school)
        if wr_filters:
            group_stats_q = group_stats_q.filter(*wr_filters)
        group_stats = group_stats_q\
         .group_by(Group.id, Group.name, Group.slogan, Group.avatar)\
         .order_by(db.func.sum(WorkRecord.actual_amount).desc())\
         .all()

        # 计算每组内人员贡献Top3（同时按人员与小组学校过滤）
        per_group_person_q = db.session.query(
            Group.id.label('group_id'),
            Person.id.label('person_id'),
            Person.name.label('person_name'),
            db.func.sum(WorkRecord.actual_amount).label('actual_sum')
        ).join(WorkRecord, Person.id == WorkRecord.person_id)\
         .outerjoin(Group, Person.group_id == Group.id)
        if school:
            per_group_person_q = per_group_person_q.filter(Person.school == school, Group.school == school)
        if wr_filters:
            per_group_person_q = per_group_person_q.filter(*wr_filters)
        per_group_person = per_group_person_q\
         .group_by(Group.id, Person.id, Person.name)\
         .all()

        group_total_actual = {g.id: int(g.actual or 0) for g in group_stats}
        from collections import defaultdict
        contrib_map = defaultdict(list)
        for row in per_group_person:
            if row.group_id is None:
                continue
            contrib_map[row.group_id].append({
                'id': row.person_id,
                'name': row.person_name or '—',
                'count': int(row.actual_sum or 0)
            })

        # 为每组取Top3并计算占比
        group_contributors = {}
        for gid, persons in contrib_map.items():
            persons_sorted = sorted(persons, key=lambda x: x['count'], reverse=True)[:3]
            total = group_total_actual.get(gid, 0)
            for p in persons_sorted:
                p['pct'] = round((p['count'] / total * 100), 1) if total > 0 else 0
            group_contributors[gid] = persons_sorted
        
        # 人员作业量TOP 3（包含头像，同时按人员与小组学校过滤）
        # 修改：按目标完成度优先排序，无目标量时按作业量降序
        top_persons_q = db.session.query(
            Person.id,
            Person.name,
            Group.name.label('group_name'),
            Person.avatar.label('avatar'),
            db.func.sum(WorkRecord.actual_amount).label('total_actual'),
            db.func.sum(WorkRecord.target_amount).label('total_target')
        ).join(WorkRecord, Person.id == WorkRecord.person_id)\
         .outerjoin(Group, Person.group_id == Group.id)
        if school:
            top_persons_q = top_persons_q.filter(Person.school == school, Group.school == school)
        if wr_filters:
            top_persons_q = top_persons_q.filter(*wr_filters)
        all_top_persons = top_persons_q\
         .group_by(Person.id, Person.name, Group.name, Person.avatar)\
         .all()
        
        # 计算完成度并排序：优先按完成度降序，无目标量时按作业量降序
        def calc_completion_rate(actual, target):
            if target and target > 0:
                return (actual or 0) / target
            return 0
        
        top_persons_list = []
        for p in all_top_persons:
            actual = p.total_actual or 0
            target = p.total_target or 0
            completion = calc_completion_rate(actual, target)
            top_persons_list.append({
                'id': p.id,
                'name': p.name,
                'group_name': p.group_name or '',
                'avatar': p.avatar or '',
                'total': int(actual),
                'target': int(target),
                'completion_rate': round(completion * 100, 1)
            })
        
        # 排序：优先按完成度降序，完成度相同时按作业量降序
        top_persons_list.sort(key=lambda x: (x['completion_rate'], x['total']), reverse=True)
        top_persons = top_persons_list[:3]
        
        # 人员积分排行（包含头像；无记录视为0分；同时按人员与小组学校过滤）
        join_cond = (Person.id == WorkRecord.person_id)
        if start:
            join_cond = and_(join_cond, WorkRecord.date >= start)
        if end:
            join_cond = and_(join_cond, WorkRecord.date <= end)
        # 只统计"制作"角色的数据
        join_cond = and_(join_cond, WorkRecord.role == '制作')
        person_points_q = db.session.query(
            Person.id,
            Person.name,
            Person.avatar.label('avatar'),
            db.func.coalesce(db.func.sum(WorkRecord.points), 0).label('total_points')
        ).outerjoin(WorkRecord, join_cond)\
         .outerjoin(Group, Person.group_id == Group.id)
        if school:
            person_points_q = person_points_q.filter(Person.school == school, Group.school == school)
        person_points = person_points_q\
         .group_by(Person.id, Person.name, Person.avatar)\
         .order_by(db.func.coalesce(db.func.sum(WorkRecord.points), 0).desc())\
         .all()

        # 人员作业量及目标完成度（全部人员；同时按人员与小组学校过滤；按作业量降序）
        people_progress_q = db.session.query(
            Person.id,
            Person.name,
            Group.name.label('group_name'),
            db.func.sum(WorkRecord.actual_amount).label('actual_sum'),
            db.func.sum(WorkRecord.target_amount).label('target_sum')
        ).join(WorkRecord, Person.id == WorkRecord.person_id)\
         .outerjoin(Group, Person.group_id == Group.id)
        if school:
            people_progress_q = people_progress_q.filter(Person.school == school, Group.school == school)
        if wr_filters:
            people_progress_q = people_progress_q.filter(*wr_filters)
        people_progress = people_progress_q\
         .group_by(Person.id, Person.name, Group.name)\
         .order_by(db.func.sum(WorkRecord.actual_amount).desc())\
         .all()
        
        return jsonify({
            'success': True,
            'data': {
                'overall': {
                    'target': int(total_target),
                    'actual': int(total_actual),
                    'completion_rate': round(completion_rate, 1)
                },
                'groups': [
                    {
                        'id': g.id,
                        'name': g.name,
                        'slogan': g.slogan or '',
                        'avatar': g.avatar or '',
                        'target': int(g.target or 0),
                        'actual': int(g.actual or 0),
                        'contributors': group_contributors.get(g.id, [])
                    }
                    for g in group_stats
                ],
                'top_persons': top_persons,
                'person_points': [
                    {
                        'id': p.id,
                        'name': p.name,
                        'avatar': p.avatar or '',
                        'points': int(p.total_points or 0)
                    }
                    for p in person_points
                ],
                'people_progress': [
                    {
                        'id': p.id,
                        'name': p.name,
                        'group_name': p.group_name or '',
                        'actual': int(p.actual_sum or 0),
                        'target': int(p.target_sum or 0)
                    }
                    for p in people_progress
                ]
            }
        })
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500
(lambda: event.listens_for(Engine, "connect")(lambda conn, rec: conn.cursor().execute("PRAGMA foreign_keys=ON").close()) if str(app.config.get('SQLALCHEMY_DATABASE_URI','')).startswith('sqlite') else None)()

LOSS_TYPES = ['培训','停产','请假','调休','空产','返修','停电','断网','平台问题','考试','上课','其他']

@app.route('/api/loss', methods=['GET'])
@login_required
def loss_list():
    try:
        page = request.args.get('page', 1, type=int)
        per_page = request.args.get('per_page', Config.ITEMS_PER_PAGE, type=int)
        start_date = request.args.get('start_date', '').strip()
        end_date = request.args.get('end_date', '').strip()
        school = (request.args.get('school') or '').strip()
        person_name = (request.args.get('person_name') or '').strip()
        type_ = (request.args.get('type') or '').strip()
        q = LossRecord.query
        if not is_admin():
            q = q.filter(LossRecord.school == effective_school())
        elif school:
            q = q.filter(LossRecord.school == school)
        if person_name:
            q = q.filter(LossRecord.person_name.like(f'%{person_name}%'))
        if type_:
            q = q.filter(LossRecord.type == type_)
        if start_date:
            s = parse_date_flexible(start_date)
            if s:
                q = q.filter(LossRecord.date >= s)
        if end_date:
            e = parse_date_flexible(end_date)
            if e:
                q = q.filter(LossRecord.date <= e)
        p = q.order_by(LossRecord.date.desc(), LossRecord.id.desc()).paginate(page=page, per_page=per_page, error_out=False)
        return jsonify({'success': True, 'data': [r.to_dict() for r in p.items], 'pagination': {'page': page, 'per_page': per_page, 'total': p.total, 'pages': p.pages}})
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/loss', methods=['POST'])
@login_required
def loss_create():
    try:
        data = request.get_json() if request.is_json else request.form.to_dict()
        d = parse_date_flexible(data.get('date'))
        if not d:
            return jsonify({'success': False, 'message': '日期格式错误'}), 400
        school = (data.get('school') or '').strip()
        if not is_admin():
            school = effective_school()
        if not school:
            return jsonify({'success': False, 'message': '学校不能为空'}), 400
        name = (data.get('person_name') or '').strip()
        if not name:
            return jsonify({'success': False, 'message': '人员姓名不能为空'}), 400
        type_ = (data.get('type') or '').strip()
        if type_ not in LOSS_TYPES:
            return jsonify({'success': False, 'message': '类型不合法'}), 400
        try:
            days = float(data.get('person_days', 0))
        except:
            return jsonify({'success': False, 'message': '人天必须为数字'}), 400
        if days < 0:
            return jsonify({'success': False, 'message': '人天必须≥0'}), 400
        detail = (data.get('detail') or '').strip()
        if type_ == '其他' and not detail:
            return jsonify({'success': False, 'message': '类型为其他时必须填写详细说明'}), 400
        if len(detail) > 200:
            return jsonify({'success': False, 'message': '详细说明不超过200字'}), 400
        r = LossRecord(date=d, school=school, person_name=name, type=type_, person_days=round(days, 1), detail=detail)
        db.session.add(r)
        db.session.commit()
        log_action('loss','create',f'id={r.id}')
        return jsonify({'success': True, 'data': r.to_dict(), 'message': '创建成功'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/loss/<int:rid>', methods=['PUT'])
@login_required
def loss_update(rid):
    try:
        r = LossRecord.query.get_or_404(rid)
        if not is_admin() and r.school != effective_school():
            return jsonify({'success': False, 'message': '无权修改其他学校数据'}), 403
        data = request.get_json() if request.is_json else request.form.to_dict()
        if 'date' in data:
            d = parse_date_flexible(data.get('date'))
            if d:
                r.date = d
        if 'school' in data and is_admin():
            r.school = (data.get('school') or '').strip() or r.school
        if 'person_name' in data:
            r.person_name = (data.get('person_name') or '').strip() or r.person_name
        if 'type' in data:
            t = (data.get('type') or '').strip()
            if t in LOSS_TYPES:
                r.type = t
        if 'person_days' in data:
            try:
                ds = float(data.get('person_days', 0))
            except:
                return jsonify({'success': False, 'message': '人天必须为数字'}), 400
            if ds < 0:
                return jsonify({'success': False, 'message': '人天必须≥0'}), 400
            r.person_days = round(ds, 1)
        if 'detail' in data:
            det = (data.get('detail') or '').strip()
            if len(det) > 200:
                return jsonify({'success': False, 'message': '详细说明不超过200字'}), 400
            r.detail = det
        if r.type == '其他' and not r.detail:
            return jsonify({'success': False, 'message': '类型为其他时必须填写详细说明'}), 400
        db.session.commit()
        log_action('loss','update',f'id={r.id}')
        return jsonify({'success': True, 'data': r.to_dict(), 'message': '更新成功'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/loss/<int:rid>', methods=['DELETE'])
@login_required
def loss_delete(rid):
    try:
        r = LossRecord.query.get_or_404(rid)
        if not is_admin() and r.school != effective_school():
            return jsonify({'success': False, 'message': '无权删除其他学校数据'}), 403
        db.session.delete(r)
        db.session.commit()
        log_action('loss','delete',f'id={rid}')
        return jsonify({'success': True, 'message': '删除成功'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/loss/batch-save', methods=['POST'])
@login_required
def batch_save_loss_records():
    """损耗统计在线表格批量保存"""
    try:
        data = request.get_json() or {}
        records = data.get('records', [])
        if not isinstance(records, list) or not records:
            return jsonify({'success': False, 'message': '请至少填写1行数据'}), 400

        errors = []
        success_count = 0

        for idx, item in enumerate(records):
            try:
                record_date = parse_date_flexible(item.get('date'))
                if not record_date:
                    errors.append(f'第{idx+1}行：日期格式错误或为空')
                    continue

                person_name = str(item.get('person_name', '')).strip()
                if not person_name:
                    errors.append(f'第{idx+1}行：人员姓名为空')
                    continue

                type_ = str(item.get('type', '')).strip()
                if type_ not in LOSS_TYPES:
                    errors.append(f'第{idx+1}行：类型不合法')
                    continue

                try:
                    person_days = float(item.get('person_days', 0) or 0)
                except:
                    errors.append(f'第{idx+1}行：人天必须为数字')
                    continue

                if person_days < 0:
                    errors.append(f'第{idx+1}行：人天必须≥0')
                    continue

                detail = str(item.get('detail', '')).strip()
                if type_ == '其他' and not detail:
                    errors.append(f'第{idx+1}行：类型为其他时必须填写详细说明')
                    continue

                if len(detail) > 200:
                    errors.append(f'第{idx+1}行：详细说明不超过200字')
                    continue

                school = str(item.get('school', '')).strip()
                if not is_admin():
                    school = effective_school()
                if not school:
                    errors.append(f'第{idx+1}行：学校不能为空')
                    continue

                record = LossRecord(
                    date=record_date,
                    school=school,
                    person_name=person_name,
                    type=type_,
                    person_days=round(person_days, 1),
                    detail=detail
                )
                db.session.add(record)
                success_count += 1
            except Exception as e:
                errors.append(f'第{idx+1}行：{str(e)}')

        db.session.commit()
        return jsonify({
            'success': True,
            'message': f'保存完成：成功 {success_count} 条，失败 {len(errors)} 条',
            'success_count': success_count,
            'error_count': len(errors),
            'errors': errors[:10]
        })
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': f'保存失败：{str(e)}'}), 500

@app.route('/api/loss/stats', methods=['GET'])
@login_required
def loss_stats():
    try:
        start_date = request.args.get('start_date', '').strip()
        end_date = request.args.get('end_date', '').strip()
        school = (request.args.get('school') or '').strip()
        q = db.session.query(LossRecord.school, LossRecord.type, db.func.sum(LossRecord.person_days).label('days'))
        if not is_admin():
            q = q.filter(LossRecord.school == effective_school())
        elif school:
            q = q.filter(LossRecord.school == school)
        if start_date:
            s = parse_date_flexible(start_date)
            if s:
                q = q.filter(LossRecord.date >= s)
        if end_date:
            e = parse_date_flexible(end_date)
            if e:
                q = q.filter(LossRecord.date <= e)
        rows = q.group_by(LossRecord.school, LossRecord.type).all()
        data = [{'school': r[0], 'type': r[1], 'days': float(r[2] or 0)} for r in rows]
        return jsonify({'success': True, 'data': data})
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/orders', methods=['GET'])
@login_required
def orders_list():
    try:
        page = request.args.get('page', 1, type=int)
        per_page = request.args.get('per_page', Config.ITEMS_PER_PAGE, type=int)
        month = (request.args.get('settle_month') or '').strip()
        client = (request.args.get('client') or '').strip()
        school = (request.args.get('school') or '').strip()
        q = OrderItem.query
        if not is_admin():
            q = q.filter(OrderItem.school == effective_school())
        elif school:
            q = q.filter(OrderItem.school == school)
        if month:
            q = q.filter(OrderItem.settle_month == month)
        if client:
            q = q.filter(OrderItem.client.like(f'%{client}%'))
        p = q.order_by(OrderItem.settle_month.desc(), OrderItem.id.desc()).paginate(page=page, per_page=per_page, error_out=False)
        return jsonify({'success': True, 'data': [r.to_dict() for r in p.items], 'pagination': {'page': page, 'per_page': per_page, 'total': p.total, 'pages': p.pages}})
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/orders', methods=['POST'])
@login_required
def orders_create():
    try:
        data = request.get_json() if request.is_json else request.form.to_dict()
        month = (data.get('settle_month') or '').strip()
        client = (data.get('client') or '').strip()
        p1 = (data.get('project_level1') or '').strip()
        p2 = (data.get('project_level2') or '').strip()
        role = (data.get('role') or '').strip()
        unit = (data.get('unit') or '').strip()
        try:
            standard = int(data.get('standard', 0))
        except:
            return jsonify({'success': False, 'message': '标效必须为整数'}), 400
        school = (data.get('school') or '').strip()
        if not is_admin():
            school = effective_school()
        if not all([month, client, p1, p2, role, unit]):
            return jsonify({'success': False, 'message': '字段不能为空'}), 400
        r = OrderItem(settle_month=month, client=client, project_level1=p1, project_level2=p2, role=role, unit=unit, standard=standard, school=school)
        db.session.add(r)
        db.session.commit()
        
        # 新增订单后，重新计算相关作业记录的积分
        print(f"新增订单完成，开始重新计算相关作业记录积分")
        recalculate_result = recalculate_work_records_points(
            settle_month=r.settle_month,
            project_level2=r.project_level2,
            role=r.role
        )
        
        if recalculate_result['success']:
            print(f"新增订单后积分重新计算完成: 更新了 {recalculate_result['updated_count']} 条作业记录")
        else:
            print(f"新增订单后积分重新计算失败: {recalculate_result.get('error', '未知错误')}")
        
        log_action('orders','create',f'id={r.id}')
        return jsonify({'success': True, 'data': r.to_dict(), 'message': '创建成功'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/orders/<int:rid>', methods=['PUT'])
@login_required
def orders_update(rid):
    try:
        r = OrderItem.query.get_or_404(rid)
        if not is_admin() and r.school != effective_school():
            return jsonify({'success': False, 'message': '无权修改其他学校数据'}), 403
        
        # 保存原始值用于后续判断是否需要重新计算积分
        original_data = {
            'settle_month': r.settle_month,
            'project_level2': r.project_level2,
            'role': r.role,
            'standard': r.standard
        }
        
        data = request.get_json() if request.is_json else request.form.to_dict()
        for k in ['settle_month','client','project_level1','project_level2','role','unit']:
            if k in data:
                setattr(r, k, (data.get(k) or '').strip() or getattr(r, k))
        if 'standard' in data:
            try:
                r.standard = int(data.get('standard', r.standard))
            except:
                return jsonify({'success': False, 'message': '标效必须为整数'}), 400
        pass
        db.session.commit()
        
        # 检查是否有影响积分计算的字段发生变化
        fields_affect_points = ['settle_month', 'project_level2', 'role', 'standard']
        changed_fields = []
        
        for field in fields_affect_points:
            if field in data and getattr(r, field) != original_data.get(field):
                changed_fields.append(field)
        
        # 如果有影响积分计算的字段发生变化，重新计算相关作业记录的积分
        if changed_fields:
            print(f"订单更新检测到字段变化: {changed_fields}, 开始重新计算相关作业记录积分")
            recalculate_result = recalculate_work_records_points(
                settle_month=r.settle_month,
                project_level2=r.project_level2,
                role=r.role
            )
            
            if recalculate_result['success']:
                print(f"积分重新计算完成: 更新了 {recalculate_result['updated_count']} 条作业记录")
            else:
                print(f"积分重新计算失败: {recalculate_result['error']}")
        
        log_action('orders','update',f'id={r.id}')
        return jsonify({'success': True, 'data': r.to_dict(), 'message': '更新成功'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/orders/<int:rid>', methods=['DELETE'])
@login_required
def orders_delete(rid):
    try:
        r = OrderItem.query.get_or_404(rid)
        if not is_admin() and r.school != effective_school():
            return jsonify({'success': False, 'message': '无权删除其他学校数据'}), 403
        
        # 保存被删除订单的信息，用于后续重新计算积分
        deleted_order_info = {
            'settle_month': r.settle_month,
            'project_level2': r.project_level2,
            'role': r.role
        }
        
        db.session.delete(r)
        db.session.commit()
        
        # 删除订单后，重新计算相关作业记录的积分（因为可能还有其他订单匹配，或者需要清零）
        print(f"删除订单完成，开始重新计算相关作业记录积分")
        recalculate_result = recalculate_work_records_points(
            settle_month=deleted_order_info['settle_month'],
            project_level2=deleted_order_info['project_level2'],
            role=deleted_order_info['role']
        )
        
        if recalculate_result['success']:
            print(f"删除订单后积分重新计算完成: 更新了 {recalculate_result['updated_count']} 条作业记录")
        else:
            print(f"删除订单后积分重新计算失败: {recalculate_result.get('error', '未知错误')}")
        
        log_action('orders','delete',f'id={rid}')
        return jsonify({'success': True, 'message': '删除成功'})
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/orders/export', methods=['GET'])
@login_required
def orders_export():
    try:
        school = (request.args.get('school') or '').strip()
        q = OrderItem.query
        if not is_admin():
            q = q.filter(OrderItem.school == effective_school())
        elif school:
            q = q.filter(OrderItem.school == school)
        items = [r.to_dict() for r in q.order_by(OrderItem.settle_month.asc()).all()]
        import io
        import pandas as pd
        df = pd.DataFrame(items)
        buf = io.BytesIO()
        with pd.ExcelWriter(buf, engine='openpyxl') as writer:
            df.to_excel(writer, index=False, sheet_name='orders')
        buf.seek(0)
        log_action('orders','export',f'rows={len(items)}')
        from flask import Response
        return Response(buf.read(), mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', headers={'Content-Disposition': "attachment; filename=orders_export.xlsx"})
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/orders/import-template', methods=['GET'])
@login_required
def orders_import_template():
    """下载订单批量导入模板"""
    try:
        import io, csv
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(['结算月份', '甲方', '一级项目', '二级项目', '角色', '结算单位', '标效', '学校'])
        writer.writerow(['2025-01', '某甲方公司', '项目A', '子项目 A1', '制作', '框', 500, '山东外贸职业技术学院'])
        writer.writerow(['2025-01', '某甲方公司', '项目 A', '子项目 A2', '质检', '框', 300, '山东外贸职业技术学院'])
        csv_data = '\ufeff' + output.getvalue()
        output.close()
        from flask import Response
        return Response(
            csv_data,
            mimetype='text/csv; charset=utf-8',
            headers={
                'Content-Disposition': "attachment; filename=orders_template.csv; filename*=UTF-8''%E8%AE%A2%E5%8D%95%E5%AF%BC%E5%85%A5%E6%A8%A1%E6%9D%BF.csv"
            }
        )
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/orders/batch-import', methods=['POST'])
@login_required
def orders_batch_import():
    try:
        if 'file' not in request.files:
            return jsonify({'success': False, 'message': '请选择文件'}), 400
        file = request.files['file']
        if not file.filename:
            return jsonify({'success': False, 'message': '请选择文件'}), 400
        
        filename = file.filename.lower()
        import pandas as pd
        
        # 处理CSV文件，支持多种编码
        if filename.endswith('.csv'):
            import io
            content = file.read()
            if not content:
                return jsonify({'success': False, 'message': '文件为空'}), 400
            
            df = None
            last_err = None
            # 尝试多种编码格式
            for enc in ['utf-8', 'utf-8-sig', 'gbk', 'cp936', 'gb2312', 'utf-16', 'utf-16le', 'utf-16be']:
                try:
                    text = content.decode(enc)
                    df = pd.read_csv(io.StringIO(text), sep=None, engine='python')
                    break
                except Exception as e:
                    last_err = e
            
            # 如果常见编码都失败，尝试自动检测
            if df is None:
                try:
                    import chardet
                    detected = chardet.detect(content)
                    enc = (detected.get('encoding') or '').lower()
                    if enc:
                        text = content.decode(enc, errors='replace')
                        df = pd.read_csv(io.StringIO(text), sep=None, engine='python')
                except Exception as e:
                    last_err = e
            
            if df is None:
                return jsonify({'success': False, 'message': f'无法识别CSV编码，请保存为UTF-8或GBK后重试。详细错误：{last_err}'}), 400
        
        elif filename.endswith(('.xlsx', '.xls')):
            df = pd.read_excel(file)
        else:
            return jsonify({'success': False, 'message': '不支持的文件格式，请上传Excel或CSV文件'}), 400
        
        # 验证必需的列
        required = ['结算月份', '甲方', '一级项目', '二级项目', '角色', '结算单位', '标效']
        for c in required:
            if c not in df.columns:
                return jsonify({'success': False, 'message': f'缺少必需列：{c}'}), 400
        
        success = 0
        errors = []
        school = effective_school() if not is_admin() else ''
        
        for i, row in df.iterrows():
            try:
                month = str(row['结算月份']).strip()
                client = str(row['甲方']).strip()
                p1 = str(row['一级项目']).strip()
                p2 = str(row['二级项目']).strip()
                role = str(row['角色']).strip()
                unit = str(row['结算单位']).strip()
                standard = int(row['标效'] or 0)
                sc = school or str(row.get('学校', '') or '').strip() or effective_school()
                
                r = OrderItem(
                    settle_month=month,
                    client=client,
                    project_level1=p1,
                    project_level2=p2,
                    role=role,
                    unit=unit,
                    standard=standard,
                    school=sc
                )
                db.session.add(r)
                success += 1
            except Exception as e:
                errors.append(f'第{i+2}行：{str(e)}')
        
        db.session.commit()
        log_action('orders', 'import', f'success={success}')
        
        # 批量导入完成后，重新计算所有新导入订单相关的作业记录积分
        if success > 0:
            print(f"批量导入完成，开始重新计算相关作业记录积分")
            
            # 收集所有导入的订单信息，用于批量重新计算
            imported_months = set()
            imported_projects = set()
            imported_roles = set()
            
            # 重新读取导入的数据以获取完整的订单信息
            try:
                for i, row in df.iterrows():
                    try:
                        month = str(row['结算月份']).strip()
                        p2 = str(row['二级项目']).strip()
                        role = str(row['角色']).strip()
                        
                        imported_months.add(month)
                        imported_projects.add(p2)
                        imported_roles.add(role)
                    except:
                        continue
                
                # 对每个组合重新计算相关作业记录积分
                total_updated = 0
                for month in imported_months:
                    for project in imported_projects:
                        for role in imported_roles:
                            recalculate_result = recalculate_work_records_points(
                                settle_month=month,
                                project_level2=project,
                                role=role
                            )
                            if recalculate_result['success']:
                                total_updated += recalculate_result['updated_count']
                
                print(f"批量导入积分重新计算完成: 总共更新了 {total_updated} 条作业记录")
            except Exception as e:
                print(f"批量导入后积分重新计算失败: {str(e)}")
        
        return jsonify({
            'success': True,
            'message': f'导入完成：成功 {success} 条，失败 {len(errors)} 条',
            'success_count': success,
            'error_count': len(errors),
            'errors': errors[:10]
        })
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'message': f'导入失败：{str(e)}'}), 500

# ==================== 作业记录导出 API ====================

@app.route('/api/work-records/export', methods=['GET'])
@login_required
def export_work_records():
    """导出作业记录到Excel"""
    try:
        import pandas as pd
        from io import BytesIO
        
        # 获取筛选参数
        person_name = (request.args.get('person_name') or '').strip()
        group_id = request.args.get('group_id', type=int)
        school = (request.args.get('school') or '').strip()
        start_date = request.args.get('start_date', '').strip()
        end_date = request.args.get('end_date', '').strip()
        
        # 构建查询
        query = WorkRecord.query.join(Person, WorkRecord.person_id == Person.id)
        
        # 权限控制：普通用户只能导出本校数据
        if get_session_user() and not is_admin():
            eff_school = (current_school() or (app.config.get('DEFAULT_SCHOOL') or '').strip())
            query = query.filter(Person.school == eff_school)
        elif school and is_admin():
            # 管理员可以按学校筛选
            query = query.filter(Person.school == school)
        
        # 应用筛选条件
        if person_name:
            query = query.filter(Person.name.like(f'%{person_name}%'))
        if group_id:
            query = query.filter(WorkRecord.group_id == group_id)
        if start_date:
            start = parse_date_flexible(start_date)
            if start:
                query = query.filter(WorkRecord.date >= start)
        if end_date:
            end = parse_date_flexible(end_date)
            if end:
                query = query.filter(WorkRecord.date <= end)
        
        # 获取数据
        records = query.order_by(WorkRecord.date.desc(), WorkRecord.id.desc()).all()
        
        # 准备导出数据
        data = []
        for record in records:
            person = Person.query.get(record.person_id)
            data.append({
                'ID': record.id,
                '日期': record.date.strftime('%Y-%m-%d') if record.date else '',
                '姓名': person.name if person else '',
                '学校': person.school if person else '',
                '小组': Group.query.get(record.group_id).name if Group.query.get(record.group_id) else '',
                '项目': record.project or '',
                '角色': record.role or '',
                '目标作业量': record.target_amount or 0,
                '实际作业量': record.actual_amount or 0,
                '作业时长': record.work_duration or 0,
                '积分': record.points or 0,
                '录入时间': record.created_at.strftime('%Y-%m-%d %H:%M:%S') if record.created_at else ''
            })
        
        # 创建DataFrame
        df = pd.DataFrame(data)
        
        # 生成Excel文件
        output = BytesIO()
        with pd.ExcelWriter(output, engine='openpyxl') as writer:
            df.to_excel(writer, sheet_name='作业记录', index=False)
            
            # 设置列宽
            worksheet = writer.sheets['作业记录']
            for idx, col in enumerate(df.columns):
                max_length = max(df[col].astype(str).map(len).max(), len(col)) + 2
                worksheet.column_dimensions[chr(65 + idx)].width = min(max_length, 50)
        
        output.seek(0)
        
        # 生成文件名
        filename = f"作业记录_{datetime.now().strftime('%Y%m%d_%H%M%S')}.xlsx"
        
        return send_file(
            BytesIO(output.getvalue()),
            as_attachment=True,
            download_name=filename,
            mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        )
        
    except Exception as e:
        return jsonify({'success': False, 'message': f'导出失败：{str(e)}'}), 500

# ==================== 人员信息导出 API ====================

@app.route('/api/persons/export', methods=['GET'])
@login_required
def export_persons():
    """导出人员信息到Excel"""
    try:
        import pandas as pd
        from io import BytesIO
        
        # 获取筛选参数
        school = (request.args.get('school') or '').strip()
        group_id = request.args.get('group_id', type=int)
        is_active = request.args.get('is_active', '').strip()
        search = (request.args.get('search') or '').strip()
        
        # 构建查询
        query = Person.query
        
        # 权限控制：普通用户只能导出本校数据
        if get_session_user() and not is_admin():
            eff_school = (current_school() or (app.config.get('DEFAULT_SCHOOL') or '').strip())
            query = query.filter(Person.school == eff_school)
        elif school and is_admin():
            # 管理员可以按学校筛选
            query = query.filter(Person.school == school)
        
        # 应用筛选条件
        if group_id:
            query = query.filter(Person.group_id == group_id)
        if is_active:
            is_active_bool = is_active.lower() in ['true', '1', '是', '在职']
            query = query.filter(Person.is_active == is_active_bool)
        if search:
            query = query.filter(Person.name.like(f'%{search}%'))
        
        # 获取数据
        persons = query.order_by(Person.name.asc()).all()
        
        # 准备导出数据
        data = []
        for person in persons:
            data.append({
                'ID': person.id,
                '姓名': person.name,
                '学校': person.school or '',
                '小组': Group.query.get(person.group_id).name if Group.query.get(person.group_id) else '',
                '状态': '在职' if person.is_active else '离职',
                '入职日期': person.entry_date.strftime('%Y-%m-%d') if person.entry_date else '',
                '离职日期': person.exit_date.strftime('%Y-%m-%d') if person.exit_date else '',
                '头像': person.avatar or '',
                '录入时间': person.created_at.strftime('%Y-%m-%d %H:%M:%S') if person.created_at else ''
            })
        
        # 创建DataFrame
        df = pd.DataFrame(data)
        
        # 生成Excel文件
        output = BytesIO()
        with pd.ExcelWriter(output, engine='openpyxl') as writer:
            df.to_excel(writer, sheet_name='人员信息', index=False)
            
            # 设置列宽
            worksheet = writer.sheets['人员信息']
            for idx, col in enumerate(df.columns):
                max_length = max(df[col].astype(str).map(len).max(), len(col)) + 2
                worksheet.column_dimensions[chr(65 + idx)].width = min(max_length, 50)
        
        output.seek(0)
        
        # 生成文件名
        filename = f"人员信息_{datetime.now().strftime('%Y%m%d_%H%M%S')}.xlsx"
        
        return send_file(
            BytesIO(output.getvalue()),
            as_attachment=True,
            download_name=filename,
            mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        )
        
    except Exception as e:
        return jsonify({'success': False, 'message': f'导出失败：{str(e)}'}), 500

# ==================== 损耗记录导出 API ====================

@app.route('/api/loss/export', methods=['GET'])
@login_required
def export_loss_records():
    """导出损耗记录到Excel"""
    try:
        import pandas as pd
        from io import BytesIO
        
        # 获取筛选参数
        start_date = request.args.get('start_date', '').strip()
        end_date = request.args.get('end_date', '').strip()
        school = (request.args.get('school') or '').strip()
        person_name = (request.args.get('person_name') or '').strip()
        loss_type = (request.args.get('type') or '').strip()
        
        # 构建查询
        query = LossRecord.query
        
        # 权限控制：普通用户只能导出本校数据
        if get_session_user() and not is_admin():
            eff_school = (current_school() or (app.config.get('DEFAULT_SCHOOL') or '').strip())
            query = query.filter(LossRecord.school == eff_school)
        elif school and is_admin():
            # 管理员可以按学校筛选
            query = query.filter(LossRecord.school == school)
        
        # 应用筛选条件
        if start_date:
            start = parse_date_flexible(start_date)
            if start:
                query = query.filter(LossRecord.date >= start)
        if end_date:
            end = parse_date_flexible(end_date)
            if end:
                query = query.filter(LossRecord.date <= end)
        if person_name:
            query = query.filter(LossRecord.person_name.like(f'%{person_name}%'))
        if loss_type:
            query = query.filter(LossRecord.type == loss_type)
        
        # 获取数据
        records = query.order_by(LossRecord.date.desc(), LossRecord.id.desc()).all()
        
        # 准备导出数据
        data = []
        for record in records:
            data.append({
                'ID': record.id,
                '日期': record.date.strftime('%Y-%m-%d') if record.date else '',
                '学校': record.school or '',
                '人员姓名': record.person_name or '',
                '损耗类型': record.type or '',
                '人员天数': record.person_days or 0.0,
                '详细说明': record.detail or '',
                '录入时间': record.created_at.strftime('%Y-%m-%d %H:%M:%S') if record.created_at else ''
            })
        
        # 创建DataFrame
        df = pd.DataFrame(data)
        
        # 生成Excel文件
        output = BytesIO()
        with pd.ExcelWriter(output, engine='openpyxl') as writer:
            df.to_excel(writer, sheet_name='损耗记录', index=False)
            
            # 设置列宽
            worksheet = writer.sheets['损耗记录']
            for idx, col in enumerate(df.columns):
                max_length = max(df[col].astype(str).map(len).max(), len(col)) + 2
                worksheet.column_dimensions[chr(65 + idx)].width = min(max_length, 50)
        
        output.seek(0)
        
        # 生成文件名
        filename = f"损耗记录_{datetime.now().strftime('%Y%m%d_%H%M%S')}.xlsx"
        
        return send_file(
            BytesIO(output.getvalue()),
            as_attachment=True,
            download_name=filename,
            mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        )
        
    except Exception as e:
        return jsonify({'success': False, 'message': f'导出失败：{str(e)}'}), 500

def week_range(dt: date):
    wd = dt.weekday()
    m = dt - timedelta(days=wd)
    sat = m + timedelta(days=5)
    return m, sat

def str_to_date(s):
    try:
        return datetime.strptime(s, '%Y-%m-%d').date()
    except Exception:
        return None

def chart_bar(labels, values, title):
    fig, ax = plt.subplots(figsize=(8, 4))
    ax.bar(labels, values, color='#25d2a6')
    ax.set_title(title)
    ax.grid(axis='y', linestyle='--', alpha=0.3)
    fig.tight_layout()
    buf = io.BytesIO()
    fig.savefig(buf, format='png')
    plt.close(fig)
    buf.seek(0)
    return buf

def chart_donut(labels, values, title):
    fig, ax = plt.subplots(figsize=(4, 4))
    ax.pie(values, labels=labels, autopct='%1.1f%%', startangle=90, wedgeprops={'width':0.45})
    ax.set_title(title)
    buf = io.BytesIO()
    fig.savefig(buf, format='png')
    plt.close(fig)
    buf.seek(0)
    return buf

def weekly_build_data(s, e, school):
    sd = str_to_date(s) if s else None
    ed = str_to_date(e) if e else None
    if not sd or not ed:
        m, sat = week_range(date.today())
        sd = m
        ed = sat
        s = sd.strftime('%Y-%m-%d')
        e = ed.strftime('%Y-%m-%d')
    
    # 确保学校筛选的一致性
    if not is_admin():
        # 非管理员用户强制使用有效学校
        school = effective_school()
    elif not school:
        # 管理员用户如果未选择学校，使用默认学校
        school = app.config.get('DEFAULT_SCHOOL', '')
    
    q_person = Person.query
    q_work = WorkRecord.query
    q_att = AttendanceReport.query
    q_loss = LossRecord.query
    
    # 统一应用学校筛选
    if school:
        q_person = q_person.filter(Person.school == school)
        q_work = q_work.join(Person, WorkRecord.person_id == Person.id).filter(Person.school == school)
        q_att = q_att.filter(AttendanceReport.school == school)
        q_loss = q_loss.filter(LossRecord.school == school)
    persons_new = q_person.filter(Person.entry_date >= sd, Person.entry_date <= ed).count()
    persons_leave = q_person.filter(Person.exit_date >= sd, Person.exit_date <= ed).count()
    
    # 计算当前在职人数：在统计周期结束日期当天仍在职的人员
    # 逻辑：入职日期 <= 统计结束日期，且（离职日期为空或离职日期 > 统计结束日期）
    persons_active = q_person.filter(
        Person.entry_date <= ed,
        db.or_(Person.exit_date.is_(None), Person.exit_date > ed)
    ).count()
    att_should = db.session.query(db.func.coalesce(db.func.sum(AttendanceReport.should_count), 0)).filter(AttendanceReport.date >= sd, AttendanceReport.date <= ed).scalar() or 0
    att_actual = db.session.query(db.func.coalesce(db.func.sum(AttendanceReport.actual_count), 0)).filter(AttendanceReport.date >= sd, AttendanceReport.date <= ed).scalar() or 0
    att_absent = db.session.query(db.func.coalesce(db.func.sum(AttendanceReport.absent_count), 0)).filter(AttendanceReport.date >= sd, AttendanceReport.date <= ed).scalar() or 0
    att_late = db.session.query(db.func.coalesce(db.func.sum(AttendanceReport.late_count), 0)).filter(AttendanceReport.date >= sd, AttendanceReport.date <= ed).scalar() or 0
    
    # 如果指定了学校，需要应用学校筛选条件
    if school:
        att_should = db.session.query(db.func.coalesce(db.func.sum(AttendanceReport.should_count), 0)).filter(
            AttendanceReport.date >= sd, 
            AttendanceReport.date <= ed,
            AttendanceReport.school == school
        ).scalar() or 0
        att_actual = db.session.query(db.func.coalesce(db.func.sum(AttendanceReport.actual_count), 0)).filter(
            AttendanceReport.date >= sd, 
            AttendanceReport.date <= ed,
            AttendanceReport.school == school
        ).scalar() or 0
        att_absent = db.session.query(db.func.coalesce(db.func.sum(AttendanceReport.absent_count), 0)).filter(
            AttendanceReport.date >= sd, 
            AttendanceReport.date <= ed,
            AttendanceReport.school == school
        ).scalar() or 0
        att_late = db.session.query(db.func.coalesce(db.func.sum(AttendanceReport.late_count), 0)).filter(
            AttendanceReport.date >= sd, 
            AttendanceReport.date <= ed,
            AttendanceReport.school == school
        ).scalar() or 0
    att_rate = round((att_actual / att_should) * 100, 2) if att_should else 0.0
    works = q_work.filter(WorkRecord.date >= sd, WorkRecord.date <= ed).all()
    loss_rows = q_loss.filter(LossRecord.date >= sd, LossRecord.date <= ed).all()
    man_days_by_school = {}
    value_by_school = {}
    man_days_by_group = {}
    value_by_group = {}
    person_rows = {}
    duration_by_school = {}
    duration_by_group = {}
    duration_by_person = {}
    for w in works:
        month = w.date.strftime('%Y-%m') if w.date else ''
        sc = w.group.school if (w.group and w.group.school) else (w.person.school if (w.person and w.person.school) else '')
        oi = OrderItem.query.filter(OrderItem.project_level2 == (w.project or '').strip(), OrderItem.settle_month == month, OrderItem.role == (w.role or '').strip()).first()
        std = oi.standard if oi else 0
        md = (float(w.actual_amount or 0) / float(std)) if std else 0.0
        gv = w.group.name if w.group else ''
        pv = w.person.name if w.person else ''
        val_rate = 96.15 if ('基地' in (sc or '')) else 95.24
        mv = md * val_rate
        key_school = (sc or '')
        key_group = (gv or '')
        key_person = (pv or '')
        man_days_by_school[key_school] = man_days_by_school.get(key_school, 0) + md
        value_by_school[key_school] = value_by_school.get(key_school, 0) + mv
        duration_by_school[key_school] = duration_by_school.get(key_school, 0) + (w.work_duration or 0)
        man_days_by_group[key_group] = man_days_by_group.get(key_group, 0) + md
        value_by_group[key_group] = value_by_group.get(key_group, 0) + mv
        duration_by_group[key_group] = duration_by_group.get(key_group, 0) + (w.work_duration or 0)
        pr = person_rows.get(key_person) or {'person_name': key_person, 'man_days': 0, 'value': 0, 'work_duration': 0}
        pr['man_days'] += md
        pr['value'] += mv
        pr['work_duration'] += (w.work_duration or 0)
        person_rows[key_person] = pr
    loss_by_type = {}
    for r in loss_rows:
        loss_by_type[r.type] = loss_by_type.get(r.type, 0) + (r.person_days or 0)
    school_chart = chart_bar(list(man_days_by_school.keys()), [round(v, 2) for v in man_days_by_school.values()], '学校人天') if man_days_by_school else None
    group_chart = chart_bar(list(man_days_by_group.keys()), [round(v, 2) for v in man_days_by_group.values()], '小组人天') if man_days_by_group else None
    loss_chart = chart_donut(list(loss_by_type.keys()), list(loss_by_type.values()), '损耗分布') if loss_by_type else None
    images = {}
    if school_chart:
        images['school.png'] = base64.b64encode(school_chart.read()).decode('utf-8')
    if group_chart:
        images['group.png'] = base64.b64encode(group_chart.read()).decode('utf-8')
    if loss_chart:
        images['loss.png'] = base64.b64encode(loss_chart.read()).decode('utf-8')
    data = {
        'range': {'start_date': sd.strftime('%Y-%m-%d'), 'end_date': ed.strftime('%Y-%m-%d')},
        'personnel': {'new': persons_new, 'leave': persons_leave, 'active': persons_active},
        'attendance': {'should': int(att_should), 'actual': int(att_actual), 'rate': att_rate, 'absent': int(att_absent), 'late': int(att_late)},
        'project': {
            'by_school': [{'school': k, 'man_days': round(man_days_by_school[k],2), 'value': round(value_by_school.get(k,0),2), 'work_duration': round(duration_by_school.get(k,0),2)} for k in man_days_by_school],
            'by_group': [{'group': k, 'man_days': round(man_days_by_group[k],2), 'value': round(value_by_group.get(k,0),2), 'work_duration': round(duration_by_group.get(k,0),2)} for k in man_days_by_group],
            'by_person': [{'person_name': v['person_name'], 'man_days': round(v['man_days'],2), 'value': round(v['value'],2), 'work_duration': round(v['work_duration'],2)} for v in person_rows.values()]
        },
        'loss': [{'type': k, 'days': round(loss_by_type[k],2)} for k in loss_by_type],
        'images': images
    }
    return data

@app.route('/api/email-data', methods=['GET'])
@login_required
def get_email_data():
    """获取邮件周报数据（前端email.js使用）"""
    try:
        cycle_type = request.args.get('cycle_type', '').strip()  # 'week' or 'month'
        cycle_month = request.args.get('cycle_month', '').strip()  # '2025-W48' or '2025-11'
        school = (request.args.get('school') or '').strip()
        
        # 确保学校筛选的一致性
        if not is_admin():
            # 非管理员用户强制使用有效学校
            school = effective_school()
        elif not school:
            # 管理员用户如果未选择学校，使用默认学校
            school = app.config.get('DEFAULT_SCHOOL', '')
        
        # 解析日期范围
        if cycle_type == 'week' and cycle_month:
            # 解析周次 '2025-W48'
            import re
            m = re.match(r'(\d{4})-W(\d{1,2})', cycle_month)
            if m:
                year, week = int(m.group(1)), int(m.group(2))
                from datetime import datetime, timedelta
                jan1 = datetime(year, 1, 1)
                # ISO周从周一开始
                days_to_monday = (7 - jan1.weekday()) % 7
                if days_to_monday == 0 and jan1.weekday() != 0:
                    days_to_monday = 7
                first_monday = jan1 + timedelta(days=days_to_monday - 7 if jan1.weekday() < 4 else days_to_monday)
                week_start = first_monday + timedelta(weeks=week-1)
                week_end = week_start + timedelta(days=6)
                s = week_start.strftime('%Y-%m-%d')
                e = week_end.strftime('%Y-%m-%d')
            else:
                # 默认本周
                m, sat = week_range(date.today())
                s = m.strftime('%Y-%m-%d')
                e = sat.strftime('%Y-%m-%d')
        elif cycle_type == 'month' and cycle_month:
            # 解析月份 '2025-11'
            from datetime import datetime
            try:
                dt = datetime.strptime(cycle_month, '%Y-%m')
                from calendar import monthrange
                last_day = monthrange(dt.year, dt.month)[1]
                s = f"{cycle_month}-01"
                e = f"{cycle_month}-{last_day:02d}"
            except:
                m, sat = week_range(date.today())
                s = m.strftime('%Y-%m-%d')
                e = sat.strftime('%Y-%m-%d')
        else:
            # 默认本周
            m, sat = week_range(date.today())
            s = m.strftime('%Y-%m-%d')
            e = sat.strftime('%Y-%m-%d')
        
        # 获取周报数据
        data = weekly_build_data(s, e, school)
        
        # 从损耗数据中提取请假、调休等数据
        loss_dict = {item['type']: item['days'] for item in data.get('loss', [])}
        leave_days = loss_dict.get('请假', 0)
        rest_days = loss_dict.get('调休', 0)
        train_days = loss_dict.get('培训', 0)
        
        # 计算目标产出人天和目标产值
        sd = str_to_date(s) if s else date.today()
        ed = str_to_date(e) if e else date.today()
        
        # 获取该学校在职人员数（根据入职和离职时间判断）
        q_person = Person.query
        if school:
            q_person = q_person.filter(Person.school == school)
        
        # 计算统计周期内有作业数据填写的天数
        q_work = WorkRecord.query.filter(WorkRecord.date >= sd, WorkRecord.date <= ed)
        if school:
            q_work = q_work.join(Person, WorkRecord.person_id == Person.id).filter(Person.school == school)
        
        # 获取有作业数据的唯一日期数
        work_dates = db.session.query(db.func.distinct(WorkRecord.date)).filter(
            WorkRecord.date >= sd,
            WorkRecord.date <= ed
        )
        if school:
            work_dates = work_dates.join(Person, WorkRecord.person_id == Person.id).filter(Person.school == school)
        
        work_days_count = work_dates.count()  # 有作业数据填写的天数
        
        # 计算在统计周期结束日期当天仍在职的人员
        # 逻辑：入职日期 <= 统计结束日期，且（离职日期为空或离职日期 > 统计结束日期）
        active_person_count = q_person.filter(
            Person.entry_date <= ed,
            db.or_(Person.exit_date.is_(None), Person.exit_date > ed)
        ).count()
        
        # 目标产出人天 = 周期内应出勤人次（来自出勤报表）
        target_person_days = data['attendance']['should']
        
        # 目标产值 = 目标人天 × 单价（基地96.15，非基地95.24）
        avg_rate = 96.15 if ('基地' in (school or '')) else 95.24   
        target_value = round(target_person_days * avg_rate, 2)
        
        # 计算每日产出趋势数据
        # 查询每天的作业记录，计算人天和产值
        daily_query = db.session.query(
            WorkRecord.date,
            Person.school
        ).join(Person, WorkRecord.person_id == Person.id).filter(
            WorkRecord.date >= sd,
            WorkRecord.date <= ed
        )
        if school:
            daily_query = daily_query.filter(Person.school == school)
        
        # 获取所有作业记录，按日期分组计算
        from collections import defaultdict
        daily_data = defaultdict(lambda: {'man_days': 0, 'value': 0})
        
        works = db.session.query(WorkRecord).join(Person, WorkRecord.person_id == Person.id).filter(
            WorkRecord.date >= sd,
            WorkRecord.date <= ed
        )
        if school:
            works = works.filter(Person.school == school)
        
        for work in works.all():
            if work.date:
                month = work.date.strftime('%Y-%m')
                sc = work.group.school if (work.group and work.group.school) else (work.person.school if work.person else '')
                # 查找订单标准
                oi = OrderItem.query.filter(
                    OrderItem.project_level2 == (work.project or '').strip(),
                    OrderItem.settle_month == month,
                    OrderItem.role == (work.role or '').strip()
                ).first()
                std = oi.standard if oi else 0
                md = (float(work.actual_amount or 0) / float(std)) if std else 0.0
                val_rate = 96.15 if ('基地' in (sc or '')) else 95.24
                mv = md * val_rate
                
                date_key = work.date.strftime('%m/%d')
                daily_data[date_key]['man_days'] += md
                daily_data[date_key]['value'] += mv
        
        # 按日期排序
        sorted_dates = sorted(daily_data.keys(), key=lambda x: x)
        week_labels = sorted_dates
        daily_days = [round(daily_data[d]['man_days'], 2) for d in sorted_dates]
        daily_value = [round(daily_data[d]['value'], 2) for d in sorted_dates]
        
        # 按产出降序排列小组数据
        by_group_sorted = sorted(data['project'].get('by_group', []), key=lambda x: x['man_days'], reverse=True)
        
        # 按产出降序排列个人数据（显示所有人员）
        by_person_sorted = sorted(data['project'].get('by_person', []), key=lambda x: x['man_days'], reverse=True)
        
        # 转换为前端需要的格式
        result = {
            'personnel': {
                'new': data['personnel']['new'],
                'leave': data['personnel']['leave'],
                'active': data['personnel']['active']
            },
            'attendance': {
                'should': data['attendance']['should'],
                'actual': data['attendance']['actual'],
                'absent': data['attendance']['should'] - data['attendance']['actual'],  # 缺勤人次 = 应出勤人次 - 实际出勤人次
                'rate': data['attendance']['rate'],
                'reason': {
                    'leave': leave_days,  # 请假（来自损耗统计）
                    'train': train_days + rest_days,  # 培训+调休（来自损耗统计）
                    'rest': rest_days,   # 调休（来自损耗统计）
                    'late': data['attendance'].get('late', 0),   # 迟到（来自出勤报备表）
                    'early': 0,  # 早退
                    'absent_count': data['attendance']['absent']  # 旷工人次（来自出勤报备表）
                }
            },
            'project': {
                'actualDays': sum(item['man_days'] for item in data['project'].get('by_school', [])),
                'actualValue': sum(item['value'] for item in data['project'].get('by_school', [])),
                'targetDays': round(target_person_days, 2),  # 根据在职期间计算的目标人天
                'targetValue': round(target_value, 2),  # 根据目标人天计算的目标产值
                'targetAccuracy': 0,
                'actualAccuracy': 0,
                'accChange': 0,
                'weekLabels': week_labels,  # 每日日期标签
                'dailyDays': daily_days,  # 每日产出人天
                'dailyValue': daily_value,  # 每日产出产值
                'groups': [item['group'] for item in by_group_sorted],  # 小组名称（降序）
                'groupDays': [item['man_days'] for item in by_group_sorted],  # 小组人天（降序）
                'groupValue': [item['value'] for item in by_group_sorted],  # 小组产值（降序）
                'persons': [item['person_name'] for item in by_person_sorted],  # 所有人员姓名（降序）
                'personDays': [item['man_days'] for item in by_person_sorted],  # 所有人员人天（降序）
                'personValue': [item['value'] for item in by_person_sorted]  # 所有人员产值（降序）
            },
            'loss': {
                'items': [{'name': item['type'], 'type': item['type'], 'days': item['days']} for item in data.get('loss', [])]  # 添加name字段
            }
        }
        
        return jsonify({'success': True, 'data': result})
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/weekly-report/preview', methods=['GET'])
@login_required
def weekly_preview():
    try:
        s = request.args.get('start_date', '').strip()
        e = request.args.get('end_date', '').strip()
        school = (request.args.get('school') or '').strip()
        data = weekly_build_data(s, e, school)
        return jsonify({'success': True, 'data': data})
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/email-recipients', methods=['GET'])
@login_required
def get_email_recipients():
    """获取邮件收件人列表（所有邮件联系人都作为收件人）"""
    try:
        school = request.args.get('school', '').strip()
        
        # 如果未指定学校，尝试从当前用户获取
        if not school:
            if not is_admin():
                school = effective_school()
        
        to_list = []
        
        # 1. 从 EmailContact 表获取所有启用的联系人（不区分to/cc，全部作为收件人）
        from models import EmailContact
        
        all_contacts = EmailContact.query.filter(
            EmailContact.is_active == True
        ).all()
        
        # 提取所有邮箱地址
        to_list.extend([c.email for c in all_contacts if c.email])
        
        # 2. 从User表获取该学校的现场负责人、销售负责人和校方联系人
        if school:
            from models import User
            user = User.query.filter(User.school == school).first()
            if user:
                # 添加现场负责人邮箱
                if user.email and user.email not in to_list:
                    to_list.append(user.email)
                
                # 添加销售负责人邮箱
                if user.sales_email and user.sales_email not in to_list:
                    to_list.append(user.sales_email)
                
                # 解析 school_contacts JSON（校方联系人）
                import json
                if user.school_contacts:
                    try:
                        contacts = json.loads(user.school_contacts)
                        if isinstance(contacts, list):
                            for contact in contacts:
                                if isinstance(contact, dict) and contact.get('email'):
                                    email = contact['email']
                                    if email not in to_list:
                                        to_list.append(email)
                    except Exception:
                        pass
        
        # 去重（保持顺序）
        to_list = list(dict.fromkeys(to_list))
        
        return jsonify({
            'success': True,
            'data': {
                'to': to_list,
                'cc': []
            }
        })
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/send-email', methods=['POST'])
@login_required
def send_email():
    """发送HTML格式邮件（从email.js调用）"""
    from models import EmailHistory
    import json
    
    history_record = None
    try:
        if not Config.SMTP_HOST or not Config.SMTP_USER or not Config.SMTP_PASS:
            return jsonify({'success': False, 'message': '邮件配置未设置'}), 400
        
        data = request.get_json()
        to_list = data.get('to_list', [])
        cc_list = data.get('cc_list', [])
        subject = data.get('subject', '周度数据汇报')
        html = data.get('html', '')
        
        if not to_list:
            return jsonify({'success': False, 'message': '收件人不能为空'}), 400
        
        if not html:
            return jsonify({'success': False, 'message': '邮件内容不能为空'}), 400
        
        # 获取当前用户
        current_user = get_session_user()
        user_id = None
        if current_user and current_user.get('role') != 'admin':
            # 普通用户，尝试获取用户ID
            user = User.query.filter_by(username=current_user.get('username')).first()
            if user:
                user_id = user.id
        
        # 创建邮件历史记录（初始状态为pending）
        history_record = EmailHistory(
            subject=subject,
            recipients=json.dumps(to_list),
            cc_recipients=json.dumps(cc_list) if cc_list else '',
            content=html[:5000],  # 限制存储内容长度
            status='sending',
            sent_by=user_id
        )
        db.session.add(history_record)
        db.session.commit()
        
        # 创建邮件
        from email.mime.multipart import MIMEMultipart
        from email.mime.text import MIMEText
        import smtplib
        
        msg = MIMEMultipart('related')
        msg['From'] = Config.SMTP_USER
        msg['To'] = ', '.join(to_list)
        if cc_list:
            msg['Cc'] = ', '.join(cc_list)
        msg['Subject'] = subject
        
        # 添加HTML内容
        html_part = MIMEText(html, 'html', 'utf-8')
        msg.attach(html_part)
        
        # 发送邮件
        recipients = to_list + cc_list
        
        if Config.SMTP_USE_SSL:
            server = smtplib.SMTP_SSL(Config.SMTP_HOST, Config.SMTP_PORT)
        else:
            server = smtplib.SMTP(Config.SMTP_HOST, Config.SMTP_PORT)
            server.starttls()
        
        server.login(Config.SMTP_USER, Config.SMTP_PASS)
        server.sendmail(Config.SMTP_USER, recipients, msg.as_string())
        server.quit()
        
        # 更新历史记录状态为成功
        history_record.status = 'success'
        db.session.commit()
        
        return jsonify({'success': True, 'message': '邮件已发送'})
    except Exception as e:
        import traceback
        traceback.print_exc()
        
        # 更新历史记录状态为失败
        if history_record:
            history_record.status = 'failed'
            history_record.error_message = str(e)[:500]
            db.session.commit()
        
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/email-history', methods=['GET'])
@login_required
def get_email_history():
    """获取邮件发送历史记录"""
    from models import EmailHistory
    try:
        page = request.args.get('page', 1, type=int)
        per_page = request.args.get('per_page', 20, type=int)
        
        query = EmailHistory.query.order_by(EmailHistory.sent_at.desc())
        
        # 非管理员只能看自己发送的记录
        if not is_admin():
            query = query.filter(EmailHistory.sent_by == current_user.id)
        
        pagination = query.paginate(page=page, per_page=per_page, error_out=False)
        
        return jsonify({
            'success': True,
            'data': {
                'items': [h.to_dict() for h in pagination.items],
                'total': pagination.total,
                'page': page,
                'per_page': per_page,
                'pages': pagination.pages
            }
        })
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/email-history/<int:history_id>', methods=['GET'])
@login_required
def get_email_history_detail(history_id):
    """获取邮件发送历史详情"""
    from models import EmailHistory
    try:
        history = EmailHistory.query.get(history_id)
        if not history:
            return jsonify({'success': False, 'message': '记录不存在'}), 404
        
        # 非管理员只能看自己发送的记录
        if not is_admin() and history.sent_by != current_user.id:
            return jsonify({'success': False, 'message': '无权访问'}), 403
        
        return jsonify({
            'success': True,
            'data': history.to_dict()
        })
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/weekly-report/send', methods=['POST'])
@login_required
def weekly_send():
    try:
        if not Config.SMTP_HOST or not Config.SMTP_USER or not Config.SMTP_PASS:
            return jsonify({'success': False, 'message': '邮件配置未设置'}), 400
        data = request.form.to_dict()
        to = (data.get('recipients') or '').strip()
        subject = (data.get('subject') or '').strip() or '周度统计'
        s = (data.get('start_date') or '').strip()
        e = (data.get('end_date') or '').strip()
        school = (data.get('school') or '').strip()
        d = weekly_build_data(s, e, school)
        absent = d['attendance']['absent']
        html = ""
        html += f"<h2>一、学生情况</h2>"
        html += f"<h3>人员变动</h3>"
        html += f"<table border='1' cellpadding='6'><thead><tr><th>新增入职</th><th>主动离职</th><th>当前在职</th></tr></thead><tbody><tr><td>{d['personnel']['new']}</td><td>{d['personnel']['leave']}</td><td>{d['personnel']['active']}</td></tr></tbody></table>"
        html += f"<div style='display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin:10px 0'>"
        for k in ['new','leave','active']:
            v = d['personnel'][k]
            pct = 100 if k=='active' else (min(100, (v / (d['personnel']['active'] or 1)) * 100))
            html += f"<div style='background:#f5f7fa;border:1px solid #e1e5ec;border-radius:8px;padding:8px'><div style='font-weight:600;margin-bottom:6px'>{'新增入职' if k=='new' else ('主动离职' if k=='leave' else '当前在职')}</div><div style='height:10px;background:#eee;border-radius:6px;overflow:hidden'><div style='width:{pct}%;height:10px;background:#25d2a6'></div></div><div style='margin-top:6px'>{v}</div></div>"
        html += "</div>"
        cp = (data.get('custom_personnel') or '').strip()
        if cp:
            html += f"<div>{cp}</div>"
        html += f"<h3>出勤情况</h3>"
        html += f"<table border='1' cellpadding='6'><thead><tr><th>应出勤</th><th>实际出勤</th><th>缺勤</th><th>出勤率</th></tr></thead><tbody><tr><td>{d['attendance']['should']}</td><td>{d['attendance']['actual']}</td><td>{absent}</td><td>{d['attendance']['rate']}%</td></tr></tbody></table>"
        html += f"<div style='display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:10px 0'><div style='background:#f5f7fa;border:1px solid #e1e5ec;border-radius:8px;padding:8px'><div style='font-weight:600;margin-bottom:6px'>应出勤</div><div style='height:10px;background:#eee;border-radius:6px;overflow:hidden'><div style='width:100%;height:10px;background:#2a3d52'></div></div><div style='margin-top:6px'>{d['attendance']['should']}</div></div><div style='background:#f5f7fa;border:1px solid #e1e5ec;border-radius:8px;padding:8px'><div style='font-weight:600;margin-bottom:6px'>实际出勤</div><div style='height:10px;background:#eee;border-radius:6px;overflow:hidden'><div style='width:{(d['attendance']['actual'] / (d['attendance']['should'] or 1)) * 100 if d['attendance']['should'] else 0}%;height:10px;background:#25d2a6'></div></div><div style='margin-top:6px'>{d['attendance']['actual']}</div></div></div>"
        c_att = (data.get('custom_attendance') or '').strip()
        if c_att:
            html += f"<div>{c_att}</div>"
        discipline = (data.get('discipline') or '').strip()
        if discipline:
            html += f"<h3>现场纪律</h3><div>{discipline}</div>"
        html += f"<h2>二、项目情况</h2>"
        if d.get('images'):
            if 'school.png' in d['images']:
                html += f"<div><img src='cid:school.png' style='max-width:100%'/></div>"
            if 'group.png' in d['images']:
                html += f"<div><img src='cid:group.png' style='max-width:100%'/></div>"
        if d['project'].get('by_school'):
            rows_s = ''.join([f"<tr><td>{r['school']}</td><td>{r['man_days']}</td><td>{r['value']}</td><td>{r['work_duration']}</td></tr>" for r in d['project']['by_school']])
            html += f"<h3>学校数据</h3><table border='1' cellpadding='6'><thead><tr><th>学校</th><th>人天</th><th>产值</th><th>时长</th></tr></thead><tbody>{rows_s}</tbody></table>"
        c_ps = (data.get('custom_project_school') or '').strip()
        if c_ps:
            html += f"<div>{c_ps}</div>"
        if d['project'].get('by_group'):
            rows_g = ''.join([f"<tr><td>{r['group']}</td><td>{r['man_days']}</td><td>{r['value']}</td><td>{r['work_duration']}</td></tr>" for r in d['project']['by_group']])
            html += f"<h3>小组数据</h3><table border='1' cellpadding='6'><thead><tr><th>小组</th><th>人天</th><th>产值</th><th>时长</th></tr></thead><tbody>{rows_g}</tbody></table>"
        c_pg = (data.get('custom_project_group') or '').strip()
        if c_pg:
            html += f"<div>{c_pg}</div>"
        if d['project'].get('by_person'):
            rows_p = ''.join([f"<tr><td>{r['person_name']}</td><td>{r['man_days']}</td><td>{r['value']}</td><td>{r['work_duration']}</td></tr>" for r in d['project']['by_person']])
            html += f"<h3>个人数据</h3><table border='1' cellpadding='6'><thead><tr><th>姓名</th><th>人天</th><th>产值</th><th>时长</th></tr></thead><tbody>{rows_p}</tbody></table>"
        c_pp = (data.get('custom_project_person') or '').strip()
        if c_pp:
            html += f"<div>{c_pp}</div>"
        c_pe = (data.get('custom_project_extra') or '').strip()
        if c_pe:
            html += f"<div>{c_pe}</div>"
        html += f"<h3>损耗统计</h3>"
        if d.get('images') and 'loss.png' in d['images']:
            html += f"<div><img src='cid:loss.png' style='max-width:100%'/></div>"
        if d.get('loss'):
            rows2 = ''.join([f"<tr><td>{r['type']}</td><td>{r['days']}</td></tr>" for r in d['loss']])
            html += f"<table border='1' cellpadding='6'><thead><tr><th>类型</th><th>人天</th></tr></thead><tbody>{rows2}</tbody></table>"
        c_loss = (data.get('custom_loss') or '').strip()
        if c_loss:
            html += f"<div>{c_loss}</div>"
        html += f"<h2>三、协作情况</h2>"
        school_support = (data.get('school_support') or '').strip()
        if school_support:
            html += f"<h3>校方支持</h3><div>{school_support}</div>"
        company_support = (data.get('company_support') or '').strip()
        if company_support:
            html += f"<h3>企业方支撑</h3><div>{company_support}</div>"
        html += f"<h2>四、问题反馈与协作</h2>"
        sic = (data.get('student_issue_common') or '').strip()
        if sic:
            html += f"<h3>学生表现及作业问题反馈（共性）</h3><div>{sic}</div>"
        sii = (data.get('student_issue_individual') or '').strip()
        if sii:
            html += f"<h3>学生表现及作业问题反馈（个性）</h3><div>{sii}</div>"
        coop_school = (data.get('cooperation_school') or '').strip()
        if coop_school:
            html += f"<h3>需校方协助事项</h3><div>{coop_school}</div>"
        coop_company = (data.get('cooperation_company') or '').strip()
        if coop_company:
            html += f"<h3>需企业方协助事项</h3><div>{coop_company}</div>"
        extra = []
        ct = (data.get('custom_text') or '').strip()
        if ct:
            extra.append(f"<div>{ct}</div>")
        if extra:
            html += ''.join(extra)
        html += f"<h2>五、下周工作计划</h2>"
        np = (data.get('next_plan') or '').strip()
        if np:
            html += f"<div>{np}</div>"
        msg = MIMEMultipart('related')
        msg['From'] = Config.SMTP_USER
        msg['To'] = to
        msg['Subject'] = subject
        alt = MIMEMultipart('alternative')
        alt.attach(MIMEText(html, 'html', 'utf-8'))
        msg.attach(alt)
        if d.get('images'):
            for name, b64 in d['images'].items():
                img = MIMEBase('image', 'png')
                img.add_header('Content-ID', f'<{name}>')
                img.add_header('Content-Disposition', 'inline', filename=name)
                img.set_payload(base64.b64decode(b64))
                encoders.encode_base64(img)
                msg.attach(img)
        for key in request.files:
            f = request.files.get(key)
            if not f:
                continue
            part = MIMEBase('application', 'octet-stream')
            part.set_payload(f.read())
            encoders.encode_base64(part)
            part.add_header('Content-Disposition', f'attachment; filename="{f.filename}"')
            msg.attach(part)
        if Config.SMTP_USE_SSL:
            server = smtplib.SMTP_SSL(Config.SMTP_HOST, Config.SMTP_PORT)
        else:
            server = smtplib.SMTP(Config.SMTP_HOST, Config.SMTP_PORT)
            server.starttls()
        server.login(Config.SMTP_USER, Config.SMTP_PASS)
        server.sendmail(Config.SMTP_USER, [to], msg.as_string())
        server.quit()
        return jsonify({'success': True, 'message': '邮件已发送'})
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500

@app.route('/api/weekly-report/preview-html', methods=['POST'])
@login_required
def weekly_preview_html():
    try:
        data = request.form.to_dict()
        s = (data.get('start_date') or '').strip()
        e = (data.get('end_date') or '').strip()
        school = (data.get('school') or '').strip()
        d = weekly_build_data(s, e, school)
        absent = d['attendance']['absent']
        html = f"<html><head><meta charset='utf-8'><title>周度邮件预览</title></head><body style='font-family:Segoe UI,Microsoft Yahei,sans-serif;color:#333'>"
        html += f"<h2>一、学生情况</h2>"
        html += f"<h3>人员变动</h3>"
        html += f"<table border='1' cellpadding='6'><thead><tr><th>新增入职</th><th>主动离职</th><th>当前在职</th></tr></thead><tbody><tr><td>{d['personnel']['new']}</td><td>{d['personnel']['leave']}</td><td>{d['personnel']['active']}</td></tr></tbody></table>"
        html += f"<div style='display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin:10px 0'>"
        for k in ['new','leave','active']:
            v = d['personnel'][k]
            pct = 100 if k=='active' else (min(100, (v / (d['personnel']['active'] or 1)) * 100))
            html += f"<div style='background:#f5f7fa;border:1px solid #e1e5ec;border-radius:8px;padding:8px'><div style='font-weight:600;margin-bottom:6px'>{'新增入职' if k=='new' else ('主动离职' if k=='leave' else '当前在职')}</div><div style='height:10px;background:#eee;border-radius:6px;overflow:hidden'><div style='width:{pct}%;height:10px;background:#25d2a6'></div></div><div style='margin-top:6px'>{v}</div></div>"
        html += "</div>"
        cp = (data.get('custom_personnel') or '').strip()
        if cp:
            html += f"<div>{cp}</div>"
        html += f"<h3>出勤情况</h3>"
        html += f"<table border='1' cellpadding='6'><thead><tr><th>应出勤</th><th>实际出勤</th><th>缺勤</th><th>出勤率</th></tr></thead><tbody><tr><td>{d['attendance']['should']}</td><td>{d['attendance']['actual']}</td><td>{absent}</td><td>{d['attendance']['rate']}%</td></tr></tbody></table>"
        html += f"<div style='display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:10px 0'><div style='background:#f5f7fa;border:1px solid #e1e5ec;border-radius:8px;padding:8px'><div style='font-weight:600;margin-bottom:6px'>应出勤</div><div style='height:10px;background:#eee;border-radius:6px;overflow:hidden'><div style='width:100%;height:10px;background:#2a3d52'></div></div><div style='margin-top:6px'>{d['attendance']['should']}</div></div><div style='background:#f5f7fa;border:1px solid #e1e5ec;border-radius:8px;padding:8px'><div style='font-weight:600;margin-bottom:6px'>实际出勤</div><div style='height:10px;background:#eee;border-radius:6px;overflow:hidden'><div style='width:{(d['attendance']['actual'] / (d['attendance']['should'] or 1)) * 100 if d['attendance']['should'] else 0}%;height:10px;background:#25d2a6'></div></div><div style='margin-top:6px'>{d['attendance']['actual']}</div></div></div>"
        c_att = (data.get('custom_attendance') or '').strip()
        if c_att:
            html += f"<div>{c_att}</div>"
        discipline = (data.get('discipline') or '').strip()
        if discipline:
            html += f"<h3>现场纪律</h3><div>{discipline}</div>"
        html += f"<h2>二、项目情况</h2>"
        if d.get('images'):
            if d['images'].get('school.png'):
                html += f"<div><img src='data:image/png;base64,{d['images']['school.png']}' style='max-width:100%'/></div>"
            if d['images'].get('group.png'):
                html += f"<div><img src='data:image/png;base64,{d['images']['group.png']}' style='max-width:100%'/></div>"
        if d['project'].get('by_school'):
            rows_s = ''.join([f"<tr><td>{r['school']}</td><td>{r['man_days']}</td><td>{r['value']}</td><td>{r['work_duration']}</td></tr>" for r in d['project']['by_school']])
            html += f"<h3>学校数据</h3><table border='1' cellpadding='6'><thead><tr><th>学校</th><th>人天</th><th>产值</th><th>时长</th></tr></thead><tbody>{rows_s}</tbody></table>"
        c_ps = (data.get('custom_project_school') or '').strip()
        if c_ps:
            html += f"<div>{c_ps}</div>"
        if d['project'].get('by_group'):
            rows_g = ''.join([f"<tr><td>{r['group']}</td><td>{r['man_days']}</td><td>{r['value']}</td><td>{r['work_duration']}</td></tr>" for r in d['project']['by_group']])
            html += f"<h3>小组数据</h3><table border='1' cellpadding='6'><thead><tr><th>小组</th><th>人天</th><th>产值</th><th>时长</th></tr></thead><tbody>{rows_g}</tbody></table>"
        c_pg = (data.get('custom_project_group') or '').strip()
        if c_pg:
            html += f"<div>{c_pg}</div>"
        if d['project'].get('by_person'):
            rows_p = ''.join([f"<tr><td>{r['person_name']}</td><td>{r['man_days']}</td><td>{r['value']}</td><td>{r['work_duration']}</td></tr>" for r in d['project']['by_person']])
            html += f"<h3>个人数据</h3><table border='1' cellpadding='6'><thead><tr><th>姓名</th><th>人天</th><th>产值</th><th>时长</th></tr></thead><tbody>{rows_p}</tbody></table>"
        c_pp = (data.get('custom_project_person') or '').strip()
        if c_pp:
            html += f"<div>{c_pp}</div>"
        c_pe = (data.get('custom_project_extra') or '').strip()
        if c_pe:
            html += f"<div>{c_pe}</div>"
        html += f"<h3>损耗统计</h3>"
        if d.get('images') and d['images'].get('loss.png'):
            html += f"<div><img src='data:image/png;base64,{d['images']['loss.png']}' style='max-width:100%'/></div>"
        if d.get('loss'):
            rows2 = ''.join([f"<tr><td>{r['type']}</td><td>{r['days']}</td></tr>" for r in d['loss']])
            html += f"<table border='1' cellpadding='6'><thead><tr><th>类型</th><th>人天</th></tr></thead><tbody>{rows2}</tbody></table>"
        c_loss = (data.get('custom_loss') or '').strip()
        if c_loss:
            html += f"<div>{c_loss}</div>"
        html += f"<h2>三、协作情况</h2>"
        school_support = (data.get('school_support') or '').strip()
        if school_support:
            html += f"<h3>校方支持</h3><div>{school_support}</div>"
        company_support = (data.get('company_support') or '').strip()
        if company_support:
            html += f"<h3>企业方支撑</h3><div>{company_support}</div>"
        html += f"<h2>四、问题反馈与协作</h2>"
        sic = (data.get('student_issue_common') or '').strip()
        if sic:
            html += f"<h3>学生表现及作业问题反馈（共性）</h3><div>{sic}</div>"
        sii = (data.get('student_issue_individual') or '').strip()
        if sii:
            html += f"<h3>学生表现及作业问题反馈（个性）</h3><div>{sii}</div>"
        coop_school = (data.get('cooperation_school') or '').strip()
        if coop_school:
            html += f"<h3>需校方协助事项</h3><div>{coop_school}</div>"
        coop_company = (data.get('cooperation_company') or '').strip()
        if coop_company:
            html += f"<h3>需企业方协助事项</h3><div>{coop_company}</div>"
        ct = (data.get('custom_text') or '').strip()
        if ct:
            html += f"<div>{ct}</div>"
        html += f"<h2>五、下周工作计划</h2>"
        np = (data.get('next_plan') or '').strip()
        if np:
            html += f"<div>{np}</div>"
        html += "</body></html>"
        return Response(html, mimetype='text/html')
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500


# ==================== 根路由和健康检查 ====================

@app.route('/')
def index():
    """根路由 - 跳转到前端页面"""
    return redirect('/screen1.html')


@app.route('/health')
def health():
    """健康检查"""
    return jsonify({'status': 'ok', 'message': '服务运行正常'})


# ==================== 文件服务 ====================

@app.route('/uploads/<path:filename>')
def uploaded_file(filename):
    """提供上传的文件访问"""
    return send_from_directory(UPLOAD_FOLDER, filename)

# ==================== 前端页面与静态资源 ====================

@app.route('/index.html')
def serve_index():
    """提供 index.html 页面"""
    return send_from_directory(BASE_DIR, 'index.html')

@app.route('/login.html')
def serve_login():
    """提供 login.html 页面"""
    return send_from_directory(BASE_DIR, 'login.html')

@app.route('/screen1.html')
def serve_screen1():
    """提供 screen1.html 页面"""
    return send_from_directory(BASE_DIR, 'screen1.html')

@app.route('/email.html')
def email_page():
    """提供 email.html 页面"""
    return send_from_directory(BASE_DIR, 'email.html')

@app.route('/school-summary-email.html')
def school_summary_email_page():
    """提供学校汇总统计邮件发送页面"""
    return send_from_directory(BASE_DIR, 'school-summary-email.html')

@app.route('/assets/<path:filename>')
def serve_assets(filename):
    """提供前端静态资源 assets/"""
    return send_from_directory(BASE_DIR / 'assets', filename)

@app.route('/lib/echarts.min.js')
def serve_lib_echarts():
    """提供本地 ECharts 库（前端依赖中的文件）"""
    dist = BASE_DIR / 'frontend' / 'node_modules' / 'echarts' / 'dist'
    return send_from_directory(dist, 'echarts.min.js')

@app.route('/UI截图/<path:filename>')
def serve_ui_screens(filename):
    """提供 UI 截图资源"""
    return send_from_directory(BASE_DIR / 'UI截图', filename)

@app.route('/名次/<path:filename>')
def serve_rank_images(filename):
    """提供名次图片资源"""
    return send_from_directory(BASE_DIR / '名次', filename)


# ==================== 错误处理 ====================

@app.errorhandler(404)
def not_found(error):
    """404错误处理"""
    return jsonify({
        'success': False,
        'message': '请求的资源不存在',
        'error': 'Not Found',
        'available_endpoints': {
            'root': '/',
            'health': '/health',
            'groups': '/api/groups',
            'persons': '/api/persons',
            'work_records': '/api/work-records',
            'statistics': '/api/statistics/dashboard'
        }
    }), 404


@app.errorhandler(500)
def internal_error(error):
    """500错误处理"""
    return jsonify({
        'success': False,
        'message': '服务器内部错误',
        'error': 'Internal Server Error'
    }), 500


# ==================== 初始化数据库 ====================

def init_db():
    """创建数据库表"""
    with app.app_context():
        db.create_all()
        # 轻量迁移：确保旧库兼容新增列
        try:
            # groups 表
            res = db.session.execute(db.text("PRAGMA table_info(groups)")).fetchall()
            cols = {row[1] for row in res}  # name 列在索引1
            if 'created_at' not in cols:
                db.session.execute(db.text("ALTER TABLE groups ADD COLUMN created_at DATETIME"))
                db.session.execute(db.text("UPDATE groups SET created_at = CURRENT_TIMESTAMP WHERE created_at IS NULL"))
            if 'updated_at' not in cols:
                db.session.execute(db.text("ALTER TABLE groups ADD COLUMN updated_at DATETIME"))
                db.session.execute(db.text("UPDATE groups SET updated_at = CURRENT_TIMESTAMP WHERE updated_at IS NULL"))
            if 'school' not in cols:
                db.session.execute(db.text("ALTER TABLE groups ADD COLUMN school VARCHAR(100)"))

            # persons 表
            res_p = db.session.execute(db.text("PRAGMA table_info(persons)")).fetchall()
            cols_p = {row[1] for row in res_p}
            if 'school' not in cols_p:
                db.session.execute(db.text("ALTER TABLE persons ADD COLUMN school VARCHAR(100)"))
            
            # attendance_reports 表
            res_a = db.session.execute(db.text("PRAGMA table_info(attendance_reports)")).fetchall()
            cols_a = {row[1] for row in res_a}
            if cols_a:
                if 'date' not in cols_a:
                    db.session.execute(db.text("ALTER TABLE attendance_reports ADD COLUMN date DATE"))
                if 'school' not in cols_a:
                    db.session.execute(db.text("ALTER TABLE attendance_reports ADD COLUMN school VARCHAR(100)"))
                for c in ['should_count','actual_count','train_count','leave_count','rest_count','exit_count']:
                    if c not in cols_a:
                        db.session.execute(db.text(f"ALTER TABLE attendance_reports ADD COLUMN {c} INTEGER DEFAULT 0"))
                if 'created_at' not in cols_a:
                    db.session.execute(db.text("ALTER TABLE attendance_reports ADD COLUMN created_at DATETIME"))
                if 'updated_at' not in cols_a:
                    db.session.execute(db.text("ALTER TABLE attendance_reports ADD COLUMN updated_at DATETIME"))

            # loss_records 表
            res_l = db.session.execute(db.text("PRAGMA table_info(loss_records)")).fetchall()
            cols_l = {row[1] for row in res_l}
            if cols_l:
                for (name, typ, default) in [('date','DATE',None),('school','VARCHAR(100)',None),('person_name','VARCHAR(100)',None),('type','VARCHAR(50)',None)]:
                    if name not in cols_l:
                        db.session.execute(db.text(f"ALTER TABLE loss_records ADD COLUMN {name} {typ}"))
                if 'person_days' not in cols_l:
                    db.session.execute(db.text("ALTER TABLE loss_records ADD COLUMN person_days FLOAT DEFAULT 0"))
                if 'detail' not in cols_l:
                    db.session.execute(db.text("ALTER TABLE loss_records ADD COLUMN detail VARCHAR(200)"))
                if 'created_at' not in cols_l:
                    db.session.execute(db.text("ALTER TABLE loss_records ADD COLUMN created_at DATETIME"))
                if 'updated_at' not in cols_l:
                    db.session.execute(db.text("ALTER TABLE loss_records ADD COLUMN updated_at DATETIME"))

            # order_items 表
            res_o = db.session.execute(db.text("PRAGMA table_info(order_items)")).fetchall()
            cols_o = {row[1] for row in res_o}
            if cols_o:
                base_cols = [('settle_month','VARCHAR(7)'),('client','VARCHAR(100)'),('project_level1','VARCHAR(100)'),('project_level2','VARCHAR(100)'),('role','VARCHAR(20)'),('unit','VARCHAR(20)'),('standard','INTEGER'),('unit_rate','FLOAT'),('amount','FLOAT'),('school','VARCHAR(100)')]
                for name, typ in base_cols:
                    if name not in cols_o:
                        db.session.execute(db.text(f"ALTER TABLE order_items ADD COLUMN {name} {typ}"))
                if 'created_at' not in cols_o:
                    db.session.execute(db.text("ALTER TABLE order_items ADD COLUMN created_at DATETIME"))
                if 'updated_at' not in cols_o:
                    db.session.execute(db.text("ALTER TABLE order_items ADD COLUMN updated_at DATETIME"))

            # email_contacts 表
            res_e = db.session.execute(db.text("PRAGMA table_info(email_contacts)")).fetchall()
            cols_e = {row[1] for row in res_e}
            if cols_e:
                if 'is_active' not in cols_e:
                    db.session.execute(db.text("ALTER TABLE email_contacts ADD COLUMN is_active BOOLEAN DEFAULT 1 NOT NULL"))
                    db.session.execute(db.text("CREATE INDEX IF NOT EXISTS idx_email_contacts_is_active ON email_contacts(is_active)"))

            db.session.commit()
        except Exception:
            db.session.rollback()


# ==================== 数据统计API ====================

@app.route('/api/stats', methods=['GET'])
def get_stats():
    """
    获取数据统计
    按照学校级别进行天级数据统计
    """
    try:
        # 分页参数
        page = int(request.args.get('page', 1))
        per_page = int(request.args.get('per_page', 20))
        
        # 筛选参数
        start_date = request.args.get('start_date')
        end_date = request.args.get('end_date')
        school = request.args.get('school')
        
        # 构建查询条件
        filters = []
        if start_date:
            filters.append(WorkRecord.date >= start_date)
        if end_date:
            filters.append(WorkRecord.date <= end_date)
        
        # 获取所有符合条件的工作记录
        work_records = WorkRecord.query.filter(*filters).all()
        
        # 获取所有涉及的学校
        schools = set()
        for record in work_records:
            school_name = record.person.school if record.person else ''
            schools.add(school_name)
        if school:
            schools = {school}
        # 过滤掉None值
        schools = {s for s in schools if s is not None}
        
        # 获取所有涉及的日期
        dates = set()
        for record in work_records:
            dates.add(record.date)
        dates = sorted(dates)
        
        # 统计结果
        stats = []
        
        for stat_date in dates:
            for stat_school in schools:
                # 1. 产出目标：等于当天的应出勤人数
                attendance = AttendanceReport.query.filter(
                    AttendanceReport.date == stat_date,
                    AttendanceReport.school == stat_school
                ).first()
                output_target = attendance.should_count if attendance else 0
                
                # 2. 产出人天：实际量/订单管理中匹配出来的效率后进行累加
                output_days = 0.0
                
                # 获取当天该学校的工作记录
                day_records = [r for r in work_records if r.date == stat_date and (r.person.school if r.person else '') == stat_school]
                
                for record in day_records:
                    # 日期对应订单管理中的月份
                    month = stat_date.strftime('%Y-%m')
                    # 项目对应订单管理中的二级项目
                    project = record.project
                    # 角色对应订单管理中的角色
                    role = record.role
                    
                    # 查找匹配的订单
                    order = OrderItem.query.filter(
                        OrderItem.settle_month == month,
                        OrderItem.project_level2 == project,
                        OrderItem.role == role
                    ).first()
                    
                    if order and order.standard > 0:
                        # 实际量/效率 = 产出人天
                        record_days = record.actual_amount / order.standard
                        output_days += record_days
                
                # 3. 完成率：产出人天/产出目标
                completion_rate = output_days / output_target if output_target > 0 else 0
                
                # 4. 产值：如果学校名称中有“基地”，产值=96.15*产出人天，否则产值=95.24*产出人天
                if '基地' in stat_school:
                    output_value = 96.15 * output_days
                else:
                    output_value = 95.24 * output_days
                
                # 5. 人均产值：产值/产出目标
                per_capita_value = output_value / output_target if output_target > 0 else 0
                
                # 6. 损耗：数据从损耗统计模块获取
                loss = 0.0
                loss_records = LossRecord.query.filter(
                    LossRecord.date == stat_date,
                    LossRecord.school == stat_school
                ).all()
                for loss_record in loss_records:
                    loss += loss_record.person_days
                
                # 7. 流失人数：从人员信息模块获取
                lost_count = 0
                # 流失人数是指在当天退出的人数
                persons = Person.query.filter(
                    Person.exit_date == stat_date,
                    Person.school == stat_school
                ).all()
                lost_count = len(persons)
                
                # 添加统计结果
                stats.append({
                    'id': f"{stat_date}_{stat_school}",
                    'date': stat_date,
                    'school': stat_school,
                    'output_target': output_target,
                    'output_days': round(output_days, 2),
                    'completion_rate': round(completion_rate, 4),
                    'output_value': round(output_value, 2),
                    'per_capita_value': round(per_capita_value, 2),
                    'loss': round(loss, 2),
                    'lost_count': lost_count
                })
        
        # 分页
        start = (page - 1) * per_page
        end = start + per_page
        paginated_stats = stats[start:end]
        
        return jsonify({
            'success': True,
            'data': paginated_stats,
            'pagination': {
                'page': page,
                'per_page': per_page,
                'total': len(stats),
                'pages': (len(stats) + per_page - 1) // per_page
            }
        })
    except Exception as e:
        return jsonify({
            'success': False,
            'message': str(e)
        }), 500

@app.route('/api/stats/export', methods=['GET'])
def export_stats():
    """
    导出数据统计
    """
    try:
        # 筛选参数
        start_date = request.args.get('start_date')
        end_date = request.args.get('end_date')
        school = request.args.get('school')
        
        # 构建查询条件
        filters = []
        if start_date:
            filters.append(WorkRecord.date >= start_date)
        if end_date:
            filters.append(WorkRecord.date <= end_date)
        
        # 获取所有符合条件的工作记录
        work_records = WorkRecord.query.filter(*filters).all()
        
        # 获取所有涉及的学校
        schools = set()
        for record in work_records:
            school_name = record.person.school if record.person else ''
            schools.add(school_name)
        if school:
            schools = {school}
        # 过滤掉None值
        schools = {s for s in schools if s is not None}
        
        # 获取所有涉及的日期
        dates = set()
        for record in work_records:
            dates.add(record.date)
        dates = sorted(dates)
        
        # 统计结果
        stats = []
        
        for stat_date in dates:
            for stat_school in schools:
                # 1. 产出目标：等于当天的应出勤人数
                attendance = AttendanceReport.query.filter(
                    AttendanceReport.date == stat_date,
                    AttendanceReport.school == stat_school
                ).first()
                output_target = attendance.should_count if attendance else 0
                
                # 2. 产出人天：实际量/订单管理中匹配出来的效率后进行累加
                output_days = 0.0
                
                # 获取当天该学校的工作记录
                day_records = [r for r in work_records if r.date == stat_date and (r.person.school if r.person else '') == stat_school]
                
                for record in day_records:
                    # 日期对应订单管理中的月份
                    month = stat_date.strftime('%Y-%m')
                    # 项目对应订单管理中的二级项目
                    project = record.project
                    # 角色对应订单管理中的角色
                    role = record.role
                    
                    # 查找匹配的订单
                    order = OrderItem.query.filter(
                        OrderItem.settle_month == month,
                        OrderItem.project_level2 == project,
                        OrderItem.role == role
                    ).first()
                    
                    if order and order.standard > 0:
                        # 实际量/效率 = 产出人天
                        record_days = record.actual_amount / order.standard
                        output_days += record_days
                
                # 3. 完成率：自动计算，产出人天/产出目标
                completion_rate = output_days / output_target if output_target > 0 else 0
                
                # 4. 产值：如果学校名称中有“基地”，产值=96.15*产出人天，否则产值=95.24*产出人天
                if '基地' in stat_school:
                    output_value = 96.15 * output_days
                else:
                    output_value = 95.24 * output_days
                
                # 5. 人均产值：自动计算，产值/产出目标
                per_capita_value = output_value / output_target if output_target > 0 else 0
                
                # 6. 损耗：数据从损耗统计模块获取
                loss = 0.0
                loss_records = LossRecord.query.filter(
                    LossRecord.date == stat_date,
                    LossRecord.school == stat_school
                ).all()
                for loss_record in loss_records:
                    loss += loss_record.person_days
                
                # 7. 流失人数：从人员信息模块获取
                lost_count = 0
                # 流失人数是指在当天退出的人数
                persons = Person.query.filter(
                    Person.exit_date == stat_date,
                    Person.school == stat_school
                ).all()
                lost_count = len(persons)
                
                # 添加统计结果
                stats.append({
                    '日期': stat_date,
                    '学校': stat_school,
                    '产出目标': output_target,
                    '产出人天': round(output_days, 2),
                    '完成率': f"{round(completion_rate * 100, 2)}%",
                    '产值': round(output_value, 2),
                    '人均产值': round(per_capita_value, 2),
                    '损耗': round(loss, 2),
                    '流失人数': lost_count
                })
        
        # 创建Excel文件
        df = pd.DataFrame(stats)
        
        # 设置文件名
        filename = f"数据统计_{datetime.now().strftime('%Y%m%d%H%M%S')}.xlsx"
        
        # 创建内存缓冲区
        output = io.BytesIO()
        
        # 写入Excel文件
        with pd.ExcelWriter(output, engine='openpyxl') as writer:
            df.to_excel(writer, index=False, sheet_name='数据统计')
        
        # 重置缓冲区指针
        output.seek(0)
        
        # 返回文件
        return Response(
            output.read(),
            mimetype='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            headers={
                'Content-Disposition': f'attachment; filename={filename}'
            }
        )
    except Exception as e:
        return jsonify({
            'success': False,
            'message': str(e)
        }), 500


def get_previous_period(period_type, year, week=None, month=None):
    """
    计算上个周期的年份、周数或月份
    """
    if period_type == 'week':
        if week == 1:
            return year - 1, 53, None
        else:
            return year, week - 1, None
    elif period_type == 'month':
        if month == 1:
            return year - 1, None, 12
        else:
            return year, None, month - 1
    return year, week, month

def calculate_school_statistics(school, start_date, end_date):
    """
    计算单个学校在指定周期的统计数据
    """
    work_records = WorkRecord.query.join(Person).filter(
        Person.school == school,
        WorkRecord.date >= start_date,
        WorkRecord.date <= end_date
    ).all()
    
    if not work_records:
        return None
    
    active_persons = Person.query.filter(
        Person.school == school,
        Person.is_active == True,
        Person.entry_date <= end_date,
        db.or_(Person.exit_date.is_(None), Person.exit_date > end_date)
    ).count()
    
    exit_persons = Person.query.filter(
        Person.school == school,
        Person.exit_date >= start_date,
        Person.exit_date <= end_date
    ).count()
    
    entry_persons = Person.query.filter(
        Person.school == school,
        Person.entry_date >= start_date,
        Person.entry_date <= end_date
    ).count()
    
    coefficient = 96.15 if school == 'xx基地' else 95.24
    
    total_work_days = 0
    for record in work_records:
        if record.project and record.role and record.date:
            month_str = record.date.strftime('%Y-%m')
            order = OrderItem.query.filter(
                OrderItem.settle_month == month_str,
                OrderItem.project_level2 == record.project,
                OrderItem.role == record.role
            ).first()
            if order and order.standard and order.standard > 0:
                work_days = (record.actual_amount or 0) / order.standard
                total_work_days += work_days
    
    avg_work_days = round(total_work_days / active_persons, 2) if active_persons > 0 else 0
    
    total_value = total_work_days * coefficient
    
    avg_value = round(total_value / active_persons, 2) if active_persons > 0 else 0
    
    attendance_records = AttendanceReport.query.filter(
        AttendanceReport.school == school,
        AttendanceReport.date >= start_date,
        AttendanceReport.date <= end_date
    ).all()
    
    total_should_count = sum(record.should_count or 0 for record in attendance_records)
    target_value = total_should_count * coefficient
    
    achievement_rate = round((total_value / target_value * 100), 2) if target_value > 0 else 0
    
    person_work_stats = {}
    
    for record in work_records:
        person_id = record.person_id
        if person_id not in person_work_stats:
            person_work_stats[person_id] = {
                'work_days': 0,
                'work_dates': set()
            }
        
        if record.date:
            person_work_stats[person_id]['work_dates'].add(record.date)
        
        if record.project and record.role and record.date:
            month_str = record.date.strftime('%Y-%m')
            order = OrderItem.query.filter(
                OrderItem.settle_month == month_str,
                OrderItem.project_level2 == record.project,
                OrderItem.role == record.role
            ).first()
            if order and order.standard and order.standard > 0:
                work_days = (record.actual_amount or 0) / order.standard
                person_work_stats[person_id]['work_days'] += work_days
    
    achieved_count = 0
    for person_id, stats in person_work_stats.items():
        personal_value = stats['work_days'] * coefficient
        work_days_count = len(stats['work_dates'])
        personal_target = work_days_count * coefficient
        
        if personal_target > 0 and personal_value >= personal_target:
            achieved_count += 1
    
    total_workers = len(person_work_stats)
    achievement_ratio = round((achieved_count / total_workers * 100), 2) if total_workers > 0 else 0
    
    # 计算损耗数据
    loss_records = LossRecord.query.filter(
        LossRecord.school == school,
        LossRecord.date >= start_date,
        LossRecord.date <= end_date
    ).all()
    
    # 计算总损耗人天
    total_loss_days = sum(record.person_days or 0 for record in loss_records)
    
    # 按类型分组统计损耗人天
    loss_by_type = {}
    for record in loss_records:
        loss_type = record.type
        if loss_type not in loss_by_type:
            loss_by_type[loss_type] = 0
        loss_by_type[loss_type] += (record.person_days or 0)
    
    # 计算人均损耗人天
    avg_loss_days = round(total_loss_days / active_persons, 2) if active_persons > 0 else 0
    
    return {
        'school': school,
        'active_persons': active_persons,
        'exit_persons': exit_persons,
        'entry_persons': entry_persons,
        'total_work_days': round(total_work_days, 2),
        'avg_work_days': avg_work_days,
        'target_value': round(target_value, 2),
        'total_value': round(total_value, 2),
        'avg_value': avg_value,
        'achievement_rate': achievement_rate,
        'achieved_count': achieved_count,
        'achievement_ratio': achievement_ratio,
        # 新增损耗字段
        'total_loss_days': round(total_loss_days, 2),
        'avg_loss_days': avg_loss_days,
        'loss_by_type': loss_by_type
    }

@app.route('/api/school-summary-statistics', methods=['GET'])
@login_required
def get_school_summary_statistics():
    """
    获取学校汇总统计数据
    参数：
    - period_type: 周期类型（week/month）
    - year: 年份
    - week: 周数（period_type为week时必填）
    - month: 月份（period_type为month时必填）
    """
    try:
        user = get_session_user()
        is_admin = user and user.get('role') == 'admin'
        
        if not is_admin:
            return jsonify({'success': False, 'message': '权限不足，仅管理员可访问'}), 403
        
        period_type = request.args.get('period_type', 'month').strip()
        year = request.args.get('year', type=int)
        week = request.args.get('week', type=int)
        month = request.args.get('month', type=int)
        
        if not year:
            return jsonify({'success': False, 'message': '年份参数必填'}), 400
        
        if period_type == 'week':
            if not week or week < 1 or week > 53:
                return jsonify({'success': False, 'message': '周数参数无效，应为1-53'}), 400
            start_date = date.fromisocalendar(year, week, 1)
            end_date = date.fromisocalendar(year, week, 7)
        elif period_type == 'month':
            if not month or month < 1 or month > 12:
                return jsonify({'success': False, 'message': '月份参数无效，应为1-12'}), 400
            start_date = date(year, month, 1)
            if month == 12:
                end_date = date(year + 1, 1, 1) - timedelta(days=1)
            else:
                end_date = date(year, month + 1, 1) - timedelta(days=1)
        else:
            return jsonify({'success': False, 'message': '周期类型参数无效，应为week或month'}), 400
        
        prev_year, prev_week, prev_month = get_previous_period(period_type, year, week, month)
        
        if period_type == 'week':
            prev_start_date = date.fromisocalendar(prev_year, prev_week, 1)
            prev_end_date = date.fromisocalendar(prev_year, prev_week, 7)
        else:
            prev_start_date = date(prev_year, prev_month, 1)
            if prev_month == 12:
                prev_end_date = date(prev_year + 1, 1, 1) - timedelta(days=1)
            else:
                prev_end_date = date(prev_year, prev_month + 1, 1) - timedelta(days=1)
        
        schools_query = db.session.query(Person.school).filter(
            Person.school.isnot(None),
            Person.school != ''
        ).distinct().all()
        schools = [s[0] for s in schools_query if s[0]]
        
        statistics = []
        
        for school in schools:
            current_stats = calculate_school_statistics(school, start_date, end_date)
            
            if not current_stats:
                continue
            
            prev_stats = calculate_school_statistics(school, prev_start_date, prev_end_date)
            
            if prev_stats:
                current_stats['prev_total_work_days'] = prev_stats['total_work_days']
                current_stats['prev_avg_work_days'] = prev_stats['avg_work_days']
                current_stats['prev_total_value'] = prev_stats['total_value']
                current_stats['prev_avg_value'] = prev_stats['avg_value']
                current_stats['prev_achievement_rate'] = prev_stats['achievement_rate']
                current_stats['prev_achievement_ratio'] = prev_stats['achievement_ratio']
                current_stats['prev_active_persons'] = prev_stats['active_persons']
                # 新增损耗上期数据
                current_stats['prev_total_loss_days'] = prev_stats.get('total_loss_days', 0)
                current_stats['prev_avg_loss_days'] = prev_stats.get('avg_loss_days', 0)
            else:
                current_stats['prev_total_work_days'] = None
                current_stats['prev_avg_work_days'] = None
                current_stats['prev_total_value'] = None
                current_stats['prev_avg_value'] = None
                current_stats['prev_achievement_rate'] = None
                current_stats['prev_achievement_ratio'] = None
                current_stats['prev_active_persons'] = None
                # 新增损耗上期数据
                current_stats['prev_total_loss_days'] = None
                current_stats['prev_avg_loss_days'] = None
            
            statistics.append(current_stats)
        
        return jsonify({
            'success': True,
            'data': {
                'period': {
                    'type': period_type,
                    'year': year,
                    'week': week if period_type == 'week' else None,
                    'month': month if period_type == 'month' else None,
                    'start_date': start_date.strftime('%Y-%m-%d'),
                    'end_date': end_date.strftime('%Y-%m-%d')
                },
                'statistics': statistics
            }
        })
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 500


# ==================== 启动应用 ====================

# SQLite外键约束启用
(lambda: event.listens_for(Engine, "connect")(lambda conn, rec: conn.cursor().execute("PRAGMA foreign_keys=ON").close()) if str(app.config.get('SQLALCHEMY_DATABASE_URI','')).startswith('sqlite') else None)()

LOSS_TYPES = ['培训','停产','请假','调休','空产','返修','停电','断网','平台问题','考试','上课','其他']

if __name__ == '__main__':
    init_db()
    # 增加请求体大小限制，防止413错误
    app.config['MAX_CONTENT_LENGTH'] = 10 * 1024 * 1024  # 10MB
    app.run(debug=True, host='0.0.0.0', port=1111)

