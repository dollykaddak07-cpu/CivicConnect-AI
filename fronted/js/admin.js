document.addEventListener('DOMContentLoaded', async () => {
  const idEl = document.getElementById('adminComplaintId');
  const selectEl = document.getElementById('adminComplaintSelect');
  const statusEl = document.getElementById('adminStatus');
  const remarkEl = document.getElementById('adminRemark');
  const out = document.getElementById('adminResult');
  const file = document.getElementById('resolutionFile');
  const fileName = document.getElementById('resolutionFileName');
  const preview = document.getElementById('resolutionPreview');

  const notifBtn = document.getElementById('adminNotificationBtn');
  if (notifBtn && CivicAPI.initNotifications) {
    CivicAPI.initNotifications(notifBtn);
  }

  file?.addEventListener('change', () => {
    if (file.files[0]) {
      fileName.textContent = `${file.files[0].name} (${Math.max(1, Math.round(file.files[0].size / 1024))} KB)`;
      if (file.files[0].type.startsWith('image/')) {
        preview.src = URL.createObjectURL(file.files[0]);
        preview.hidden = false;
      } else {
        preview.hidden = true;
      }
    }
  });

  async function refreshOperations() {
    try {
      const [complaints, sla, health] = await Promise.all([
        CivicAPI.api('/api/complaints'),
        CivicAPI.api('/api/advanced/sla'),
        CivicAPI.api('/api/health')
      ]);

      const rows = Array.isArray(complaints) ? complaints : [];
      const slaRows = Array.isArray(sla) ? sla : [];
      const depts = {};
      rows.forEach(c => {
        const d = c.department || 'Municipal Corporation';
        if (!depts[d]) depts[d] = { assigned: 0, active: 0, resolved: 0 };
        depts[d].assigned++;
        if (c.status === 'Resolved' || c.status === 'Closed') depts[d].resolved++;
        else if (c.status !== 'Rejected') depts[d].active++;
      });

      const breachedOrEscalated = slaRows.filter(x => x.sla_breached || x.escalated).length;
      const totalActiveSla = slaRows.length;
      const onTimePct = totalActiveSla
        ? Math.round(((totalActiveSla - slaRows.filter(x => x.sla_breached).length) / totalActiveSla) * 100)
        : 100;

      setText('adminTotalCases', rows.length);
      setText('adminDeptCount', Object.keys(depts).length);
      setText('adminSlaRate', `${onTimePct}%`);
      setText('adminEscalatedCount', breachedOrEscalated);
      setText('adminUpdatedAt', 'Live · ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));

      const deptBody = document.getElementById('adminDeptTableBody');
      if (deptBody) {
        const entries = Object.entries(depts).sort((a, b) => b[1].assigned - a[1].assigned);
        deptBody.innerHTML = entries.length
          ? entries.map(([name, d]) => {
              const rate = d.assigned ? Math.round((d.resolved / d.assigned) * 100) : 0;
              return `<tr>
                <td><strong>${esc(name)}</strong></td>
                <td>${d.assigned}</td>
                <td>${d.active}</td>
                <td>${d.resolved}</td>
                <td><span class="admin-pill">${rate}%</span></td>
              </tr>`;
            }).join('')
          : '<tr><td colspan="5" style="text-align:center;padding:24px;color:#64748b">No complaint workload yet.</td></tr>';
      }

      const ml = health.ml_model || {};
      setText('healthDb', `${health.database || 'SQLite'} · Operational (${rows.length} cases)`);
      setText('healthMl', ml.ready ? `Online · ${ml.test_accuracy ?? 100}% test acc (${ml.dataset_rows || 0} rows)` : 'Fallback rule engine');
      setText('healthLang', 'Operational · English, Hindi, Marathi + Translation');
      setText('healthProof', `${health.resolution_proof === 'online' ? 'Operational' : 'Offline'} · Image & Video Validation`);

      if (selectEl) {
        const current = idEl.value.trim();
        selectEl.innerHTML = '<option value="">Quick-select a complaint from the live queue…</option>' +
          rows.map(c => `<option value="${esc(c.id)}">#${esc(c.id)} · ${esc(c.title)} [${esc(c.status)} · ${esc(c.department)}]</option>`).join('');
        if (current && rows.some(c => c.id === current)) selectEl.value = current;
      }
    } catch (e) {
      setText('adminUpdatedAt', 'Offline');
    }
  }

  async function loadCaseById(id, silent = false) {
    const normalized = String(id || '').trim().toUpperCase();
    if (!normalized) {
      if (!silent) {
        out.textContent = 'Enter a complaint ID.';
        out.className = 'muted error-text';
      }
      return;
    }
    try {
      const c = await CivicAPI.api('/api/complaints/' + encodeURIComponent(normalized));
      idEl.value = c.id;
      if (selectEl) selectEl.value = c.id;
      if (statusEl && Array.from(statusEl.options).some(o => o.value === c.status)) {
        statusEl.value = c.status;
      }
      renderCase(c);
      if (!silent) {
        out.textContent = `Loaded ${c.id}.`;
        out.className = 'muted success-text';
      }
    } catch (e) {
      if (silent) {
        localStorage.removeItem('selectedComplaintId');
      } else {
        out.textContent = 'Complaint not found.';
        out.className = 'muted error-text';
      }
    }
  }

  selectEl?.addEventListener('change', () => {
    if (selectEl.value) loadCaseById(selectEl.value);
  });

  idEl?.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      loadCaseById(idEl.value);
    }
  });

  document.getElementById('loadComplaint')?.addEventListener('click', () => {
    loadCaseById(idEl.value);
  });

  document.getElementById('adminUpdate')?.addEventListener('click', async () => {
    const id = idEl.value.trim().toUpperCase();
    if (!id) { out.textContent = 'Enter a complaint ID.'; out.className = 'muted error-text'; return; }
    try {
      const c = await CivicAPI.api('/api/complaints/' + encodeURIComponent(id) + '/status', {
        method: 'PATCH',
        body: JSON.stringify({ status: statusEl.value, remark: remarkEl.value.trim() })
      });
      renderCase(c);
      out.textContent = `Updated ${c.id} → ${c.status}`;
      out.className = 'muted success-text';
      await refreshOperations();
    } catch (e) {
      out.textContent = e.message || 'Complaint not found or backend is offline.';
      out.className = 'muted error-text';
    }
  });

  document.getElementById('submitResolution')?.addEventListener('click', async () => {
    const id = idEl.value.trim().toUpperCase();
    if (!id) { out.textContent = 'Enter a complaint ID first.'; out.className = 'muted error-text'; return; }
    if (!file?.files?.[0]) { out.textContent = 'Please select a resolution photo or video.'; out.className = 'muted error-text'; return; }
    const fd = new FormData();
    fd.append('resolution_file', file.files[0]);
    fd.append('resolution_remark', document.getElementById('resolutionRemark').value.trim());
    fd.append('resolved_by', document.getElementById('resolvedBy').value.trim() || 'Government Officer');
    try {
      out.textContent = 'Uploading proof and validating resolution evidence...';
      out.className = 'muted';
      const c = await CivicAPI.api('/api/complaints/' + encodeURIComponent(id) + '/resolution', { method: 'POST', body: fd });
      renderCase(c);
      out.textContent = `Resolution proof submitted. ${c.id} is waiting for citizen verification.`;
      out.className = 'muted success-text';
      await refreshOperations();
    } catch (e) {
      out.textContent = e.message || 'Resolution upload failed.';
      out.className = 'muted error-text';
    }
  });

  function renderCase(c) {
    const box = document.getElementById('caseSummary');
    if (!box) return;
    const group = c.duplicate_group_id
      ? `<div class="group-admin-banner"><strong>Unified Civic Issue</strong><span>Primary case: ${esc(c.primary_complaint_id || c.id)} · Affected citizen reports: ${c.affected_citizens_count || 1}</span><small>Any government status action on this related case is automatically shared with the complaint group.</small></div>`
      : '';
    const translation = c.translated_text
      ? `<div style="margin-top:8px;padding:8px 10px;border-radius:9px;background:#eef6ff;color:#174574;font-size:11px"><strong>Authority Translation:</strong> ${esc(c.translated_text)}</div>`
      : '';
    const citizenEv = c.evidence_url
      ? `<div style="margin-top:10px"><small style="display:block;color:#64748b;margin-bottom:4px">Citizen-submitted evidence:</small><img src="${esc(CivicAPI.mediaUrl ? CivicAPI.mediaUrl(c.evidence_url) : c.evidence_url)}" alt="Citizen evidence" style="max-height:130px;border-radius:10px;border:1px solid #dbe5f1"></div>`
      : '';
    box.innerHTML = `<div class="case-head"><div><span class="panel-eyebrow">CASE ${esc(c.id)}</span><h3>${esc(c.title)}</h3><p>${esc(c.description)}</p>${translation}${citizenEv}</div><span class="case-status">${esc(c.status)}</span></div><div class="case-meta"><span><b>Department</b>${esc(c.department)}</span><span><b>Priority</b>${esc(c.priority)} (${c.priority_score ?? 0}/100)</span><span><b>Category</b>${esc(c.category)}</span><span><b>AI Confidence</b>${c.confidence}%</span></div>${group}${c.resolution_photo || c.resolution_video ? `<div class="proof-mini"><strong>Resolution proof submitted</strong><span>AI relevance: ${c.resolution_confidence || 0}% · By ${esc(c.resolved_by || 'Officer')}</span></div>` : ''}`;
  }

  function setText(id, v) { const el = document.getElementById(id); if (el) el.textContent = v; }
  function esc(v) { return String(v ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[m])); }

  await refreshOperations();
  const saved = localStorage.getItem('selectedComplaintId');
  if (saved) {
    loadCaseById(saved, true);
  }
});
