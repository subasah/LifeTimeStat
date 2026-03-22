// LifeTimeStat Popup Script

const SESSION_KEY = '_currentSession';
const MAX_SITES = 8; // Show top N sites

let donutChart = null;

// ── Utilities ──────────────────────────────────────────────

function getFaviconUrl(domain) {
  return `https://www.google.com/s2/favicons?domain=${domain}&sz=32`;
}

function getInitials(domain) {
  return domain.replace(/\.(com|org|net|io|co|tv|app|edu)$/, '').slice(0, 2).toUpperCase();
}

function formatDate(date) {
  return date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

// ── Data loading ───────────────────────────────────────────

async function loadTodayData() {
  const today = getTodayKey();
  const result = await chrome.storage.local.get([today, SESSION_KEY]);
  const dayData = result[today] || {};
  const session = result[SESSION_KEY];

  // Merge in-flight session time (not yet flushed to storage)
  if (session && session.url && session.startTime && session.active) {
    const elapsed = Date.now() - session.startTime;
    if (elapsed > 0) {
      if (!dayData[session.url]) dayData[session.url] = { time: 0, visits: 0 };
      // Add elapsed time temporarily for display (not mutating storage)
      dayData[session.url] = {
        ...dayData[session.url],
        time: dayData[session.url].time + elapsed
      };
    }
  }

  return { dayData, session };
}

// ── Aggregation ────────────────────────────────────────────

function aggregateByCategory(dayData) {
  const cats = {};
  for (const [domain, info] of Object.entries(dayData)) {
    const cat = getCategory(domain);
    if (!cats[cat]) cats[cat] = 0;
    cats[cat] += info.time;
  }
  return cats;
}

function getTopSites(dayData, n = MAX_SITES) {
  return Object.entries(dayData)
    .sort(([, a], [, b]) => b.time - a.time)
    .slice(0, n)
    .map(([domain, info]) => ({ domain, ...info }));
}

// ── Rendering ──────────────────────────────────────────────

function renderHeader() {
  document.getElementById('headerDate').textContent = formatDate(new Date());
}

function renderTotalTime(dayData, session) {
  const total = Object.values(dayData).reduce((s, d) => s + d.time, 0);
  document.getElementById('totalTime').textContent = formatTime(total);

  const indicator = document.getElementById('trackingIndicator');
  const text = document.getElementById('trackingText');
  if (session && session.active && session.url) {
    indicator.classList.remove('paused');
    text.textContent = `Tracking ${getDomainDisplayName(session.url)}`;
  } else {
    indicator.classList.add('paused');
    text.textContent = 'Paused (idle or unfocused)';
  }
}

function renderDonut(categoryData) {
  const entries = Object.entries(categoryData).sort(([, a], [, b]) => b - a);
  if (entries.length === 0) {
    renderEmptyDonut();
    renderLegend([]);
    return;
  }

  const total = entries.reduce((s, [, t]) => s + t, 0);
  const labels = entries.map(([cat]) => cat);
  const data = entries.map(([, t]) => t);
  const colors = entries.map(([cat]) => getCategoryColor(cat));

  const ctx = document.getElementById('donutChart').getContext('2d');

  if (donutChart) donutChart.destroy();

  donutChart = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{
        data,
        backgroundColor: colors,
        borderColor: '#0a0f1e',
        borderWidth: 2,
        hoverOffset: 4
      }]
    },
    options: {
      cutout: '70%',
      animation: { duration: 400 },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => ` ${formatTimeShort(ctx.raw)}  (${Math.round(ctx.raw / total * 100)}%)`
          },
          backgroundColor: '#1e293b',
          titleColor: '#f1f5f9',
          bodyColor: '#94a3b8',
          borderColor: '#334155',
          borderWidth: 1,
          padding: 8
        }
      }
    }
  });

  renderLegend(entries, total);
}

function renderEmptyDonut() {
  const ctx = document.getElementById('donutChart').getContext('2d');
  if (donutChart) donutChart.destroy();
  donutChart = new Chart(ctx, {
    type: 'doughnut',
    data: {
      datasets: [{ data: [1], backgroundColor: ['#1f2937'], borderWidth: 0 }]
    },
    options: {
      cutout: '70%',
      animation: false,
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
      events: []
    }
  });
}

function renderLegend(entries, total = 1) {
  const legend = document.getElementById('legend');
  legend.innerHTML = '';

  const topCats = entries.slice(0, 5);
  for (const [cat, time] of topCats) {
    const pct = Math.round(time / total * 100);
    const item = document.createElement('div');
    item.className = 'legend-item';
    item.innerHTML = `
      <div class="legend-dot" style="background:${getCategoryColor(cat)}"></div>
      <span class="legend-name">${cat}</span>
      <span class="legend-pct">${pct}%</span>
    `;
    legend.appendChild(item);
  }
}

function renderSitesList(sites, totalTime) {
  const container = document.getElementById('sitesList');
  const emptyState = document.getElementById('emptyState');
  const countEl = document.getElementById('siteCount');

  // We re-create the list but keep the empty state element
  // Remove existing site rows
  container.querySelectorAll('.site-row').forEach(el => el.remove());

  if (sites.length === 0) {
    emptyState.style.display = 'flex';
    countEl.textContent = '';
    return;
  }

  emptyState.style.display = 'none';
  countEl.textContent = `${sites.length} sites`;

  const maxTime = sites[0]?.time || 1;

  for (const site of sites) {
    const cat = getCategory(site.domain);
    const color = getCategoryColor(cat);
    const barWidth = Math.max(2, Math.round((site.time / maxTime) * 100));
    const visits = site.visits || 0;

    const row = document.createElement('div');
    row.className = 'site-row';

    const faviconHtml = `
      <img class="site-favicon"
           src="${getFaviconUrl(site.domain)}"
           alt=""
           onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
      <div class="site-favicon-fallback" style="background:${color};display:none">${getInitials(site.domain)}</div>
    `;

    row.innerHTML = `
      <div style="position:relative;width:20px;height:20px">
        ${faviconHtml}
      </div>
      <div class="site-info">
        <div class="site-name">${getDomainDisplayName(site.domain)}</div>
        <div class="site-bar-wrapper">
          <div class="site-bar" style="width:${barWidth}%;background:${color}"></div>
        </div>
      </div>
      <div class="site-meta">
        <div class="site-time">${formatTimeShort(site.time)}</div>
        <div class="site-visits">${visits} visit${visits !== 1 ? 's' : ''}</div>
      </div>
    `;
    container.appendChild(row);
  }
}

// ── Main ───────────────────────────────────────────────────

async function render() {
  renderHeader();

  const { dayData, session } = await loadTodayData();
  const catData = aggregateByCategory(dayData);
  const sites = getTopSites(dayData);
  const total = Object.values(dayData).reduce((s, d) => s + d.time, 0);

  renderTotalTime(dayData, session);
  renderDonut(catData);
  renderSitesList(sites, total);
}

document.getElementById('dashboardBtn').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') });
});

// Auto-refresh every 5 seconds while popup is open
render();
setInterval(render, 5000);
