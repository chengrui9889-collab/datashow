(function() {
  const state = {
    currentUser: null,
    data: null,
    charts: {},
    emailContent: '',
    recipients: { to: [], cc: [] },
    isSending: false
  };

  const whiteBackgroundPlugin = {
    id: 'whiteBackground',
    beforeDraw: (chart) => {
      const ctx = chart.canvas.getContext('2d');
      ctx.save();
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, chart.width, chart.height);
      ctx.restore();
    }
  };

  const chartPalette = {
    schools: [
      '#3B82F6', '#10B981', '#8B5CF6', '#F59E0B', '#EF4444',
      '#06B6D4', '#EC4899', '#6366F1', '#84CC16', '#F97316'
    ],
    trend: {
      current: '#3B82F6',
      previous: '#94A3B8'
    },
    lossTypes: {
      '培训': '#3B82F6',
      '停产': '#EF4444',
      '请假': '#F59E0B',
      '调休': '#10B981',
      '空产': '#8B5CF6',
      '返修': '#EC4899',
      '停电': '#6366F1',
      '断网': '#06B6D4',
      '平台问题': '#F97316',
      '考试': '#84CC16',
      '上课': '#14B8A6',
      '旷工': '#DC2626',
      '其他': '#94A3B8'
    }
  };

  function initYearOptions() {
    const yearSelect = document.getElementById('cycleYear');
    const currentYear = new Date().getFullYear();
    for (let y = currentYear - 2; y <= currentYear + 1; y++) {
      const opt = document.createElement('option');
      opt.value = y;
      opt.textContent = y + '年';
      if (y === currentYear) opt.selected = true;
      yearSelect.appendChild(opt);
    }
  }

  function initMonthOptions() {
    const monthSelect = document.getElementById('cycleMonth');
    const currentMonth = new Date().getMonth() + 1;
    for (let m = 1; m <= 12; m++) {
      const opt = document.createElement('option');
      opt.value = m;
      opt.textContent = m + '月';
      if (m === currentMonth) opt.selected = true;
      monthSelect.appendChild(opt);
    }
  }

  function initWeekOptions() {
    const weekSelect = document.getElementById('cycleWeek');
    const now = new Date();
    const currentWeek = getWeekNumber(now);
    for (let w = 1; w <= 53; w++) {
      const opt = document.createElement('option');
      opt.value = w;
      opt.textContent = '第' + w + '周';
      if (w === currentWeek) opt.selected = true;
      weekSelect.appendChild(opt);
    }
  }

  function getWeekNumber(date) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  }

  function bindEvents() {
    const cycleType = document.getElementById('cycleType');
    const btnQuery = document.getElementById('btnQuery');
    const btnOpenEmail = document.getElementById('btnOpenEmail');
    const btnOpenHistory = document.getElementById('btnOpenHistory');
    const closeEmailModal = document.getElementById('closeEmailModal');
    const closePreviewModal = document.getElementById('closePreviewModal');
    const closeHistoryModal = document.getElementById('closeHistoryModal');
    const emailModal = document.getElementById('emailModal');
    const previewModal = document.getElementById('previewModal');
    const historyModal = document.getElementById('historyModal');

    cycleType.addEventListener('change', function() {
      const isWeek = this.value === 'week';
      document.getElementById('monthGroup').style.display = isWeek ? 'none' : 'flex';
      document.getElementById('weekGroup').style.display = isWeek ? 'flex' : 'none';
    });

    btnQuery.addEventListener('click', loadData);
    btnOpenEmail.addEventListener('click', openEmailModal);
    btnOpenHistory.addEventListener('click', openHistoryModal);
    closeEmailModal.addEventListener('click', () => { emailModal.style.display = 'none'; });
    closePreviewModal.addEventListener('click', () => { previewModal.style.display = 'none'; });
    closeHistoryModal.addEventListener('click', () => { historyModal.style.display = 'none'; });

    emailModal.addEventListener('click', (e) => { if (e.target === emailModal) emailModal.style.display = 'none'; });
    previewModal.addEventListener('click', (e) => { if (e.target === previewModal) previewModal.style.display = 'none'; });
    historyModal.addEventListener('click', (e) => { if (e.target === historyModal) historyModal.style.display = 'none'; });

    document.getElementById('btnPreviewEmail').addEventListener('click', showPreview);
    document.getElementById('btnSendEmail').addEventListener('click', confirmAndSend);
    document.getElementById('btnBackToEdit').addEventListener('click', () => { previewModal.style.display = 'none'; });
    document.getElementById('btnConfirmSend').addEventListener('click', sendEmail);

    initAuth();
  }

  async function initAuth() {
    try {
      const resp = await fetch('/api/auth/me', { credentials: 'include' });
      const json = await resp.json();
      if (json && json.success) {
        state.currentUser = json.data;
      }
      await loadData();
    } catch (e) {
      showError('初始化失败：' + e.message);
    }
  }

  async function loadData() {
    const loading = document.getElementById('loadingOverlay');
    const errorBox = document.getElementById('errorBox');
    const metricsSection = document.getElementById('metricsSection');
    const chartsSection = document.getElementById('chartsSection');
    const btnOpenEmail = document.getElementById('btnOpenEmail');
    const btnOpenHistory = document.getElementById('btnOpenHistory');

    loading.style.display = 'flex';
    errorBox.style.display = 'none';

    try {
      const periodType = document.getElementById('cycleType').value;
      const year = document.getElementById('cycleYear').value;
      let month = '', week = '';

      if (periodType === 'month') {
        month = document.getElementById('cycleMonth').value;
      } else {
        week = document.getElementById('cycleWeek').value;
      }

      let url = '/api/school-summary-statistics?period_type=' + periodType + '&year=' + year;
      if (month) url += '&month=' + month;
      if (week) url += '&week=' + week;

      const resp = await fetch(url, { credentials: 'include' });
      const json = await resp.json();

      if (!json || !json.success) {
        throw new Error(json && json.message ? json.message : '加载数据失败');
      }

      state.data = json.data;
      renderMetrics();
      renderCharts();

      metricsSection.style.display = 'block';
      chartsSection.style.display = 'block';
      btnOpenEmail.style.display = 'inline-flex';
      btnOpenHistory.style.display = 'inline-flex';

    } catch (e) {
      errorBox.textContent = e.message;
      errorBox.style.display = 'block';
    } finally {
      loading.style.display = 'none';
    }
  }

  function renderMetrics() {
    if (!state.data || !state.data.statistics) return;

    const stats = state.data.statistics;
    const schoolCount = stats.length;
    let totalDays = 0, totalValue = 0, totalPrevDays = 0, totalPrevValue = 0;
    let avgRatio = 0, avgRate = 0, totalAvgPerValue = 0;
    let prevAvgRatio = 0, prevAvgRate = 0, prevTotalAvgPerValue = 0;
    let totalActivePersons = 0, totalExitPersons = 0, totalEntryPersons = 0;
    let prevTotalActivePersons = 0;
    let totalLossDays = 0, prevTotalLossDays = 0;

    stats.forEach(s => {
      totalDays += (s.total_work_days || 0);
      totalValue += (s.total_value || 0);
      totalPrevDays += (s.prev_total_work_days || 0);
      totalPrevValue += (s.prev_total_value || 0);
      avgRatio += (s.achievement_ratio || 0);
      avgRate += (s.achievement_rate || 0);
      totalAvgPerValue += (s.avg_value || 0);
      prevAvgRatio += (s.prev_achievement_ratio || 0);
      prevAvgRate += (s.prev_achievement_rate || 0);
      prevTotalAvgPerValue += (s.prev_avg_value || 0);
      totalActivePersons += (s.active_persons || 0);
      totalExitPersons += (s.exit_persons || 0);
      totalEntryPersons += (s.entry_persons || 0);
      prevTotalActivePersons += (s.prev_active_persons || 0);
      totalLossDays += (s.total_loss_days || 0);
      prevTotalLossDays += (s.prev_total_loss_days || 0);
    });

    const avgRatioVal = schoolCount > 0 ? (avgRatio / schoolCount) : 0;
    const avgRateVal = schoolCount > 0 ? (avgRate / schoolCount) : 0;
    const avgPerValueVal = schoolCount > 0 ? (totalAvgPerValue / schoolCount) : 0;
    const prevAvgRatioVal = schoolCount > 0 ? (prevAvgRatio / schoolCount) : 0;
    const prevAvgRateVal = schoolCount > 0 ? (prevAvgRate / schoolCount) : 0;
    const prevAvgPerValueVal = schoolCount > 0 ? (prevTotalAvgPerValue / schoolCount) : 0;

    document.getElementById('valSchoolCount').textContent = schoolCount;
    document.getElementById('valTotalPersons').textContent = totalActivePersons;
    document.getElementById('valTotalDays').textContent = totalDays.toLocaleString();
    document.getElementById('valTotalValue').textContent = '¥' + formatNumber(totalValue);
    document.getElementById('valAvgPerValue').textContent = '¥' + formatNumber(avgPerValueVal);
    document.getElementById('valAvgRatio').textContent = avgRatioVal.toFixed(1) + '%';
    document.getElementById('valAvgRate').textContent = avgRateVal.toFixed(1) + '%';
    document.getElementById('valTotalLoss').textContent = totalLossDays.toFixed(1);

    renderTrend('trendPersons', totalActivePersons, prevTotalActivePersons, '人数');
    renderTrend('trendDays', totalDays, totalPrevDays, '人天');
    renderTrend('trendValue', totalValue, totalPrevValue, '产值');
    renderTrend('trendAvgPerValue', avgPerValueVal, prevAvgPerValueVal, '人均产值');
    renderTrend('trendAvgRatio', avgRatioVal, prevAvgRatioVal, '达标比');
    renderTrend('trendAvgRate', avgRateVal, prevAvgRateVal, '达成率');
    renderTrend('trendLoss', totalLossDays, prevTotalLossDays, '损耗');
  }

  function renderTrend(elementId, current, previous, label) {
    const el = document.getElementById(elementId);
    if (!el) return;

    if (!previous || previous === 0) {
      el.className = 'metric-trend neutral';
      el.innerHTML = '<span class="trend-icon">—</span> 无上期数据';
      return;
    }

    const change = ((current - previous) / previous * 100).toFixed(1);
    const isUp = change >= 0;

    el.className = 'metric-trend ' + (isUp ? 'up' : 'down');
    el.innerHTML = '<span class="trend-icon">' + (isUp ? '↑' : '↓') + '</span> ' +
      Math.abs(change) + '% vs 上期';
  }

  function formatNumber(num) {
    if (num >= 10000) {
      return (num / 10000).toFixed(1) + '万';
    }
    return num.toFixed(0);
  }

  function renderCharts() {
    if (!state.data || !state.data.statistics) return;

    const stats = state.data.statistics;
    const schools = stats.map(s => s.school);

    destroyCharts();

    renderPersonsChart(schools, stats);
    renderWorkDaysChart(schools, stats);
    renderOutputValueChart(schools, stats);
    renderAvgValueChart(schools, stats);
    renderAchievementRatioChart(schools, stats);
    renderTrendDaysChart(schools, stats);
    renderTrendValueChart(schools, stats);
    renderPieChart(schools, stats);
    renderLossChart(schools, stats);
  }

  function destroyCharts() {
    Object.values(state.charts).forEach(chart => {
      if (chart) chart.destroy();
    });
    state.charts = {};
  }

  function getChartOptions() {
    return {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { intersect: false, mode: 'index' },
      backgroundColor: '#ffffff',
      devicePixelRatio: Math.min(window.devicePixelRatio * 2, 3),
      plugins: {
        legend: {
          position: 'top',
          labels: {
            usePointStyle: true,
            padding: 16,
            font: { family: "'Microsoft YaHei', 'PingFang SC', sans-serif", size: 12 },
            color: '#475569'
          }
        },
        tooltip: {
          padding: 12,
          cornerRadius: 8,
          titleFont: { family: "'Microsoft YaHei', 'PingFang SC', sans-serif", size: 13 },
          bodyFont: { family: "'Microsoft YaHei', 'PingFang SC', sans-serif", size: 12 }
        },
        datalabels: {
          display: true,
          color: '#0F172A',
          font: { family: "'Microsoft YaHei', 'PingFang SC', sans-serif", size: 11, weight: '500' },
          anchor: 'end',
          align: 'top',
          offset: 4
        }
      },
      animation: { duration: 800, easing: 'easeOutQuart' },
      layout: { padding: { top: 20, left: 10, right: 10, bottom: 10 } }
    };
  }

  function getBarDataLabelOptions(callback) {
    return {
      display: true,
      color: '#0F172A',
      font: { family: "'Microsoft YaHei', 'PingFang SC', sans-serif", size: 10, weight: '500' },
      anchor: 'end',
      align: 'top',
      offset: 2,
      formatter: callback || ((value) => value)
    };
  }

  function renderWorkDaysChart(schools, stats) {
    const ctx = document.getElementById('chartWorkDays').getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    const currentData = stats.map(s => s.total_work_days || 0);
    const prevData = stats.map(s => s.prev_total_work_days || 0);

    state.charts.workDays = new Chart(ctx, {
      type: 'bar',
      plugins: [ChartDataLabels, whiteBackgroundPlugin],
      data: {
        labels: schools,
        datasets: [
          { label: '本期人天', data: currentData, backgroundColor: 'rgba(59, 130, 246, 0.8)', borderColor: '#3B82F6', borderWidth: 1, borderRadius: 6, barPercentage: 0.7 },
          { label: '上期人天', data: prevData, backgroundColor: 'rgba(148, 163, 184, 0.5)', borderColor: '#94A3B8', borderWidth: 1, borderRadius: 6, barPercentage: 0.7 }
        ]
      },
      options: { 
        ...getChartOptions(), 
        plugins: {
          ...getChartOptions().plugins,
          datalabels: getBarDataLabelOptions((value) => value.toFixed(1))
        },
        scales: { y: { beginAtZero: true, grid: { color: '#F1F5F9' }, ticks: { color: '#475569' } }, x: { grid: { display: false }, ticks: { color: '#475569', maxRotation: 45, minRotation: 45 } } } 
      }
    });
  }

  function renderOutputValueChart(schools, stats) {
    const ctx = document.getElementById('chartOutputValue').getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    const currentData = stats.map(s => s.total_value || 0);
    const prevData = stats.map(s => s.prev_total_value || 0);

    state.charts.outputValue = new Chart(ctx, {
      type: 'bar',
      plugins: [ChartDataLabels, whiteBackgroundPlugin],
      data: {
        labels: schools,
        datasets: [
          { label: '本期产值', data: currentData, backgroundColor: 'rgba(16, 185, 129, 0.8)', borderColor: '#10B981', borderWidth: 1, borderRadius: 6, barPercentage: 0.7 },
          { label: '上期产值', data: prevData, backgroundColor: 'rgba(148, 163, 184, 0.5)', borderColor: '#94A3B8', borderWidth: 1, borderRadius: 6, barPercentage: 0.7 }
        ]
      },
      options: { 
        ...getChartOptions(), 
        plugins: {
          ...getChartOptions().plugins,
          datalabels: getBarDataLabelOptions((value) => '¥' + formatNumber(value))
        },
        scales: { y: { beginAtZero: true, grid: { color: '#F1F5F9' }, ticks: { color: '#475569', callback: (v) => formatNumber(v) } }, x: { grid: { display: false }, ticks: { color: '#475569', maxRotation: 45, minRotation: 45 } } } 
      }
    });
  }

  function renderAvgValueChart(schools, stats) {
    const ctx = document.getElementById('chartAvgValue').getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    const currentData = stats.map(s => s.avg_value || 0);
    const prevData = stats.map(s => s.prev_avg_value || 0);

    state.charts.avgValue = new Chart(ctx, {
      type: 'bar',
      plugins: [ChartDataLabels, whiteBackgroundPlugin],
      data: {
        labels: schools,
        datasets: [
          { label: '本期人均产值', data: currentData, backgroundColor: 'rgba(139, 92, 246, 0.8)', borderColor: '#8B5CF6', borderWidth: 1, borderRadius: 6, barPercentage: 0.7 },
          { label: '上期人均产值', data: prevData, backgroundColor: 'rgba(148, 163, 184, 0.5)', borderColor: '#94A3B8', borderWidth: 1, borderRadius: 6, barPercentage: 0.7 }
        ]
      },
      options: { 
        ...getChartOptions(), 
        plugins: {
          ...getChartOptions().plugins,
          datalabels: getBarDataLabelOptions((value) => '¥' + formatNumber(value))
        },
        scales: { y: { beginAtZero: true, grid: { color: '#F1F5F9' }, ticks: { color: '#475569', callback: (v) => formatNumber(v) } }, x: { grid: { display: false }, ticks: { color: '#475569', maxRotation: 45, minRotation: 45 } } } 
      }
    });
  }

  function renderAchievementRatioChart(schools, stats) {
    const ctx = document.getElementById('chartAchievementRatio').getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    const ratioData = stats.map(s => s.achievement_ratio || 0);
    const prevRatioData = stats.map(s => s.prev_achievement_ratio || 0);

    const bgColors = ratioData.map(v => v >= 80 ? 'rgba(16, 185, 129, 0.8)' : v >= 50 ? 'rgba(245, 158, 11, 0.8)' : 'rgba(239, 68, 68, 0.8)');
    const prevBgColors = prevRatioData.map(v => v >= 80 ? 'rgba(16, 185, 129, 0.5)' : v >= 50 ? 'rgba(245, 158, 11, 0.5)' : 'rgba(239, 68, 68, 0.5)');

    state.charts.achievementRatio = new Chart(ctx, {
      type: 'bar',
      plugins: [ChartDataLabels, whiteBackgroundPlugin],
      data: {
        labels: schools,
        datasets: [
          { label: '本期达标比', data: ratioData, backgroundColor: bgColors, borderWidth: 1, borderRadius: 6, barPercentage: 0.7 },
          { label: '上期达标比', data: prevRatioData, backgroundColor: prevBgColors, borderWidth: 1, borderRadius: 6, barPercentage: 0.7 }
        ]
      },
      options: { 
        ...getChartOptions(), 
        plugins: {
          ...getChartOptions().plugins,
          datalabels: getBarDataLabelOptions((value) => value.toFixed(1) + '%')
        },
        scales: { y: { beginAtZero: true, max: 100, grid: { color: '#F1F5F9' }, ticks: { color: '#475569', callback: (v) => v + '%' } }, x: { grid: { display: false }, ticks: { color: '#475569', maxRotation: 45, minRotation: 45 } } } 
      }
    });
  }

  function renderPersonsChart(schools, stats) {
    const ctx = document.getElementById('chartPersons').getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    const activeData = stats.map(s => s.active_persons || 0);
    const exitData = stats.map(s => s.exit_persons || 0);
    const entryData = stats.map(s => s.entry_persons || 0);

    state.charts.persons = new Chart(ctx, {
      type: 'bar',
      plugins: [ChartDataLabels, whiteBackgroundPlugin],
      data: {
        labels: schools,
        datasets: [
          { label: '在职人数', data: activeData, backgroundColor: 'rgba(59, 130, 246, 0.8)', borderColor: '#3B82F6', borderWidth: 1, borderRadius: 6, barPercentage: 0.7 },
          { label: '离职人数', data: exitData, backgroundColor: 'rgba(239, 68, 68, 0.8)', borderColor: '#EF4444', borderWidth: 1, borderRadius: 6, barPercentage: 0.7 },
          { label: '新增人数', data: entryData, backgroundColor: 'rgba(16, 185, 129, 0.8)', borderColor: '#10B981', borderWidth: 1, borderRadius: 6, barPercentage: 0.7 }
        ]
      },
      options: { 
        ...getChartOptions(), 
        plugins: {
          ...getChartOptions().plugins,
          datalabels: getBarDataLabelOptions()
        },
        scales: { y: { beginAtZero: true, grid: { color: '#F1F5F9' }, ticks: { color: '#475569', stepSize: 1 } }, x: { grid: { display: false }, ticks: { color: '#475569', maxRotation: 45, minRotation: 45 } } } 
      }
    });
  }

  function renderTrendDaysChart(schools, stats) {
    const ctx = document.getElementById('chartTrendDays').getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);

    const currentData = stats.map(s => s.total_work_days || 0);
    const prevData = stats.map(s => s.prev_total_work_days || 0);

    state.charts.trendDays = new Chart(ctx, {
      type: 'line',
      plugins: [ChartDataLabels, whiteBackgroundPlugin],
      data: {
        labels: schools,
        datasets: [
          { label: '本期人天', data: currentData, borderColor: chartPalette.trend.current, backgroundColor: 'rgba(59, 130, 246, 0.1)', borderWidth: 2, tension: 0.4, fill: true, pointRadius: 4, pointHoverRadius: 6 },
          { label: '上期人天', data: prevData, borderColor: chartPalette.trend.previous, backgroundColor: 'rgba(148, 163, 184, 0.1)', borderWidth: 2, borderDash: [5, 5], tension: 0.4, fill: true, pointRadius: 4, pointHoverRadius: 6 }
        ]
      },
      options: { 
        ...getChartOptions(), 
        plugins: {
          ...getChartOptions().plugins,
          datalabels: {
            display: true,
            color: '#0F172A',
            font: { family: "'Microsoft YaHei', 'PingFang SC', sans-serif", size: 10, weight: '500' },
            anchor: 'end',
            align: 'top',
            offset: 4,
            formatter: (value) => value.toFixed(1)
          }
        },
        scales: { y: { beginAtZero: true, grid: { color: '#F1F5F9' }, ticks: { color: '#475569' } }, x: { grid: { display: false }, ticks: { color: '#475569', maxRotation: 45, minRotation: 45 } } } 
      }
    });
  }

  function renderTrendValueChart(schools, stats) {
    const ctx = document.getElementById('chartTrendValue').getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);

    const currentData = stats.map(s => s.total_value || 0);
    const prevData = stats.map(s => s.prev_total_value || 0);

    state.charts.trendValue = new Chart(ctx, {
      type: 'line',
      plugins: [ChartDataLabels, whiteBackgroundPlugin],
      data: {
        labels: schools,
        datasets: [
          { label: '本期产值', data: currentData, borderColor: chartPalette.trend.current, backgroundColor: 'rgba(59, 130, 246, 0.1)', borderWidth: 2, tension: 0.4, fill: true, pointRadius: 4, pointHoverRadius: 6 },
          { label: '上期产值', data: prevData, borderColor: chartPalette.trend.previous, backgroundColor: 'rgba(148, 163, 184, 0.1)', borderWidth: 2, borderDash: [5, 5], tension: 0.4, fill: true, pointRadius: 4, pointHoverRadius: 6 }
        ]
      },
      options: { 
        ...getChartOptions(), 
        plugins: {
          ...getChartOptions().plugins,
          datalabels: {
            display: true,
            color: '#0F172A',
            font: { family: "'Microsoft YaHei', 'PingFang SC', sans-serif", size: 10, weight: '500' },
            anchor: 'end',
            align: 'top',
            offset: 4,
            formatter: (value) => '¥' + formatNumber(value)
          }
        },
        scales: { y: { beginAtZero: true, grid: { color: '#F1F5F9' }, ticks: { color: '#475569', callback: (v) => formatNumber(v) } }, x: { grid: { display: false }, ticks: { color: '#475569', maxRotation: 45, minRotation: 45 } } } 
      }
    });
  }

  function renderPieChart(schools, stats) {
    const ctx = document.getElementById('chartPie').getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    const valueData = stats.map(s => s.total_value || 0);
    const totalValue = valueData.reduce((sum, v) => sum + v, 0);

    state.charts.pie = new Chart(ctx, {
      type: 'doughnut',
      plugins: [ChartDataLabels, whiteBackgroundPlugin],
      data: {
        labels: schools,
        datasets: [{ data: valueData, backgroundColor: chartPalette.schools.slice(0, schools.length), borderColor: '#fff', borderWidth: 2, hoverOffset: 8 }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        backgroundColor: '#ffffff',
        devicePixelRatio: Math.min(window.devicePixelRatio * 2, 3),
        cutout: '60%',
        plugins: {
          legend: { position: 'right', labels: { usePointStyle: true, padding: 16, font: { family: "'Microsoft YaHei', 'PingFang SC', sans-serif", size: 12 }, color: '#475569' } },
          tooltip: { padding: 12, cornerRadius: 8, callbacks: { label: (ctx) => ctx.label + ': ¥' + formatNumber(ctx.raw) + ' (' + (totalValue > 0 ? ((ctx.raw / totalValue) * 100).toFixed(1) : 0) + '%)' } },
          datalabels: {
            display: true,
            color: '#fff',
            font: { family: "'Microsoft YaHei', 'PingFang SC', sans-serif", size: 11, weight: '600' },
            formatter: (value, context) => {
              const percentage = totalValue > 0 ? ((value / totalValue) * 100).toFixed(1) : 0;
              return percentage + '%';
            }
          }
        },
        animation: { duration: 800, easing: 'easeOutQuart' },
        layout: { padding: 10 }
      }
    });

    document.getElementById('pieCenterValue').textContent = '¥' + formatNumber(totalValue);
  }

  function renderLossChart(schools, stats) {
    const ctx = document.getElementById('chartLoss').getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    
    const allTypes = new Set();
    stats.forEach(s => {
      if (s.loss_by_type) {
        Object.keys(s.loss_by_type).forEach(type => allTypes.add(type));
      }
    });
    const lossTypes = Array.from(allTypes).sort();
    
    const datasets = lossTypes.map(type => {
      const data = stats.map(s => {
        if (s.loss_by_type && s.loss_by_type[type]) {
          return s.loss_by_type[type];
        }
        return 0;
      });
      
      return {
        label: type,
        data: data,
        backgroundColor: chartPalette.lossTypes[type] || '#94A3B8',
        borderColor: chartPalette.lossTypes[type] || '#94A3B8',
        borderWidth: 1,
        borderRadius: 4,
        barPercentage: 0.7
      };
    });

    state.charts.loss = new Chart(ctx, {
      type: 'bar',
      plugins: [ChartDataLabels, whiteBackgroundPlugin],
      data: {
        labels: schools,
        datasets: datasets
      },
      options: { 
        responsive: true,
        maintainAspectRatio: false,
        backgroundColor: '#ffffff',
        devicePixelRatio: Math.min(window.devicePixelRatio * 2, 3),
        plugins: {
          legend: {
            display: true,
            position: 'top',
            labels: {
              usePointStyle: true,
              padding: 12,
              font: {
                family: "'Microsoft YaHei', 'PingFang SC', sans-serif",
                size: 11
              },
              color: '#475569'
            }
          },
          tooltip: {
            enabled: true,
            mode: 'index',
            intersect: false,
            padding: 12,
            cornerRadius: 8,
            backgroundColor: 'rgba(15, 23, 42, 0.9)',
            titleFont: {
              family: "'Microsoft YaHei', 'PingFang SC', sans-serif",
              size: 13,
              weight: '600'
            },
            bodyFont: {
              family: "'Microsoft YaHei', 'PingFang SC', sans-serif",
              size: 12
            },
            callbacks: {
              label: function(context) {
                const label = context.dataset.label || '';
                const value = context.parsed.y || 0;
                return label + ': ' + value.toFixed(1) + ' 人天';
              }
            }
          },
          datalabels: {
            display: true,
            color: '#0F172A',
            font: {
              family: "'Microsoft YaHei', 'PingFang SC', sans-serif",
              size: 11,
              weight: '600'
            },
            anchor: 'end',
            align: 'top',
            offset: 2,
            formatter: function(value, context) {
              const dataIndex = context.dataIndex;
              let total = 0;
              context.chart.data.datasets.forEach(dataset => {
                total += dataset.data[dataIndex] || 0;
              });
              if (context.datasetIndex === context.chart.data.datasets.length - 1) {
                return total.toFixed(1);
              }
              return null;
            }
          }
        },
        scales: { 
          x: { 
            stacked: true,
            grid: { display: false }, 
            ticks: { 
              color: '#475569', 
              maxRotation: 45, 
              minRotation: 45,
              font: {
                family: "'Microsoft YaHei', 'PingFang SC', sans-serif",
                size: 11
              }
            } 
          },
          y: { 
            stacked: true,
            beginAtZero: true, 
            grid: { color: '#F1F5F9' }, 
            ticks: { 
              color: '#475569',
              font: {
                family: "'Microsoft YaHei', 'PingFang SC', sans-serif",
                size: 11
              },
              callback: function(value) {
                return value + ' 人天';
              }
            },
            title: {
              display: true,
              text: '损耗人天',
              color: '#475569',
              font: {
                family: "'Microsoft YaHei', 'PingFang SC', sans-serif",
                size: 12,
                weight: '600'
              }
            }
          } 
        },
        animation: {
          duration: 800,
          easing: 'easeOutQuart'
        }
      }
    });
  }

  async function openEmailModal() {
    const emailModal = document.getElementById('emailModal');
    emailModal.style.display = 'flex';
    
    // 如果没有数据，先加载数据
    if (!state.data) {
      try {
        await loadData();
      } catch (e) {
        console.error('加载数据失败', e);
      }
    }
    
    await loadEmailRecipients();
    await initEmailContent();
    updateEmailSubject();
  }

  async function loadEmailRecipients() {
    const toBox = document.getElementById('toRecipients');
    const ccBox = document.getElementById('ccRecipients');
    const toCount = document.getElementById('toCount');
    const ccCount = document.getElementById('ccCount');
    
    try {
      const school = state.currentUser && state.currentUser.school || '';
      const resp = await fetch('/api/email-recipients?school=' + encodeURIComponent(school), { credentials: 'include' });
      const json = await resp.json();
      if (json && json.success) {
        const data = json.data;
        state.recipients.to = Array.isArray(data) ? data : (data.to || []);
        state.recipients.cc = data.cc || [];
        renderRecipients();
      } else {
        toBox.innerHTML = '<span class="recipient-placeholder" style="color:#EF4444;">加载失败</span>';
        ccBox.innerHTML = '<span class="recipient-placeholder">暂无抄送人</span>';
        toCount.textContent = '0';
        ccCount.textContent = '0';
      }
    } catch (e) {
      console.error('加载收件人失败', e);
      toBox.innerHTML = '<span class="recipient-placeholder" style="color:#EF4444;">加载失败</span>';
      ccBox.innerHTML = '<span class="recipient-placeholder">暂无抄送人</span>';
      toCount.textContent = '0';
      ccCount.textContent = '0';
    }
  }

  function renderRecipients() {
    const toBox = document.getElementById('toRecipients');
    const ccBox = document.getElementById('ccRecipients');
    const toCount = document.getElementById('toCount');
    const ccCount = document.getElementById('ccCount');

    toBox.innerHTML = '';
    state.recipients.to.forEach(email => {
      const tag = document.createElement('span');
      tag.className = 'recipient-tag';
      tag.textContent = email;
      toBox.appendChild(tag);
    });
    if (state.recipients.to.length === 0) toBox.innerHTML = '<span class="recipient-placeholder">暂无收件人</span>';
    toCount.textContent = state.recipients.to.length;

    ccBox.innerHTML = '';
    state.recipients.cc.forEach(email => {
      const tag = document.createElement('span');
      tag.className = 'recipient-tag cc';
      tag.textContent = email;
      ccBox.appendChild(tag);
    });
    if (state.recipients.cc.length === 0) ccBox.innerHTML = '<span class="recipient-placeholder">暂无抄送人</span>';
    ccCount.textContent = state.recipients.cc.length;
  }

  async function initEmailContent() {
    await buildEmailTemplate();
  }

  async function buildEmailTemplate() {
    const emailContentEl = document.getElementById('emailContent');
    if (!emailContentEl) return;
    
    if (!state.data) {
      emailContentEl.innerHTML = '<div style="padding:20px;text-align:center;color:#94A3B8;"><p>请先查询数据后再发送邮件</p></div>';
      return;
    }

    // 显示加载提示
    emailContentEl.innerHTML = '<div style="padding:40px;text-align:center;color:#64748B;"><div class="loading-spinner" style="margin:0 auto 16px;"></div><p>正在生成邮件内容...</p></div>';

    const period = state.data.period || {};
    let periodText = period.type === 'month' ? period.year + '年' + period.month + '月' : period.year + '年第' + period.week + '周';

    const stats = state.data.statistics || [];
    const totalDays = stats.reduce((sum, s) => sum + (s.total_work_days || 0), 0);
    const totalValue = stats.reduce((sum, s) => sum + (s.total_value || 0), 0);
    const totalActivePersons = stats.reduce((sum, s) => sum + (s.active_persons || 0), 0);
    const avgRatio = stats.length > 0 ? (stats.reduce((sum, s) => sum + (s.achievement_ratio || 0), 0) / stats.length).toFixed(1) : 0;
    const avgRate = stats.length > 0 ? (stats.reduce((sum, s) => sum + (s.achievement_rate || 0), 0) / stats.length).toFixed(1) : 0;
    const avgPerValue = stats.length > 0 ? (stats.reduce((sum, s) => sum + (s.avg_value || 0), 0) / stats.length) : 0;
    
    // 上期数据
    const prevTotalDays = stats.reduce((sum, s) => sum + (s.prev_total_work_days || 0), 0);
    const prevTotalValue = stats.reduce((sum, s) => sum + (s.prev_total_value || 0), 0);
    const prevTotalActivePersons = stats.reduce((sum, s) => sum + (s.prev_active_persons || 0), 0);
    const prevAvgRatio = stats.length > 0 ? (stats.reduce((sum, s) => sum + (s.prev_achievement_ratio || 0), 0) / stats.length).toFixed(1) : 0;
    const prevAvgRate = stats.length > 0 ? (stats.reduce((sum, s) => sum + (s.prev_achievement_rate || 0), 0) / stats.length).toFixed(1) : 0;
    const prevAvgPerValue = stats.length > 0 ? (stats.reduce((sum, s) => sum + (s.prev_avg_value || 0), 0) / stats.length) : 0;
    
    // 损耗数据
    const totalLossDays = stats.reduce((sum, s) => sum + (s.total_loss_days || 0), 0);
    const prevTotalLossDays = stats.reduce((sum, s) => sum + (s.prev_total_loss_days || 0), 0);

    // 计算趋势
    function calcTrend(current, previous) {
      if (!previous || previous === 0) return null;
      return ((current - previous) / previous * 100).toFixed(1);
    }

    let html = '<div style="font-family:\'Microsoft YaHei\',sans-serif;max-width:800px;margin:0 auto;">';
    html += '<div style="background:linear-gradient(135deg,#1E40AF,#5B21B6);color:#fff;padding:32px;text-align:center;border-radius:12px 12px 0 0;">';
    const periodTypeText = period.type === 'month' ? '月度' : '周度';
    html += '<h1 style="margin:0;font-size:24px;">' + periodText + ' 项目入校' + periodTypeText + '数据汇总汇报</h1>';
    html += '<p style="margin:8px 0 0;opacity:0.9;">汇报部门：研究院</p>';
    html += '</div>';

    html += '<div style="padding:24px;background:#fff;border:1px solid #E2E8F0;border-top:none;">';
    html += '<h2 style="color:#1E40AF;border-left:4px solid #1E40AF;padding-left:12px;margin:0 0 16px;">一、数据概览</h2>';
    
    // 卡片网格布局 - 使用表格实现更好的邮件客户端兼容性，每行3个卡片
    html += '<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border-spacing:4px;margin-bottom:24px;">';
    html += '<tr>';
    
    // 学校数量卡片
    html += '<td style="background:#fff;border:1px solid #E2E8F0;border-radius:8px;padding:8px 5px;text-align:center;vertical-align:middle;">';
    html += '<div style="font-size:22px;margin-bottom:4px;">🏫</div>';
    html += '<div style="font-size:15px;font-weight:700;color:#0F172A;">' + stats.length + '</div>';
    html += '<div style="font-size:10px;color:#475569;">学校数量</div>';
    html += '</td>';
    
    // 总人数卡片
    const personsTrend = calcTrend(totalActivePersons, prevTotalActivePersons);
    html += '<td style="background:#fff;border:1px solid #E2E8F0;border-radius:8px;padding:8px 5px;text-align:center;vertical-align:middle;">';
    html += '<div style="font-size:22px;margin-bottom:4px;">👥</div>';
    html += '<div style="font-size:15px;font-weight:700;color:#0F172A;">' + totalActivePersons + '</div>';
    html += '<div style="font-size:10px;color:#475569;">总人数</div>';
    if (personsTrend !== null) {
      const trendColor = personsTrend >= 0 ? '#10B981' : '#EF4444';
      const trendIcon = personsTrend >= 0 ? '↑' : '↓';
      html += '<div style="font-size:9px;color:' + trendColor + ';">' + trendIcon + ' ' + Math.abs(personsTrend) + '%</div>';
    }
    html += '</td>';
    
    // 整体人天卡片
    const daysTrend = calcTrend(totalDays, prevTotalDays);
    html += '<td style="background:#fff;border:1px solid #E2E8F0;border-radius:8px;padding:8px 5px;text-align:center;vertical-align:middle;">';
    html += '<div style="font-size:22px;margin-bottom:4px;">📅</div>';
    html += '<div style="font-size:15px;font-weight:700;color:#0F172A;">' + totalDays.toLocaleString() + '</div>';
    html += '<div style="font-size:10px;color:#475569;">整体人天</div>';
    if (daysTrend !== null) {
      const trendColor = daysTrend >= 0 ? '#10B981' : '#EF4444';
      const trendIcon = daysTrend >= 0 ? '↑' : '↓';
      html += '<div style="font-size:9px;color:' + trendColor + ';">' + trendIcon + ' ' + Math.abs(daysTrend) + '%</div>';
    }
    html += '</td>';
    html += '</tr>';
    
    html += '<tr>';
    // 整体产值卡片
    const valueTrend = calcTrend(totalValue, prevTotalValue);
    html += '<td style="background:#fff;border:1px solid #E2E8F0;border-radius:8px;padding:8px 5px;text-align:center;vertical-align:middle;">';
    html += '<div style="font-size:22px;margin-bottom:4px;">💰</div>';
    html += '<div style="font-size:15px;font-weight:700;color:#0F172A;">¥' + formatNumber(totalValue) + '</div>';
    html += '<div style="font-size:10px;color:#475569;">整体产值</div>';
    if (valueTrend !== null) {
      const trendColor = valueTrend >= 0 ? '#10B981' : '#EF4444';
      const trendIcon = valueTrend >= 0 ? '↑' : '↓';
      html += '<div style="font-size:9px;color:' + trendColor + ';">' + trendIcon + ' ' + Math.abs(valueTrend) + '%</div>';
    }
    html += '</td>';
    
    // 人均产值卡片
    const avgPerValueTrend = calcTrend(avgPerValue, prevAvgPerValue);
    html += '<td style="background:#fff;border:1px solid #E2E8F0;border-radius:8px;padding:8px 5px;text-align:center;vertical-align:middle;">';
    html += '<div style="font-size:22px;margin-bottom:4px;">👤</div>';
    html += '<div style="font-size:15px;font-weight:700;color:#0F172A;">¥' + formatNumber(avgPerValue) + '</div>';
    html += '<div style="font-size:10px;color:#475569;">人均产值</div>';
    if (avgPerValueTrend !== null) {
      const trendColor = avgPerValueTrend >= 0 ? '#10B981' : '#EF4444';
      const trendIcon = avgPerValueTrend >= 0 ? '↑' : '↓';
      html += '<div style="font-size:9px;color:' + trendColor + ';">' + trendIcon + ' ' + Math.abs(avgPerValueTrend) + '%</div>';
    }
    html += '</td>';
    
    // 整体达标比卡片
    const ratioTrend = calcTrend(parseFloat(avgRatio), parseFloat(prevAvgRatio));
    html += '<td style="background:#fff;border:1px solid #E2E8F0;border-radius:8px;padding:8px 5px;text-align:center;vertical-align:middle;">';
    html += '<div style="font-size:22px;margin-bottom:4px;">✅</div>';
    html += '<div style="font-size:15px;font-weight:700;color:#0F172A;">' + avgRatio + '%</div>';
    html += '<div style="font-size:10px;color:#475569;">整体达标比</div>';
    if (ratioTrend !== null) {
      const trendColor = ratioTrend >= 0 ? '#10B981' : '#EF4444';
      const trendIcon = ratioTrend >= 0 ? '↑' : '↓';
      html += '<div style="font-size:9px;color:' + trendColor + ';">' + trendIcon + ' ' + Math.abs(ratioTrend) + '%</div>';
    } else {
      html += '<div style="font-size:9px;color:#94A3B8;">— 无上期</div>';
    }
    html += '</td>';
    html += '</tr>';
    
    html += '<tr>';
    // 整体达成率卡片
    const rateTrend = calcTrend(parseFloat(avgRate), parseFloat(prevAvgRate));
    html += '<td style="background:#fff;border:1px solid #E2E8F0;border-radius:8px;padding:8px 5px;text-align:center;vertical-align:middle;">';
    html += '<div style="font-size:22px;margin-bottom:4px;">📈</div>';
    html += '<div style="font-size:15px;font-weight:700;color:#0F172A;">' + avgRate + '%</div>';
    html += '<div style="font-size:10px;color:#475569;">整体达成率</div>';
    if (rateTrend !== null) {
      const trendColor = rateTrend >= 0 ? '#10B981' : '#EF4444';
      const trendIcon = rateTrend >= 0 ? '↑' : '↓';
      html += '<div style="font-size:9px;color:' + trendColor + ';">' + trendIcon + ' ' + Math.abs(rateTrend) + '%</div>';
    }
    html += '</td>';
    
    // 整体损耗卡片
    const lossTrend = calcTrend(totalLossDays, prevTotalLossDays);
    html += '<td style="background:#fff;border:1px solid #E2E8F0;border-radius:8px;padding:8px 5px;text-align:center;vertical-align:middle;">';
    html += '<div style="font-size:22px;margin-bottom:4px;">⚠️</div>';
    html += '<div style="font-size:15px;font-weight:700;color:#0F172A;">' + totalLossDays.toFixed(1) + '</div>';
    html += '<div style="font-size:10px;color:#475569;">整体损耗</div>';
    if (lossTrend !== null) {
      const trendColor = lossTrend >= 0 ? '#EF4444' : '#10B981';
      const trendIcon = lossTrend >= 0 ? '↑' : '↓';
      html += '<div style="font-size:9px;color:' + trendColor + ';">' + trendIcon + ' ' + Math.abs(lossTrend) + '%</div>';
    }
    html += '</td>';
    html += '</tr>';
    
    html += '</table>';

    html += '<h2 style="color:#1E40AF;border-left:4px solid #1E40AF;padding-left:12px;margin:0 0 16px;">二、数据详情</h2>';
    
    // 生成图表 HTML
    const chartsHtml = await generateChartsHtml();
    html += chartsHtml;

    // 各学校数据明细（表格截图）
    html += '<h2 style="color:#1E40AF;border-left:4px solid #1E40AF;padding-left:12px;margin:24px 0 16px;">三、各学校数据明细</h2>';
    const tableImageHtml = await generateTableImageHtml(stats);
    html += tableImageHtml;

    html += '<h2 style="color:#1E40AF;border-left:4px solid #1E40AF;padding-left:12px;margin:24px 0 16px;">四、备注说明</h2>';
    html += '<div id="remarkEditor" contenteditable="true" style="background:#fff;border:1px solid #E2E8F0;border-radius:8px;padding:16px;min-height:100px;outline:none;font-size:14px;line-height:1.6;color:#0F172A;" onfocus="this.style.borderColor=\'#3B82F6\'" onblur="this.style.borderColor=\'#E2E8F0\'">';
    html += '<p style="color:#94A3B8;margin:0;">请在此处填写备注说明...</p>';
    html += '</div>';
    html += '<div style="margin-top:8px;display:flex;gap:8px;">';
    html += '<label style="cursor:pointer;display:inline-flex;align-items:center;gap:4px;padding:6px 12px;background:#F1F5F9;border-radius:6px;font-size:12px;color:#475569;transition:all 0.2s;" onmouseover="this.style.background=\'#E2E8F0\'" onmouseout="this.style.background=\'#F1F5F9\'">';
    html += '🖼️ 插入图片';
    html += '<input type="file" accept="image/*" style="display:none;" onchange="handleRemarkImage(this)">';
    html += '</label>';
    html += '<span style="font-size:11px;color:#94A3B8;display:flex;align-items:center;">支持直接粘贴图片</span>';
    html += '</div>';

    html += '</div>';
    html += '<div style="background:#F8FAFC;padding:16px;text-align:center;color:#64748B;font-size:12px;border-top:1px solid #E2E8F0;border-radius:0 0 12px 12px;">';
    html += '本报告由数据管理系统自动生成';
    html += '</div>';
    html += '</div>';

    emailContentEl.innerHTML = html;
    state.emailContent = html;
  }

  async function generateTableImageHtml(stats) {
    // 创建隐藏的表格容器
    const container = document.createElement('div');
    container.id = 'tableCaptureContainer';
    container.style.cssText = 'position:absolute;left:-9999px;top:-9999px;background:#fff;padding:24px;width:1200px;';
    
    // 创建表格HTML - 与学校汇总统计页面字段一致，添加上期数据
    let tableHtml = '<table style="width:100%;border-collapse:collapse;font-size:11px;font-family:\'Microsoft YaHei\',sans-serif;">';
    tableHtml += '<thead><tr style="background:linear-gradient(135deg,#1E40AF,#5B21B6);">';
    tableHtml += '<th style="border:1px solid #E2E8F0;padding:10px 6px;text-align:center;font-weight:600;color:#fff;">学校</th>';
    tableHtml += '<th style="border:1px solid #E2E8F0;padding:10px 4px;text-align:center;font-weight:600;color:#fff;">在职</th>';
    tableHtml += '<th style="border:1px solid #E2E8F0;padding:10px 4px;text-align:center;font-weight:600;color:#fff;">离职</th>';
    tableHtml += '<th style="border:1px solid #E2E8F0;padding:10px 4px;text-align:center;font-weight:600;color:#fff;">新增</th>';
    tableHtml += '<th style="border:1px solid #E2E8F0;padding:10px 4px;text-align:center;font-weight:600;color:#fff;background:rgba(255,255,255,0.1);">总人天</th>';
    tableHtml += '<th style="border:1px solid #E2E8F0;padding:10px 4px;text-align:center;font-weight:600;color:#fff;background:rgba(255,255,255,0.15);">上期人天</th>';
    tableHtml += '<th style="border:1px solid #E2E8F0;padding:10px 4px;text-align:center;font-weight:600;color:#fff;background:rgba(255,255,255,0.1);">平均人天</th>';
    tableHtml += '<th style="border:1px solid #E2E8F0;padding:10px 4px;text-align:center;font-weight:600;color:#fff;background:rgba(255,255,255,0.1);">目标产值</th>';
    tableHtml += '<th style="border:1px solid #E2E8F0;padding:10px 4px;text-align:center;font-weight:600;color:#fff;background:rgba(255,255,255,0.1);">总产值</th>';
    tableHtml += '<th style="border:1px solid #E2E8F0;padding:10px 4px;text-align:center;font-weight:600;color:#fff;background:rgba(255,255,255,0.15);">上期产值</th>';
    tableHtml += '<th style="border:1px solid #E2E8F0;padding:10px 4px;text-align:center;font-weight:600;color:#fff;background:rgba(255,255,255,0.1);">人均产值</th>';
    tableHtml += '<th style="border:1px solid #E2E8F0;padding:10px 4px;text-align:center;font-weight:600;color:#fff;background:rgba(255,255,255,0.15);">上期人均</th>';
    tableHtml += '<th style="border:1px solid #E2E8F0;padding:10px 4px;text-align:center;font-weight:600;color:#fff;background:rgba(255,255,255,0.1);">达标人数</th>';
    tableHtml += '<th style="border:1px solid #E2E8F0;padding:10px 4px;text-align:center;font-weight:600;color:#fff;background:rgba(255,255,255,0.1);">达标比</th>';
    tableHtml += '<th style="border:1px solid #E2E8F0;padding:10px 4px;text-align:center;font-weight:600;color:#fff;background:rgba(255,255,255,0.15);">上期达标</th>';
    tableHtml += '<th style="border:1px solid #E2E8F0;padding:10px 4px;text-align:center;font-weight:600;color:#fff;background:rgba(255,255,255,0.1);">达成率</th>';
    tableHtml += '<th style="border:1px solid #E2E8F0;padding:10px 4px;text-align:center;font-weight:600;color:#fff;background:rgba(255,255,255,0.15);">上期达成</th>';
    tableHtml += '<th style="border:1px solid #E2E8F0;padding:10px 4px;text-align:center;font-weight:600;color:#fff;">损耗人天</th>';
    tableHtml += '<th style="border:1px solid #E2E8F0;padding:10px 4px;text-align:center;font-weight:600;color:#fff;background:rgba(255,255,255,0.15);">上期损耗</th>';
    tableHtml += '</tr></thead><tbody>';

    stats.forEach((s, index) => {
      const rowBg = index % 2 === 0 ? '#fff' : '#F8FAFC';
      tableHtml += '<tr style="background:' + rowBg + ';">';
      tableHtml += '<td style="border:1px solid #E2E8F0;padding:8px 6px;font-weight:500;">' + s.school + '</td>';
      tableHtml += '<td style="border:1px solid #E2E8F0;padding:8px 4px;text-align:right;">' + (s.active_persons || 0) + '</td>';
      tableHtml += '<td style="border:1px solid #E2E8F0;padding:8px 4px;text-align:right;color:#EF4444;">' + (s.exit_persons || 0) + '</td>';
      tableHtml += '<td style="border:1px solid #E2E8F0;padding:8px 4px;text-align:right;color:#10B981;">' + (s.entry_persons || 0) + '</td>';
      
      // 本期总人天
      tableHtml += '<td style="border:1px solid #E2E8F0;padding:8px 4px;text-align:right;">' + (s.total_work_days || 0).toFixed(2) + '</td>';
      
      // 上期总人天
      const prevDays = s.prev_total_work_days;
      tableHtml += '<td style="border:1px solid #E2E8F0;padding:8px 4px;text-align:right;background:#F1F5F9;color:#64748B;">' + (prevDays ? prevDays.toFixed(2) : '-') + '</td>';
      
      // 平均人天
      tableHtml += '<td style="border:1px solid #E2E8F0;padding:8px 4px;text-align:right;">' + (s.avg_work_days || 0).toFixed(2) + '</td>';
      
      // 目标产值
      tableHtml += '<td style="border:1px solid #E2E8F0;padding:8px 4px;text-align:right;">¥' + formatNumber(s.target_value || 0) + '</td>';
      
      // 本期总产值
      tableHtml += '<td style="border:1px solid #E2E8F0;padding:8px 4px;text-align:right;font-weight:500;">¥' + formatNumber(s.total_value || 0) + '</td>';
      
      // 上期总产值
      const prevValue = s.prev_total_value;
      tableHtml += '<td style="border:1px solid #E2E8F0;padding:8px 4px;text-align:right;background:#F1F5F9;color:#64748B;">' + (prevValue ? '¥' + formatNumber(prevValue) : '-') + '</td>';
      
      // 本期人均产值
      tableHtml += '<td style="border:1px solid #E2E8F0;padding:8px 4px;text-align:right;">¥' + formatNumber(s.avg_value || 0) + '</td>';
      
      // 上期人均产值
      const prevAvgValue = s.prev_avg_value;
      tableHtml += '<td style="border:1px solid #E2E8F0;padding:8px 4px;text-align:right;background:#F1F5F9;color:#64748B;">' + (prevAvgValue ? '¥' + formatNumber(prevAvgValue) : '-') + '</td>';
      
      // 达标人数
      tableHtml += '<td style="border:1px solid #E2E8F0;padding:8px 4px;text-align:right;">' + (s.achieved_count || 0) + '</td>';
      
      // 本期达标比
      const ratio = s.achievement_ratio || 0;
      let ratioColor = '#EF4444';
      if (ratio >= 80) ratioColor = '#10B981';
      else if (ratio >= 50) ratioColor = '#F59E0B';
      tableHtml += '<td style="border:1px solid #E2E8F0;padding:8px 4px;text-align:right;font-weight:600;color:' + ratioColor + ';">' + ratio.toFixed(1) + '%</td>';
      
      // 上期达标比
      const prevRatio = s.prev_achievement_ratio;
      let prevRatioColor = '#94A3B8';
      if (prevRatio !== null && prevRatio !== undefined) {
        if (prevRatio >= 80) prevRatioColor = '#10B981';
        else if (prevRatio >= 50) prevRatioColor = '#F59E0B';
        else prevRatioColor = '#EF4444';
      }
      tableHtml += '<td style="border:1px solid #E2E8F0;padding:8px 4px;text-align:right;background:#F1F5F9;color:' + prevRatioColor + ';">' + (prevRatio !== null && prevRatio !== undefined ? prevRatio.toFixed(1) + '%' : '-') + '</td>';
      
      // 本期达成率
      const rate = s.achievement_rate || 0;
      let rateColor = '#EF4444';
      if (rate >= 80) rateColor = '#10B981';
      else if (rate >= 50) rateColor = '#F59E0B';
      tableHtml += '<td style="border:1px solid #E2E8F0;padding:8px 4px;text-align:right;font-weight:600;color:' + rateColor + ';">' + rate.toFixed(1) + '%</td>';
      
      // 上期达成率
      const prevRate = s.prev_achievement_rate;
      let prevRateColor = '#94A3B8';
      if (prevRate !== null && prevRate !== undefined) {
        if (prevRate >= 80) prevRateColor = '#10B981';
        else if (prevRate >= 50) prevRateColor = '#F59E0B';
        else prevRateColor = '#EF4444';
      }
      tableHtml += '<td style="border:1px solid #E2E8F0;padding:8px 4px;text-align:right;background:#F1F5F9;color:' + prevRateColor + ';">' + (prevRate !== null && prevRate !== undefined ? prevRate.toFixed(1) + '%' : '-') + '</td>';
      
      // 本期损耗
      tableHtml += '<td style="border:1px solid #E2E8F0;padding:8px 4px;text-align:right;color:#EF4444;font-weight:500;">' + (s.total_loss_days || 0).toFixed(1) + '</td>';
      
      // 上期损耗
      const prevLoss = s.prev_total_loss_days;
      tableHtml += '<td style="border:1px solid #E2E8F0;padding:8px 4px;text-align:right;background:#F1F5F9;color:#64748B;">' + (prevLoss ? prevLoss.toFixed(1) : '-') + '</td>';
      
      tableHtml += '</tr>';
    });
    
    // 计算汇总数据
    const totalActivePersons = stats.reduce((sum, s) => sum + (s.active_persons || 0), 0);
    const totalExitPersons = stats.reduce((sum, s) => sum + (s.exit_persons || 0), 0);
    const totalEntryPersons = stats.reduce((sum, s) => sum + (s.entry_persons || 0), 0);
    const totalWorkDays = stats.reduce((sum, s) => sum + (s.total_work_days || 0), 0);
    const totalPrevWorkDays = stats.reduce((sum, s) => sum + (s.prev_total_work_days || 0), 0);
    const totalAvgWorkDays = totalActivePersons > 0 ? totalWorkDays / totalActivePersons : 0;
    const totalTargetValue = stats.reduce((sum, s) => sum + (s.target_value || 0), 0);
    const totalValue = stats.reduce((sum, s) => sum + (s.total_value || 0), 0);
    const totalPrevValue = stats.reduce((sum, s) => sum + (s.prev_total_value || 0), 0);
    const totalAvgValue = totalActivePersons > 0 ? totalValue / totalActivePersons : 0;
    const totalPrevAvgValue = stats.reduce((sum, s) => sum + (s.prev_active_persons || 0), 0);
    const prevActivePersons = stats.reduce((sum, s) => sum + (s.prev_active_persons || 0), 0);
    const avgPrevValue = prevActivePersons > 0 ? totalPrevValue / prevActivePersons : 0;
    const totalAchievedCount = stats.reduce((sum, s) => sum + (s.achieved_count || 0), 0);
    const totalAchievementRatio = stats.length > 0 ? (stats.reduce((sum, s) => sum + (s.achievement_ratio || 0), 0) / stats.length) : 0;
    const totalPrevAchievementRatio = stats.filter(s => s.prev_achievement_ratio !== null && s.prev_achievement_ratio !== undefined).length > 0 
      ? (stats.reduce((sum, s) => sum + (s.prev_achievement_ratio || 0), 0) / stats.filter(s => s.prev_achievement_ratio !== null && s.prev_achievement_ratio !== undefined).length) 
      : null;
    const totalAchievementRate = totalTargetValue > 0 ? (totalValue / totalTargetValue * 100) : 0;
    const totalPrevTargetValue = stats.reduce((sum, s) => sum + (s.target_value || 0), 0);
    const totalPrevAchievementRate = totalPrevValue > 0 && totalPrevTargetValue > 0 ? (totalPrevValue / totalPrevTargetValue * 100) : null;
    
    // 损耗汇总数据
    const totalLossDaysSum = stats.reduce((sum, s) => sum + (s.total_loss_days || 0), 0);
    const totalPrevLossDaysSum = stats.reduce((sum, s) => sum + (s.prev_total_loss_days || 0), 0);
    
    // 添加汇总行
    tableHtml += '<tr style="background:linear-gradient(135deg,#1E40AF,#5B21B6);font-weight:600;">';
    tableHtml += '<td style="border:1px solid #E2E8F0;padding:10px 6px;color:#fff;">汇总</td>';
    tableHtml += '<td style="border:1px solid #E2E8F0;padding:10px 4px;text-align:right;color:#fff;">' + totalActivePersons + '</td>';
    tableHtml += '<td style="border:1px solid #E2E8F0;padding:10px 4px;text-align:right;color:#FCA5A5;">' + totalExitPersons + '</td>';
    tableHtml += '<td style="border:1px solid #E2E8F0;padding:10px 4px;text-align:right;color:#86EFAC;">' + totalEntryPersons + '</td>';
    tableHtml += '<td style="border:1px solid #E2E8F0;padding:10px 4px;text-align:right;color:#fff;">' + totalWorkDays.toFixed(2) + '</td>';
    tableHtml += '<td style="border:1px solid #E2E8F0;padding:10px 4px;text-align:right;background:rgba(255,255,255,0.1);color:#CBD5E1;">' + (totalPrevWorkDays > 0 ? totalPrevWorkDays.toFixed(2) : '-') + '</td>';
    tableHtml += '<td style="border:1px solid #E2E8F0;padding:10px 4px;text-align:right;color:#fff;">' + totalAvgWorkDays.toFixed(2) + '</td>';
    tableHtml += '<td style="border:1px solid #E2E8F0;padding:10px 4px;text-align:right;color:#fff;">¥' + formatNumber(totalTargetValue) + '</td>';
    tableHtml += '<td style="border:1px solid #E2E8F0;padding:10px 4px;text-align:right;color:#fff;">¥' + formatNumber(totalValue) + '</td>';
    tableHtml += '<td style="border:1px solid #E2E8F0;padding:10px 4px;text-align:right;background:rgba(255,255,255,0.1);color:#CBD5E1;">' + (totalPrevValue > 0 ? '¥' + formatNumber(totalPrevValue) : '-') + '</td>';
    tableHtml += '<td style="border:1px solid #E2E8F0;padding:10px 4px;text-align:right;color:#fff;">¥' + formatNumber(totalAvgValue) + '</td>';
    tableHtml += '<td style="border:1px solid #E2E8F0;padding:10px 4px;text-align:right;background:rgba(255,255,255,0.1);color:#CBD5E1;">' + (avgPrevValue > 0 ? '¥' + formatNumber(avgPrevValue) : '-') + '</td>';
    tableHtml += '<td style="border:1px solid #E2E8F0;padding:10px 4px;text-align:right;color:#fff;">' + totalAchievedCount + '</td>';
    
    // 汇总达标比
    let totalRatioColor = '#FCA5A5';
    if (totalAchievementRatio >= 80) totalRatioColor = '#86EFAC';
    else if (totalAchievementRatio >= 50) totalRatioColor = '#FCD34D';
    tableHtml += '<td style="border:1px solid #E2E8F0;padding:10px 4px;text-align:right;color:' + totalRatioColor + ';">' + totalAchievementRatio.toFixed(1) + '%</td>';
    
    // 汇总上期达标比
    let totalPrevRatioColor = '#CBD5E1';
    if (totalPrevAchievementRatio !== null) {
      if (totalPrevAchievementRatio >= 80) totalPrevRatioColor = '#86EFAC';
      else if (totalPrevAchievementRatio >= 50) totalPrevRatioColor = '#FCD34D';
      else totalPrevRatioColor = '#FCA5A5';
    }
    tableHtml += '<td style="border:1px solid #E2E8F0;padding:10px 4px;text-align:right;background:rgba(255,255,255,0.1);color:' + totalPrevRatioColor + ';">' + (totalPrevAchievementRatio !== null ? totalPrevAchievementRatio.toFixed(1) + '%' : '-') + '</td>';
    
    // 汇总达成率
    let totalRateColor = '#FCA5A5';
    if (totalAchievementRate >= 80) totalRateColor = '#86EFAC';
    else if (totalAchievementRate >= 50) totalRateColor = '#FCD34D';
    tableHtml += '<td style="border:1px solid #E2E8F0;padding:10px 4px;text-align:right;color:' + totalRateColor + ';">' + totalAchievementRate.toFixed(1) + '%</td>';
    
    // 汇总上期达成率
    let totalPrevRateColor = '#CBD5E1';
    if (totalPrevAchievementRate !== null) {
      if (totalPrevAchievementRate >= 80) totalPrevRateColor = '#86EFAC';
      else if (totalPrevAchievementRate >= 50) totalPrevRateColor = '#FCD34D';
      else totalPrevRateColor = '#FCA5A5';
    }
    tableHtml += '<td style="border:1px solid #E2E8F0;padding:10px 4px;text-align:right;background:rgba(255,255,255,0.1);color:' + totalPrevRateColor + ';">' + (totalPrevAchievementRate !== null ? totalPrevAchievementRate.toFixed(1) + '%' : '-') + '</td>';
    
    // 汇总损耗
    tableHtml += '<td style="border:1px solid #E2E8F0;padding:10px 4px;text-align:right;color:#FCA5A5;">' + totalLossDaysSum.toFixed(1) + '</td>';
    tableHtml += '<td style="border:1px solid #E2E8F0;padding:10px 4px;text-align:right;background:rgba(255,255,255,0.1);color:#CBD5E1;">' + (totalPrevLossDaysSum > 0 ? totalPrevLossDaysSum.toFixed(1) : '-') + '</td>';
    
    tableHtml += '</tr>';
    tableHtml += '</tbody></table>';
    
    container.innerHTML = tableHtml;
    document.body.appendChild(container);

    try {
      // 使用html2canvas截图，提高清晰度
      const canvas = await html2canvas(container, {
        backgroundColor: '#ffffff',
        scale: 3,
        logging: false,
        useCORS: true
      });
      
      const imageUrl = canvas.toDataURL('image/png', 1);
      
      // 移除临时容器
      document.body.removeChild(container);
      
      return '<div style="margin-bottom:20px;background:#fff;padding:16px;border-radius:8px;border:1px solid #E2E8F0;"><img src="' + imageUrl + '" alt="各学校数据明细" style="width:100%;height:auto;display:block;"></div>';
    } catch (e) {
      console.error('表格截图失败', e);
      document.body.removeChild(container);
      return '<p style="color:#EF4444;">表格生成失败</p>';
    }
  }

  function updateEmailSubject() {
    const subjectInput = document.getElementById('emailSubject');
    
    if (!state.data) {
      const now = new Date();
      const year = now.getFullYear();
      const week = getWeekNumber(now);
      subjectInput.value = year + '年第' + week + '周 项目入校周度数据汇总汇报';
      return;
    }

    const period = state.data.period || {};
    let subject;
    if (period.type === 'month') {
      subject = period.year + '年' + period.month + '月 项目入校月度数据汇总汇报';
    } else {
      subject = period.year + '年第' + period.week + '周 项目入校周度数据汇总汇报';
    }

    subjectInput.value = subject;
  }

  function showPreview() {
    const previewModal = document.getElementById('previewModal');
    const previewContent = document.getElementById('previewContent');
    const subject = document.getElementById('emailSubject').value;
    const emailContentEl = document.getElementById('emailContent');
    const editorHtml = emailContentEl ? emailContentEl.innerHTML : state.emailContent;

    previewContent.innerHTML = `
      <div style="border-bottom:2px solid #3B82F6;padding-bottom:16px;margin-bottom:24px;">
        <h2 style="color:#0F172A;margin:0 0 8px;">邮件主题：${subject}</h2>
        <p style="color:#64748B;font-size:13px;">
          收件人：${state.recipients.to.join(', ')} ${state.recipients.cc.length > 0 ? ' | 抄送：' + state.recipients.cc.join(', ') : ''}
        </p>
      </div>
      <div style="font-family:'Microsoft YaHei','PingFang SC',sans-serif;">
        ${editorHtml}
      </div>
    `;

    previewModal.style.display = 'flex';
  }

  function confirmAndSend() {
    if (state.recipients.to.length === 0) {
      showToast('收件人列表为空，请检查邮件联系人设置', 'error');
      return;
    }

    const subject = document.getElementById('emailSubject').value.trim();
    if (!subject) {
      showToast('请输入邮件主题', 'error');
      return;
    }

    showPreview();
  }

  async function sendEmail() {
    if (state.isSending) {
      showToast('邮件正在发送中，请稍候...', 'info');
      return;
    }

    const subject = document.getElementById('emailSubject').value.trim();
    const emailContentEl = document.getElementById('emailContent');
    const editorHtml = emailContentEl ? emailContentEl.innerHTML : state.emailContent;
    const format = document.querySelector('input[name="emailFormat"]:checked').value;

    state.isSending = true;
    const btn = document.getElementById('btnConfirmSend');
    btn.disabled = true;
    btn.innerHTML = '<span class="loading-spinner" style="width:16px;height:16px;border-width:2px;"></span> 发送中...';

    try {
      let html = editorHtml;

      if (format === 'image') {
        showToast('正在转换图片格式...', 'info');
        html = await convertToImageHtml(editorHtml);
      }

      html = sanitizeHtml(html);

      const resp = await fetch('/api/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          to_list: state.recipients.to,
          cc_list: state.recipients.cc,
          subject: subject,
          html: html
        })
      });

      if (resp.status === 413) throw new Error('邮件内容过大，请减少图片或内容');

      const json = await resp.json();
      if (json && json.success) {
        showToast('邮件发送成功！', 'success');
        document.getElementById('previewModal').style.display = 'none';
        document.getElementById('emailModal').style.display = 'none';
      } else {
        throw new Error(json && json.message ? json.message : '发送失败');
      }
    } catch (e) {
      showToast('发送失败：' + e.message, 'error');
    } finally {
      state.isSending = false;
      btn.disabled = false;
      btn.innerHTML = '确认发送';
    }
  }

  function chartToImageWithBg(chart) {
    const canvas = chart.canvas;
    const width = canvas.width;
    const height = canvas.height;
    
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = width;
    tempCanvas.height = height;
    const tempCtx = tempCanvas.getContext('2d');
    
    tempCtx.fillStyle = '#ffffff';
    tempCtx.fillRect(0, 0, width, height);
    
    tempCtx.drawImage(canvas, 0, 0);
    
    return tempCanvas.toDataURL('image/png', 1);
  }

  async function generateChartsHtml() {
    let html = '<div style="margin:24px 0;">';

    const chartConfigs = [
      { key: 'persons', title: '各校人员信息' },
      { key: 'workDays', title: '学校人天对比' },
      { key: 'pie', title: '产值分布占比' },
      { key: 'outputValue', title: '学校产值对比' },
      { key: 'avgValue', title: '学校人均产值对比' },
      { key: 'achievementRatio', title: '学校产值达标比对比' },
      { key: 'trendDays', title: '人天趋势对比' },
      { key: 'trendValue', title: '产值趋势对比' },
      { key: 'loss', title: '学校损耗对比' }
    ];

    for (const config of chartConfigs) {
      const chart = state.charts[config.key];
      if (chart) {
        const imageUrl = chartToImageWithBg(chart);
        html += '<div style="margin-bottom:20px;background:#fff;padding:16px;border-radius:8px;border:1px solid #E2E8F0;">';
        html += '<h4 style="margin:0 0 12px;color:#0F172A;font-size:14px;font-weight:600;">' + config.title + '</h4>';
        html += '<img src="' + imageUrl + '" alt="' + config.title + '" style="width:100%;height:auto;display:block;">';
        html += '</div>';
      }
    }

    html += '</div>';
    return html;
  }

  async function convertToImageHtml(html) {
    const container = document.createElement('div');
    container.innerHTML = html;
    container.style.cssText = 'position:absolute;left:-9999px;width:800px;padding:20px;background:#fff;';
    document.body.appendChild(container);

    try {
      const canvas = await html2canvas(container, { scale: 3, useCORS: true, logging: false, backgroundColor: '#ffffff' });
      const imageUrl = canvas.toDataURL('image/png', 1);
      return '<img src="' + imageUrl + '" alt="邮件内容" style="max-width:100%;height:auto;">';
    } finally {
      document.body.removeChild(container);
    }
  }

  function sanitizeHtml(html) {
    return html
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/on\w+\s*=\s*["'][^"']*["']/gi, '')
      .replace(/javascript:/gi, '');
  }

  async function loadEmailHistory() {
    const historyList = document.getElementById('historyList');
    historyList.innerHTML = '<div class="loading-spinner" style="margin:20px auto;"></div>';
    
    try {
      const resp = await fetch('/api/email-history?per_page=20', { credentials: 'include' });
      const json = await resp.json();
      
      if (json && json.success) {
        const items = json.data.items;
        if (items.length === 0) {
          historyList.innerHTML = '<div class="history-empty">暂无发送记录</div>';
          return;
        }
        
        historyList.innerHTML = items.map(item => {
          const statusClass = item.status === 'success' ? 'success' : 'failed';
          const statusText = item.status === 'success' ? '发送成功' : '发送失败';
          const recipients = item.recipients ? JSON.parse(item.recipients).length : 0;
          
          return '<div class="history-item">' +
            '<div class="history-item-info">' +
            '<div class="history-item-subject">' + escapeHtml(item.subject) + '</div>' +
            '<div class="history-item-meta">' + item.sent_at + ' · ' + recipients + ' 个收件人</div>' +
            '</div>' +
            '<span class="history-item-status ' + statusClass + '">' + statusText + '</span>' +
            '</div>';
        }).join('');
      } else {
        historyList.innerHTML = '<div class="history-empty">加载失败</div>';
      }
    } catch (e) {
      historyList.innerHTML = '<div class="history-empty">加载失败：' + e.message + '</div>';
    }
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  function openHistoryModal() {
    const historyModal = document.getElementById('historyModal');
    historyModal.style.display = 'flex';
    loadEmailHistory();
  }

  function showToast(message, type = 'info') {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.className = 'toast ' + type;
    toast.style.display = 'flex';

    if (type === 'success') {
      setTimeout(() => {
        toast.style.animation = 'fadeOut 0.3s ease forwards';
        setTimeout(() => {
          toast.style.display = 'none';
          toast.style.animation = 'slideIn 0.3s ease';
        }, 300);
      }, 3000);
    }
  }

  function showError(message) {
    const errorBox = document.getElementById('errorBox');
    errorBox.textContent = message;
    errorBox.style.display = 'block';
  }

  document.addEventListener('DOMContentLoaded', function() {
    initYearOptions();
    initMonthOptions();
    initWeekOptions();
    bindEvents();
  });

  window.handleRemarkImage = function(input) {
    const file = input.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = function(e) {
      const editor = document.getElementById('remarkEditor');
      if (editor) {
        const placeholder = editor.querySelector('p[style*="color:#94A3B8"]');
        if (placeholder) {
          placeholder.remove();
        }
        
        const img = document.createElement('img');
        img.src = e.target.result;
        img.style.maxWidth = '100%';
        img.style.height = 'auto';
        img.style.marginTop = '8px';
        img.style.borderRadius = '4px';
        
        if (editor.innerHTML.trim() === '' || editor.innerHTML === '<br>') {
          editor.innerHTML = '';
        }
        editor.appendChild(img);
        editor.appendChild(document.createElement('br'));
        
        input.value = '';
      }
    };
    reader.readAsDataURL(file);
  };

  document.addEventListener('paste', function(e) {
    const editor = document.getElementById('remarkEditor');
    if (!editor || !editor.contains(e.target)) return;
    
    const items = e.clipboardData.items;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf('image') !== -1) {
        e.preventDefault();
        const file = items[i].getAsFile();
        const reader = new FileReader();
        reader.onload = function(event) {
          const placeholder = editor.querySelector('p[style*="color:#94A3B8"]');
          if (placeholder) {
            placeholder.remove();
          }
          
          const img = document.createElement('img');
          img.src = event.target.result;
          img.style.maxWidth = '100%';
          img.style.height = 'auto';
          img.style.marginTop = '8px';
          img.style.borderRadius = '4px';
          
          editor.appendChild(img);
          editor.appendChild(document.createElement('br'));
        };
        reader.readAsDataURL(file);
        break;
      }
    }
  });
})();
