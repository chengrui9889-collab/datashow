// Vue 3 管理界面应用
const { createApp } = Vue;

// 配置 axios
// 动态获取后端API地址，支持外部网络访问
const currentHost = window.location.host;
const currentProtocol = window.location.protocol;
if (currentHost.includes(':1111') || !currentHost.includes(':')) {
    axios.defaults.baseURL = `${currentProtocol}//${currentHost.split(':')[0]}:1111`;
} else {
    axios.defaults.baseURL = `${currentProtocol}//${currentHost}`;
}
axios.defaults.withCredentials = true; // 发送会话 Cookie
axios.interceptors.response.use(
    resp => resp,
    err => {
        if (err.response && err.response.status === 401) {
            // 未登录或会话失效，跳转登录页
            window.location.href = '/login.html';
        }
        return Promise.reject(err);
    }
);

createApp({
    data() {
        return {
            currentTab: 'work',
            tabs: [],
            currentUser: null,
            message: { text: '', type: 'success' },
            showAccountMenu: false,
            authLoaded: false,
            // 管理员学校切换
            selectedSchool: '',
            tempSchoolForEdit: '', // 临时保存编辑时的学校选择
            schoolOptions: [],
            
            // 作业记录相关
            workRecords: [],
            workPagination: { page: 1, per_page: 20, total: 0, pages: 1 },
            workFilters: {
                person_name: '',
                group_id: '',
                start_date: '',
                end_date: '',
                school: ''
            },
            selectedWorks: [],
            selectAllWorks: false,
            showWorkForm: false,
            editingWork: null,
            workForm: {
                date: '',
                person_id: '',
                group_id: '',
                project: '',
                role: '',
                target_amount: 0,
                actual_amount: 0,
                work_duration: 0,
                points: 0
            },
            
            // 小组相关
            groups: [],
            showGroupForm: false,
            editingGroup: null,
            groupForm: {
                name: '',
                slogan: '',
                school: '',
                avatar: null,
                avatarPreview: ''
            },
            
            // 人员相关
            persons: [],
            personPagination: { page: 1, per_page: 20, total: 0, pages: 1 },
            personFilters: {
                group_id: '',
                is_active: '',
                search: '',
                school: ''
            },
            selectedPersons: [],
            selectAllPersons: false,
            showPersonForm: false,
            editingPerson: null,
            personForm: {
                name: '',
                group_id: '',
                school: '',
                is_active: true,
                entry_date: '',
                exit_date: '',
                avatar: null,
                avatarPreview: ''
            },
            // 损耗统计与出勤报备使用的人员下拉选项
            personOptions: [],
            // 人员批量导入
            showPersonImportDialog: false,
            personImportFile: null,
            personAvatarZipFile: null,
            personImportResult: null,

            attendance: [],
            attendancePagination: { page: 1, per_page: 20, total: 0, pages: 1 },
            attendanceFilters: { start_date: '', end_date: '', school: '' },
            showAttendanceForm: false,
            editingAttendance: null,
            attendanceForm: { date: '', school: '', should_count: 0, actual_count: 0, late_count: 0, absent_count: 0 },
            showAttendanceImport: false,
            attendanceImportFile: null,
            attendanceImportResult: null,

            loss: [],
            lossPagination: { page: 1, per_page: 20, total: 0, pages: 1 },
            lossFilters: { start_date: '', end_date: '', person_name: '', type: '', school: '' },
            lossTypes: ['培训','停产','请假','调休','空产','返修','停电','断网','平台问题','考试','上课','旷工','其他'],
            showLossForm: false,
            editingLoss: null,
            lossForm: { date: '', school: '', person_name: '', type: '', person_days: 0, detail: '' },
            lossStats: [],
            showLossImport: false,
            lossImportFile: null,
            lossImportResult: null,
            // 损耗在线表格
            showLossOnlineTable: false,
            lossOnlineTableData: [],
            lossOnlineTableResult: null,

            orders: [],
            orderPagination: { page: 1, per_page: 20, total: 0, pages: 1 },
            orderFilters: { settle_month: '', client: '' },
            showOrderForm: false,
            editingOrder: null,
            orderForm: { settle_month: '', client: '', project_level1: '', project_level2: '', role: '制作', unit: '框', standard: 0 },
            showOrderImport: false,
            orderImportFile: null,
            
            // 批量导入
            showImportDialog: false,
            importFile: null,
            importResult: null,
            
            // 在线表格
            showOnlineTable: false,
            onlineTableData: [],
            onlineTableResult: null,

            // 用户管理
            users: [],
            userPagination: { page: 1, per_page: 20, total: 0, pages: 1 },
            userFilters: { search: '' },
            showUserForm: false,
            editingUser: null,
            userForm: { username: '', school: '', onsite_leader: '', sales_leader: '', sales_email: '', email: '', school_contacts: [] },
            // 账号密码弹窗
            showCredentials: false,
            credentials: { username: '', password: '' },
            // 自助修改密码
            showSelfReset: false,
            selfReset: { old_password: '', new_password: '' },

            // 邮件联系人
            emailContacts: [],
            emailContactPagination: { page: 1, per_page: 20, total: 0, pages: 1 },
            emailContactFilters: { recipient_type: '' },
            showEmailContactForm: false,
            editingEmailContact: null,
            emailContactForm: { name: '', department: '', position: '', email: '', recipient_type: 'cc' },
            
            // 学校汇总统计
            summaryPeriod: {
                type: 'month',
                year: new Date().getFullYear(),
                month: new Date().getMonth() + 1,
                week: this.getWeekNumber(new Date())
            },
            summaryYearOptions: [],
            summaryData: [],
            summaryLoading: false,
            summarySort: {
                field: 'school',
                order: 'asc'
            }
            
        };
    },
    created() {
        const currentYear = new Date().getFullYear();
        for (let y = currentYear - 5; y <= currentYear + 1; y++) {
            this.summaryYearOptions.push(y);
        }
    },
    async mounted() {
        await this.checkAuth();
        this.initTabsForRole();
        this.authLoaded = true;
        this.loadGroups();
        this.loadPersons();
        this.loadPersonOptions();
        this.loadWorkRecords();
        // 仅管理员加载用户列表
        if (this.currentUser && this.currentUser.role === 'admin') {
            this.loadUsers();
            this.loadSchools();
            this.selectedSchool = (this.currentUser.school || '').trim();
            this.loadEmailContacts();
        }
        this.loadAttendance();
        this.loadLoss();
        this.$nextTick(() => { this.enableDateQuickPick(); });
    },
    watch: {
        currentTab(val) {
            if (val === 'orders') {
                this.orderPagination.page = 1;
                this.loadOrders();
            }
        },
        showGroupForm(val) {
            try {
                if (val && !this.editingGroup && this.currentUser && this.currentUser.role !== 'admin') {
                    this.groupForm.school = this.currentUser?.school || '';
                }
            } catch (e) { /* 忽略 */ }
            if (val) this.$nextTick(() => { this.enableDateQuickPick(); });
        },
        showPersonForm(val) {
            try {
                if (val && !this.editingPerson && this.currentUser && this.currentUser.role !== 'admin') {
                    this.personForm.school = this.currentUser?.school || '';
                }
            } catch (e) { /* 忽略 */ }
            if (val) this.$nextTick(() => { this.enableDateQuickPick(); });
        },
        'groupForm.school'(val) {
            try {
                if (this.currentUser && this.currentUser.role !== 'admin') {
                    const fixed = this.currentUser?.school || '';
                    if (val !== fixed) this.groupForm.school = fixed;
                }
            } catch (e) { /* 忽略 */ }
        },
        selectedSchool(val) {
            try {
                if (this.currentUser && this.currentUser.role === 'admin') {
                    this.loadPersonOptions();
                }
            } catch (e) { /* 忽略 */ }
        },
        'personForm.group_id'(val) {
            this.checkPersonGroupSchool();
        },
        'personForm.school'(val) {
            try {
                if (this.currentUser && this.currentUser.role !== 'admin') {
                    const fixed = this.currentUser?.school || '';
                    if (val !== fixed) this.personForm.school = fixed;
                    return;
                }
            } catch (e) { /* 忽略 */ }
            this.checkPersonGroupSchool();
        },
        showAttendanceForm(val) {
            try {
                if (val && !this.editingAttendance && this.currentUser && this.currentUser.role !== 'admin') {
                    this.attendanceForm.school = this.currentUser?.school || '';
                }
                if (val && !this.editingAttendance) {
                    const d = new Date();
                    const m = ('0' + (d.getMonth() + 1)).slice(-2);
                    const day = ('0' + d.getDate()).slice(-2);
                    const today = `${d.getFullYear()}-${m}-${day}`;
                    if (!this.attendanceForm.date) this.attendanceForm.date = today;
                }
            } catch (e) { /* 忽略 */ }
            if (val) this.$nextTick(() => { this.enableDateQuickPick(); });
        },
        showLossForm(val) {
            try {
                if (val && !this.editingLoss && this.currentUser && this.currentUser.role !== 'admin') {
                    this.lossForm.school = this.currentUser?.school || '';
                }
                if (val && !this.editingLoss) {
                    const d = new Date();
                    const m = ('0' + (d.getMonth() + 1)).slice(-2);
                    const day = ('0' + d.getDate()).slice(-2);
                    const today = `${d.getFullYear()}-${m}-${day}`;
                    if (!this.lossForm.date) this.lossForm.date = today;
                    if (!this.lossForm.type) this.lossForm.type = (this.lossTypes && this.lossTypes.length ? this.lossTypes[0] : '');
                }
            } catch (e) { /* 忽略 */ }
            if (val) this.$nextTick(() => { this.enableDateQuickPick(); });
        },
        showWorkForm(val) {
            if (val) {
                this.loadPersonOptions();
                this.$nextTick(() => { this.enableDateQuickPick(); });
            } else {
                // 表单关闭时恢复原来的学校选择
                if (this.currentUser && this.currentUser.role === 'admin' && this.tempSchoolForEdit) {
                    this.selectedSchool = this.tempSchoolForEdit;
                    this.tempSchoolForEdit = '';
                }
            }
        },
        // 监听作业数据学校筛选变化
        'workFilters.school'(newVal) {
            if (this.currentUser && this.currentUser.role === 'admin') {
                this.loadGroups(newVal);
                // 重置小组筛选
                this.workFilters.group_id = '';
            }
        },
        // 监听人员信息学校筛选变化
        'personFilters.school'(newVal) {
            if (this.currentUser && this.currentUser.role === 'admin') {
                this.loadGroups(newVal);
                // 重置小组筛选
                this.personFilters.group_id = '';
            }
        },
        // 监听损耗统计学校筛选变化
        'lossFilters.school'(newVal) {
            if (this.currentUser && this.currentUser.role === 'admin') {
                this.selectedSchool = newVal;
                this.loadPersonOptions();
                // 重置人员筛选
                this.lossFilters.person_name = '';
            }
        },
        showOrderForm(val) {
            if (val) this.$nextTick(() => { this.enableDateQuickPick(); });
        },
        editingAttendance(val) {
            if (!val) {
                this.attendanceForm = { date: '', school: '', should_count: 0, actual_count: 0, late_count: 0, absent_count: 0 };
                if (this.currentUser && this.currentUser.role !== 'admin') this.attendanceForm.school = this.currentUser?.school || '';
                const d = new Date();
                const m = ('0' + (d.getMonth() + 1)).slice(-2);
                const day = ('0' + d.getDate()).slice(-2);
                this.attendanceForm.date = `${d.getFullYear()}-${m}-${day}`;
            }
        },
        editingLoss(val) {
            if (!val) {
                this.lossForm = { date: '', school: '', person_name: '', type: '', person_days: 0, detail: '' };
                if (this.currentUser && this.currentUser.role !== 'admin') this.lossForm.school = this.currentUser?.school || '';
                const d = new Date();
                const m = ('0' + (d.getMonth() + 1)).slice(-2);
                const day = ('0' + d.getDate()).slice(-2);
                this.lossForm.date = `${d.getFullYear()}-${m}-${day}`;
                this.lossForm.type = (this.lossTypes && this.lossTypes.length ? this.lossTypes[0] : '');
            }
        }
    },
    computed: {
        sortedSummaryData() {
            if (!this.summaryData || this.summaryData.length === 0) {
                return [];
            }
            const data = [...this.summaryData];
            const field = this.summarySort.field;
            const order = this.summarySort.order;
            
            data.sort((a, b) => {
                let valA = a[field];
                let valB = b[field];
                
                if (typeof valA === 'string') {
                    valA = valA.toLowerCase();
                    valB = valB.toLowerCase();
                }
                
                if (valA < valB) return order === 'asc' ? -1 : 1;
                if (valA > valB) return order === 'asc' ? 1 : -1;
                return 0;
            });
            
            return data;
        }
    },
    methods: {
        enableDateQuickPick() {
            try {
                const inputs = document.querySelectorAll('input[type="date"], input[type="month"]');
                inputs.forEach(el => {
                    if (el.dataset.pickerBound === '1') return;
                    const fn = () => { try { if (typeof el.showPicker === 'function') el.showPicker(); } catch (_) {} };
                    el.addEventListener('click', fn);
                    el.addEventListener('focus', fn);
                    el.dataset.pickerBound = '1';
                });
            } catch (_) {}
        },
        // 消息提示
        showMessage(text, type = 'success') {
            this.message = { text, type };
            setTimeout(() => {
                this.message.text = '';
            }, 5000);
        },

        // 跳转数据展示大屏
        openDashboard() {
            try {
                const base = `${window.location.origin}/screen1.html`;
                // 管理员必须显式选择学校；普通用户使用自身学校
                if (this.currentUser && this.currentUser.role === 'admin') {
                    const school = (this.selectedSchool || '').trim();
                    if (!school) {
                        this.showMessage('请先在下拉框中选择学校再打开大屏', 'error');
                        return;
                    }
                    const url = `${base}?school=${encodeURIComponent(school)}`;
                    window.open(url, '_blank');
                    return;
                }
                const school = (this.currentUser && this.currentUser.school) ? this.currentUser.school.trim() : '';
                const url = school ? `${base}?school=${encodeURIComponent(school)}` : base;
                window.open(url, '_blank');
            } catch (e) {
                this.showMessage('打开大屏失败：' + (e && e.message ? e.message : e), 'error');
            }
        },
        toggleAccountMenu() {
            this.showAccountMenu = !this.showAccountMenu;
        },
        async loadSchools() {
            try {
                const res = await axios.get('/api/schools');
                if (res.data && res.data.success) {
                    this.schoolOptions = res.data.data || [];
                }
            } catch (e) {
                this.showMessage('加载学校列表失败：' + (e.response?.data?.message || e.message), 'error');
            }
        },
        async loadPersonOptions() {
            try {
                const res = await axios.get('/api/persons?per_page=500');
                if (res.data && res.data.success) {
                    let list = res.data.data || [];
                    if (this.currentUser && this.currentUser.role === 'admin') {
                        const s = (this.selectedSchool || '').trim();
                        if (s) list = list.filter(p => (p.school || '').trim() === s);
                    }
                    this.personOptions = list;
                }
            } catch (e) { /* 忽略 */ }
        },
        async loadAttendance() {
            try { const params = new URLSearchParams({ page: this.attendancePagination.page, per_page: this.attendancePagination.per_page }); if (this.attendanceFilters.start_date) params.append('start_date', this.attendanceFilters.start_date); if (this.attendanceFilters.end_date) params.append('end_date', this.attendanceFilters.end_date); if (this.attendanceFilters.school) params.append('school', this.attendanceFilters.school); const res = await axios.get(`/api/attendance?${params}`); if (res.data.success) { this.attendance = res.data.data; this.attendancePagination = res.data.pagination; } } catch (e) { this.showMessage('加载失败：' + (e.response?.data?.message || e.message), 'error'); }
        },
        resetAttendanceFilters() { this.attendanceFilters = { start_date: '', end_date: '', school: '' }; this.attendancePagination.page = 1; this.loadAttendance(); },
        editAttendance(r) { this.editingAttendance = r; this.attendanceForm = { ...r }; this.showAttendanceForm = true; },
        async saveAttendance() { try { const url = this.editingAttendance ? `/api/attendance/${this.editingAttendance.id}` : '/api/attendance'; const method = this.editingAttendance ? 'put' : 'post'; const res = await axios[method](url, this.attendanceForm); if (res.data.success) { this.showMessage(res.data.message); this.showAttendanceForm = false; this.editingAttendance = null; this.loadAttendance(); } } catch (e) { this.showMessage('保存失败：' + (e.response?.data?.message || e.message), 'error'); } },
        async deleteAttendance(id) { if (!confirm('确定删除？')) return; try { const res = await axios.delete(`/api/attendance/${id}`); if (res.data.success) { this.showMessage('删除成功'); this.loadAttendance(); } } catch (e) { this.showMessage('删除失败：' + (e.response?.data?.message || e.message), 'error'); } },
        async exportAttendance() { try { const params = new URLSearchParams(); if (this.attendanceFilters.start_date) params.append('start_date', this.attendanceFilters.start_date); if (this.attendanceFilters.end_date) params.append('end_date', this.attendanceFilters.end_date); if (this.attendanceFilters.school) params.append('school', this.attendanceFilters.school); window.open(`/api/attendance/export?${params}`, '_blank'); } catch (e) { this.showMessage('导出失败：' + (e.response?.data?.message || e.message), 'error'); } },

        async loadLoss() { try { const params = new URLSearchParams({ page: this.lossPagination.page, per_page: this.lossPagination.per_page }); ['start_date','end_date','person_name','type','school'].forEach(k=>{ const v=this.lossFilters[k]; if(v) params.append(k,v); }); const res = await axios.get(`/api/loss?${params}`); if (res.data.success) { this.loss = res.data.data; this.lossPagination = res.data.pagination; } } catch (e) { this.showMessage('加载失败：' + (e.response?.data?.message || e.message), 'error'); } },
        resetLossFilters() { this.lossFilters = { start_date: '', end_date: '', person_name: '', type: '', school: '' }; this.lossPagination.page = 1; this.loadLoss(); },
        editLoss(r) { this.editingLoss = r; this.lossForm = { ...r }; this.showLossForm = true; },
        async saveLoss() { try { const url = this.editingLoss ? `/api/loss/${this.editingLoss.id}` : '/api/loss'; const method = this.editingLoss ? 'put' : 'post'; const res = await axios[method](url, this.lossForm); if (res.data.success) { this.showMessage(res.data.message); this.showLossForm = false; this.editingLoss = null; this.loadLoss(); } } catch (e) { this.showMessage('保存失败：' + (e.response?.data?.message || e.message), 'error'); } },
        async deleteLoss(id) { if (!confirm('确定删除？')) return; try { const res = await axios.delete(`/api/loss/${id}`); if (res.data.success) { this.showMessage('删除成功'); this.loadLoss(); } } catch (e) { this.showMessage('删除失败：' + (e.response?.data?.message || e.message), 'error'); } },
        async loadLossStats() { try { const params = new URLSearchParams(); ['start_date','end_date','school'].forEach(k=>{ const v=this.lossFilters[k]; if(v) params.append(k,v); }); const res = await axios.get(`/api/loss/stats?${params}`); if (res.data.success) this.lossStats = res.data.data; } catch (e) { this.showMessage('统计失败：' + (e.response?.data?.message || e.message), 'error'); } },

        // 出勤报备批量导入
        handleAttendanceImportFile(e) { this.attendanceImportFile = e.target.files[0]; this.attendanceImportResult = null; },
        async downloadAttendanceTemplate() { try { window.open('/api/attendance/import-template', '_blank'); } catch (e) { this.showMessage('模板下载失败：' + (e.response?.data?.message || e.message), 'error'); } },
        async doAttendanceImport() {
            if (!this.attendanceImportFile) { this.showMessage('请选择文件', 'error'); return; }
            try {
                const fd = new FormData();
                fd.append('file', this.attendanceImportFile);
                const res = await axios.post('/api/attendance/batch-import', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
                if (res.data.success) {
                    this.attendanceImportResult = { success: true, message: res.data.message, errors: res.data.errors || [] };
                    this.showMessage(res.data.message);
                    this.loadAttendance();
                } else {
                    this.attendanceImportResult = { success: false, message: res.data.message, errors: res.data.errors || [] };
                }
            } catch (e) {
                this.attendanceImportResult = { success: false, message: '导入失败：' + (e.response?.data?.message || e.message), errors: [] };
            }
        },

        // 损耗统计批量导入
        handleLossImportFile(e) { this.lossImportFile = e.target.files[0]; this.lossImportResult = null; },
        async downloadLossTemplate() { try { window.open('/api/loss/import-template', '_blank'); } catch (e) { this.showMessage('模板下载失败：' + (e.response?.data?.message || e.message), 'error'); } },
        async doLossImport() {
            if (!this.lossImportFile) { this.showMessage('请选择文件', 'error'); return; }
            try {
                const fd = new FormData();
                fd.append('file', this.lossImportFile);
                const res = await axios.post('/api/loss/batch-import', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
                if (res.data.success) {
                    this.lossImportResult = { success: true, message: res.data.message, errors: res.data.errors || [] };
                    this.showMessage(res.data.message);
                    this.loadLoss();
                } else {
                    this.lossImportResult = { success: false, message: res.data.message, errors: res.data.errors || [] };
                }
            } catch (e) {
                this.lossImportResult = { success: false, message: '导入失败：' + (e.response?.data?.message || e.message), errors: [] };
            }
        },
        
        // ==================== 损耗在线表格 ====================
        openLossOnlineTable() {
            // 初始化表格数据（5行空数据）
            this.lossOnlineTableData = Array.from({ length: 5 }, () => ({
                date: '',
                school: this.currentUser?.role !== 'admin' ? (this.currentUser?.school || '') : '',
                person_name: '',
                type: '',
                person_days: 0,
                detail: ''
            }));
            this.lossOnlineTableResult = null;
            this.showLossOnlineTable = true;
            
            // 下一帧初始化键盘导航
            this.$nextTick(() => {
                this.initExcelNavigation('loss-online-table');
            });
        },
        
        addLossOnlineTableRow() {
            this.lossOnlineTableData.push({
                date: '',
                school: this.currentUser?.role !== 'admin' ? (this.currentUser?.school || '') : '',
                person_name: '',
                type: '',
                person_days: 0,
                detail: ''
            });
        },
        
        deleteLossOnlineTableRow(index) {
            if (this.lossOnlineTableData.length > 1) {
                this.lossOnlineTableData.splice(index, 1);
            } else {
                this.showMessage('至少保疙1行', 'error');
            }
        },
        
        async saveLossOnlineTableData() {
            try {
                // 过滤空行（所有关键字段都为空）
                const validData = this.lossOnlineTableData.filter(row => 
                    row.date || row.person_name || row.type
                );
                
                if (validData.length === 0) {
                    this.showMessage('请至少填写1行数据', 'error');
                    return;
                }
                
                const res = await axios.post('/api/loss/batch-save', {
                    records: validData
                });
                
                if (res.data.success) {
                    this.lossOnlineTableResult = {
                        success: true,
                        message: res.data.message,
                        errors: res.data.errors || []
                    };
                    this.showMessage(res.data.message);
                    this.loadLoss();
                } else {
                    this.lossOnlineTableResult = {
                        success: false,
                        message: res.data.message,
                        errors: res.data.errors || []
                    };
                }
            } catch (error) {
                this.lossOnlineTableResult = {
                    success: false,
                    message: '保存失败：' + (error.response?.data?.message || error.message),
                    errors: []
                };
                this.showMessage('保存失败：' + (error.response?.data?.message || error.message), 'error');
            }
        },
        
        // Excel风格粘贴功能 - 损耗统计表格
        pasteToLossOnlineTable(event, rowIndex, field) {
            const pasteData = event.clipboardData.getData('text');
            if (!pasteData) return;
            
            event.preventDefault();
            
            const fieldMap = ['date', 'school', 'person_name', 'type', 'person_days', 'detail'];
            const fieldIndex = fieldMap.indexOf(field);
            
            if (fieldIndex === -1) return;
            
            const rows = pasteData.split('\n').filter(r => r.trim());
            
            rows.forEach((rowData, idx) => {
                const targetRowIndex = rowIndex + idx;
                const cells = rowData.split('\t');
                
                while (this.lossOnlineTableData.length <= targetRowIndex) {
                    this.addLossOnlineTableRow();
                }
                
                cells.forEach((cellValue, cellIdx) => {
                    const targetFieldIndex = fieldIndex + cellIdx;
                    if (targetFieldIndex < fieldMap.length) {
                        const targetField = fieldMap[targetFieldIndex];
                        const trimmedValue = cellValue.trim();
                        
                        // 数据类型转换
                        if (targetField === 'person_days') {
                            this.lossOnlineTableData[targetRowIndex][targetField] = trimmedValue ? parseFloat(trimmedValue) || 0 : 0;
                        } else {
                            this.lossOnlineTableData[targetRowIndex][targetField] = trimmedValue;
                        }
                    }
                });
            });
            
            // 显示粘贴提示动画
            this.flashPastedCells('loss-online-table', rowIndex, fieldIndex, rows.length, Math.min(rows[0]?.split('\t').length || 1, fieldMap.length - fieldIndex));
        },

        async loadOrders() { try { const params = new URLSearchParams({ page: this.orderPagination.page, per_page: this.orderPagination.per_page }); if (this.orderFilters.settle_month) params.append('settle_month', this.orderFilters.settle_month); if (this.orderFilters.client) params.append('client', this.orderFilters.client); const res = await axios.get(`/api/orders?${params}`); if (res.data.success) { this.orders = res.data.data; this.orderPagination = res.data.pagination; } } catch (e) { this.showMessage('加载失败：' + (e.response?.data?.message || e.message), 'error'); } },
        resetOrderFilters() { this.orderFilters = { settle_month: '', client: '' }; this.orderPagination.page = 1; this.loadOrders(); },
        editOrder(r) { this.editingOrder = r; this.orderForm = { ...r }; this.showOrderForm = true; },
        async saveOrder() { try { const url = this.editingOrder ? `/api/orders/${this.editingOrder.id}` : '/api/orders'; const method = this.editingOrder ? 'put' : 'post'; const res = await axios[method](url, this.orderForm); if (res.data.success) { this.showMessage(res.data.message); this.showOrderForm = false; this.editingOrder = null; this.loadOrders(); } } catch (e) { this.showMessage('保存失败：' + (e.response?.data?.message || e.message), 'error'); } },
        async deleteOrder(id) { if (!confirm('确定删除？')) return; try { const res = await axios.delete(`/api/orders/${id}`); if (res.data.success) { this.showMessage('删除成功'); this.loadOrders(); } } catch (e) { this.showMessage('删除失败：' + (e.response?.data?.message || e.message), 'error'); } },
        handleOrderImportFile(e) { this.orderImportFile = e.target.files[0]; },
        async downloadOrderTemplate() {
            try {
                const url = '/api/orders/import-template';
                window.open(url, '_blank');
            } catch (error) {
                this.showMessage('模板下载失败：' + (error.response?.data?.message || error.message), 'error');
            }
        },
        async doOrderImport() { if (!this.orderImportFile) { this.showMessage('请选择文件', 'error'); return; } try { const fd = new FormData(); fd.append('file', this.orderImportFile); const res = await axios.post('/api/orders/batch-import', fd, { headers: { 'Content-Type': 'multipart/form-data' } }); if (res.data.success) { this.showMessage(res.data.message); this.showOrderImport = false; this.orderImportFile = null; this.loadOrders(); } else { this.showMessage(res.data.message, 'error'); } } catch (e) { this.showMessage('导入失败：' + (e.response?.data?.message || e.message), 'error'); } },
        async exportOrders() { try { window.open('/api/orders/export', '_blank'); } catch (e) { this.showMessage('导出失败：' + (e.response?.data?.message || e.message), 'error'); } },
        
        // ==================== 作业记录管理 ====================
        async loadWorkRecords() {
            try {
                const params = new URLSearchParams({
                    page: this.workPagination.page,
                    per_page: this.workPagination.per_page
                });
                
                if (this.workFilters.person_name) params.append('person_name', this.workFilters.person_name);
                if (this.workFilters.group_id) params.append('group_id', this.workFilters.group_id);
                if (this.workFilters.start_date) params.append('start_date', this.workFilters.start_date);
                if (this.workFilters.end_date) params.append('end_date', this.workFilters.end_date);
                if (this.workFilters.school) params.append('school', this.workFilters.school);
                
                const res = await axios.get(`/api/work-records?${params}`);
                if (res.data.success) {
                    this.workRecords = res.data.data;
                    this.workPagination = res.data.pagination;
                }
            } catch (error) {
                this.showMessage('加载失败：' + error.message, 'error');
            }
        },
        
        resetWorkFilters() {
            this.workFilters = {
                person_name: '',
                group_id: '',
                start_date: '',
                end_date: '',
                school: ''
            };
            this.workPagination.page = 1;
            this.loadWorkRecords();
        },
        
        editWork(record) {
            this.editingWork = record;
            // 如果是管理员，临时设置学校以便过滤人员列表
            if (this.currentUser && this.currentUser.role === 'admin' && record.person_school) {
                this.tempSchoolForEdit = this.selectedSchool;
                this.selectedSchool = record.person_school;
            }
            this.workForm = {
                date: record.date,
                person_id: record.person_id,
                group_id: record.group_id,
                project: record.project,
                role: record.role,
                target_amount: record.target_amount,
                actual_amount: record.actual_amount,
                work_duration: record.work_duration,
                points: record.points
            };
            this.showWorkForm = true;
        },
        
        async saveWork() {
            try {
                const url = this.editingWork 
                    ? `/api/work-records/${this.editingWork.id}`
                    : '/api/work-records';
                const method = this.editingWork ? 'put' : 'post';
                
                const res = await axios[method](url, this.workForm);
                if (res.data.success) {
                    this.showMessage(res.data.message);
                    this.showWorkForm = false;
                    this.editingWork = null;
                    // 恢复原来的学校选择
                    if (this.currentUser && this.currentUser.role === 'admin' && this.tempSchoolForEdit) {
                        this.selectedSchool = this.tempSchoolForEdit;
                        this.tempSchoolForEdit = '';
                    }
                    this.workForm = {
                        date: '',
                        person_id: '',
                        group_id: '',
                        project: '',
                        role: '',
                        target_amount: 0,
                        actual_amount: 0,
                        work_duration: 0,
                        points: 0
                    };
                    this.loadWorkRecords();
                }
            } catch (error) {
                this.showMessage('保存失败：' + (error.response?.data?.message || error.message), 'error');
            }
        },
        
        async deleteWork(id) {
            if (!confirm('确定要删除这条记录吗？')) return;
            
            try {
                const res = await axios.delete(`/api/work-records/${id}`);
                if (res.data.success) {
                    this.showMessage('删除成功');
                    this.loadWorkRecords();
                }
            } catch (error) {
                this.showMessage('删除失败：' + (error.response?.data?.message || error.message), 'error');
            }
        },
        
        toggleAllWorks() {
            if (this.selectAllWorks) {
                this.selectedWorks = this.workRecords.map(r => r.id);
            } else {
                this.selectedWorks = [];
            }
        },
        
        async batchDeleteWorks() {
            if (this.selectedWorks.length === 0) return;
            if (!confirm(`确定要删除选中的 ${this.selectedWorks.length} 条记录吗？`)) return;
            
            try {
                const res = await axios.post('/api/work-records/batch-delete', {
                    ids: this.selectedWorks
                });
                if (res.data.success) {
                    this.showMessage(res.data.message);
                    this.selectedWorks = [];
                    this.selectAllWorks = false;
                    this.loadWorkRecords();
                }
            } catch (error) {
                this.showMessage('批量删除失败：' + (error.response?.data?.message || error.message), 'error');
            }
        },
        
        handleImportFile(event) {
            this.importFile = event.target.files[0];
            this.importResult = null;
        },
        
        async doImport() {
            if (!this.importFile) {
                this.showMessage('请选择文件', 'error');
                return;
            }
            
            try {
                const formData = new FormData();
                formData.append('file', this.importFile);
                
                const res = await axios.post('/api/work-records/batch-import', formData, {
                    headers: { 'Content-Type': 'multipart/form-data' }
                });
                
                if (res.data.success) {
                    this.importResult = {
                        success: true,
                        message: res.data.message,
                        errors: res.data.errors || []
                    };
                    this.showMessage(res.data.message);
                    this.workPagination.page = 1;
                    this.loadWorkRecords();
                } else {
                    this.importResult = {
                        success: false,
                        message: res.data.message,
                        errors: res.data.errors || []
                    };
                }
            } catch (error) {
                this.importResult = {
                    success: false,
                    message: '导入失败：' + (error.response?.data?.message || error.message),
                    errors: []
                };
            }
        },

        async downloadWorkTemplate() {
            try {
                const url = '/api/work-records/import-template';
                window.open(url, '_blank');
            } catch (error) {
                this.showMessage('模板下载失败：' + (error.response?.data?.message || error.message), 'error');
            }
        },
        
        // ==================== 在线表格 ====================
        openOnlineTable() {
            // 初始化表格数据（5行空数据）
            this.onlineTableData = Array.from({ length: 5 }, () => ({
                date: '',
                school: this.currentUser?.role !== 'admin' ? (this.currentUser?.school || '') : '',
                person_name: '',
                project: '',
                role: '',
                target_amount: 0,
                actual_amount: 0,
                work_duration: 0,
                points: 0
            }));
            this.onlineTableResult = null;
            this.showOnlineTable = true;
            
            // 下一帧初始化键盘导航
            this.$nextTick(() => {
                this.initExcelNavigation('online-table');
            });
        },
        
        addOnlineTableRow() {
            this.onlineTableData.push({
                date: '',
                school: this.currentUser?.role !== 'admin' ? (this.currentUser?.school || '') : '',
                person_name: '',
                project: '',
                role: '',
                target_amount: 0,
                actual_amount: 0,
                work_duration: 0,
                points: 0
            });
        },
        
        deleteOnlineTableRow(index) {
            if (this.onlineTableData.length > 1) {
                this.onlineTableData.splice(index, 1);
            } else {
                this.showMessage('至少保疙1行', 'error');
            }
        },
        
        async saveOnlineTableData() {
            try {
                // 过滤空行（所有关键字段都为空）
                const validData = this.onlineTableData.filter(row => 
                    row.date || row.person_name || row.project
                );
                
                if (validData.length === 0) {
                    this.showMessage('请至少填写1行数据', 'error');
                    return;
                }
                
                const res = await axios.post('/api/work-records/batch-save', {
                    records: validData
                });
                
                if (res.data.success) {
                    this.onlineTableResult = {
                        success: true,
                        message: res.data.message,
                        errors: res.data.errors || []
                    };
                    this.showMessage(res.data.message);
                    this.loadWorkRecords();
                } else {
                    this.onlineTableResult = {
                        success: false,
                        message: res.data.message,
                        errors: res.data.errors || []
                    };
                }
            } catch (error) {
                this.onlineTableResult = {
                    success: false,
                    message: '保存失败：' + (error.response?.data?.message || error.message),
                    errors: []
                };
                this.showMessage('保存失败：' + (error.response?.data?.message || error.message), 'error');
            }
        },
        
        // Excel风格粘贴功能 - 支持按列/按行/区域粘贴
        pasteToOnlineTable(event, rowIndex, field) {
            const pasteData = event.clipboardData.getData('text');
            if (!pasteData) return;
            
            // 阻止默认粘贴行为
            event.preventDefault();
            
            const fieldMap = ['date', 'school', 'person_name', 'project', 'role', 'target_amount', 'actual_amount', 'work_duration', 'points'];
            const fieldIndex = fieldMap.indexOf(field);
            
            if (fieldIndex === -1) return;
            
            // 解析粘贴数据（支持Excel复制格式）
            const rows = pasteData.split('\n').filter(r => r.trim());
            
            rows.forEach((rowData, idx) => {
                const targetRowIndex = rowIndex + idx;
                const cells = rowData.split('\t');
                
                // 如果行数不够，自动添加
                while (this.onlineTableData.length <= targetRowIndex) {
                    this.addOnlineTableRow();
                }
                
                // 填充数据
                cells.forEach((cellValue, cellIdx) => {
                    const targetFieldIndex = fieldIndex + cellIdx;
                    if (targetFieldIndex < fieldMap.length) {
                        const targetField = fieldMap[targetFieldIndex];
                        const trimmedValue = cellValue.trim();
                        
                        // 根据字段类型转换数据
                        if (['target_amount', 'actual_amount', 'work_duration', 'points'].includes(targetField)) {
                            this.onlineTableData[targetRowIndex][targetField] = trimmedValue ? parseFloat(trimmedValue) || 0 : 0;
                        } else {
                            this.onlineTableData[targetRowIndex][targetField] = trimmedValue;
                        }
                    }
                });
            });
            
            // 显示粘贴提示动画
            this.flashPastedCells('online-table', rowIndex, fieldIndex, rows.length, Math.min(rows[0]?.split('\t').length || 1, fieldMap.length - fieldIndex));
        },
        
        // ==================== Excel风格通用功能 ====================
        
        // 初始化Excel风格键盘导航
        initExcelNavigation(tableId) {
            const table = document.querySelector(`#${tableId}`);
            if (!table) return;
            
            table.addEventListener('keydown', (e) => {
                const target = e.target;
                if (!target.matches('input, select')) return;
                
                const td = target.closest('td');
                if (!td) return;
                
                const tr = td.parentElement;
                const rowIndex = Array.from(tr.parentElement.children).indexOf(tr);
                const cellIndex = Array.from(tr.children).indexOf(td);
                
                let handled = false;
                
                // 方向键导航
                if (e.key === 'ArrowDown' || (e.key === 'Enter' && !e.shiftKey)) {
                    // 下移
                    const nextRow = tr.nextElementSibling;
                    if (nextRow) {
                        const nextCell = nextRow.children[cellIndex];
                        const nextInput = nextCell?.querySelector('input, select');
                        if (nextInput) {
                            nextInput.focus();
                            nextInput.select && nextInput.select();
                            handled = true;
                        }
                    }
                } else if (e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey)) {
                    // 上移
                    const prevRow = tr.previousElementSibling;
                    if (prevRow) {
                        const prevCell = prevRow.children[cellIndex];
                        const prevInput = prevCell?.querySelector('input, select');
                        if (prevInput) {
                            prevInput.focus();
                            prevInput.select && prevInput.select();
                            handled = true;
                        }
                    }
                } else if (e.key === 'ArrowRight' || e.key === 'Tab' && !e.shiftKey) {
                    // 右移
                    if (e.key === 'ArrowRight' && target.selectionStart !== target.value.length) {
                        return; // 光标不在末尾，正常移动
                    }
                    const nextCell = td.nextElementSibling;
                    if (nextCell && !nextCell.matches('.ignore-nav')) {
                        const nextInput = nextCell.querySelector('input, select');
                        if (nextInput) {
                            nextInput.focus();
                            nextInput.select && nextInput.select();
                            handled = true;
                        }
                    }
                } else if (e.key === 'ArrowLeft' || e.key === 'Tab' && e.shiftKey) {
                    // 左移
                    if (e.key === 'ArrowLeft' && target.selectionStart !== 0) {
                        return; // 光标不在开头，正常移动
                    }
                    const prevCell = td.previousElementSibling;
                    if (prevCell && !prevCell.matches('.ignore-nav')) {
                        const prevInput = prevCell.querySelector('input, select');
                        if (prevInput) {
                            prevInput.focus();
                            prevInput.select && prevInput.select();
                            handled = true;
                        }
                    }
                }
                
                if (handled) {
                    e.preventDefault();
                }
            });
            
            // 单元格高亮效果
            table.addEventListener('focusin', (e) => {
                const target = e.target;
                if (!target.matches('input, select')) return;
                
                const td = target.closest('td');
                if (td) {
                    // 移除所有高亮
                    table.querySelectorAll('td.cell-selected').forEach(cell => {
                        cell.classList.remove('cell-selected');
                    });
                    // 添加当前高亮
                    td.classList.add('cell-selected');
                }
            });
        },
        
        // 粘贴动画效果
        flashPastedCells(tableId, startRow, startCol, numRows, numCols) {
            this.$nextTick(() => {
                const table = document.querySelector(`#${tableId}`);
                if (!table) return;
                
                const tbody = table.querySelector('tbody');
                if (!tbody) return;
                
                for (let r = 0; r < numRows; r++) {
                    const row = tbody.children[startRow + r];
                    if (!row) continue;
                    
                    for (let c = 0; c < numCols; c++) {
                        const cell = row.children[startCol + c + 1]; // +1因为第一列是序号
                        if (cell) {
                            cell.classList.add('paste-flash');
                            setTimeout(() => {
                                cell.classList.remove('paste-flash');
                            }, 500);
                        }
                    }
                }
            });
        },
        
        // ==================== 小组管理 ====================
        async loadGroups(school = null) {
            try {
                const params = school ? `?school=${encodeURIComponent(school)}` : '';
                const res = await axios.get(`/api/groups${params}`);
                if (res.data.success) {
                    this.groups = res.data.data;
                }
            } catch (error) {
                this.showMessage('加载失败：' + error.message, 'error');
            }
        },
        
        editGroup(group) {
            this.editingGroup = group;
            this.groupForm = {
                name: group.name,
                slogan: group.slogan || '',
                school: group.school || '',
                avatar: null,
                avatarPreview: group.avatar ? '/' + group.avatar : ''
            };
            this.showGroupForm = true;
        },
        
        handleGroupAvatar(event) {
            const file = event.target.files[0];
            if (file) {
                this.groupForm.avatar = file;
                const reader = new FileReader();
                reader.onload = (e) => {
                    this.groupForm.avatarPreview = e.target.result;
                };
                reader.readAsDataURL(file);
            }
        },
        
        async saveGroup() {
            try {
                const formData = new FormData();
                formData.append('name', this.groupForm.name);
                formData.append('slogan', this.groupForm.slogan);
                formData.append('school', this.groupForm.school || '');
                if (this.groupForm.avatar) {
                    formData.append('avatar', this.groupForm.avatar);
                }
                
                const url = this.editingGroup 
                    ? `/api/groups/${this.editingGroup.id}`
                    : '/api/groups';
                const method = this.editingGroup ? 'put' : 'post';
                
                const res = await axios[method](url, formData, {
                    headers: { 'Content-Type': 'multipart/form-data' }
                });
                
                if (res.data.success) {
                    this.showMessage(res.data.message);
                    this.showGroupForm = false;
                    this.editingGroup = null;
                    this.groupForm = {
                        name: '',
                        slogan: '',
                        school: '',
                        avatar: null,
                        avatarPreview: ''
                    };
                    this.loadGroups();
                }
            } catch (error) {
                this.showMessage('保存失败：' + (error.response?.data?.message || error.message), 'error');
            }
        },
        
        async deleteGroup(id) {
            if (!confirm('确定要删除这个小组吗？删除后关联数据可能会受影响。')) return;
            
            try {
                const res = await axios.delete(`/api/groups/${id}`);
                if (res.data.success) {
                    this.showMessage('删除成功');
                    this.loadGroups();
                    this.loadPersons();
                    this.loadWorkRecords();
                }
            } catch (error) {
                this.showMessage('删除失败：' + (error.response?.data?.message || error.message), 'error');
            }
        },
        
        // ==================== 人员管理 ====================
        async loadPersons() {
            try {
                const params = new URLSearchParams({
                    page: this.personPagination.page,
                    per_page: this.personPagination.per_page
                });
                
                if (this.personFilters.group_id) params.append('group_id', this.personFilters.group_id);
                if (this.personFilters.is_active) params.append('is_active', this.personFilters.is_active);
                if (this.personFilters.search) params.append('search', this.personFilters.search);
                if (this.personFilters.school) params.append('school', this.personFilters.school);
                
                const res = await axios.get(`/api/persons?${params}`);
                if (res.data.success) {
                    this.persons = res.data.data;
                    this.personPagination = res.data.pagination;
                }
            } catch (error) {
                this.showMessage('加载失败：' + error.message, 'error');
            }
        },
        toggleAllPersons() {
            if (this.selectAllPersons) {
                this.selectedPersons = this.persons.map(p => p.id);
            } else {
                this.selectedPersons = [];
            }
        },
        
        resetPersonFilters() {
            this.personFilters = {
                group_id: '',
                is_active: '',
                search: '',
                school: ''
            };
            this.personPagination.page = 1;
            this.loadPersons();
        },
        
        editPerson(person) {
            this.editingPerson = person;
            this.personForm = {
                name: person.name,
                group_id: person.group_id || '',
                school: person.school || '',
                is_active: person.is_active,
                entry_date: person.entry_date || '',
                exit_date: person.exit_date || '',
                avatar: null,
                avatarPreview: person.avatar ? '/' + person.avatar : ''
            };
            this.showPersonForm = true;
        },
        
        handlePersonAvatar(event) {
            const file = event.target.files[0];
            if (file) {
                this.personForm.avatar = file;
                const reader = new FileReader();
                reader.onload = (e) => {
                    this.personForm.avatarPreview = e.target.result;
                };
                reader.readAsDataURL(file);
            }
        },
        
        async savePerson() {
            try {
                const formData = new FormData();
                formData.append('name', this.personForm.name);
                formData.append('group_id', this.personForm.group_id || '');
                formData.append('school', this.personForm.school || '');
                formData.append('is_active', this.personForm.is_active);
                formData.append('entry_date', this.personForm.entry_date || '');
                formData.append('exit_date', this.personForm.exit_date || '');
                if (this.personForm.avatar) {
                    formData.append('avatar', this.personForm.avatar);
                }
                
                const url = this.editingPerson 
                    ? `/api/persons/${this.editingPerson.id}`
                    : '/api/persons';
                const method = this.editingPerson ? 'put' : 'post';
                
                const res = await axios[method](url, formData, {
                    headers: { 'Content-Type': 'multipart/form-data' }
                });
                
                if (res.data.success) {
                    this.showMessage(res.data.message);
                    this.showPersonForm = false;
                    this.editingPerson = null;
                    this.resetPersonForm();
                    this.loadPersons();
                }
            } catch (error) {
                this.showMessage('保存失败：' + (error.response?.data?.message || error.message), 'error');
            }
        },

        // 校验人员学校与所选小组学校是否一致（管理员可见的即时提示）
        checkPersonGroupSchool() {
            try {
                if (!this.currentUser || this.currentUser.role !== 'admin') return;
                const gid = this.personForm.group_id;
                if (!gid) return;
                const group = this.groups.find(g => String(g.id) === String(gid));
                if (!group) return;
                const gSchool = (group.school || '').trim();
                const pSchool = (this.personForm.school || '').trim();
                if (gSchool && pSchool && gSchool !== pSchool) {
                    this.showMessage(`所选小组学校（${gSchool}）与人员学校（${pSchool}）不一致，请修正。`, 'error');
                }
            } catch (e) {
                // 忽略
            }
        },

        // 列表展示时判断人员与小组学校是否不一致
        isPersonGroupSchoolMismatch(person) {
            try {
                if (!person || !person.group_id) return false;
                const group = this.groups.find(g => String(g.id) === String(person.group_id));
                if (!group) return false;
                const gSchool = (group.school || '').trim();
                const pSchool = (person.school || '').trim();
                return !!(gSchool && pSchool && gSchool !== pSchool);
            } catch (e) {
                return false;
            }
        },
        
        resetPersonForm() {
            this.personForm = {
                name: '',
                group_id: '',
                school: '',
                is_active: true,
                entry_date: '',
                exit_date: '',
                avatar: null,
                avatarPreview: ''
            };
        },
        
        async deletePerson(id) {
            if (!confirm('确定要删除这个人员吗？删除后关联的作业记录也会被删除。')) return;
            
            try {
                const res = await axios.delete(`/api/persons/${id}`);
                if (res.data.success) {
                    this.showMessage('删除成功');
                    this.loadPersons();
                    this.loadWorkRecords();
                }
            } catch (error) {
                this.showMessage('删除失败：' + (error.response?.data?.message || error.message), 'error');
            }
        },
        async batchDeletePersons() {
            if (this.selectedPersons.length === 0) return;
            if (!confirm(`确定要删除选中的 ${this.selectedPersons.length} 位人员吗？`)) return;
            try {
                const res = await axios.post('/api/persons/batch-delete', { ids: this.selectedPersons });
                if (res.data.success) {
                    this.showMessage(res.data.message);
                    this.selectedPersons = [];
                    this.selectAllPersons = false;
                    this.loadPersons();
                    this.loadWorkRecords();
                }
            } catch (error) {
                this.showMessage('批量删除失败：' + (error.response?.data?.message || error.message), 'error');
            }
        },
        handlePersonImportFile(event) {
            this.personImportFile = event.target.files[0];
            this.personImportResult = null;
        },
        handlePersonAvatarZipFile(event) {
            this.personAvatarZipFile = event.target.files && event.target.files[0] ? event.target.files[0] : null;
        },
        async doPersonImport() {
            if (!this.personImportFile) {
                this.showMessage('请选择文件', 'error');
                return;
            }
            try {
                const formData = new FormData();
                formData.append('file', this.personImportFile);
                if (this.personAvatarZipFile) {
                    formData.append('avatars_zip', this.personAvatarZipFile);
                }
                const res = await axios.post('/api/persons/batch-import', formData, {
                    headers: { 'Content-Type': 'multipart/form-data' }
                });
                if (res.data.success) {
                    this.personImportResult = {
                        success: true,
                        message: res.data.message,
                        errors: res.data.errors || []
                    };
                    this.showMessage(res.data.message);
                    this.loadPersons();
                } else {
                    this.personImportResult = {
                        success: false,
                        message: res.data.message,
                        errors: res.data.errors || []
                    };
                }
            } catch (error) {
                this.personImportResult = {
                    success: false,
                    message: '导入失败：' + (error.response?.data?.message || error.message),
                    errors: []
                };
            }
        },
        async downloadPersonTemplate() {
            try {
                // 直接打开下载链接（相对路径），避免 baseURL 未定义或跨站拦截
                const url = '/api/persons/import-template';
                window.open(url, '_blank');
            } catch (error) {
                this.showMessage('模板下载失败：' + (error.response?.data?.message || error.message), 'error');
            }
        },

        // ==================== 根据当前数据生成并写入大屏数据 ====================
        saveDemoDashboard() {
            // 聚合映射
            const groupById = new Map();
            this.groups.forEach(g => groupById.set(g.id, g.name));
            const personById = new Map();
            this.persons.forEach(p => personById.set(p.id, p));

            // 总体汇总
            let totalActual = 0, totalTarget = 0;
            // 每组汇总
            const groupAgg = new Map(); // id -> { actual, target, personActual: Map(personId -> actual) }
            // 每人汇总
            const personAgg = new Map(); // id -> { actual, target, points }

            this.workRecords.forEach(r => {
                const a = Number(r.actual_amount) || 0;
                const t = Number(r.target_amount) || 0;
                const pts = Number(r.points) || 0;
                totalActual += a;
                totalTarget += t;

                // group agg
                const gid = r.group_id;
                if (!groupAgg.has(gid)) groupAgg.set(gid, { actual: 0, target: 0, personActual: new Map() });
                const g = groupAgg.get(gid);
                g.actual += a; g.target += t;
                const pid = r.person_id;
                g.personActual.set(pid, (g.personActual.get(pid) || 0) + a);

                // person agg
                if (!personAgg.has(pid)) personAgg.set(pid, { actual: 0, target: 0, points: 0 });
                const p = personAgg.get(pid);
                p.actual += a; p.target += t; p.points += pts;
            });

            const donutPercent = totalTarget > 0 ? Math.round((totalActual / totalTarget) * 1000) / 10 : 0;

            // groups for bars
            const groupsForBars = [];
            let maxTarget = 0;
            this.groups.forEach(g => {
                const agg = groupAgg.get(g.id) || { actual: 0, target: 0 };
                groupsForBars.push({ name: g.name, completed: agg.actual, target: agg.target });
                maxTarget = Math.max(maxTarget, agg.target);
            });
            if (maxTarget <= 0) maxTarget = 450; // 默认轴最大值

            // group cards with rank and top contributor
            const groupCards = this.groups.map(g => {
                const agg = groupAgg.get(g.id) || { actual: 0, target: 0, personActual: new Map() };
                const percent = agg.target > 0 ? Math.round((agg.actual / agg.target) * 1000) / 10 : 0;
                let top = { name: '—', count: '—', pct: '—' };
                if (agg.personActual && agg.personActual.size > 0) {
                    const topEntry = Array.from(agg.personActual.entries()).sort((a,b)=>b[1]-a[1])[0];
                    const person = personById.get(topEntry[0]);
                    const pct = agg.actual > 0 ? Math.round((topEntry[1] / agg.actual) * 1000) / 10 : 0;
                    top = { name: person?.name || '—', count: topEntry[1], pct };
                }
                return { name: g.name, rank: 0, current: agg.actual, target: agg.target, percent, top };
            });
            // rank by current desc
            groupCards.sort((a,b)=>b.current-a.current);
            groupCards.forEach((gc, idx)=> gc.rank = idx + 1);

            // top3 persons by actual
            const personsArray = Array.from(personAgg.entries()).map(([id, v])=>({
                id, name: personById.get(id)?.name || '—', group: groupById.get(personById.get(id)?.group_id) || (personById.get(id)?.group_name || '—'), score: v.actual
            }));
            const top3 = personsArray.sort((a,b)=>b.score-a.score).slice(0,3);

            // people progress (top 5 by actual)
            const people = personsArray.slice(0,5).map((p, idx)=>({
                rank: idx+1,
                name: p.name,
                current: personAgg.get(p.id)?.actual || 0,
                target: personAgg.get(p.id)?.target || 0
            }));

            // points rank (top 10)
            const pointsRank = Array.from(personAgg.entries())
              .map(([id, v])=>({ name: personById.get(id)?.name || '—', points: v.points }))
              .sort((a,b)=>b.points-a.points)
              .slice(0,10);

            const payload = {
                donut: { percent: donutPercent, current: totalActual, target: totalTarget },
                groupBarsMax: maxTarget,
                groups: groupsForBars,
                groupCards,
                top3,
                people,
                pointsRank
            };

            try {
                localStorage.setItem('dashboard_demo_data', JSON.stringify(payload));
                this.showMessage('已根据当前数据生成并写入大屏数据。请在大屏查看。');
            } catch (e) {
                this.showMessage('写入大屏数据失败：' + e.message, 'error');
            }
        },

        // ==================== 用户管理 ====================
        async loadUsers() {
            try {
                const params = new URLSearchParams({
                    page: this.userPagination.page,
                    per_page: this.userPagination.per_page
                });
                if (this.userFilters.search) params.append('search', this.userFilters.search);
                const res = await axios.get(`/api/users?${params}`);
                if (res.data.success) {
                    this.users = res.data.data;
                    this.userPagination = res.data.pagination;
                }
            } catch (e) {
                this.showMessage('加载用户失败：' + (e.response?.data?.message || e.message), 'error');
            }
        },
        resetUserFilters() {
            this.userFilters = { search: '' };
            this.userPagination.page = 1;
            this.loadUsers();
        },
        editUser(user) {
            this.editingUser = user;
            this.userForm = { 
                username: user.username, 
                school: user.school || '', 
                onsite_leader: user.onsite_leader || '', 
                sales_leader: user.sales_leader || '',
                sales_email: user.sales_email || '',
                email: user.email || '', 
                school_contacts: Array.isArray(user.school_contacts) ? user.school_contacts : [] 
            };
            this.showUserForm = true;
        },
        async saveUser() {
            try {
                const url = this.editingUser ? `/api/users/${this.editingUser.id}` : '/api/users';
                const method = this.editingUser ? 'put' : 'post';
                const payload = { ...this.userForm };
                if (!Array.isArray(payload.school_contacts)) payload.school_contacts = [];
                const res = await axios[method](url, payload);
                if (res.data.success) {
                    this.showMessage(res.data.message || '保存成功');
                    this.showUserForm = false;
                    this.editingUser = null;
                    this.userForm = { username: '', school: '', onsite_leader: '', sales_leader: '', sales_email: '', email: '', school_contacts: [] };
                    // 如果后端返回了随机密码，弹窗显示并支持复制
                    if (res.data.plain_password && res.data.data?.username) {
                        this.credentials = { username: res.data.data.username, password: res.data.plain_password };
                        this.showCredentials = true;
                    }
                    this.loadUsers();
                }
            } catch (e) {
                this.showMessage('保存用户失败：' + (e.response?.data?.message || e.message), 'error');
            }
        },
        async deleteUser(id) {
            if (!confirm('确定要删除这个用户吗？')) return;
            try {
                const res = await axios.delete(`/api/users/${id}`);
                if (res.data.success) {
                    this.showMessage('删除成功');
                    this.loadUsers();
                }
            } catch (e) {
                this.showMessage('删除用户失败：' + (e.response?.data?.message || e.message), 'error');
            }
        },
        async disableUser(id) {
            if (!confirm('禁用后该用户无法登录，确认继续？')) return;
            try {
                const res = await axios.post(`/api/users/${id}/disable`);
                if (res.data.success) {
                    this.showMessage('账户已禁用');
                    this.loadUsers();
                }
            } catch (e) {
                this.showMessage('禁用失败：' + (e.response?.data?.message || e.message), 'error');
            }
        },
        async resetUserPassword(user) {
            try {
                const res = await axios.post(`/api/users/${user.id}/reset-password`);
                if (res.data.success) {
                    this.showMessage('密码已重置');
                    if (res.data.plain_password) {
                        this.credentials = { username: user.username, password: res.data.plain_password };
                        this.showCredentials = true;
                    }
                    this.loadUsers();
                }
            } catch (e) {
                this.showMessage('重置密码失败：' + (e.response?.data?.message || e.message), 'error');
            }
        },
        async copyCredentials() {
            try {
                const text = `账号：${this.credentials.username}\n密码：${this.credentials.password}`;
                
                // 尝试使用现代 Clipboard API
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    await navigator.clipboard.writeText(text);
                    this.showMessage('已复制账号与密码');
                } else {
                    // 降级方案：使用传统的 execCommand 方法
                    const textarea = document.createElement('textarea');
                    textarea.value = text;
                    textarea.style.position = 'fixed';
                    textarea.style.opacity = '0';
                    document.body.appendChild(textarea);
                    textarea.select();
                    
                    try {
                        const successful = document.execCommand('copy');
                        document.body.removeChild(textarea);
                        
                        if (successful) {
                            this.showMessage('已复制账号与密码');
                        } else {
                            throw new Error('复制命令执行失败');
                        }
                    } catch (err) {
                        document.body.removeChild(textarea);
                        throw err;
                    }
                }
            } catch (e) {
                // 如果两种方法都失败，提示用户手动复制
                this.showMessage('自动复制失败，请手动复制账号和密码', 'error');
                console.error('复制失败：', e);
            }
        },
        async submitSelfReset() {
            try {
                const payload = { old_password: this.selfReset.old_password, new_password: this.selfReset.new_password };
                const res = await axios.post('/api/auth/reset-password', payload);
                if (res.data.success) {
                    this.showMessage('密码修改成功');
                    this.showSelfReset = false;
                    this.selfReset = { old_password: '', new_password: '' };
                }
            } catch (e) {
                this.showMessage('修改密码失败：' + (e.response?.data?.message || e.message), 'error');
            }
        },
        // ==================== 登录校验与退出 ====================
        async checkAuth() {
            try {
                const res = await axios.get('/api/auth/me');
                if (res.data && res.data.success) {
                    this.currentUser = res.data.data;
                }
            } catch (e) {
                // 401 将由拦截器处理为跳转
            }
        },

        initTabsForRole() {
            const baseTabs = [
                { key: 'work', label: '作业数据' },
                { key: 'group', label: '小组信息' },
                { key: 'person', label: '人员信息' },
                { key: 'attendance', label: '出勤报备' },
                { key: 'loss', label: '损耗统计' }
            ];
            if (this.currentUser && this.currentUser.role === 'admin') {
                this.tabs = [
                    ...baseTabs,
                    { key: 'school-summary', label: '学校汇总统计' },
                    { key: 'orders', label: '订单管理' },
                    { key: 'user', label: '用户管理' },
                    { key: 'email', label: '邮件联系人' }
                ];
            } else {
                this.tabs = baseTabs;
                if (['user','orders','school-summary'].includes(this.currentTab)) this.currentTab = 'work';
            }
        },
        async loadEmailContacts() {
            try {
                const params = new URLSearchParams({ page: this.emailContactPagination.page, per_page: this.emailContactPagination.per_page });
                if (this.emailContactFilters.recipient_type) params.append('recipient_type', this.emailContactFilters.recipient_type);
                const res = await axios.get(`/api/email-contacts?${params}`);
                if (res.data.success) {
                    this.emailContacts = res.data.data;
                    this.emailContactPagination = res.data.pagination;
                }
            } catch (e) {
                this.showMessage('加载联系人失败：' + (e.response?.data?.message || e.message), 'error');
            }
        },
        resetEmailContactFilters() {
            this.emailContactFilters = { recipient_type: '' };
            this.emailContactPagination.page = 1;
            this.loadEmailContacts();
        },
        editEmailContact(c) {
            this.editingEmailContact = c;
            this.emailContactForm = { name: c.name, department: c.department || '', position: c.position || '', email: c.email, recipient_type: c.recipient_type };
            this.showEmailContactForm = true;
        },
        async saveEmailContact() {
            try {
                const url = this.editingEmailContact ? `/api/email-contacts/${this.editingEmailContact.id}` : '/api/email-contacts';
                const method = this.editingEmailContact ? 'put' : 'post';
                const res = await axios[method](url, this.emailContactForm);
                if (res.data.success) {
                    this.showMessage(res.data.message || '保存成功');
                    this.showEmailContactForm = false;
                    this.editingEmailContact = null;
                    this.emailContactForm = { name: '', department: '', position: '', email: '', recipient_type: 'cc' };
                    this.loadEmailContacts();
                }
            } catch (e) {
                this.showMessage('保存联系人失败：' + (e.response?.data?.message || e.message), 'error');
            }
        },
        async deleteEmailContact(id) {
            if (!confirm('确定删除该联系人？')) return;
            try {
                const res = await axios.delete(`/api/email-contacts/${id}`);
                if (res.data.success) {
                    this.showMessage('删除成功');
                    this.loadEmailContacts();
                }
            } catch (e) {
                this.showMessage('删除联系人失败：' + (e.response?.data?.message || e.message), 'error');
            }
        },
        async toggleEmailContactStatus(contact) {
            const action = contact.is_active ? '禁用' : '启用';
            if (!confirm(`确定${action}该联系人？${action}后将${contact.is_active ? '不再' : '重新'}向其发送邮件。`)) return;
            try {
                const res = await axios.put(`/api/email-contacts/${contact.id}/toggle-status`);
                if (res.data.success) {
                    this.showMessage(`${action}成功`);
                    // 更新本地数据，避免重新加载
                    contact.is_active = !contact.is_active;
                }
            } catch (e) {
                this.showMessage(`${action}联系人失败：` + (e.response?.data?.message || e.message), 'error');
            }
        },

        async logout() {
            try {
                this.showAccountMenu = false;
                await axios.post('/api/auth/logout');
                window.location.href = '/login.html';
            } catch (e) {
                this.showMessage('退出登录失败：' + (e.response?.data?.message || e.message), 'error');
            }
        },

        // ==================== 学校汇总统计 ====================
        getWeekNumber(date) {
            const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
            const dayNum = d.getUTCDay() || 7;
            d.setUTCDate(d.getUTCDate() + 4 - dayNum);
            const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
            return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
        },

        onSummaryPeriodTypeChange() {
            if (this.summaryPeriod.type === 'week') {
                this.summaryPeriod.week = this.getWeekNumber(new Date());
            } else {
                this.summaryPeriod.month = new Date().getMonth() + 1;
            }
            this.loadSchoolSummary();
        },

        async loadSchoolSummary() {
            this.summaryLoading = true;
            try {
                const params = {
                    period_type: this.summaryPeriod.type,
                    year: this.summaryPeriod.year
                };
                
                if (this.summaryPeriod.type === 'week') {
                    params.week = this.summaryPeriod.week;
                } else {
                    params.month = this.summaryPeriod.month;
                }
                
                const res = await axios.get('/api/school-summary-statistics', { params });
                
                if (res.data.success) {
                    this.summaryData = res.data.data.statistics || [];
                } else {
                    this.showMessage(res.data.message || '加载数据失败', 'error');
                    this.summaryData = [];
                }
            } catch (e) {
                this.showMessage('加载学校汇总统计数据失败：' + (e.response?.data?.message || e.message), 'error');
                this.summaryData = [];
            } finally {
                this.summaryLoading = false;
            }
        },

        sortSummaryTable(field) {
            if (this.summarySort.field === field) {
                this.summarySort.order = this.summarySort.order === 'asc' ? 'desc' : 'asc';
            } else {
                this.summarySort.field = field;
                this.summarySort.order = 'asc';
            }
        }
    }
}).mount('#app');
