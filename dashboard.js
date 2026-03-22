// LifeTimeStat Dashboard Script

const SESSION_KEY = '_currentSession';

// State
let currentRange = 'today';
let currentView = 'overview';
let allDayData = {};   // { "activity_YYYY-MM-DD": { domain: { time, visits } } }
let sessionData = null;
let charts = {};

// ── Date Utilities ─────────────────────────────────────────

function dateToKey(d) {
  return `activity_${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function keyToDate(key) {
  const parts = key.replace('activity_', '').split('-');
  return new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
}

function getRangeDates(range) {
  const dates = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const count = range === 'today' ? 1 : range === 'week' ? 7 : 30;
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    dates.push(d);
  }
  return dates;
}

function formatDayLabel(date, range) {
  if (range === 'today') return 'Today';
  if (range === 'week') return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// ── Data Loading ───────────────────────────────────────────

async function loadAllData() {
  const result = await chrome.storage.local.get(null);
  allDayData = {};
  for (const [key, val] of Object.entries(result)) {
    if (key.startsWith('activity_')) {
      allDayData[key] = val;
    }
  }
  sessionData = result[SESSION_KEY] || null;

  // Merge live session into today's data
  if (sessionData && sessionData.url && sessionData.startTime && sessionData.active) {
    const todayKey = dateToKey(new Date());
    if (!allDayData[todayKey]) allDayData[todayKey] = {};
    const elapsed = Date.now() - sessionData.startTime;
    if (elapsed > 0) {
      const existing = allDayData[todayKey][sessionData.url] || { time: 0, visits: 0 };
      allDayData[todayKey][sessionData.url] = { ...existing, time: existing.time + elapsed };
    }
  }
}

// ── Data Aggregation ───────────────────────────────────────

function getAggregatedData(range) {
  const dates = getRangeDates(range);
  const combined = {};
  for (const d of dates) {
    const dayData = allDayData[dateToKey(d)] || {};
    for (const [domain, info] of Object.entries(dayData)) {
      if (!combined[domain]) combined[domain] = { time: 0, visits: 0 };
      combined[domain].time += info.time;
      combined[domain].visits += info.visits;
    }
  }
  return combined;
}

function aggregateByCategory(siteData) {
  const cats = {};
  for (const [domain, info] of Object.entries(siteData)) {
    const cat = getCategory(domain);
    if (!cats[cat]) cats[cat] = { time: 0, sites: [] };
    cats[cat].time += info.time;
    cats[cat].sites.push({ domain, ...info });
  }
  for (const cat of Object.values(cats)) {
    cat.sites.sort((a, b) => b.time - a.time);
  }
  return cats;
}

function getTotalTime(siteData) {
  return Object.values(siteData).reduce((s, d) => s + d.time, 0);
}

function getSortedSites(siteData, sortKey = 'time') {
  return Object.entries(siteData)
    .map(([domain, info]) => ({ domain, ...info }))
    .sort((a, b) => {
      if (sortKey === 'name') return getDomainDisplayName(a.domain).localeCompare(getDomainDisplayName(b.domain));
      return b[sortKey] - a[sortKey];
    });
}

// ── Chart helpers ──────────────────────────────────────────

const CHART_DEFAULTS = {
  color: '#94a3b8',
  font: { family: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif", size: 11 }
};

Chart.defaults.color = CHART_DEFAULTS.color;
Chart.defaults.font = CHART_DEFAULTS.font;
Chart.defaults.borderColor = '#1e293b';

function destroyChart(id) {
  if (charts[id]) {
    charts[id].destroy();
    delete charts[id];
  }
}

function getFaviconUrl(domain) {
  return `https://www.google.com/s2/favicons?domain=${domain}&sz=32`;
}

function getInitials(domain) {
  return domain.replace(/\.(com|org|net|io|co|tv|app|edu)$/, '').slice(0, 2).toUpperCase();
}

function faviconHtml(domain, color, size = 22) {
  return `
    <img class="table-favicon" src="${getFaviconUrl(domain)}" width="${size}" height="${size}" alt=""
         onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
    <div class="table-favicon-fallback" style="background:${color};width:${size}px;height:${size}px;display:none">${getInitials(domain)}</div>
  `;
}

// ── View: Overview ─────────────────────────────────────────

function renderOverview(range) {
  const siteData = getAggregatedData(range);
  const catData = aggregateByCategory(siteData);
  const total = getTotalTime(siteData);
  const sites = getSortedSites(siteData);

  // Stat cards
  document.getElementById('statTotalTime').textContent = formatTime(total);
  const topCat = Object.entries(catData).sort(([, a], [, b]) => b.time - a.time)[0];
  document.getElementById('statTopCategory').textContent = topCat ? topCat[0] : '—';
  document.getElementById('statSitesVisited').textContent = sites.length;
  const avgPerSite = sites.length ? Math.round(total / sites.length) : 0;
  document.getElementById('statAvgPerSite').textContent = formatTime(avgPerSite);

  // Daily chart
  renderDailyChart(range, 'dailyChart', catData);
  document.getElementById('dailyChartHint').textContent =
    range === 'today' ? 'Categories — today' :
    range === 'week' ? 'Stacked by category — 7 days' : 'Stacked by category — 30 days';

  // Donut
  renderDonut('overviewDonut', catData, total, 'overviewLegend');

  // Top sites grid
  renderTopSitesGrid(sites.slice(0, 10), total);
}

function renderDailyChart(range, canvasId, catData) {
  destroyChart(canvasId);
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;

  if (range === 'today') {
    // Bar chart by category for today
    const entries = Object.entries(catData).sort(([, a], [, b]) => b.time - a.time);
    const labels = entries.map(([cat]) => cat);
    const data = entries.map(([, info]) => Math.round(info.time / 60000)); // minutes
    const colors = entries.map(([cat]) => getCategoryColor(cat));

    charts[canvasId] = new Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          data,
          backgroundColor: colors,
          borderRadius: 5,
          borderSkipped: false
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: { label: ctx => ` ${formatTime(ctx.raw * 60000)}` },
            ...tooltipStyles()
          }
        },
        scales: {
          x: { grid: { display: false }, ticks: { font: { size: 11 } } },
          y: {
            grid: { color: '#1e293b' },
            ticks: {
              font: { size: 10 },
              callback: v => v >= 60 ? `${Math.floor(v/60)}h` : `${v}m`
            }
          }
        }
      }
    });
    return;
  }

  // Stacked bar chart per day
  const dates = getRangeDates(range);
  const labels = dates.map(d => formatDayLabel(d, range));

  // Collect all categories that appear
  const allCats = new Set();
  for (const d of dates) {
    const dayData = allDayData[dateToKey(d)] || {};
    for (const domain of Object.keys(dayData)) {
      allCats.add(getCategory(domain));
    }
  }
  const cats = [...allCats];

  const datasets = cats.map(cat => ({
    label: cat,
    data: dates.map(d => {
      const dayData = allDayData[dateToKey(d)] || {};
      let total = 0;
      for (const [domain, info] of Object.entries(dayData)) {
        if (getCategory(domain) === cat) total += info.time;
      }
      return Math.round(total / 60000);
    }),
    backgroundColor: getCategoryColor(cat),
    borderRadius: 3,
    borderSkipped: false
  }));

  charts[canvasId] = new Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'top',
          labels: { boxWidth: 10, boxHeight: 10, padding: 14, font: { size: 11 } }
        },
        tooltip: {
          mode: 'index',
          callbacks: { label: ctx => ` ${ctx.dataset.label}: ${formatTime(ctx.raw * 60000)}` },
          ...tooltipStyles()
        }
      },
      scales: {
        x: { stacked: true, grid: { display: false }, ticks: { font: { size: 10 } } },
        y: {
          stacked: true,
          grid: { color: '#1e293b' },
          ticks: {
            font: { size: 10 },
            callback: v => v >= 60 ? `${Math.floor(v/60)}h` : `${v}m`
          }
        }
      }
    }
  });
}

function renderDonut(canvasId, catData, total, legendId) {
  destroyChart(canvasId);
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;

  const entries = Object.entries(catData).sort(([, a], [, b]) => b.time - a.time);

  if (entries.length === 0) {
    charts[canvasId] = new Chart(canvas.getContext('2d'), {
      type: 'doughnut',
      data: { datasets: [{ data: [1], backgroundColor: ['#1e293b'], borderWidth: 0 }] },
      options: { cutout: '70%', animation: false, plugins: { legend: { display: false }, tooltip: { enabled: false } }, events: [] }
    });
    if (legendId) document.getElementById(legendId).innerHTML = '';
    return;
  }

  charts[canvasId] = new Chart(canvas.getContext('2d'), {
    type: 'doughnut',
    data: {
      labels: entries.map(([c]) => c),
      datasets: [{
        data: entries.map(([, v]) => v.time),
        backgroundColor: entries.map(([c]) => getCategoryColor(c)),
        borderColor: '#0f172a',
        borderWidth: 2,
        hoverOffset: 6
      }]
    },
    options: {
      cutout: '68%',
      animation: { duration: 400 },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: { label: ctx => ` ${formatTimeShort(ctx.raw)}  (${Math.round(ctx.raw / total * 100)}%)` },
          ...tooltipStyles()
        }
      }
    }
  });

  if (legendId) {
    const legend = document.getElementById(legendId);
    legend.innerHTML = '';
    for (const [cat, info] of entries) {
      const pct = Math.round(info.time / total * 100);
      const el = document.createElement('div');
      el.className = 'donut-legend-item';
      el.innerHTML = `
        <div class="donut-legend-dot" style="background:${getCategoryColor(cat)}"></div>
        <span class="donut-legend-name">${cat}</span>
        <span class="donut-legend-time">${formatTimeShort(info.time)}</span>
        <span class="donut-legend-pct">${pct}%</span>
      `;
      el.addEventListener('click', () => {
        document.querySelector('[data-view="categories"]').click();
        setTimeout(() => openCategoryDrill(cat), 100);
      });
      legend.appendChild(el);
    }
  }
}

function renderTopSitesGrid(sites, total) {
  const container = document.getElementById('overviewTopSites');
  container.innerHTML = '';
  if (sites.length === 0) {
    container.innerHTML = '<div class="empty-view"><div class="empty-view-icon">⏱️</div><div class="empty-view-title">No data yet</div><div class="empty-view-sub">Start browsing and your activity will appear here.</div></div>';
    return;
  }
  for (const site of sites) {
    const cat = getCategory(site.domain);
    const color = getCategoryColor(cat);
    const el = document.createElement('div');
    el.className = 'site-grid-item';
    el.innerHTML = `
      <img class="site-grid-favicon" src="${getFaviconUrl(site.domain)}" alt=""
           onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
      <div class="site-grid-fallback" style="background:${color};display:none">${getInitials(site.domain)}</div>
      <div class="site-grid-info">
        <div class="site-grid-name">${getDomainDisplayName(site.domain)}</div>
        <div class="site-grid-time">${formatTimeShort(site.time)}</div>
      </div>
    `;
    container.appendChild(el);
  }
}

// ── View: Categories ───────────────────────────────────────

function renderCategories(range) {
  const siteData = getAggregatedData(range);
  const catData = aggregateByCategory(siteData);
  const total = getTotalTime(siteData);
  const container = document.getElementById('categoriesContent');

  const sorted = Object.entries(catData).sort(([, a], [, b]) => b.time - a.time);

  if (sorted.length === 0) {
    container.innerHTML = '<div class="empty-view"><div class="empty-view-icon">📊</div><div class="empty-view-title">No data</div><div class="empty-view-sub">Browse the web and your category breakdown will appear here.</div></div>';
    return;
  }

  container.innerHTML = '';
  document.getElementById('catViewHint').textContent =
    sorted.length + ' categories · click to drill in';

  for (const [cat, info] of sorted) {
    const pct = total > 0 ? Math.round(info.time / total * 100) : 0;
    const color = getCategoryColor(cat);
    const icon = getCategoryIcon(cat);
    const topSites = info.sites.slice(0, 5);

    const row = document.createElement('div');
    row.className = 'category-row';
    row.innerHTML = `
      <div class="category-row-header">
        <div class="category-badge" style="background:${color}22;color:${color}">
          <span class="category-badge-icon">${icon}</span>
          ${cat}
        </div>
        <span class="category-time">${formatTime(info.time)}</span>
        <span class="category-pct">${pct}%</span>
      </div>
      <div class="category-bar-wrapper">
        <div class="category-bar" style="width:${pct}%;background:${color}"></div>
      </div>
      <div class="category-sites-preview">
        ${topSites.map(s => `<span class="cat-site-chip">${getDomainDisplayName(s.domain)} · ${formatTimeShort(s.time)}</span>`).join('')}
        ${info.sites.length > 5 ? `<span class="cat-site-chip">+${info.sites.length - 5} more</span>` : ''}
      </div>
    `;
    row.addEventListener('click', () => openCategoryDrill(cat, info.sites, total));
    container.appendChild(row);
  }
}

function openCategoryDrill(catName, sites, total) {
  if (!sites) {
    // Re-derive from current range
    const siteData = getAggregatedData(currentRange);
    const catData = aggregateByCategory(siteData);
    sites = catData[catName]?.sites || [];
    total = getTotalTime(siteData);
  }

  const container = document.getElementById('categoriesContent');
  const color = getCategoryColor(catName);
  const icon = getCategoryIcon(catName);
  const maxTime = sites[0]?.time || 1;

  let html = `
    <div class="drilldown-header">
      <button class="back-btn" id="drillBackBtn">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>
        Back
      </button>
      <div class="drilldown-title">
        <span style="margin-right:6px">${icon}</span>${catName}
        <span style="font-size:12px;color:var(--text-muted);font-weight:400;margin-left:8px">${sites.length} sites</span>
      </div>
    </div>
  `;

  for (const site of sites) {
    const barW = Math.max(1, Math.round((site.time / maxTime) * 100));
    html += `
      <div class="drilldown-site-row">
        <div style="display:flex;align-items:center;gap:0">
          <img class="drilldown-favicon" src="${getFaviconUrl(site.domain)}" alt=""
               onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
          <div class="drilldown-favicon-fallback" style="background:${color};display:none">${getInitials(site.domain)}</div>
        </div>
        <div>
          <div class="drilldown-site-name">${getDomainDisplayName(site.domain)}</div>
          <div class="drilldown-site-bar-wrap"><div class="drilldown-site-bar" style="width:${barW}%;background:${color}"></div></div>
        </div>
        <div class="drilldown-site-time">${formatTime(site.time)}</div>
        <div class="drilldown-site-visits">${site.visits} visit${site.visits !== 1 ? 's' : ''}</div>
      </div>
    `;
  }

  container.innerHTML = html;
  document.getElementById('drillBackBtn').addEventListener('click', () => renderCategories(currentRange));
}

// ── View: Sites ────────────────────────────────────────────

function renderSites(range) {
  const siteData = getAggregatedData(range);
  const total = getTotalTime(siteData);
  populateCategoryFilter(siteData);
  renderSitesTable(siteData, total);
}

function populateCategoryFilter(siteData) {
  const cats = new Set(['']);
  for (const domain of Object.keys(siteData)) cats.add(getCategory(domain));
  const select = document.getElementById('categoryFilter');
  const current = select.value;
  select.innerHTML = '<option value="">All Categories</option>';
  for (const cat of [...cats].filter(Boolean).sort()) {
    const opt = document.createElement('option');
    opt.value = cat;
    opt.textContent = cat;
    if (cat === current) opt.selected = true;
    select.appendChild(opt);
  }
}

function renderSitesTable(siteData, total) {
  const sortBy = document.getElementById('sortBy').value;
  const filterCat = document.getElementById('categoryFilter').value;

  let sites = getSortedSites(siteData, sortBy);
  if (filterCat) sites = sites.filter(s => getCategory(s.domain) === filterCat);

  const tbody = document.getElementById('sitesTableBody');
  tbody.innerHTML = '';

  if (sites.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:36px;color:var(--text-muted)">No sites found</td></tr>';
    return;
  }

  for (const site of sites) {
    const cat = getCategory(site.domain);
    const color = getCategoryColor(cat);
    const icon = getCategoryIcon(cat);
    const pct = total > 0 ? Math.round(site.time / total * 100) : 0;
    const avg = site.visits > 0 ? Math.round(site.time / site.visits) : 0;

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>
        <div class="table-site-cell">
          ${faviconHtml(site.domain, color, 20)}
          <span class="table-site-name">${getDomainDisplayName(site.domain)}</span>
        </div>
      </td>
      <td>
        <span class="table-category-badge" style="background:${color}22;color:${color}">
          ${icon} ${cat}
        </span>
      </td>
      <td class="table-time">${formatTime(site.time)}</td>
      <td class="table-visits">${site.visits}</td>
      <td class="table-avg">${formatTimeShort(avg)}</td>
      <td>
        <div class="share-bar-wrapper">
          <div class="share-bar" style="width:${Math.max(2, pct)}%;background:${color}"></div>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  }
}

// ── View: Trends ───────────────────────────────────────────

function renderTrends(range) {
  const allKeys = Object.keys(allDayData).sort();
  const daysTracked = allKeys.length;

  // Aggregate totals
  let grandTotal = 0;
  const siteTotals = {};
  const dailyTotals = {};
  for (const [key, dayData] of Object.entries(allDayData)) {
    let dayTotal = 0;
    for (const [domain, info] of Object.entries(dayData)) {
      dayTotal += info.time;
      if (!siteTotals[domain]) siteTotals[domain] = 0;
      siteTotals[domain] += info.time;
    }
    grandTotal += dayTotal;
    dailyTotals[key] = dayTotal;
  }

  const dailyAvg = daysTracked > 0 ? Math.round(grandTotal / daysTracked) : 0;

  // Busiest day
  const busiestKey = Object.entries(dailyTotals).sort(([, a], [, b]) => b - a)[0];
  const busiestDate = busiestKey ? keyToDate(busiestKey[0]) : null;
  const busiestLabel = busiestDate ? busiestDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—';

  // Top site all-time
  const topSite = Object.entries(siteTotals).sort(([, a], [, b]) => b - a)[0];

  document.getElementById('trendDaysTracked').textContent = daysTracked;
  document.getElementById('trendDailyAvg').textContent = formatTime(dailyAvg);
  document.getElementById('trendBusiestDay').textContent = busiestLabel;
  document.getElementById('trendTopSite').textContent = topSite ? getDomainDisplayName(topSite[0]) : '—';

  // Line chart
  renderTrendLineChart(range, dailyTotals);
  // Category trend
  renderCategoryTrendChart(range);
  // Heatmap
  renderHeatmap(dailyTotals);
}

function renderTrendLineChart(range, dailyTotals) {
  destroyChart('trendLineChart');
  const canvas = document.getElementById('trendLineChart');
  if (!canvas) return;

  const dates = getRangeDates(range);
  const labels = dates.map(d => formatDayLabel(d, range));
  const data = dates.map(d => {
    const key = dateToKey(d);
    return Math.round((dailyTotals[key] || 0) / 60000);
  });

  document.getElementById('trendChartHint').textContent = `${dates.length}-day view`;

  charts['trendLineChart'] = new Chart(canvas.getContext('2d'), {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'Screen Time (min)',
        data,
        borderColor: '#6366f1',
        backgroundColor: 'rgba(99,102,241,0.12)',
        borderWidth: 2,
        fill: true,
        tension: 0.35,
        pointBackgroundColor: '#6366f1',
        pointRadius: data.length <= 7 ? 4 : 2,
        pointHoverRadius: 6
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: { label: ctx => ` ${formatTime(ctx.raw * 60000)}` },
          ...tooltipStyles()
        }
      },
      scales: {
        x: { grid: { display: false }, ticks: { font: { size: 10 }, maxTicksLimit: 10 } },
        y: {
          grid: { color: '#1e293b' },
          ticks: {
            font: { size: 10 },
            callback: v => v >= 60 ? `${Math.floor(v/60)}h` : `${v}m`
          }
        }
      }
    }
  });
}

function renderCategoryTrendChart(range) {
  destroyChart('categoryTrendChart');
  const canvas = document.getElementById('categoryTrendChart');
  if (!canvas) return;

  const dates = getRangeDates(range);
  const labels = dates.map(d => formatDayLabel(d, range));

  const allCats = new Set();
  for (const d of dates) {
    const dayData = allDayData[dateToKey(d)] || {};
    for (const domain of Object.keys(dayData)) allCats.add(getCategory(domain));
  }

  const datasets = [...allCats].map(cat => ({
    label: cat,
    data: dates.map(d => {
      const dayData = allDayData[dateToKey(d)] || {};
      let total = 0;
      for (const [domain, info] of Object.entries(dayData)) {
        if (getCategory(domain) === cat) total += info.time;
      }
      return Math.round(total / 60000);
    }),
    borderColor: getCategoryColor(cat),
    backgroundColor: getCategoryColor(cat) + '22',
    borderWidth: 1.5,
    fill: false,
    tension: 0.35,
    pointRadius: dates.length <= 7 ? 3 : 1
  }));

  charts['categoryTrendChart'] = new Chart(canvas.getContext('2d'), {
    type: 'line',
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'top', labels: { boxWidth: 10, boxHeight: 10, padding: 14, font: { size: 11 } } },
        tooltip: {
          mode: 'index',
          callbacks: { label: ctx => ` ${ctx.dataset.label}: ${formatTime(ctx.raw * 60000)}` },
          ...tooltipStyles()
        }
      },
      scales: {
        x: { grid: { display: false }, ticks: { font: { size: 10 }, maxTicksLimit: 10 } },
        y: {
          grid: { color: '#1e293b' },
          ticks: {
            font: { size: 10 },
            callback: v => v >= 60 ? `${Math.floor(v/60)}h` : `${v}m`
          }
        }
      }
    }
  });
}

function renderHeatmap(dailyTotals) {
  const container = document.getElementById('heatmap');
  container.innerHTML = '';

  // Determine max value for scaling
  const values = Object.values(dailyTotals);
  const maxMs = Math.max(...values, 1);

  // Build a 90-day calendar grid (columns = weeks, rows = days)
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const startDate = new Date(today);
  startDate.setDate(today.getDate() - 89); // 90 days back

  // Align start to Sunday
  const dayOfWeek = startDate.getDay();
  startDate.setDate(startDate.getDate() - dayOfWeek);

  const grid = document.createElement('div');
  grid.className = 'heatmap-grid';

  let d = new Date(startDate);
  let prevMonth = -1;

  while (d <= today) {
    const col = document.createElement('div');
    col.className = 'heatmap-col';

    // Month label
    const monthLabel = document.createElement('div');
    monthLabel.className = 'heatmap-month-label';
    if (d.getMonth() !== prevMonth) {
      monthLabel.textContent = d.toLocaleDateString('en-US', { month: 'short' });
      prevMonth = d.getMonth();
    }
    col.appendChild(monthLabel);

    // 7 days in this column
    for (let i = 0; i < 7; i++) {
      const cell = document.createElement('div');
      cell.className = 'heatmap-cell';

      if (d <= today && d >= new Date(today.getFullYear(), today.getMonth(), today.getDate() - 89)) {
        const key = dateToKey(d);
        const ms = dailyTotals[key] || 0;
        const ratio = ms / maxMs;
        let level = 0;
        if (ratio > 0) level = 1;
        if (ratio > 0.25) level = 2;
        if (ratio > 0.5) level = 3;
        if (ratio > 0.75) level = 4;
        cell.dataset.level = level;

        const dateStr = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
        cell.title = ms > 0 ? `${dateStr}: ${formatTime(ms)}` : `${dateStr}: No activity`;
      } else {
        cell.dataset.level = '0';
        cell.style.opacity = '0';
      }

      col.appendChild(cell);
      d = new Date(d);
      d.setDate(d.getDate() + 1);
    }

    grid.appendChild(col);
    if (d > today) break;
  }

  container.appendChild(grid);
}

// ── Tooltip styles helper ──────────────────────────────────

function tooltipStyles() {
  return {
    backgroundColor: '#1e293b',
    titleColor: '#f1f5f9',
    bodyColor: '#94a3b8',
    borderColor: '#334155',
    borderWidth: 1,
    padding: 10,
    cornerRadius: 8
  };
}

// ── Sidebar status ─────────────────────────────────────────

function updateSidebarStatus() {
  const dot = document.querySelector('.status-dot');
  const text = document.getElementById('statusText');
  if (sessionData && sessionData.active && sessionData.url) {
    dot.classList.remove('paused');
    text.textContent = `Live · ${getDomainDisplayName(sessionData.url)}`;
  } else {
    dot.classList.add('paused');
    text.textContent = 'Paused';
  }
}

// ── Navigation ─────────────────────────────────────────────

function showView(viewName) {
  document.querySelectorAll('.view').forEach(v => v.classList.add('hidden'));
  document.getElementById(`view-${viewName}`).classList.remove('hidden');

  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.querySelector(`[data-view="${viewName}"]`).classList.add('active');

  const titles = { overview: 'Overview', categories: 'Categories', sites: 'Sites', trends: 'Trends' };
  document.getElementById('pageTitle').textContent = titles[viewName] || viewName;

  currentView = viewName;
  renderCurrentView();
}

function renderCurrentView() {
  if (currentView === 'overview') renderOverview(currentRange);
  else if (currentView === 'categories') renderCategories(currentRange);
  else if (currentView === 'sites') renderSites(currentRange);
  else if (currentView === 'trends') renderTrends(currentRange);
}

// ── Event Wiring ───────────────────────────────────────────

document.querySelectorAll('.nav-item').forEach(item => {
  item.addEventListener('click', (e) => {
    e.preventDefault();
    showView(item.dataset.view);
  });
});

document.querySelectorAll('.range-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.range-tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    currentRange = tab.dataset.range;
    renderCurrentView();
  });
});

document.getElementById('refreshBtn').addEventListener('click', async () => {
  await loadAllData();
  renderCurrentView();
  updateSidebarStatus();
});

document.getElementById('viewAllSitesLink').addEventListener('click', (e) => {
  e.preventDefault();
  showView('sites');
});

document.getElementById('sortBy').addEventListener('change', () => {
  const siteData = getAggregatedData(currentRange);
  const total = getTotalTime(siteData);
  renderSitesTable(siteData, total);
});

document.getElementById('categoryFilter').addEventListener('change', () => {
  const siteData = getAggregatedData(currentRange);
  const total = getTotalTime(siteData);
  renderSitesTable(siteData, total);
});

// ── Bootstrap ──────────────────────────────────────────────

async function init() {
  await loadAllData();
  updateSidebarStatus();
  renderOverview(currentRange);
  document.getElementById('pageSub').textContent =
    new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });

  // Live refresh every 10 seconds
  setInterval(async () => {
    await loadAllData();
    updateSidebarStatus();
    renderCurrentView();
  }, 10000);
}

init();
