let activeFilter = 'all';

document.addEventListener('DOMContentLoaded', async () => {
  document.querySelectorAll('.filter-btn').forEach(b => {
    b.onclick = () => {
      document.querySelectorAll('.filter-btn').forEach(x => {
        x.classList.remove('active-filter');
        x.style.background = '';
        x.style.color = '#667085';
      });
      b.classList.add('active-filter');
      b.style.background = '#eaf2ff';
      b.style.color = '#173b70';
      activeFilter = b.dataset.filter || 'all';
      render(activeFilter);
    };
  });

  const search = document.getElementById('complaintSearch');
  if (search) {
    search.addEventListener('input', () => render(activeFilter));
  }

  try {
    window.liveComplaints = await CivicAPI.api('/api/complaints');
    render('all');
  } catch (e) {
    window.liveComplaints = [];
    render('all');
  }
});

function render(filter = 'all') {
  const tb = document.querySelector('#complaintsTable tbody');
  if (!tb) return;
  const q = (document.getElementById('complaintSearch')?.value || '').trim().toLowerCase();
  let a = window.liveComplaints || [];
  if (filter !== 'all') a = a.filter(c => key(c.status) === filter);
  if (q) {
    a = a.filter(c =>
      [c.id, c.title, c.location, c.category, c.department, c.status, c.priority]
        .some(val => String(val || '').toLowerCase().includes(q))
    );
  }

  tb.innerHTML = a.length
    ? a.map(c => {
        const groupInfo = c.duplicate_group_id
          ? ` · Group (${c.affected_citizens_count || 1} reports)`
          : '';
        return `<tr data-id="${esc(c.id)}" style="cursor:pointer">
          <td><strong>#${esc(c.id)}</strong></td>
          <td><div class="issue-cell"><div class="issue-icon"><i class="fa-solid ${icon(c.category)}"></i></div><div><strong>${esc(c.title)}</strong><span>${esc(c.location)}${esc(groupInfo)}</span></div></div></td>
          <td>${esc(c.category)}</td>
          <td><span class="badge ${String(c.priority || 'low').toLowerCase()}">${esc(c.priority)}</span></td>
          <td>${esc(c.department)}</td>
          <td><span class="status-badge ${statusClass(c.status)}"><span></span>${esc(c.status)}</span></td>
        </tr>`;
      }).join('')
    : `<tr><td colspan="6" style="text-align:center;padding:50px">No complaints match your filter.</td></tr>`;

  tb.querySelectorAll('tr[data-id]').forEach(r => {
    r.onclick = () => {
      localStorage.setItem('selectedComplaintId', r.dataset.id);
      location.href = 'tracking.html';
    };
  });
}

function key(s) {
  if (s === 'In Progress' || s === 'Resolution Submitted') return 'progress';
  if (s === 'Citizen Verification') return 'verification';
  if (s === 'Resolved' || s === 'Closed') return 'resolved';
  if (s === 'Reopened') return 'reopened';
  return String(s || '').toLowerCase();
}

function statusClass(s) {
  if (s === 'Resolved' || s === 'Closed') return 'resolved';
  if (s === 'In Progress' || s === 'Resolution Submitted' || s === 'Citizen Verification') return 'progress';
  return 'pending';
}

function icon(c) {
  return /water/i.test(c) ? 'fa-droplet'
    : /electric/i.test(c) ? 'fa-lightbulb'
    : /sanitation|waste/i.test(c) ? 'fa-trash'
    : /road|infrastructure/i.test(c) ? 'fa-road'
    : 'fa-circle-exclamation';
}

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[m]));
}
