document.addEventListener('DOMContentLoaded', async () => {
  try {
    const data = await CivicAPI.api('/api/complaints');
    renderDashboard(Array.isArray(data) ? data : []);
  } catch (e) {
    renderDashboard([]);
  }
  const notifBtn = document.getElementById('notificationButton');
  if (notifBtn && CivicAPI.initNotifications) {
    CivicAPI.initNotifications(notifBtn);
  }
});

function _esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[m]));
}

function _catIcon(cat) {
  if (/water/i.test(cat)) return { icon: 'fa-droplet', cls: 'blue-icon' };
  if (/electric/i.test(cat)) return { icon: 'fa-lightbulb', cls: 'yellow-icon' };
  if (/sanitation|waste/i.test(cat)) return { icon: 'fa-trash', cls: 'green-icon' };
  if (/road|infrastructure/i.test(cat)) return { icon: 'fa-road', cls: '' };
  return { icon: 'fa-circle-exclamation', cls: '' };
}

function _statusClass(s) {
  if (s === 'Resolved' || s === 'Closed') return 'resolved';
  if (s === 'In Progress' || s === 'Resolution Submitted' || s === 'Citizen Verification') return 'progress';
  return 'pending';
}

function renderDashboard(data) {
  const total = data.length;
  const resolved = data.filter(c => c.status === 'Resolved' || c.status === 'Closed').length;
  const active = data.filter(c => !['Resolved', 'Closed', 'Rejected'].includes(c.status)).length;
  const critical = data.filter(c => c.priority === 'Critical').length;

  const vals = [total, resolved, active, critical];
  document.querySelectorAll('.stat-number').forEach((e, i) => {
    if (vals[i] !== undefined) e.textContent = vals[i];
  });

  const pct = (n) => total ? `${Math.round((n / total) * 1000) / 10}%` : '0%';
  const tTotal = document.getElementById('trendTotal');
  const tResolved = document.getElementById('trendResolved');
  const tActive = document.getElementById('trendActive');
  const tCritical = document.getElementById('trendCritical');
  if (tTotal) tTotal.textContent = total ? `${total} live` : '0 live';
  if (tResolved) tResolved.textContent = pct(resolved);
  if (tActive) tActive.textContent = pct(active);
  if (tCritical) tCritical.textContent = critical ? `${critical} urgent` : 'All clear';

  const tbody = document.getElementById('recentComplaintsBody') || document.querySelector('.complaint-table tbody');
  if (!tbody) return;
  if (!data.length) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:30px;color:#64748b">No complaints found yet.</td></tr>';
    return;
  }

  tbody.innerHTML = data.slice(0, 6).map(c => {
    const ico = _catIcon(c.category);
    const prioCls = String(c.priority || 'low').toLowerCase();
    const stCls = _statusClass(c.status);
    const groupTag = c.duplicate_group_id ? ` <small style="color:#1769e0;font-weight:700">· Group (${c.affected_citizens_count || 1})</small>` : '';
    return `<tr data-id="${_esc(c.id)}" style="cursor:pointer">
      <td><strong>#${_esc(c.id)}</strong></td>
      <td><div class="issue-cell"><div class="issue-icon ${ico.cls}"><i class="fa-solid ${ico.icon}"></i></div><div><strong>${_esc(c.title)}</strong><span>${_esc(c.location)}${groupTag}</span></div></div></td>
      <td>${_esc(c.category)}</td>
      <td><span class="badge ${prioCls}">${_esc(c.priority)}</span></td>
      <td><span class="status-badge ${stCls}"><span></span>${_esc(c.status)}</span></td>
    </tr>`;
  }).join('');

  tbody.querySelectorAll('tr[data-id]').forEach(r => {
    r.addEventListener('click', () => {
      localStorage.setItem('selectedComplaintId', r.dataset.id);
      location.href = 'tracking.html';
    });
  });
}
