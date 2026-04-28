// 轻量数据渲染：根据 data-* 属性把百分比与高度同步到 CSS 变量，并添加交互
(function () {
  const setCSSVar = (el, varName, value) => el && el.style.setProperty(varName, value);

  // 环形图百分比
  document.querySelectorAll('.donut').forEach((el) => {
    const p = parseFloat(el.getAttribute('data-percent')) || 0;
    setCSSVar(el, '--p', `${p}`);
  });

  // 小组进度条
  document.querySelectorAll('.progress').forEach((el) => {
    const p = parseFloat(el.getAttribute('data-percent')) || 0;
    setCSSVar(el, '--p', `${p}`);
  });

  // 人员完成度横条
  document.querySelectorAll('.people-bars .line').forEach((el) => {
    const p = parseFloat(el.getAttribute('data-percent')) || 0;
    setCSSVar(el, '--p', `${p}`);
  });

  // 计算柱状图高度（按每个图表的容器高度）
  const renderBars = () => {
    document.querySelectorAll('.bar-chart.grouped').forEach((chart) => {
      const CH = chart.querySelector('.x-grid')?.clientHeight || 220;
      const MAX = parseFloat(chart.getAttribute('data-max')) || 450;
      chart.querySelectorAll('.bar').forEach((bar) => {
        const v = parseFloat(bar.getAttribute('data-value')) || 0;
        const h = Math.max(2, Math.min(CH, (v / MAX) * CH));
        setCSSVar(bar, '--h', `${h}px`);
      });
    });
  };
  renderBars();

  // 悬浮提示交互
  const tip = document.createElement('div');
  tip.className = 'tooltip';
  tip.style.cssText = 'position:fixed;z-index:9999;pointer-events:none;background:#12283a;border:1px solid #1c3c56;color:#cfe8ff;padding:6px 8px;border-radius:8px;font-size:12px;box-shadow:0 8px 24px rgba(0,0,0,.35);opacity:0;transition:opacity .12s ease';
  document.body.appendChild(tip);

  const showTip = (e, text) => {
    tip.textContent = text;
    tip.style.left = (e.clientX + 12) + 'px';
    tip.style.top = (e.clientY + 12) + 'px';
    tip.style.opacity = '1';
  };
  const hideTip = () => { tip.style.opacity = '0'; };

  const attachBarEvents = () => {
    document.querySelectorAll('.bar-chart .bar').forEach((bar) => {
      bar.addEventListener('mousemove', (e) => {
        const group = bar.closest('.g')?.getAttribute('data-label') || '';
        const series = bar.getAttribute('data-series') || '';
        const v = bar.getAttribute('data-value');
        showTip(e, `${group} · ${series}: ${v}`);
      });
      bar.addEventListener('mouseleave', hideTip);
    });
  };
  attachBarEvents();

  // 监听窗口尺寸变化以自适应
  window.addEventListener('resize', () => { renderBars(); });

  // 简单进场动效
  document.documentElement.classList.add('ready');

  // ==================== 从本地示例数据渲染到页面 ====================
  const applyDemoData = (data) => {
    if (!data) return;
    // 环形图
    const donut = document.querySelector('.donut');
    if (donut && data.donut) {
      const p = Number(data.donut.percent) || 0;
      donut.setAttribute('data-percent', String(p));
      setCSSVar(donut, '--p', `${p}`);
      const percentEl = donut.querySelector('.percent');
      if (percentEl) percentEl.textContent = `${p}%`;
      const metas = document.querySelectorAll('.donut-meta .meta-value');
      if (metas[0]) metas[0].textContent = String(data.donut.current ?? '—');
      if (metas[1]) metas[1].textContent = String(data.donut.target ?? '—');
    }

// 小组柱状图
const chart = document.querySelector('.bar-chart.grouped');
if (chart && data.groups) {
  if (data.groupBarsMax) chart.setAttribute('data-max', String(data.groupBarsMax));
  const grid = chart.querySelector('.x-grid');
      if (grid) {
        grid.innerHTML = '';
        data.groups.forEach((g) => {
          const div = document.createElement('div');
          div.className = 'g';
          div.setAttribute('data-label', g.name);
          const bar1 = document.createElement('span');
          bar1.className = 'bar green';
          bar1.setAttribute('data-series', '完成量');
          bar1.setAttribute('data-value', String(g.completed || 0));
          const bar2 = document.createElement('span');
          bar2.className = 'bar purple';
          bar2.setAttribute('data-series', '目标值');
          bar2.setAttribute('data-value', String(g.target || 0));
          const label = document.createElement('span');
          label.className = 'g-label';
          label.textContent = g.name;
  div.appendChild(bar1);
  div.appendChild(bar2);
          div.appendChild(label);
          grid.appendChild(div);
        });
        // 动态元素需要重新绑定事件
  attachBarEvents();

  // 添加图例（避免重复创建）
  if (!chart.querySelector('.bar-legend')) {
    const legendEl = document.createElement('div');
    legendEl.className = 'bar-legend';
    legendEl.innerHTML = `
      <span class="legend green">完成量</span>
      <span class="legend purple">目标值</span>
    `;
    chart.appendChild(legendEl);
  }
}
    }

    // 小组卡片
    const groupsGrid = document.querySelector('.grid.grid-groups');
    if (groupsGrid && data.groupCards) {
      groupsGrid.innerHTML = '';
      data.groupCards.forEach((g) => {
        const article = document.createElement('article');
        article.className = 'card group';
        article.innerHTML = `
          <div class="card-head">
            <div class="title-block">
              ${g.avatar ? (g.rank === 1
            ? `<span class="group-avatar-wrap crown"><img class="group-avatar" src="${API_BASE}/${g.avatar}" alt="${g.name}"></span>`
                : `<img class="group-avatar" src="${API_BASE}/${g.avatar}" alt="${g.name}">`
              ) : ''}
              <div class="title-text">
                <h4>${g.name}</h4>
                ${g.slogan ? `<div class="group-slogan">${g.slogan}</div>` : ''}
              </div>
            </div>
            <span class="badge">#${g.rank}</span>
          </div>
          <div class="metric">
            <span>${g.current} / ${g.target}</span>
          </div>
          <div class="progress" data-percent="${g.percent}"></div>
          <div class="contrib">
            ${g.top3 && g.top3.length ? g.top3.map((t, i) => `
              <span>贡献${['第一','第二','第三'][i]} — ${t.name}</span>
              <span class="num">${t.count}</span>
              <span class="pct">${t.pct}%</span>
            `).join('') : `
              <span>贡献第一 — —</span><span class="num">—</span><span class="pct">—%</span>
              <span>贡献第二 — —</span><span class="num">—</span><span class="pct">—%</span>
              <span>贡献第三 — —</span><span class="num">—</span><span class="pct">—%</span>
            `}
          </div>
        `;
        groupsGrid.appendChild(article);
      });
      
      // 当小组数量大于4个时，初始化自动滚动
      if (data.groupCards.length > 4) {
        // 延迟初始化，确保DOM已经渲染完成
        setTimeout(() => {
          setupGroupsAutoScroll(groupsGrid);
        }, 100);
      }
    }

    // TOP 3
    const topList = document.querySelector('.top3 .top-list');
    if (topList && data.top3) {
      topList.innerHTML = '';
      data.top3.forEach((t, idx) => {
        const li = document.createElement('li');
        const initial = (t.name || '—').charAt(0);
          const avatarHTML = (() => {
            const rankClass = idx === 0 ? 'rank-1' : idx === 1 ? 'rank-2' : idx === 2 ? 'rank-3' : '';
            if (t.avatar) {
              if (rankClass) {
                return `<span class="avatar-wrap ${rankClass}"><img class="avatar" src="${API_BASE}/${t.avatar}" alt="${t.name}"></span>`;
              }
              return `<img class="avatar" src="${API_BASE}/${t.avatar}" alt="${t.name}">`;
            }
            if (rankClass) {
              return `<span class="avatar-wrap ${rankClass}"><span class="avatar">${initial}</span></span>`;
            }
            return `<span class="avatar">${initial}</span>`;
          })();
        // 主要展示完成度（上方），次要展示作业量（下方）
        li.innerHTML = `
          ${avatarHTML}
          <div class="info"><div class="name">${t.name} <em>${t.group}</em></div></div>
          <div class="stats-col">
            <div class="stats-row"><span class="score">${t.completion_rate}%</span><span class="unit">完成度</span></div>
            <div class="stats-row sub"><span class="sub-score">${t.score}</span><span class="unit">作业量</span></div>
          </div>
        `;
        topList.appendChild(li);
      });
    }

    // 人员作业量
    const peopleScroll = document.querySelector('.people-bars .scroll');
    if (peopleScroll && data.people) {
      peopleScroll.innerHTML = '';
      // 按完成度降序排序
      const peopleSorted = [...data.people].sort((a, b) => {
        const pctA = (a.current || 0) / (a.target || 100);
        const pctB = (b.current || 0) / (b.target || 100);
        return pctB - pctA;
      });
      peopleSorted.forEach((p, idx) => {
        const pctCompl = Math.round(((p.current || 0) / (p.target || 100)) * 100);
        const clampedPct = Math.min(pctCompl, 100); // 限制条形图最大显示100%
        const row = document.createElement('div');
        row.className = 'row';
        row.innerHTML = `
          <span class="rank">#${idx + 4}</span>
          <span class="label">${p.name}</span>
          <div class="line" data-percent="${clampedPct}"></div>
          <span class="value">${p.current} / ${p.target}</span>
          <span class="pct">${pctCompl}%</span>
        `;
        peopleScroll.appendChild(row);
      });
      setupAutoScroll(peopleScroll);
    }

    // 积分排行
    const cells = document.querySelector('.rank-grid .cells');
    if (cells && data.pointsRank) {
      cells.innerHTML = '';
      data.pointsRank.forEach((r, i) => {
        const div = document.createElement('div');
        div.className = 'cell';
        const initial = (r.name || '—').charAt(0);
        const avatarHTML = r.avatar
          ? `<img class="avatar" src="${API_BASE}/${r.avatar}" alt="${r.name}">`
          : `<span class="avatar">${initial}</span>`;
        div.innerHTML = `
          ${avatarHTML}
          <div class="name">${r.name}</div>
          <div class="pts">${Intl.NumberFormat().format(r.points)}<span class="unit">积分</span></div>
          <span class="badge">#${i + 1}</span>
        `;
        cells.appendChild(div);
      });
      setupHorizontalAutoScroll(cells);
    }

    // 重新计算百分比与柱状图高度
    document.querySelectorAll('.progress').forEach((el) => {
      const p = parseFloat(el.getAttribute('data-percent')) || 0;
      const clamped = Math.max(0, Math.min(100, p));
      setCSSVar(el, '--p', `${clamped}`);
    });
  document.querySelectorAll('.people-bars .line').forEach((el) => {
    const p = parseFloat(el.getAttribute('data-percent')) || 0;
    setCSSVar(el, '--p', `${p}`);
  });
  renderBars();
  };

  // 自动循环滚动：内容不足不滚动；内容溢出时缓慢滚动并循环；悬停暂停
  function setupAutoScroll(container) {
    try {
      if (!container) return;
      // 清理已有定时器，避免重复绑定
      if (container._autoScrollTimer) {
        clearInterval(container._autoScrollTimer);
        container._autoScrollTimer = null;
      }
      const canScroll = container.scrollHeight > (container.clientHeight + 2);
      if (!canScroll) return;

      let paused = false;
      const step = 1; // 每次滚动1px
      const interval = 40; // 每40ms滚动一次，约25px/s
      const onEnter = () => { paused = true; };
      const onLeave = () => { paused = false; };
      container.addEventListener('mouseenter', onEnter);
      container.addEventListener('mouseleave', onLeave);

      container._autoScrollTimer = setInterval(() => {
        if (paused) return;
        const maxScrollTop = container.scrollHeight - container.clientHeight;
        if (container.scrollTop >= maxScrollTop) {
          container.scrollTop = 0; // 到底后重置到顶部形成循环
        } else {
          container.scrollTop = Math.min(container.scrollTop + step, maxScrollTop);
        }
      }, interval);
    } catch (_) {}
  }

  // 人员积分区：横向自动滚动（从右到左），悬停暂停
  function setupHorizontalAutoScroll(container) {
    try {
      if (!container) return;
      // 清理旧定时器
      if (container._hScrollTimer) {
        clearInterval(container._hScrollTimer);
        container._hScrollTimer = null;
      }
      const canScroll = container.scrollWidth > (container.clientWidth + 2);
      if (!canScroll) return;

      let paused = false;
      const step = 1;      // 每次滚动 1px
      const interval = 40; // 约 25px/s
      const onEnter = () => { paused = true; };
      const onLeave = () => { paused = false; };
      container.addEventListener('mouseenter', onEnter);
      container.addEventListener('mouseleave', onLeave);

      container._hScrollTimer = setInterval(() => {
        if (paused) return;
        const maxScrollLeft = container.scrollWidth - container.clientWidth;
        if (container.scrollLeft >= maxScrollLeft) {
          container.scrollLeft = 0; // 到尽头后回到起点
        } else {
          container.scrollLeft = Math.min(container.scrollLeft + step, maxScrollLeft);
        }
      }, interval);
    } catch (_) {}
  }

  // 小组卡片区：从左到右自动滚动，悬停暂停
  function setupGroupsAutoScroll(container) {
    try {
      if (!container) return;
      // 清理旧定时器
      if (container._groupScrollTimer) {
        clearInterval(container._groupScrollTimer);
        container._groupScrollTimer = null;
      }
      const canScroll = container.scrollWidth > (container.clientWidth + 2);
      if (!canScroll) return;

      let paused = false;
      const step = 1;      // 每次滚动 1px
      const interval = 40; // 约 25px/s
      const onEnter = () => { paused = true; };
      const onLeave = () => { paused = false; };
      container.addEventListener('mouseenter', onEnter);
      container.addEventListener('mouseleave', onLeave);

      container._groupScrollTimer = setInterval(() => {
        if (paused) return;
        const maxScrollLeft = container.scrollWidth - container.clientWidth;
        if (container.scrollLeft >= maxScrollLeft) {
          container.scrollLeft = 0; // 到尽头后回到起点
        } else {
          container.scrollLeft = Math.min(container.scrollLeft + step, maxScrollLeft);
        }
      }, interval);
    } catch (_) {}
  }

  // ==================== 从后端接口自动加载并渲染 ====================
  const API_BASE = window.location.origin;
  const getQuerySchool = () => {
    try {
      const usp = new URLSearchParams(window.location.search);
      const s = (usp.get('school') || '').trim();
      return s;
    } catch (_) { return ''; }
  };
  const buildDateParams = () => {
    const s = document.getElementById('startDate')?.value;
    const e = document.getElementById('endDate')?.value;
    const params = [];
    if (s) params.push(`start_date=${s}`);
    if (e) params.push(`end_date=${e}`);
    return params.length ? `?${params.join('&')}` : '';
  };

  const fetchLatestDate = async (schoolParam) => {
    try {
      const qs = schoolParam ? `?school=${encodeURIComponent(schoolParam)}` : '';
      const resp = await fetch(`${API_BASE}/api/work-records/latest-date${qs}`, { credentials: 'include' });
      const json = await resp.json();
      if (json && json.success) {
        return (json.data && json.data.date) || '';
      }
    } catch (_) {} 
    return '';
  };

  const initDefaultDate = async () => {
    const sEl = document.getElementById('startDate');
    const eEl = document.getElementById('endDate');
    if (!sEl || !eEl) return;
    if (sEl.value || eEl.value) return;

    let schoolParam = getQuerySchool();
    if (!schoolParam) {
      try {
        const meResp = await fetch(`${API_BASE}/api/auth/me`, { credentials: 'include' });
        const meJson = await meResp.json();
        if (meJson && meJson.success) {
          schoolParam = (meJson.data && meJson.data.school) || '';
        }
      } catch (_) {} 
    }
    const d = await fetchLatestDate(schoolParam);
    if (d) {
      sEl.value = d;
      eEl.value = d;
    }
  };

  const fetchAndRender = async () => {
    try {
      // 获取当前登录用户信息用于UI展示和调试
      let me = null;
      try {
        const meResp = await fetch(`${API_BASE}/api/auth/me`, { credentials: 'include' });
        const meJson = await meResp.json();
        if (meJson && meJson.success) me = meJson.data;
      } catch (_) {} 
      // 学校来源优先级：URL ?school > 登录用户学校
      const schoolParam = getQuerySchool() || (me && me.school) || '';
      // 动态展示当前学校，便于核验筛选是否生效
      const titleEl = document.querySelector('.header .title');
      if (titleEl) {
        const baseTitle = '产教融合数据展示大屏';
        titleEl.textContent = schoolParam ? `${schoolParam} ${baseTitle}` : baseTitle;
      }

      // 构建查询字符串（包含日期与学校）
      const dp = buildDateParams();
      const qs = schoolParam ? (dp ? `${dp}&school=${encodeURIComponent(schoolParam)}` : `?school=${encodeURIComponent(schoolParam)}`) : dp;
      const url = `${API_BASE}/api/statistics/dashboard${qs}`;
      const resp = await fetch(url, { credentials: 'include' });
      const json = await resp.json();
      if (!json.success) throw new Error(json.message || '接口返回失败');
      const stat = json.data;
      // 转换为渲染兼容结构
      const groups = (stat.groups || []).map(g => ({
        name: g.name,
        slogan: g.slogan || '',
        avatar: g.avatar || '',
        completed: Number(g.actual) || 0,
        target: Number(g.target) || 0,
        top3: (g.contributors || []).map(c => ({ name: c.name, count: Number(c.count) || 0, pct: Number(c.pct) || 0 }))
      }));
      const maxTarget = groups.reduce((m, g) => Math.max(m, g.target, g.completed), 0) || 450;
      const groupCards = groups.map(g => ({
        name: g.name,
        slogan: g.slogan || '',
        avatar: g.avatar || '',
        rank: 0,
        current: g.completed,
        target: g.target,
        percent: g.target > 0 ? Math.round((g.completed / g.target) * 1000) / 10 : 0,
        top3: g.top3 || []
      })).sort((a,b)=>b.current-a.current);
      groupCards.forEach((gc, i)=> gc.rank = i + 1);
      const top3 = (stat.top_persons || []).map(p => ({ 
        name: p.name, 
        group: p.group_name || '—', 
        score: Number(p.total) || 0, 
        target: Number(p.target) || 0,
        completion_rate: Number(p.completion_rate) || 0,
        avatar: p.avatar || '' 
      }));
      const peopleRaw = (stat.people_progress || []);
      const peopleAll = peopleRaw.map((p, i) => ({
        rank: i + 1,
        name: p.name,
        current: Number(p.actual) || 0,
        target: Number(p.target) || 0
      }));
      const people = peopleAll.slice(3); // 排除前三名，避免与其它区域重复展示
      const pointsRank = (stat.person_points || []).map(p => ({ name: p.name, points: Number(p.points) || 0, avatar: p.avatar || '' }));
      const payload = {
        donut: {
          percent: Number(stat.overall?.completion_rate) || 0,
          current: Number(stat.overall?.actual) || 0,
          target: Number(stat.overall?.target) || 0
        },
        groupBarsMax: maxTarget || 450,
        groups,
        groupCards,
        top3,
        people,
        pointsRank
      };
      applyDemoData(payload);
    } catch (e) {
      // 明确失败，不再默认使用本地演示数据，避免误导学校筛选
      console.warn('加载统计数据失败：', e && e.message ? e.message : e);
    }
  };

  // 绑定日期范围事件：变化或点击“应用”均刷新数据
  const applyBtn = document.getElementById('applyDateRange');
  if (applyBtn) applyBtn.addEventListener('click', () => fetchAndRender());
  ['startDate','endDate'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', () => fetchAndRender());
  });

  // 初始化默认日期后再渲染
  initDefaultDate().then(fetchAndRender);

  // 全屏功能实现
  const FullscreenManager = {
    btn: null,
    isFullscreen: false,

    init() {
      this.btn = document.getElementById('fullscreenBtn');
      if (!this.btn) return;

      this.btn.addEventListener('click', () => this.toggle());
      this.btn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.toggle();
        }
      });

      document.addEventListener('fullscreenchange', () => this.updateState());
      document.addEventListener('webkitfullscreenchange', () => this.updateState());
      document.addEventListener('mozfullscreenchange', () => this.updateState());
      document.addEventListener('MSFullscreenChange', () => this.updateState());

      document.addEventListener('keydown', (e) => {
        if (e.key === 'F11') {
          e.preventDefault();
          this.toggle();
        }
        if (e.key === 'Escape' && this.isFullscreen) {
          this.exit();
        }
      });

      this.updateState();
    },

    toggle() {
      if (this.isFullscreen) {
        this.exit();
      } else {
        this.enter();
      }
    },

    enter() {
      const elem = document.documentElement;
      
      if (elem.requestFullscreen) {
        elem.requestFullscreen().catch(err => {
          console.warn('全屏请求失败:', err);
          this.showErrorMessage('无法进入全屏模式');
        });
      } else if (elem.webkitRequestFullscreen) {
        elem.webkitRequestFullscreen();
      } else if (elem.mozRequestFullScreen) {
        elem.mozRequestFullScreen();
      } else if (elem.msRequestFullscreen) {
        elem.msRequestFullscreen();
      } else {
        this.showErrorMessage('您的浏览器不支持全屏功能');
      }
    },

    exit() {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(err => {
          console.warn('退出全屏失败:', err);
        });
      } else if (document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      } else if (document.mozCancelFullScreen) {
        document.mozCancelFullScreen();
      } else if (document.msExitFullscreen) {
        document.msExitFullscreen();
      }
    },

    updateState() {
      const isFullscreen = !!(
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.mozFullScreenElement ||
        document.msFullscreenElement
      );

      this.isFullscreen = isFullscreen;

      if (isFullscreen) {
        document.body.classList.add('fullscreen-scale');
      } else {
        document.body.classList.remove('fullscreen-scale');
      }

      if (this.btn) {
        if (isFullscreen) {
          this.btn.classList.add('fullscreen-active');
          this.btn.setAttribute('aria-label', '退出全屏显示');
          this.btn.setAttribute('title', '退出全屏 (F11)');
          this.btn.querySelector('.fullscreen-text').textContent = '退出';
        } else {
          this.btn.classList.remove('fullscreen-active');
          this.btn.setAttribute('aria-label', '切换全屏显示');
          this.btn.setAttribute('title', '全屏显示 (F11)');
          this.btn.querySelector('.fullscreen-text').textContent = '全屏';
        }
      }

      this.announceState(isFullscreen);
    },

    announceState(isFullscreen) {
      const announcement = document.getElementById('fullscreen-announcement');
      if (!announcement) {
        const div = document.createElement('div');
        div.id = 'fullscreen-announcement';
        div.setAttribute('role', 'status');
        div.setAttribute('aria-live', 'polite');
        div.className = 'sr-only';
        div.style.cssText = 'position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden;';
        document.body.appendChild(div);
      }
      
      const announcer = document.getElementById('fullscreen-announcement');
      announcer.textContent = isFullscreen ? '已进入全屏模式' : '已退出全屏模式';
    },

    showErrorMessage(message) {
      const toast = document.createElement('div');
      toast.className = 'fullscreen-toast';
      toast.textContent = message;
      toast.style.cssText = `
        position: fixed;
        top: 60px;
        right: 16px;
        z-index: 10000;
        padding: 12px 20px;
        background: rgba(255, 87, 87, 0.9);
        color: white;
        border-radius: 8px;
        font-size: 14px;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
        animation: slideIn 0.3s ease;
      `;
      
      document.body.appendChild(toast);
      
      setTimeout(() => {
        toast.style.animation = 'slideOut 0.3s ease';
        setTimeout(() => toast.remove(), 300);
      }, 3000);
    }
  };

  const style = document.createElement('style');
  style.textContent = `
    @keyframes slideIn {
      from { transform: translateX(100%); opacity: 0; }
      to { transform: translateX(0); opacity: 1; }
    }
    @keyframes slideOut {
      from { transform: translateX(0); opacity: 1; }
      to { transform: translateX(100%); opacity: 0; }
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }
  `;
  document.head.appendChild(style);

  FullscreenManager.init();
})();