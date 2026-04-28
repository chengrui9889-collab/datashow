const state = {
  sub: 'personnel',
  coopTarget: 'school',
  cycleType: 'month',
  cycleMonth: '',
  currentUser: null,
  schoolOptions: [],
  selectedSchool: '',
  data: {
    personnel: { new: 0, leave: 0, active: 0, note: '' },
    attendance: { should: 0, actual: 0, absent: 0, rate: 0, reason: { event: 0, none: 0, late: 0, absent_count: 0 }, note: '' },
    discipline: { text: '' },
    project: { 
      targetDays: 0, actualDays: 0, targetValue: 0, actualValue: 0, targetAccuracy: 0, actualAccuracy: 0, accChange: 0,
      weekLabels:[],
      dailyDays:[],
      dailyValue:[],
      groups:[],
      groupDays:[],
      groupValue:[]
    },
    loss: { items: [] },
    files: { personnel: [], attendance: [], discipline: [], project: [], supportSchool: [], supportCompany: [], feedback: [], coop: [], plan: [] }
  }
}

// ==================== 全新的富文本编辑器实现 ====================
const editors = new Map()

// 初始化所有编辑器（简单直接的方式）
function initAllEditors() {
  // 首先，强制删除页面上所有的Quill DOM结构
  document.querySelectorAll('.ql-toolbar').forEach(el => el.remove())
  document.querySelectorAll('.ql-container').forEach(el => el.remove())
  
  // 编辑器配置
  const configs = [
    { id: 'notePersonnel', placeholder: '请填写人员变动补充说明，如需原因因素补充等…' },
    { id: 'noteAttendance', placeholder: '请填写出勤情况补充说明，且需标注无故缺勤学生名单及后续处理措施…' },
    { id: 'noteDiscipline', placeholder: '总结本周学生整体纪律表现...' },
    { id: 'noteProject', placeholder: '请填写项目数据补充说明…' },
    { id: 'noteLoss', placeholder: '请填写损耗统计补充说明…' },
    { id: 'noteSupportSchool', placeholder: '请填写校方支持情况…' },
    { id: 'noteSupportCompany', placeholder: '请填写企业方支撑情况…' },
    { id: 'noteFeedback', placeholder: '包括共性问题和个性问题...' },
    { id: 'noteCoop', placeholder: '明确具体需求，说明需求的紧急程度与时间节点。' },
    { id: 'notePlan', placeholder: '请填写下周工作计划...' }
  ]
  
  // 工具栏配置
  const toolbar = [
    [{ 'size': ['small', false, 'large', 'huge'] }],
    ['bold', 'italic', 'underline', 'strike'],
    [{ 'color': [] }, { 'background': [] }],
    [{ 'list': 'ordered'}, { 'list': 'bullet' }],
    [{ 'align': [] }],
    ['link', 'image'],
    ['clean']
  ]
  
  // 逾个创建编辑器
  configs.forEach(config => {
    const container = document.getElementById(config.id)
    if (!container) return
    
    // 如果已经创建过，跳过
    if (editors.has(config.id)) return
    
    // 创建编辑器
    const editor = new Quill(container, {
      theme: 'snow',
      placeholder: config.placeholder,
      modules: { toolbar }
    })
    
    // 图片上传
    const tb = editor.getModule('toolbar')
    tb.addHandler('image', () => {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = 'image/*'
      input.click()
      input.onchange = () => {
        const file = input.files[0]
        if (file) {
          const reader = new FileReader()
          reader.onload = (e) => {
            const range = editor.getSelection(true)
            editor.insertEmbed(range.index, 'image', e.target.result)
          }
          reader.readAsDataURL(file)
        }
      }
    })
    
    editors.set(config.id, editor)
  })
  
  console.log(`初始化了 ${editors.size} 个编辑器`)
}

// 获取编辑器HTML内容
function getEditorHTML(id) {
  const editor = editors.get(id)
  if (!editor) return ''
  
  const content = editor.root.innerHTML
  if (content === '<p><br></p>' || !content.trim()) return ''
  
  // 清理并保留格式
  const div = document.createElement('div')
  div.innerHTML = content
  
  const keepClasses = ['ql-size-small', 'ql-size-large', 'ql-size-huge', 'ql-align-center', 'ql-align-right', 'ql-align-justify']
  div.querySelectorAll('[class*="ql-"]').forEach(el => {
    const classes = Array.from(el.classList).filter(c => !c.startsWith('ql-') || keepClasses.includes(c))
    el.className = classes.join(' ') || ''
  })
  
  return div.innerHTML
}

// 设置编辑器HTML内容
function setEditorHTML(id, html) {
  const editor = editors.get(id)
  if (!editor) return
  editor.root.innerHTML = html || '<p><br></p>'
}

// 获取纯文本
function getEditorText(id) {
  const editor = editors.get(id)
  if (!editor) return ''
  return editor.getText().trim()
}

// 为了保持兼容性，保留旧的函数名
const getQuillHTML = getEditorHTML
const setQuillHTML = setEditorHTML
const getQuillText = getEditorText

// ==================== 暂存功能 ====================
const STORAGE_KEY = 'email_draft_data'
const TEXTAREA_IDS = ['notePersonnel', 'noteAttendance', 'noteDiscipline', 'noteProject', 'noteLoss', 'noteSupportSchool', 'noteSupportCompany', 'noteFeedback', 'noteCoop', 'notePlan']

function saveEmailDraft(){
  try{
    const draft = {
      timestamp: new Date().toISOString(),
      richTexts: {},
      cycle: { type: state.cycleType, month: state.cycleMonth },
      school: state.selectedSchool
    }
    // 保存富文本内容
    const editorIds = ['notePersonnel', 'noteAttendance', 'noteDiscipline', 'noteProject', 'noteLoss',
                       'noteSupportSchool', 'noteSupportCompany', 'noteFeedback', 'noteCoop',
                       'notePlan']
    editorIds.forEach(id=>{
      const html = getQuillHTML(id)
      if(html) draft.richTexts[id] = html
    })
    localStorage.setItem(STORAGE_KEY, JSON.stringify(draft))
    alert('✓ 信息已暂存')
  }catch(e){
    console.error('保存失败', e)
    alert('暂存失败：' + (e && e.message ? e.message : e))
  }
}

function loadEmailDraft(){
  try{
    const saved = localStorage.getItem(STORAGE_KEY)
    if(!saved) return
    const draft = JSON.parse(saved)
    
    // 恢复富文本内容
    if(draft.richTexts){
      Object.keys(draft.richTexts).forEach(id=>{
        if(draft.richTexts[id]){
          setQuillHTML(id, draft.richTexts[id])
        }
      })
    }
    // 兼容旧版本的textarea数据
    else if(draft.textareas){
      Object.keys(draft.textareas).forEach(id=>{
        if(draft.textareas[id]){
          setQuillHTML(id, draft.textareas[id].replace(/\n/g, '<br>'))
        }
      })
    }
    
    if(draft.cycle){
      state.cycleType = draft.cycle.type
      state.cycleMonth = draft.cycle.month
      const t = document.getElementById('cycleType')
      const m = document.getElementById('cycleMonth')
      if(t) t.value = draft.cycle.type
      if(m) m.value = draft.cycle.month
    }
    if(draft.school) state.selectedSchool = draft.school
    console.log('[DEBUG] 已恢复暂存数据')
  }catch(e){
    console.error('恢复失败', e)
  }
}

function clearEmailDraft(){
  try{
    localStorage.removeItem(STORAGE_KEY)
  }catch(e){
    console.error('清除失败', e)
  }
}

function setText(id, t){ const el = document.getElementById(id); if(el) el.textContent = String(t) }

function renderPersonnel(){
  setText('valPersonnelNew', state.data.personnel.new)
  setText('valPersonnelLeave', state.data.personnel.leave)
  setText('valPersonnelActive', state.data.personnel.active)
  setText('rowPersonnelNew', state.data.personnel.new)
  setText('rowPersonnelLeave', state.data.personnel.leave)
  setText('rowPersonnelActive', state.data.personnel.active)
}

function renderAttendance(){
  const a = state.data.attendance
  const selectedSchool = state.selectedSchool || ''
  
  // 如果有按学校分组的数据，且选择了特定学校，则显示对应学校的数据
  let lateCount = a.reason.late || 0
  let absentCount = a.reason.absent_count || 0
  
  if (a.by_school && selectedSchool && a.by_school[selectedSchool]) {
    const schoolData = a.by_school[selectedSchool]
    lateCount = schoolData.late || 0
    absentCount = schoolData.absent || 0
  }
  
  setText('valShould', a.should)
  setText('valActual', a.actual)
  setText('valAbsent', a.absent)
  setText('valRate', a.rate)
  setText('valEvent', a.reason.event)
  setText('valNone', a.reason.none)
  setText('valLate', lateCount)
  setText('valAbsentCount', absentCount)
  setText('rowShould', a.should)
  setText('rowActual', a.actual)
  setText('rowAbsent', a.absent)
  setText('rowEvent', a.reason.event)
  setText('rowNone', a.reason.none)
  setText('rowLate', lateCount)
  setText('rowAbsentCount', absentCount)
  setText('rowRate', a.rate + '%')
}

function switchTab(key){
  state.sub = key
  document.getElementById('tabPersonnel').classList.toggle('active', key==='personnel')
  document.getElementById('tabAttendance').classList.toggle('active', key==='attendance')
  document.getElementById('tabDiscipline').classList.toggle('active', key==='discipline')
  document.getElementById('panelPersonnel').style.display = key==='personnel'? '' : 'none'
  document.getElementById('panelAttendance').style.display = key==='attendance'? '' : 'none'
  document.getElementById('panelDiscipline').style.display = key==='discipline'? '' : 'none'
  requestAnimationFrame(()=>{
    if(key==='personnel') renderPersonnelChart()
    if(key==='attendance') renderAttendanceChart()
    resizeVisibleCharts()
  })
}

function bindEvents(){
  const m = document.getElementById('cycleMonth')
  const t = document.getElementById('cycleType')
  const d = new Date()
  
  // 更新页面标题的函数
  function updatePageTitles(){
    const isMonth = t && t.value === 'month'
    const dailyTrendTitle = document.getElementById('dailyTrendTitle')
    const planSectionTitle = document.getElementById('planSectionTitle')
    const planCardTitle = document.getElementById('planCardTitle')
    
    if(dailyTrendTitle){
      dailyTrendTitle.textContent = isMonth ? '本月每日产出趋势' : '本周每日产出趋势'
    }
    if(planSectionTitle){
      planSectionTitle.textContent = isMonth ? '五、下个月工作计划' : '五、下周工作计划'
    }
    if(planCardTitle){
      planCardTitle.textContent = isMonth ? '下个月工作计划项' : '下周工作计划项'
    }
    // 更新富文本编辑器的placeholder
    const notePlanEditor = editors.get('notePlan')
    if(notePlanEditor){
      const newPlaceholder = isMonth ? '请填写下个月工作计划，支持文字、图片等方式。' : '请填写下周工作计划，支持文字、图片等方式。'
      notePlanEditor.container.setAttribute('data-placeholder', newPlaceholder)
    }
  }
  function isoWeekString(dt){
    const tmp = new Date(dt.getTime())
    tmp.setHours(0,0,0,0)
    tmp.setDate(tmp.getDate() + 4 - (tmp.getDay()||7))
    const yearStart = new Date(tmp.getFullYear(),0,1)
    const weekNo = Math.ceil((((tmp - yearStart) / 86400000) + 1) / 7)
    const w = ('0' + weekNo).slice(-2)
    return `${tmp.getFullYear()}-W${w}`
  }
  const mm = ('0' + (d.getMonth() + 1)).slice(-2)
  if(m){
    if(t && t.value === 'week'){
      m.type = 'week'
      m.value = isoWeekString(d)
    }else{
      m.type = 'month'
      m.value = `${d.getFullYear()}-${mm}`
    }
  }
  state.cycleMonth = m ? m.value : `${d.getFullYear()}-${mm}`
  state.cycleType = t ? t.value : 'month'
  const btnApply = document.getElementById('btnApplyCycle')
  if(btnApply){
    btnApply.addEventListener('click', ()=>{
      state.cycleMonth = m ? m.value : state.cycleMonth
      state.cycleType = t ? t.value : state.cycleType
      loadEmailData()
    })
  }
  if(t){
    t.addEventListener('change', ()=>{
      if(t.value === 'week'){
        m.type = 'week'
        m.value = isoWeekString(new Date())
      }else{
        m.type = 'month'
        const dd = new Date()
        const mmm = ('0' + (dd.getMonth() + 1)).slice(-2)
        m.value = `${dd.getFullYear()}-${mmm}`
      }
      // 切换周期类型时更新标题
      updatePageTitles()
    })
  }
  const schoolSelect = document.getElementById('schoolSelect')
  if(schoolSelect){
    schoolSelect.addEventListener('change', ()=>{
      state.selectedSchool = schoolSelect.value || ''
      // 切换学校时重新渲染出勤数据
      renderAttendance()
    })
  }
  document.getElementById('tabPersonnel').addEventListener('click', ()=> switchTab('personnel'))
  document.getElementById('tabAttendance').addEventListener('click', ()=> switchTab('attendance'))
  document.getElementById('tabDiscipline').addEventListener('click', ()=> switchTab('discipline'))
  document.getElementById('btnPersonnelUpload').addEventListener('click', ()=> document.getElementById('inputPersonnel').click())
  document.getElementById('btnAttendanceUpload').addEventListener('click', ()=> document.getElementById('inputAttendance').click())
  document.getElementById('btnDisciplineUpload').addEventListener('click', ()=> document.getElementById('inputDiscipline').click())
  const btnProj = document.getElementById('btnProjectUpload');
  if(btnProj){ btnProj.addEventListener('click', ()=> document.getElementById('inputProject').click()) }
  const inputProj = document.getElementById('inputProject');
  if(inputProj){ inputProj.addEventListener('change', (e)=>{ const add = Array.from(e.target.files||[]); state.data.files.project = (state.data.files.project||[]).concat(add); renderPreview('previewProject', state.data.files.project) }) }
  const btnLoss = document.getElementById('btnLossUpload');
  if(btnLoss){ btnLoss.addEventListener('click', ()=> document.getElementById('inputLoss').click()) }
  const inputLoss = document.getElementById('inputLoss');
  if(inputLoss){ inputLoss.addEventListener('change', (e)=>{ const add = Array.from(e.target.files||[]); state.data.files.loss = (state.data.files.loss||[]).concat(add); renderPreview('previewLoss', state.data.files.loss) }) }
  const btnSS = document.getElementById('btnSupportSchool');
  if(btnSS){ btnSS.addEventListener('click', ()=> document.getElementById('inputSupportSchool').click()) }
  const inputSS = document.getElementById('inputSupportSchool');
  if(inputSS){ inputSS.addEventListener('change', (e)=>{ const add = Array.from(e.target.files||[]); state.data.files.supportSchool = (state.data.files.supportSchool||[]).concat(add); renderPreview('previewSupportSchool', state.data.files.supportSchool) }) }
  const btnSC = document.getElementById('btnSupportCompany');
  if(btnSC){ btnSC.addEventListener('click', ()=> document.getElementById('inputSupportCompany').click()) }
  const inputSC = document.getElementById('inputSupportCompany');
  if(inputSC){ inputSC.addEventListener('change', (e)=>{ const add = Array.from(e.target.files||[]); state.data.files.supportCompany = (state.data.files.supportCompany||[]).concat(add); renderPreview('previewSupportCompany', state.data.files.supportCompany) }) }
  const btnFB = document.getElementById('btnFeedbackUpload');
  if(btnFB){ btnFB.addEventListener('click', ()=> document.getElementById('inputFeedback').click()) }
  const inputFB = document.getElementById('inputFeedback');
  if(inputFB){ inputFB.addEventListener('change', (e)=>{ const add = Array.from(e.target.files||[]); state.data.files.feedback = (state.data.files.feedback||[]).concat(add); renderPreview('previewFeedback', state.data.files.feedback) }) }
  const btnCoop = document.getElementById('btnCoopUpload');
  if(btnCoop){ btnCoop.addEventListener('click', ()=> document.getElementById('inputCoop').click()) }
  const inputCoop = document.getElementById('inputCoop');
  if(inputCoop){ inputCoop.addEventListener('change', (e)=>{ const add = Array.from(e.target.files||[]); state.data.files.coop = (state.data.files.coop||[]).concat(add); renderPreview('previewCoop', state.data.files.coop) }) }
  const inputPers = document.getElementById('inputPersonnel');
  if(inputPers){ inputPers.addEventListener('change', (e)=>{ const add = Array.from(e.target.files||[]); state.data.files.personnel = (state.data.files.personnel||[]).concat(add); renderPreview('previewPersonnel', state.data.files.personnel) }) }
  const inputAtt = document.getElementById('inputAttendance');
  if(inputAtt){ inputAtt.addEventListener('change', (e)=>{ const add = Array.from(e.target.files||[]); state.data.files.attendance = (state.data.files.attendance||[]).concat(add); renderPreview('previewAttendance', state.data.files.attendance) }) }
  const inputDis = document.getElementById('inputDiscipline');
  if(inputDis){ inputDis.addEventListener('change', (e)=>{ const add = Array.from(e.target.files||[]); state.data.files.discipline = (state.data.files.discipline||[]).concat(add); renderPreview('previewDiscipline', state.data.files.discipline) }) }
  
  // 初始化富文本编辑器
  if(typeof Quill !== 'undefined'){
    initAllEditors()
  }
  
  // 移除旧的autosizeTextareas调用
  // autosizeTextareas()
  const btnCoopSchool = document.getElementById('btnCoopSchool');
  const btnCoopCompany = document.getElementById('btnCoopCompany');
  const noteCoop = document.getElementById('noteCoop');
  
  // 存储两个编辑器的内容状态 - 提升到全局作用域
  window.coopContent = {
    school: '',
    company: ''
  }
  
  function setCoop(target){
    state.coopTarget = target
    btnCoopSchool && btnCoopSchool.classList.toggle('active', target==='school')
    btnCoopCompany && btnCoopCompany.classList.toggle('active', target==='company')
    
    // 保存当前内容
    if (noteCoop && editors.has('noteCoop')) {
      const currentContent = getQuillHTML('noteCoop')
      window.coopContent[state.coopTarget === 'school' ? 'company' : 'school'] = currentContent
    }
    
    // 切换提示文本和编辑器内容
    const schoolHint = '明确具体需求（如协调专业老师进行知识点辅导），说明需求的紧急程度与时间节点。'
    const companyHint = '明确具体需求（如需增补实操设备、安排技术人员进行专项培训、提供更详细的作业指导手册等），标注需求的截止时间。'
    
    if(noteCoop){
      // 更新placeholder
      const editor = editors.get('noteCoop')
      if(editor) {
        // 保存当前内容
        const currentContent = getQuillHTML('noteCoop')
        window.coopContent[state.coopTarget === 'school' ? 'company' : 'school'] = currentContent
        
        // 清空并设置新内容
        editor.root.innerHTML = '<p><br></p>'
        
        // 设置新的placeholder和内容
        const targetContent = window.coopContent[target]
        const targetPlaceholder = target==='school' ? schoolHint : companyHint
        
        editor.container.setAttribute('data-placeholder', targetPlaceholder)
        
        if(targetContent) {
          setQuillHTML('noteCoop', targetContent)
        }
      }
    }
  }
  btnCoopSchool && btnCoopSchool.addEventListener('click', ()=> setCoop('school'))
  btnCoopCompany && btnCoopCompany.addEventListener('click', ()=> setCoop('company'))
  setCoop('school')
  const btnPlan = document.getElementById('btnPlanUpload');
  if(btnPlan){ btnPlan.addEventListener('click', ()=> document.getElementById('inputPlan').click()) }
  const inputPlan = document.getElementById('inputPlan');
  if(inputPlan){ inputPlan.addEventListener('change', (e)=>{ const add = Array.from(e.target.files||[]); state.data.files.plan = (state.data.files.plan||[]).concat(add); renderPreview('previewPlan', state.data.files.plan) }) }
  
  // 初始化时更新标题
  updatePageTitles()
  
  initAuth().then(()=>{
    loadEmailData()
  })
  loadECharts(function(ok){
    if(!ok) return
    requestAnimationFrame(()=>{
      renderPersonnelChart()
      renderAttendanceChart()
      renderDonutChart()
      renderDailyCharts()
      renderGroupCharts()
      renderLossChart()
      renderLossTable()
      resizeVisibleCharts()
    })
  })

  const btnSend = document.getElementById('btnSendEmail')
  if(btnSend){ btnSend.addEventListener('click', ()=> sendEmailBackend()) }
  
  const btnSave = document.getElementById('btnSaveEmail')
  if(btnSave){ btnSave.addEventListener('click', ()=> saveEmailDraft()) }
  
  // 页面加载时恢复暂存数据
  loadEmailDraft()
}

async function sendEmailBackend(){
  try{
    // 防止重复提交的标志
    if(window._emailSending){
      alert('邮件正在发送，请勿重复点击')
      return
    }
    
    // 生成邮件主题（与邮件标题保持一致）
    const school = state.currentUser && state.currentUser.role==='admin' ? (state.selectedSchool||'') : (state.currentUser && state.currentUser.school || '')
    const isCycleWeek = state.cycleType === 'week'
    const cycleMonth = state.cycleMonth || ''
    let cycleText = ''
    if(isCycleWeek){
      const m = cycleMonth.replace('W','-W').replace('--W','-W')
      const parts = m.split('-W')
      if(parts.length === 2){
        cycleText = `第${parts[1]}周`
      }
    } else {
      const parts = cycleMonth.split('-')
      if(parts.length === 2){
        const year = parts[0]
        const month = parts[1]
        cycleText = `${year}年${month}月`
      }
    }
    const reportType = isCycleWeek ? '周度数据汇报' : '月度数据汇报'
    const subject = `${school || '项目'} ${cycleText} 项目入校${reportType}`
    
    const ok = validateRequiredNotes()
    if(!ok){ return }
    
    const recRes = await fetch(`/api/email-recipients?school=${encodeURIComponent(school||'')}`, { credentials:'include' })
    const recJson = await recRes.json().catch(()=>({success:false,data:[]}))
    let to_list = []
    let cc_list = []
    if(recJson && recJson.success){
      if(Array.isArray(recJson.data)){
        to_list = recJson.data
      } else if (recJson.data && typeof recJson.data === 'object'){
        to_list = Array.isArray(recJson.data.to) ? recJson.data.to : []
        cc_list = Array.isArray(recJson.data.cc) ? recJson.data.cc : []
      }
    }
    if(!to_list.length){ alert('未能获取收件人邮箱，请在"用户管理/邮件联系人"中为该学校配置邮箱'); return }

    const html = await buildSnapshotHtml()
    
    window._emailSending = true
    
    const resp = await fetch('/api/send-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ to_list, cc_list, subject, html })
    })
    
    // 检查响应状态
    if(resp.status === 413) {
      alert('邮件发送失败：邮件内容过大，请减少图片数量或联系管理员')
      return
    }
    
    const js = await resp.json().catch(()=>({success:false,message:'未知错误'}))
    if(js && js.success){
      alert('邮件已发送')
      clearEmailDraft()
    }else{
      alert(js && js.message ? js.message : '发送失败')
    }
  }catch(e){
    console.error('邮件发送错误:', e)
    alert('发送失败：' + (e && e.message ? e.message : e))
  }finally{
    window._emailSending = false
  }
}

function validateRequiredNotes(){
  const ids = ['notePersonnel','noteAttendance','noteDiscipline','noteProject','noteLoss','noteSupportSchool','noteSupportCompany','noteFeedback','noteCoop','notePlan']
  const isMonth = state.cycleType === 'month'
  const names = {
    notePersonnel:'人员变动补充说明',
    noteAttendance:'出勤情况补充说明',
    noteDiscipline:'现场纪律说明',
    noteProject:'项目数据补充说明',
    noteLoss:'损耗统计补充说明',
    noteSupportSchool:'校方支持情况',
    noteSupportCompany:'企业方支撑情况',
    noteFeedback:'学生问题反馈',
    noteCoop:'协助事项说明',
    notePlan: isMonth ? '下个月工作计划' : '下周工作计划'
  }
  const missing = []
  ids.forEach(id=>{
    const text = getQuillText(id)
    if(!text){ 
      missing.push(names[id]||id)
      // 高亮提示
      const container = document.getElementById(id)
      if(container){ 
        container.style.borderColor = '#ef4444'
        try{ container.scrollIntoView({behavior:'smooth',block:'center'}) }catch(_){ }
        setTimeout(()=>{ container.style.borderColor = '' }, 1600)
      }
    }
  })
  if(missing.length){ alert('请完善以下内容：\n' + missing.join('\n')); return false }
  return true
}

async function buildSnapshotHtml(){
  // 先保存当前编辑器的内容
  if (noteCoop && editors.has('noteCoop')) {
    const currentContent = getQuillHTML('noteCoop')
    window.coopContent[state.coopTarget] = currentContent
  }
  
  const page = document.querySelector('.page')
  const clone = page.cloneNode(true)
  
  // 生成邮件标题
  const school = state.currentUser && state.currentUser.role==='admin' ? (state.selectedSchool||'') : (state.currentUser && state.currentUser.school || '')
  const isCycleWeek = state.cycleType === 'week'
  const cycleMonth = state.cycleMonth || ''
  let cycleText = ''
  if(isCycleWeek){
    const m = cycleMonth.replace('W','-W').replace('--W','-W')
    const parts = m.split('-W')
    if(parts.length === 2){
      cycleText = `第${parts[1]}周`
    }
  } else {
    const parts = cycleMonth.split('-')
    if(parts.length === 2){
      const year = parts[0]
      const month = parts[1]
      cycleText = `${year}年${month}月`
    }
  }
  const reportType = isCycleWeek ? '周度数据汇报' : '月度数据汇报'
  const titleText = `${school || '项目'} ${cycleText} 项目入校${reportType}`
  const reporter = state.currentUser && state.currentUser.onsite_leader ? state.currentUser.onsite_leader : '未设置'
  
  try{
    const showIds = [
      'panelPersonnel','panelAttendance','panelDiscipline',
      'panelProjectStats','panelProjectLoss'
    ]
    showIds.forEach(id=>{ const el = clone.querySelector('#'+id); if(el){ el.style.display = '' } })
    const btns = ['tabPersonnel','tabAttendance','tabDiscipline','tabProjectStats','tabProjectLoss']
    btns.forEach(id=>{ const b = clone.querySelector('#'+id); if(b){ b.classList.add('active') } })
  }catch(_){ }
  try{
    const noteIds = [
      'notePersonnel','noteAttendance','noteDiscipline',
      'noteProject','noteLoss','noteSupportSchool','noteSupportCompany',
      'noteFeedback','notePlan'
    ]
    noteIds.forEach(id=>{
      const tar = clone.querySelector('#'+id)
      if(tar){
        // 获取富文本HTML内容（纯净的，不包含工具栏）
        let html = getQuillHTML(id)
        
        // 如果HTML内容为空或只有空白，使用占位符
        if(!html || html.trim() === '' || html === '<p><br></p>'){
          html = '<p style="color:#999;font-style:italic;">未填写</p>'
        }
        
        // 彻底清理HTML，移除所有Quill相关的元素和属性
        const tempDiv = document.createElement('div')
        tempDiv.innerHTML = html
        
        // 移除所有工具栏和编辑器UI元素
        tempDiv.querySelectorAll('.ql-toolbar, .ql-container, .ql-editor').forEach(el => el.remove())
        
        // 需要保留的格式类名
        const keepClasses = ['ql-size-small', 'ql-size-large', 'ql-size-huge', 'ql-align-center', 'ql-align-right', 'ql-align-justify']
        
        // 移除所有带ql-前缀的元素，但保留格式类
        tempDiv.querySelectorAll('[class*="ql-"]').forEach(el => {
          if(el.className){
            const classes = el.className.split(' ')
            const hasFormatClass = classes.some(c => keepClasses.includes(c))
            const hasOtherQlClass = classes.some(c => c.startsWith('ql-') && !keepClasses.includes(c))
            
            // 如果有格式类，只移除其他ql-类
            if(hasFormatClass){
              const filteredClasses = classes.filter(c => !c.startsWith('ql-') || keepClasses.includes(c))
              el.className = filteredClasses.join(' ')
            }
            // 如果只有非format ql-类，则移除元素但保留内容
            else if(hasOtherQlClass){
              if(el.childNodes.length > 0){
                const parent = el.parentNode
                while(el.firstChild){
                  parent.insertBefore(el.firstChild, el)
                }
              }
              el.remove()
            }
          }
        })
        
        // 清理后的HTML
        html = tempDiv.innerHTML.trim()
        if(!html || html === '<p><br></p>'){
          html = '<p style="color:#999;font-style:italic;">未填写</p>'
        }
        
        // 创建新的内容div替换原有的编辑器容器
        const contentDiv = document.createElement('div')
        contentDiv.className = 'rich-content'
        contentDiv.innerHTML = html
        contentDiv.style.cssText = 'padding:10px; background:#f9fafb; border:1px solid #e6e9ef; border-radius:10px; min-height:60px; line-height:1.6; color:#2b2f33; word-break:break-word; font-family:"Microsoft Yahei","PingFang SC","Hiragino Sans GB","Segoe UI",Arial,sans-serif;'
        
        // 替换原有元素
        tar.parentNode.replaceChild(contentDiv, tar)
      }
    })
    
    // 单独处理noteCoop，显示双方协助事项内容
    const coopTar = clone.querySelector('#noteCoop')
    if(coopTar){
      // 移除协助事项的切换按钮
      const coopBtns = clone.querySelector('#btnCoopSchool')?.parentElement
      if(coopBtns && coopBtns.classList.contains('segmented')){
        coopBtns.remove()
      }
      
      // 创建容器来显示双方内容
      const coopContainer = document.createElement('div')
      
      // 添加校方协助事项
      if(window.coopContent.school){
        const schoolTitle = document.createElement('h4')
        schoolTitle.textContent = '针对校方：'
        schoolTitle.style.cssText = 'margin:12px 0 8px 0;font-size:14px;font-weight:600;color:#333;'
        coopContainer.appendChild(schoolTitle)
        
        const schoolContent = document.createElement('div')
        schoolContent.className = 'rich-content'
        schoolContent.innerHTML = window.coopContent.school
        schoolContent.style.cssText = 'padding:10px; background:#f9fafb; border:1px solid #e6e9ef; border-radius:10px; min-height:60px; line-height:1.6; color:#2b2f33; word-break:break-word; font-family:"Microsoft Yahei","PingFang SC","Hiragino Sans GB","Segoe UI",Arial,sans-serif;'
        coopContainer.appendChild(schoolContent)
      }
      
      // 添加企业方协助事项
      if(window.coopContent.company){
        const companyTitle = document.createElement('h4')
        companyTitle.textContent = '针对企业方：'
        companyTitle.style.cssText = 'margin:16px 0 8px 0;font-size:14px;font-weight:600;color:#333;'
        coopContainer.appendChild(companyTitle)
        
        const companyContent = document.createElement('div')
        companyContent.className = 'rich-content'
        companyContent.innerHTML = window.coopContent.company
        companyContent.style.cssText = 'padding:10px; background:#f9fafb; border:1px solid #e6e9ef; border-radius:10px; min-height:60px; line-height:1.6; color:#2b2f33; word-break:break-word; font-family:"Microsoft Yahei","PingFang SC","Hiragino Sans GB","Segoe UI",Arial,sans-serif;'
        coopContainer.appendChild(companyContent)
      }
      
      // 如果没有内容，显示未填写
      if(!window.coopContent.school && !window.coopContent.company){
        const noContent = document.createElement('div')
        noContent.className = 'rich-content'
        noContent.innerHTML = '<p style="color:#999;font-style:italic;">未填写</p>'
        noContent.style.cssText = 'padding:10px; background:#f9fafb; border:1px solid #e6e9ef; border-radius:10px; min-height:60px; line-height:1.6; color:#2b2f33; word-break:break-word; font-family:"Microsoft Yahei","PingFang SC","Hiragino Sans GB","Segoe UI",Arial,sans-serif;'
        coopContainer.appendChild(noContent)
      }
      
      // 替换原有元素
      coopTar.parentNode.replaceChild(coopContainer, coopTar)
    }
  }catch(e){ 
    console.error('处理富文本内容错误:', e)
  }
  const chartIds = ['chartPersonnel','chartAttendance','chartDonut','chartDailyDays','chartDailyValue','chartGroupDays','chartGroupValue','chartPersonDays','chartPersonValue','chartLossDays']
  const panelMap = {
    chartPersonnel:'panelPersonnel',
    chartAttendance:'panelAttendance',
    chartDonut:'panelProjectStats',
    chartDailyDays:'panelProjectStats',
    chartDailyValue:'panelProjectStats',
    chartGroupDays:'panelProjectStats',
    chartGroupValue:'panelProjectStats',
    chartPersonDays:'panelProjectStats',
    chartPersonValue:'panelProjectStats',
    chartLossDays:'panelProjectLoss'
  }
  
  // 处理固定ID的图表
  chartIds.forEach(function(id){
    try{
      const orig = document.getElementById(id)
      const target = clone.querySelector('#'+id)
      if(!orig || !target) return
      const panelId = panelMap[id]
      const panelEl = panelId ? document.getElementById(panelId) : null
      const prevDisplay = panelEl ? panelEl.style.display : undefined
      if(panelEl && (panelEl.offsetWidth === 0 || panelEl.offsetHeight === 0)){
        panelEl.style.display = ''
      }
      const inst = window.echarts && window.echarts.getInstanceByDom(orig)
      if(inst){
        const prevW = orig.style.width
        const prevH = orig.style.height
        
        // 获取实际渲染尺寸，确保与页面显示一致
        const actualWidth = orig.offsetWidth || 800
        const actualHeight = orig.offsetHeight || 320
        
        // 如果元素不可见，临时设置为实际尺寸
        if(orig.offsetWidth === 0 || orig.offsetHeight === 0){
          orig.style.width = actualWidth + 'px'
          orig.style.height = actualHeight + 'px'
          inst.resize()
        } else {
          // 确保图表已正确渲染当前尺寸
          inst.resize()
        }
        
        // 使用高分辨率导出图片，确保清晰度
        // pixelRatio: 2 提供2倍清晰度，适合高清显示和邮件客户端
        const url = inst.getDataURL({ 
          type: 'png', 
          pixelRatio: 2, 
          backgroundColor: '#fff' 
        })
        
        // 保持图片尺寸与原始图表一致，使用contain确保完整显示
        target.innerHTML = `<img src="${url}" style="display:block;width:100%;height:100%;object-fit:contain" />`
        
        // 恢复原始样式
        orig.style.width = prevW
        orig.style.height = prevH
      }
      if(panelEl) panelEl.style.display = prevDisplay
    }catch(_){ }
  })
  
  // 处理动态生成的个人产出图表（分页图表）
  try {
    // 查找所有个人产出相关的图表容器
    const personCharts = document.querySelectorAll('[id^="chartPersonDays"], [id^="chartPersonValue"]')
    personCharts.forEach(function(orig) {
      const id = orig.id
      const target = clone.querySelector('#' + id)
      if (!orig || !target) return
      
      const inst = window.echarts && window.echarts.getInstanceByDom(orig)
      if (inst) {
        const prevW = orig.style.width
        const prevH = orig.style.height
        
        // 获取实际渲染尺寸
        const actualWidth = orig.offsetWidth || 800
        const actualHeight = orig.offsetHeight || 320
        
        // 如果元素不可见，临时设置为实际尺寸
        if(orig.offsetWidth === 0 || orig.offsetHeight === 0){
          orig.style.width = actualWidth + 'px'
          orig.style.height = actualHeight + 'px'
          inst.resize()
        } else {
          inst.resize()
        }
        
        // 导出为图片
        const url = inst.getDataURL({ 
          type: 'png', 
          pixelRatio: 2, 
          backgroundColor: '#fff' 
        })
        
        target.innerHTML = `<img src="${url}" style="display:block;width:100%;height:100%;object-fit:contain" />`
        
        // 恢复原始样式
        orig.style.width = prevW
        orig.style.height = prevH
      }
    })
  } catch(_) { }
  const sendBar = clone.querySelector('.send-bar')
  if(sendBar) sendBar.remove()
  const filterBar = clone.querySelector('.filter-bar')
  if(filterBar) filterBar.remove()
  const errorBox = clone.querySelector('#errorBox')
  if(errorBox) errorBox.remove()
  try{ clone.querySelectorAll('.upload .btn').forEach(el=> el.remove()) }catch(_){ }
  try{ clone.querySelectorAll('.upload input[type="file"]').forEach(el=> el.remove()) }catch(_){ }
  try{ clone.querySelectorAll('.preview-item .del').forEach(el=> el.remove()) }catch(_){ }
  try{ clone.querySelectorAll('.preview-item .del').forEach(el=> el.remove()) }catch(_){ }
  let cssText = ''
  try{
    const resp = await fetch('assets/email.css', { cache: 'no-cache' })
    cssText = await resp.text()
  }catch(_){ cssText = '' }
  const extraCss = `
  body{ background:#f5f7fa !important; }
  .page{ background:#f5f7fa !important; }
  .report-header{
    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%) !important;
    color: white !important;
    padding: 32px 24px;
    border-radius: 8px;
    margin-bottom: 24px;
    text-align: center;
    box-shadow: 0 4px 15px rgba(102, 126, 234, 0.3);
    max-width: 100%;
  }
  .report-header h1{
    margin: 0;
    font-size: 28px;
    font-weight: bold;
    letter-spacing: 1px;
    color: white !important;
  }
  .report-header .subtitle{
    margin-top: 8px;
    font-size: 14px;
    opacity: 0.9;
    color: white !important;
  }
  .card{ 
    margin-bottom:10px; 
    overflow:hidden;
    background:#ffffff !important;
    border:1px solid #e1e5ec !important;
    box-shadow: 0 2px 8px rgba(29,38,49,0.08) !important;
  }
  .section{ background:#f5f7fa !important; }
  .chart{ overflow:hidden; width:100% !important; height:auto !important; }
  .chart img{ display:block; width:100%; height:auto !important; object-fit:cover; max-height:400px; }
  .explain{
    background:#ffffff !important;
    border:1px solid #e4e9f2 !important;
  }
  .explain textarea{
    background:#f9fafb !important;
    border:1px solid #e6e9ef !important;
    color:#2b2f33 !important;
    white-space: pre-wrap !important;
    word-break: break-word !important;
  }
  /* 富文本内容显示样式 */
  .rich-content{
    background:#f9fafb !important;
    border:1px solid #e6e9ef !important;
    padding:10px !important;
    border-radius:10px !important;
    min-height:60px !important;
    line-height:1.6 !important;
    color:#2b2f33 !important;
    word-break:break-word !important;
    font-family:"Microsoft Yahei","PingFang SC","Hiragino Sans GB","Segoe UI",Arial,sans-serif !important;
  }
  .rich-content *{
    font-family:"Microsoft Yahei","PingFang SC","Hiragino Sans GB","Segoe UI",Arial,sans-serif !important;
  }
  .rich-content p{ margin:0.5em 0 !important; }
  .rich-content h1,.rich-content h2,.rich-content h3{ margin:0.8em 0 0.4em 0 !important; font-weight:600 !important; }
  .rich-content ul,.rich-content ol{ margin:0.5em 0 !important; padding-left:2em !important; }
  .rich-content img{ max-width:100% !important; height:auto !important; display:block !important; margin:8px 0 !important; }
  .rich-content table{ border-collapse:collapse !important; width:100% !important; margin:10px 0 !important; }
  .rich-content table td,.rich-content table th{ border:1px solid #e6e9ef !important; padding:6px 10px !important; }
  .rich-content table th{ background:#f6f8fb !important; font-weight:600 !important; }
  .rich-content strong{ font-weight:600 !important; }
  .rich-content em{ font-style:italic !important; }
  .rich-content u{ text-decoration:underline !important; }
  .rich-content s{ text-decoration:line-through !important; }
  /* Quill字体大小样式 */
  .rich-content .ql-size-small{ font-size:0.75em !important; }
  .rich-content .ql-size-large{ font-size:1.5em !important; }
  .rich-content .ql-size-huge{ font-size:2.5em !important; }
  /* Quill对齐样式 */
  .rich-content .ql-align-center{ text-align:center !important; }
  .rich-content .ql-align-right{ text-align:right !important; }
  .rich-content .ql-align-justify{ text-align:justify !important; }
  .metrics .metric{
    background:#f6f8fb !important;
    border:1px solid #e1e5ec !important;
  }
  .metric .value{
    background:#ffffff !important;
    border:1px solid #e1e5ec !important;
  }
  .table{
    background:#ffffff !important;
    border:1px solid #e4e9f2 !important;
  }
  .chart-wrap{
    background:#ffffff !important;
    border:1px solid #e1e5ec !important;
  }
  .panel-box{
    background:#ffffff !important;
    border:1px solid #e4e9f2 !important;
  }
  .panel-item{
    background:#ffffff !important;
    border:1px solid #e6ecf3 !important;
  }
  /* 确保容器自适应 */
  .page{ max-width:80% !important; width:80% !important; margin:0 auto !important; }
  .chart-wrap, .panel-box, .card{ width:100% !important; box-sizing:border-box !important; }
  .chart{ box-sizing:border-box !important; }
  /* 移动端适配 */
  @media only screen and (max-width: 768px) {
    body{ padding:0 !important; margin:0 !important; }
    .page{ 
      max-width:97% !important; 
      width:97% !important;
      padding:6px !important;
      margin:0 auto !important;
    }
    .report-header{
      padding:20px 12px !important;
      margin-bottom:12px !important;
    }
    .report-header h1{
      font-size:20px !important;
    }
    .report-header .subtitle{
      font-size:12px !important;
    }
    .section-title h2{
      font-size:16px !important;
    }
    .card{
      padding:8px !important;
      margin-bottom:8px !important;
    }
    .metrics{
      grid-template-columns:1fr !important;
      gap:6px !important;
    }
    .metrics.grid-2{
      grid-template-columns:1fr !important;
    }
    .metrics.metrics-2col{
      grid-template-columns:1fr !important;
    }
    .project-grid{
      grid-template-columns:1fr !important;
      gap:8px !important;
    }
    .panel-grid{
      grid-template-columns:1fr !important;
      gap:8px !important;
    }
    .two-col{
      grid-template-columns:1fr !important;
      gap:8px !important;
    }
    .chart{
      height:auto !important;
      min-height:200px !important;
      max-height:320px !important;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .chart img{
      display: block;
      width: 100%;
      height: auto !important;
      object-fit: cover;
      max-height: 100%;
    }
    .donut-card .chart{
      height:auto !important;
      min-height:240px !important;
      max-height:360px !important;
    }
    .table{
      font-size:12px !important;
    }
    .th, .td{
      padding:6px 4px !important;
      font-size:12px !important;
    }
    .metric .label{
      font-size:11px !important;
    }
    .metric .value{
      font-size:14px !important;
      height:28px !important;
      line-height:28px !important;
    }
    .explain{
      padding:10px !important;
    }
    .explain textarea{
      font-size:13px !important;
      min-height:50px !important;
    }
    .rich-content{
      font-size:13px !important;
      min-height:50px !important;
    }
    .panel-box{
      padding:8px !important;
    }
    .panel-item{
      padding:8px !important;
    }
  }
  `
  const headerHtml = `<div class="report-header"><h1>${titleText}</h1><div class="subtitle">汇报人：${reporter}</div></div>`
  // 将标题插入到.page容器内部的开始位置
  clone.insertAdjacentHTML('afterbegin', headerHtml)
  
  // 最终清理：移除所有Quill编辑器相关的元素和属性
  try{
    // 移除所有工具栏
    clone.querySelectorAll('.ql-toolbar').forEach(el => el.remove())
    // 移除所有编辑器容器
    clone.querySelectorAll('.ql-container').forEach(el => el.remove())
    
    // 需要保留的格式类名
    const keepClasses = ['ql-size-small', 'ql-size-large', 'ql-size-huge', 'ql-align-center', 'ql-align-right', 'ql-align-justify']
    
    // 移除所有带ql-类名的元素（但保留内容和格式类）
    clone.querySelectorAll('[class*="ql-"]').forEach(el => {
      if(el.className && typeof el.className === 'string'){
        const classes = el.className.split(' ')
        const hasFormatClass = classes.some(c => keepClasses.includes(c))
        const hasOtherQlClass = classes.some(c => c.startsWith('ql-') && !keepClasses.includes(c))
        
        // 如果有格式类，只移除其他ql-类
        if(hasFormatClass){
          const filteredClasses = classes.filter(c => !c.startsWith('ql-') || keepClasses.includes(c))
          el.className = filteredClasses.join(' ')
        }
        // 如果只有非format ql-类，则移除元素但保留内容
        else if(hasOtherQlClass){
          if(el.parentNode && el.childNodes.length > 0){
            while(el.firstChild){
              el.parentNode.insertBefore(el.firstChild, el)
            }
          }
          el.remove()
        }
      }
    })
  }catch(e){
    console.error('最终清理Quill元素失败:', e)
  }
  
  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Type" content="text/html; charset=utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>${cssText}\n${extraCss}</style>
</head>
<body>${clone.outerHTML}</body>
</html>`
  return html
}

function renderPreview(id, files){
  const el = document.getElementById(id)
  if(!el) return
  el.innerHTML = ''
  const list = Array.isArray(files) ? files : []
  if(list.length === 0){ el.innerHTML = '<div class="placeholder">未选择图片</div>'; return }
  list.forEach(function(file, idx){
    const item = document.createElement('div')
    item.className = 'preview-item'
    const reader = new FileReader()
    reader.onload = function(ev){
      item.innerHTML = `<img src="${ev.target.result}" alt=""><button class="del" data-idx="${idx}" title="删除">×</button>`
    }
    reader.readAsDataURL(file)
    el.appendChild(item)
  })
  el.onclick = function(e){
    const btn = e.target && e.target.closest ? e.target.closest('.del') : null
    if(!btn) return
    const map = { previewProject:'project', previewLoss:'loss', previewSupportSchool:'supportSchool', previewSupportCompany:'supportCompany', previewFeedback:'feedback', previewCoop:'coop', previewPlan:'plan', previewPersonnel:'personnel', previewAttendance:'attendance', previewDiscipline:'discipline' }
    const key = map[id]
    if(!key) return
    const arr = state.data.files[key] || []
    const i = parseInt(btn.getAttribute('data-idx'))
    if(Number.isFinite(i) && i >= 0){
      arr.splice(i, 1)
      renderPreview(id, arr)
    }
  }
}

document.addEventListener('DOMContentLoaded', bindEvents)

function showError(text){
  const box = document.getElementById('errorBox')
  if(!box) return
  if(text){
    box.textContent = text
    box.style.display = ''
  } else {
    box.textContent = ''
    box.style.display = 'none'
  }
}

async function initAuth(){
  try{
    const meResp = await fetch('/api/auth/me', { credentials: 'include' })
    const meJson = await meResp.json()
    if(meJson && meJson.success){
      state.currentUser = meJson.data
      console.log('[DEBUG] currentUser', state.currentUser)
    } else {
      console.log('[DEBUG] auth/me failed', meJson)
    }
  }catch(e){ console.log('[DEBUG] auth/me error', e) }
  try{
    if(state.currentUser && state.currentUser.role === 'admin'){
      const resp = await fetch('/api/schools', { credentials: 'include' })
      const js = await resp.json()
      if(js && js.success){
        state.schoolOptions = js.data || []
        const sel = document.getElementById('schoolSelect')
        const cont = document.getElementById('schoolContainer')
        if(cont) cont.style.display = 'flex'
        if(sel){
          sel.innerHTML = '<option value="">请选择学校</option>' + state.schoolOptions.map(s=>`<option value="${s}">${s}</option>`).join('')
        }
      } else {
        showError(js.message || '加载学校列表失败')
      }
    }
  }catch(e){ showError('加载学校列表失败：' + (e && e.message ? e.message : e)) }
}

async function loadEmailData(){
  try{
    const params = new URLSearchParams({ cycle_type: state.cycleType, cycle_month: state.cycleMonth })
    if(state.currentUser && state.currentUser.role === 'admin'){
      const s = (state.selectedSchool || '').trim()
      if(s) params.append('school', s)
    }
    const url = `/api/email-data?${params.toString()}`
    console.log('[DEBUG] fetch', url)
    const res = await fetch(url, { credentials: 'include' })
    if(!res.ok){
      let msg = '接口请求失败: ' + res.status
      try{ const js = await res.json(); msg = js.message || msg }catch(_){ }
      showError(msg)
      return
    }
    const js = await res.json()
    console.log('[DEBUG] response', js)
    if(!js || !js.success){
      showError(js && js.message ? js.message : '接口返回失败')
      return
    }
    showError('')
    const d = js.data
    state.data.personnel.new = d.personnel?.new || 0
    state.data.personnel.leave = d.personnel?.leave || 0
    state.data.personnel.active = d.personnel?.active || 0
    const a = d.attendance || {}
    state.data.attendance.should = a.should || 0
    state.data.attendance.actual = a.actual || 0
    state.data.attendance.absent = a.absent || 0
    state.data.attendance.rate = a.rate || 0
    const r = a.reason || {}
    state.data.attendance.reason.event = r.leave || 0
    state.data.attendance.reason.adjust = r.train || 0
    state.data.attendance.reason.none = r.rest || 0
    state.data.attendance.reason.late = r.late || 0
    state.data.attendance.reason.early = r.early || 0
    state.data.attendance.reason.absent_count = r.absent_count || 0
  const p = d.project || {}
  state.data.project.actualDays = p.actualDays || 0
  state.data.project.actualValue = p.actualValue || 0
  console.log('[DEBUG] actualDays', state.data.project.actualDays, 'actualValue', state.data.project.actualValue)
  state.data.project.targetDays = p.targetDays || 0
  state.data.project.targetValue = p.targetValue || 0
  console.log('[DEBUG] updated project', state.data.project)
  const loss = d.loss || {}
  state.data.loss.items = Array.isArray(loss.items) ? loss.items : []
  state.data.project.weekLabels = Array.isArray(p.weekLabels) ? p.weekLabels : []
  state.data.project.dailyDays = Array.isArray(p.dailyDays) ? p.dailyDays : []
  state.data.project.dailyValue = Array.isArray(p.dailyValue) ? p.dailyValue : []
  state.data.project.groups = Array.isArray(p.groups) ? p.groups : []
  state.data.project.groupDays = Array.isArray(p.groupDays) ? p.groupDays : []
  state.data.project.groupValue = Array.isArray(p.groupValue) ? p.groupValue : []
  state.data.project.persons = Array.isArray(p.persons) ? p.persons : []
  state.data.project.personDays = Array.isArray(p.personDays) ? p.personDays : []
  state.data.project.personValue = Array.isArray(p.personValue) ? p.personValue : []
    renderPersonnel()
    renderAttendance()
    initProject()
    renderLossTable()
    safeRun(()=>renderLossChart())
    safeRun(()=>renderPersonnelChart())
    safeRun(()=>renderAttendanceChart())
    safeRun(()=>renderDonutChart())
    safeRun(()=>renderDailyCharts())
    safeRun(()=>renderGroupCharts())
    safeRun(()=>renderPersonCharts())
    safeRun(()=>resizeVisibleCharts())
  }catch(e){
    console.error('loadEmailData error:', e)
    showError('加载数据失败：' + (e && e.message ? e.message : e))
  }
}

function initProject(){
  const p = state.data.project
  const rateDays = Math.round((p.actualDays / (p.targetDays || 1)) * 1000) / 10
  const rateValue = Math.round((p.actualValue / (p.targetValue || 1)) * 1000) / 10
  document.getElementById('valTargetDays').textContent = p.targetDays
  document.getElementById('valTargetValue').textContent = p.targetValue
  document.getElementById('valTargetAccuracy').textContent = p.targetAccuracy
  document.getElementById('valActualDays').textContent = p.actualDays
  document.getElementById('valActualValue').textContent = parseFloat(p.actualValue).toFixed(2)
  document.getElementById('valActualAccuracy').textContent = p.actualAccuracy
  document.getElementById('labelDays').textContent = `${p.actualDays}天 (${rateDays}%)`
  document.getElementById('labelValue').textContent = `¥${parseFloat(p.actualValue).toFixed(2)} (${rateValue}%)`
  document.getElementById('rateDays').textContent = `${rateDays}%`
  document.getElementById('rateValue').textContent = `${rateValue}%`
  document.getElementById('rateAccuracy').textContent = `${p.actualAccuracy}% / ${p.targetAccuracy}%`
  document.getElementById('rateAccChange').textContent = `${p.accChange}%`
  document.getElementById('tabProjectStats').addEventListener('click', ()=>{
    document.getElementById('tabProjectStats').classList.add('active')
    document.getElementById('tabProjectLoss').classList.remove('active')
    document.getElementById('panelProjectStats').style.display=''
    document.getElementById('panelProjectLoss').style.display='none'
    requestAnimationFrame(()=>{
      renderDailyCharts()
      renderGroupCharts()
      renderPersonCharts()
      renderDonutChart()
      resizeVisibleCharts()
    })
  })
  document.getElementById('tabProjectLoss').addEventListener('click', ()=>{
    document.getElementById('tabProjectStats').classList.remove('active')
    document.getElementById('tabProjectLoss').classList.add('active')
    document.getElementById('panelProjectStats').style.display='none'
    document.getElementById('panelProjectLoss').style.display=''
    requestAnimationFrame(()=>{
      renderLossChart()
      renderLossTable()
      resizeVisibleCharts()
    })
  })
}

function resizeVisibleCharts(){
  if(!window.echarts) return
  document.querySelectorAll('.chart').forEach(function(el){
    const inst = echarts.getInstanceByDom(el)
    if(inst) inst.resize()
  })
}

function autoResize(el, chart){
  if(!el || !chart) return
  if(typeof ResizeObserver !== 'undefined'){
    const ro = new ResizeObserver(()=> chart.resize())
    ro.observe(el)
  }
  window.addEventListener('resize', ()=> chart.resize())
}

function loadECharts(cb){
  if(window.echarts){ cb(true); return }
  
  // 首先尝试本地ECharts库
  const localScript = document.createElement('script')
  localScript.src = '/lib/echarts.min.js'
  localScript.onload = function(){ 
    console.log('成功加载本地ECharts库')
    cb(true) 
  }
  localScript.onerror = function(){
    console.log('本地ECharts库加载失败，尝试CDN')
    // 如果本地库失败，再尝试CDN
    const urls = [
      'https://cdn.jsdelivr.net/npm/echarts@5/dist/echarts.min.js',
      'https://unpkg.com/echarts@5/dist/echarts.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/echarts/5.5.0/echarts.min.js'
    ]
    let i = 0
    function tryNext(){
      if(i>=urls.length){ 
        console.error('所有ECharts库加载失败')
        cb(false) 
        return 
      }
      const s = document.createElement('script')
      s.src = urls[i++]
      s.onload = function(){ 
        console.log('成功加载CDN ECharts库')
        cb(true) 
      }
      s.onerror = tryNext
      document.head.appendChild(s)
    }
    tryNext()
  }
  document.head.appendChild(localScript)
}

function renderPersonnelChart(){
  const el = document.getElementById('chartPersonnel')
  if(!el || !window.echarts) return
  const chart = echarts.getInstanceByDom(el) || echarts.init(el)
  const d = state.data.personnel
  chart.setOption({
    grid:{left:'6%', right:'4%', bottom:'6%', top:'6%', containLabel:true},
    xAxis:{type:'category', data:['当前在职','新增入职','主动离职']},
    yAxis:{type:'value'},
    series:[{type:'bar', data:[d.active, d.new, d.leave], itemStyle:{color:'#3b82f6'}, barWidth:32,
      label:{show:true, position:'top', color:'#333', fontSize:12},
      emphasis:{focus:'series'} }],
    color:['#3b82f6','#25d2a6','#ef4444']
  })
  autoResize(el, chart)
}

function renderAttendanceChart(){
  const el = document.getElementById('chartAttendance')
  if(!el || !window.echarts) return
  const r = state.data.attendance.reason
  const chart = echarts.getInstanceByDom(el) || echarts.init(el)
  const categories = ['请假', '调休', '迟到', '旷工']
  const values = [r.event, r.none, r.late || 0, r.absent_count || 0]
  chart.setOption({
    grid:{left:'6%', right:'6%', bottom:'6%', top:'6%', containLabel:true},
    xAxis:{type:'value'},
    yAxis:{type:'category', data:categories},
    series:[{type:'bar', data:values, barWidth:22,
      label:{show:true, position:'right', color:'#333', fontSize:12},
      itemStyle:{color:'#60a5fa'}, emphasis:{focus:'series'}}]
  })
  autoResize(el, chart)
}

function renderDonutChart(){
  const el = document.getElementById('chartDonut')
  if(!el || !window.echarts) return
  const p = state.data.project
  const rateDays = Math.round((p.actualDays / (p.targetDays || 1)) * 1000) / 10
  const rateValue = Math.round((p.actualValue / (p.targetValue || 1)) * 1000) / 10
  const chart = echarts.getInstanceByDom(el) || echarts.init(el)
  chart.setOption({
    series:[
      {type:'pie', radius:['70%','85%'], label:{show:false}, data:[
        {value: rateValue, name:'产值已完成', itemStyle:{color:'#3b82f6'}},
        {value: 100-rateValue, name:'未完成', itemStyle:{color:'#e6e9ef'}}
      ]},
      {type:'pie', radius:['45%','60%'], label:{show:false}, data:[
        {value: rateDays, name:'人天已完成', itemStyle:{color:'#25d2a6'}},
        {value: 100-rateDays, name:'未完成', itemStyle:{color:'#e6e9ef'}}
      ]}
    ]
  })
  autoResize(el, chart)
}

function renderDailyCharts(){
  const p = state.data.project
  if(!window.echarts) return
  
  // 根据数据量计算图表高度（7天数据为基础）
  const chartHeight = calculateChartHeight(p.weekLabels ? p.weekLabels.length : 7, 320, 250, 450)
  
  // 设置图表容器高度
  document.getElementById('chartDailyDays').style.height = chartHeight + 'px'
  document.getElementById('chartDailyValue').style.height = chartHeight + 'px'
  
  const c1 = echarts.getInstanceByDom(document.getElementById('chartDailyDays')) || echarts.init(document.getElementById('chartDailyDays'))
  c1.setOption({ grid:{left:'6%', right:'4%', bottom:'8%', top:'10%', containLabel:true}, xAxis:{ type:'category', data:p.weekLabels }, yAxis:{ type:'value' }, series:[{ type:'line', data:p.dailyDays, smooth:true, itemStyle:{ color:'#25d2a6' }, label:{show:true, position:'top', color:'#333', fontSize:11} }] })
  const c2 = echarts.getInstanceByDom(document.getElementById('chartDailyValue')) || echarts.init(document.getElementById('chartDailyValue'))
  c2.setOption({ grid:{left:'6%', right:'4%', bottom:'8%', top:'10%', containLabel:true}, xAxis:{ type:'category', data:p.weekLabels }, yAxis:{ type:'value' }, series:[{ type:'line', data:p.dailyValue, smooth:true, itemStyle:{ color:'#3b82f6' }, label:{show:true, position:'top', color:'#333', fontSize:11} }] })
  autoResize(document.getElementById('chartDailyDays'), c1)
  autoResize(document.getElementById('chartDailyValue'), c2)
}

function renderGroupCharts(){
  const p = state.data.project
  
  // 根据小组数量计算图表高度
  const chartHeight = calculateChartHeight(p.groups ? p.groups.length : 5, 320, 250, 500)
  
  // 设置图表容器高度
  document.getElementById('chartGroupDays').style.height = chartHeight + 'px'
  document.getElementById('chartGroupValue').style.height = chartHeight + 'px'
  
  const g1 = echarts.getInstanceByDom(document.getElementById('chartGroupDays')) || echarts.init(document.getElementById('chartGroupDays'))
  g1.setOption({ 
    grid:{left:'8%', right:'6%', bottom:'4%', top:'12%', containLabel:true}, 
    xAxis:{ 
      type:'category', 
      data:p.groups, 
      axisLabel:{ 
        interval:0, 
        rotate:45, 
        hideOverlap:false,
        fontSize: 12,
        margin: 12
      }, 
      axisTick:{ alignWithLabel:true },
      axisLine: { lineStyle: { width: 1 } }
    }, 
    yAxis:{ 
      type:'value',
      axisLine: { show: true, lineStyle: { width: 1 } },
      splitLine: { lineStyle: { width: 0.8, type: 'dashed' } }
    }, 
    series:[{ 
      type:'bar', 
      data:p.groupDays, 
      itemStyle:{ color:'#25d2a6' }, 
      barWidth:26, 
      barGap:'35%',
      barCategoryGap:'30%',
      label:{
        show:true, 
        position:'top', 
        color:'#333', 
        fontSize:11,
        distance: 6
      }
    }] 
  })
  
  const g2 = echarts.getInstanceByDom(document.getElementById('chartGroupValue')) || echarts.init(document.getElementById('chartGroupValue'))
  g2.setOption({ 
    grid:{left:'8%', right:'6%', bottom:'4%', top:'12%', containLabel:true}, 
    xAxis:{ 
      type:'category', 
      data:p.groups, 
      axisLabel:{ 
        interval:0, 
        rotate:45, 
        hideOverlap:false,
        fontSize: 12,
        margin: 12
      }, 
      axisTick:{ alignWithLabel:true },
      axisLine: { lineStyle: { width: 1 } }
    }, 
    yAxis:{ 
      type:'value',
      axisLine: { show: true, lineStyle: { width: 1 } },
      splitLine: { lineStyle: { width: 0.8, type: 'dashed' } }
    }, 
    series:[{ 
      type:'bar', 
      data:p.groupValue, 
      itemStyle:{ color:'#3b82f6' }, 
      barWidth:26, 
      barGap:'35%',
      barCategoryGap:'30%',
      label:{
        show:true, 
        position:'top', 
        color:'#333', 
        fontSize:11,
        distance: 6
      }
    }] 
  })
  autoResize(document.getElementById('chartGroupDays'), g1)
  autoResize(document.getElementById('chartGroupValue'), g2)
}

function calculateChartHeight(dataCount, baseHeight = 320, minHeight = 200, maxHeight = 600) {
  // 根据数据量动态计算图表高度
  // 基础高度320px，每增加10个数据增加40px高度
  const additionalHeight = Math.ceil(dataCount / 10) * 40
  const calculatedHeight = baseHeight + additionalHeight
  return Math.min(Math.max(calculatedHeight, minHeight), maxHeight)
}

function renderPersonCharts(){
  const p = state.data.project
  if(!window.echarts) return
  
  const container = document.getElementById('personChartsContainer')
  if(!container) return
  
  // 添加自适应样式类
  container.className = 'person-charts-container'
  
  // 清除现有图表
  container.innerHTML = ''
  
  // 每页显示的人数 - 改为25人一组
  const pageSize = 25
  const totalPersons = p.persons ? p.persons.length : 0
  
  if(totalPersons === 0) return
  
  // 计算需要多少页
  const totalPages = Math.ceil(totalPersons / pageSize)
  
  // 如果只有一页，使用原始的单图表模式
  if(totalPages === 1) {
    // 根据人数计算图表高度，增加间距适应
    const chartHeight = calculateChartHeight(totalPersons, 350, 250, 600)
    
    const personDaysHtml = `
      <div class="panel-item" style="margin-bottom:16px">
        <div class="small-title">个人产出人天排名</div>
        <div id="chartPersonDays" class="chart" style="height:${chartHeight}px"></div>
      </div>
      <div class="panel-item">
        <div class="small-title">个人产值排名</div>
        <div id="chartPersonValue" class="chart" style="height:${chartHeight}px"></div>
      </div>
    `
    container.innerHTML = personDaysHtml
    
    const pd = echarts.getInstanceByDom(document.getElementById('chartPersonDays')) || echarts.init(document.getElementById('chartPersonDays'))
    pd.setOption({ 
      grid:{left:'8%', right:'6%', bottom:'4%', top:'12%', containLabel:true}, 
      xAxis:{ 
        type:'category', 
        data:p.persons, 
        axisLabel:{ 
          interval:0, 
          rotate:45, 
          hideOverlap:false,
          fontSize: 11,
          margin: 12
        }, 
        axisTick:{ alignWithLabel:true },
        axisLine: { lineStyle: { width: 1 } }
      }, 
      yAxis:{ 
        type:'value',
        axisLine: { show: true, lineStyle: { width: 1 } },
        splitLine: { lineStyle: { width: 0.8, type: 'dashed' } }
      }, 
      series:[{ 
        type:'bar', 
        data:p.personDays, 
        itemStyle:{ color:'#25d2a6' }, 
        barWidth:20, 
        barGap:'40%',
        barCategoryGap:'35%',
        label:{
          show:true, 
          position:'top', 
          color:'#333', 
          fontSize:10,
          distance: 6
        }
      }] 
    })
    
    const pv = echarts.getInstanceByDom(document.getElementById('chartPersonValue')) || echarts.init(document.getElementById('chartPersonValue'))
    pv.setOption({ 
      grid:{left:'8%', right:'6%', bottom:'4%', top:'12%', containLabel:true}, 
      xAxis:{ 
        type:'category', 
        data:p.persons, 
        axisLabel:{ 
          interval:0, 
          rotate:45, 
          hideOverlap:false,
          fontSize: 11,
          margin: 12
        }, 
        axisTick:{ alignWithLabel:true },
        axisLine: { lineStyle: { width: 1 } }
      }, 
      yAxis:{ 
        type:'value',
        axisLine: { show: true, lineStyle: { width: 1 } },
        splitLine: { lineStyle: { width: 0.8, type: 'dashed' } }
      }, 
      series:[{ 
        type:'bar', 
        data:p.personValue, 
        itemStyle:{ color:'#3b82f6' }, 
        barWidth:20, 
        barGap:'40%',
        barCategoryGap:'35%',
        label:{
          show:true, 
          position:'top', 
          color:'#333', 
          fontSize:10,
          distance: 6
        }
      }] 
    })
    
    autoResize(document.getElementById('chartPersonDays'), pd)
    autoResize(document.getElementById('chartPersonValue'), pv)
    return
  }
  
  // 多页模式，创建分组图表
  let chartsHtml = ''
  for(let page = 0; page < totalPages; page++) {
    const startIdx = page * pageSize
    const endIdx = Math.min(startIdx + pageSize, totalPersons)
    const pagePersons = p.persons.slice(startIdx, endIdx)
    const pagePersonDays = p.personDays.slice(startIdx, endIdx)
    const pagePersonValue = p.personValue.slice(startIdx, endIdx)
    
    // 根据当前页人数计算图表高度，增加间距适应
    const currentPageCount = endIdx - startIdx
    const chartHeight = calculateChartHeight(currentPageCount, 350, 250, 600)
    
    const pageNum = page + 1
    chartsHtml += `
      <div class="panel-item" style="margin-bottom:16px">
        <div class="small-title">个人产出人天排名 - 第${pageNum}组 (${startIdx + 1}-${endIdx})</div>
        <div id="chartPersonDays_page${page}" class="chart" style="height:${chartHeight}px"></div>
      </div>
      <div class="panel-item" style="margin-bottom:16px">
        <div class="small-title">个人产值排名 - 第${pageNum}组 (${startIdx + 1}-${endIdx})</div>
        <div id="chartPersonValue_page${page}" class="chart" style="height:${chartHeight}px"></div>
      </div>
    `
  }
  
  container.innerHTML = chartsHtml
  
  // 渲染每个分组的图表
  for(let page = 0; page < totalPages; page++) {
    const startIdx = page * pageSize
    const endIdx = Math.min(startIdx + pageSize, totalPersons)
    const pagePersons = p.persons.slice(startIdx, endIdx)
    const pagePersonDays = p.personDays.slice(startIdx, endIdx)
    const pagePersonValue = p.personValue.slice(startIdx, endIdx)
    
    const pd = echarts.getInstanceByDom(document.getElementById(`chartPersonDays_page${page}`)) || echarts.init(document.getElementById(`chartPersonDays_page${page}`))
    pd.setOption({ 
      grid:{left:'8%', right:'6%', bottom:'4%', top:'12%', containLabel:true}, 
      xAxis:{ 
        type:'category', 
        data:pagePersons, 
        axisLabel:{ 
          interval:0, 
          rotate:45, 
          hideOverlap:false,
          fontSize: 11,
          margin: 12
        }, 
        axisTick:{ alignWithLabel:true },
        axisLine: { lineStyle: { width: 1 } }
      }, 
      yAxis:{ 
        type:'value',
        axisLine: { show: true, lineStyle: { width: 1 } },
        splitLine: { lineStyle: { width: 0.8, type: 'dashed' } }
      }, 
      series:[{ 
        type:'bar', 
        data:pagePersonDays, 
        itemStyle:{ color:'#25d2a6' }, 
        barWidth:20, 
        barGap:'40%',
        barCategoryGap:'35%',
        label:{
          show:true, 
          position:'top', 
          color:'#333', 
          fontSize:10,
          distance: 6
        }
      }] 
    })
    
    const pv = echarts.getInstanceByDom(document.getElementById(`chartPersonValue_page${page}`)) || echarts.init(document.getElementById(`chartPersonValue_page${page}`))
    pv.setOption({ 
      grid:{left:'8%', right:'6%', bottom:'4%', top:'12%', containLabel:true}, 
      xAxis:{ 
        type:'category', 
        data:pagePersons, 
        axisLabel:{ 
          interval:0, 
          rotate:45, 
          hideOverlap:false,
          fontSize: 11,
          margin: 12
        }, 
        axisTick:{ alignWithLabel:true },
        axisLine: { lineStyle: { width: 1 } }
      }, 
      yAxis:{ 
        type:'value',
        axisLine: { show: true, lineStyle: { width: 1 } },
        splitLine: { lineStyle: { width: 0.8, type: 'dashed' } }
      }, 
      series:[{ 
        type:'bar', 
        data:pagePersonValue, 
        itemStyle:{ color:'#3b82f6' }, 
        barWidth:20, 
        barGap:'40%',
        barCategoryGap:'35%',
        label:{
          show:true, 
          position:'top', 
          color:'#333', 
          fontSize:10,
          distance: 6
        }
      }] 
    })
    
    autoResize(document.getElementById(`chartPersonDays_page${page}`), pd)
    autoResize(document.getElementById(`chartPersonValue_page${page}`), pv)
  }
}

function renderLossTable(){
  const list = state.data.loss.items
  const total = list.reduce((s,i)=> s + (i.days||0), 0)
  const tbody = document.getElementById('lossTableBody')
  if(!tbody) return
  tbody.innerHTML = ''
  list.forEach(i=>{
    const tr = document.createElement('div'); tr.className='tr'
    tr.innerHTML = `<div class="td">${i.name}</div><div class="td t-right">${i.days}</div>`
    tbody.appendChild(tr)
  })
  const trSum = document.createElement('div'); trSum.className='tr highlight'
  trSum.innerHTML = `<div class="td">合计</div><div class="td t-right">${total}</div>`
  tbody.appendChild(trSum)
}

function renderLossChart(){
  const el = document.getElementById('chartLossDays')
  if(!el || !window.echarts) return
  const list = state.data.loss.items
  
  // 根据损耗类型数量计算图表高度
  const chartHeight = calculateChartHeight(list.length, 340, 250, 500)
  el.style.height = chartHeight + 'px'
  
  const chart = echarts.getInstanceByDom(el) || echarts.init(el)
  chart.setOption({
    grid:{left:'8%', right:'6%', bottom:'4%', top:'12%', containLabel:true},
    xAxis:{ 
      type:'category', 
      data:list.map(i=>i.name), 
      axisLabel:{ 
        interval:0, 
        rotate:45, 
        hideOverlap:false,
        fontSize: 12,
        margin: 12
      }, 
      axisTick:{ alignWithLabel:true },
      axisLine: { lineStyle: { width: 1 } }
    },
    yAxis:{ 
      type:'value',
      axisLine: { show: true, lineStyle: { width: 1 } },
      splitLine: { lineStyle: { width: 0.8, type: 'dashed' } }
    },
    series:[{ 
      type:'bar', 
      data:list.map(i=>i.days), 
      itemStyle:{ color:'#f59e0b' }, 
      barWidth:22, 
      barGap:'35%',
      barCategoryGap:'30%',
      label:{
        show:true, 
        position:'top', 
        color:'#333', 
        fontSize:11,
        distance: 6
      } 
    }]
  })
  autoResize(el, chart)
}

function safeRun(fn){
  try{ fn() }catch(e){ 
    console.error('[DEBUG] 图表渲染错误:', e && e.message ? e.message : e)
    console.error('错误堆栈:', e && e.stack ? e.stack : '无堆栈信息')
  }
}
