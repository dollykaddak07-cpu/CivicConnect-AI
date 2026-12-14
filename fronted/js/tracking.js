let trackingMapInstance = null;

document.addEventListener('DOMContentLoaded', async () => {
  await populateComplaintPicker();

  const sel = document.getElementById('trackSelect');
  const lookupBtn = document.getElementById('trackLookupBtn');
  const lookupInput = document.getElementById('trackLookupInput');

  if (sel) {
    sel.addEventListener('change', () => {
      if (sel.value) loadComplaint(sel.value);
    });
  }

  if (lookupBtn && lookupInput) {
    const doLookup = () => {
      const id = lookupInput.value.trim().toUpperCase();
      if (id) loadComplaint(id);
    };
    lookupBtn.addEventListener('click', doLookup);
    lookupInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); doLookup(); }
    });
  }

  const initialId = localStorage.getItem('selectedComplaintId');
  await loadComplaint(initialId, true);
});

async function populateComplaintPicker() {
  const sel = document.getElementById('trackSelect');
  if (!sel) return;
  try {
    const list = await CivicAPI.api('/api/complaints');
    if (Array.isArray(list) && list.length) {
      sel.innerHTML = list.map(c =>
        `<option value="${esc(c.id)}">#${esc(c.id)} — ${esc(c.title)} (${esc(c.status)})</option>`
      ).join('');
      const saved = localStorage.getItem('selectedComplaintId');
      if (saved && list.some(c => c.id === saved)) sel.value = saved;
    } else {
      sel.innerHTML = '<option value="">No complaints available</option>';
    }
  } catch (_) {
    sel.innerHTML = '<option value="">Unable to load complaints</option>';
  }
}

async function loadComplaint(id, fallbackIfMissing = false) {
  try {
    let data;
    try {
      data = await CivicAPI.api(id ? '/api/complaints/' + encodeURIComponent(id) : '/api/complaints');
    } catch (firstErr) {
      if (id && fallbackIfMissing) {
        localStorage.removeItem('selectedComplaintId');
        data = await CivicAPI.api('/api/complaints');
      } else {
        throw firstErr;
      }
    }
    const x = Array.isArray(data) ? data[0] : data;
    if (!x) throw new Error('Complaint not found');

    localStorage.setItem('selectedComplaintId', x.id);
    const sel = document.getElementById('trackSelect');
    if (sel && Array.from(sel.options).some(o => o.value === x.id)) sel.value = x.id;
    const lookupInput = document.getElementById('trackLookupInput');
    if (lookupInput) lookupInput.value = x.id;

    setText('trackingId', 'Complaint #' + x.id);
    setText('trackingTitle', x.title);
    const l = document.getElementById('trackingLocation');
    if (l) l.innerHTML = '<i class="fa-solid fa-location-dot"></i> ' + esc(x.location);
    setText('trackingDescription', x.description || '');

    const tr = document.getElementById('trackingTranslation');
    if (tr) {
      if (x.translated_text) {
        tr.style.display = 'block';
        tr.innerHTML = `<strong><i class="fa-solid fa-language"></i> Authority Translation:</strong> ${esc(x.translated_text)}`;
      } else {
        tr.style.display = 'none';
      }
    }

    renderHeroStatus(x);

    setText('detailCategory', x.category);
    setText('detailPriority', x.priority);
    setText('detailDepartment', x.department);
    setText('detailConfidence', (x.confidence ?? 0) + '%');
    setText('detailSla', `${x.priority_score ?? 0}/100 · ${x.sla_hours ?? 168}h${x.escalated ? ' (Escalated)' : ''}`);
    setText('detailLanguage', x.language || 'English');

    const i = document.getElementById('aiInsight');
    if (i) {
      i.innerHTML = `AI classified this complaint as <strong>${esc(x.category)}</strong> with <strong>${x.confidence}%</strong> confidence and routed it to <strong>${esc(x.department)}</strong>.` +
        (x.ml_model ? ` <br><small style="color:#475569">Model: ${esc(x.ml_model)} (${esc(x.ml_confidence ?? x.confidence)}%)</small>` : '');
      if (x.duplicate_group_id) {
        i.innerHTML += `<div style="margin-top:12px;padding:12px 14px;border-radius:12px;background:rgba(245,158,11,.10);border:1px solid rgba(245,158,11,.30)"><strong>⚠ Unified Duplicate Issue</strong><br>This complaint is linked to <strong>${esc(x.primary_complaint_id || x.duplicate_of)}</strong>${x.duplicate_score ? ` with <strong>${esc(x.duplicate_score)}% similarity</strong>` : ''}.<br><small>Unified Case: ${esc(x.duplicate_group_id)} · Affected reports: ${esc(x.affected_citizens_count || 1)}</small></div>`;
      }
    }

    renderCitizenEvidence(x);

    let auditRows = [];
    try {
      auditRows = await CivicAPI.api('/api/advanced/audit/' + encodeURIComponent(x.id));
    } catch (_) {}

    renderTimeline(x, auditRows);
    renderProof(x);
    renderMap(x);
  } catch (e) {
    setText('trackingId', 'Complaint Lookup');
    setText('trackingTitle', 'Complaint not found');
    setText('trackingDescription', 'Check the complaint ID or choose an active complaint from the dropdown above.');
    setText('trackingStatusText', 'Not Found');
  }
}

function renderHeroStatus(c) {
  const iconEl = document.getElementById('trackingStatusIcon');
  const textEl = document.getElementById('trackingStatusText');
  const map = {
    'Pending': { icon: 'fa-clock', text: 'Pending Authority Review' },
    'In Progress': { icon: 'fa-spinner', text: 'Currently In Progress' },
    'Resolution Submitted': { icon: 'fa-camera', text: 'Resolution Submitted' },
    'Citizen Verification': { icon: 'fa-user-check', text: 'Awaiting Citizen Verification' },
    'Resolved': { icon: 'fa-circle-check', text: 'Resolved' },
    'Closed': { icon: 'fa-circle-check', text: 'Verified & Closed' },
    'Reopened': { icon: 'fa-rotate-left', text: 'Reopened by Citizen' },
    'Rejected': { icon: 'fa-ban', text: 'Rejected' }
  };
  const info = map[c.status] || { icon: 'fa-circle-info', text: c.status || 'Unknown' };
  if (iconEl) iconEl.className = 'fa-solid ' + info.icon;
  if (textEl) textEl.textContent = info.text + (c.escalated ? ' · Escalated' : '');
}

function renderCitizenEvidence(c) {
  const panel = document.getElementById('citizenEvidencePanel');
  const body = document.getElementById('citizenEvidenceBody');
  if (!panel || !body) return;
  if (!c.evidence_url && !c.evidence_name) {
    panel.style.display = 'none';
    return;
  }
  panel.style.display = 'block';
  if (c.evidence_url) {
    const evSrc = CivicAPI.mediaUrl ? CivicAPI.mediaUrl(c.evidence_url) : c.evidence_url;
    body.innerHTML = `<img src="${esc(evSrc)}" alt="Citizen complaint evidence" style="width:100%;max-height:240px;object-fit:cover;border-radius:12px;border:1px solid #e2e8ef"><small class="muted" style="display:block;margin-top:6px">${esc(c.evidence_name || 'Uploaded photo')}</small>`;
  } else {
    body.innerHTML = `<p class="muted" style="font-size:12px">Attached file reference: <strong>${esc(c.evidence_name)}</strong></p>`;
  }
}

function renderTimeline(c, auditRows = []) {
  const box = document.getElementById('timeline');
  if (!box) return;
  const status = c.status;
  const order = ['Complaint Submitted', 'AI Processing', 'Department Assigned', 'Officer Review', 'Resolution Proof', 'Citizen Verification', 'Closed'];
  const active = ({
    Pending: 2,
    'In Progress': 4,
    'Resolution Submitted': 5,
    'Citizen Verification': 6,
    Resolved: 7,
    Closed: 7,
    Reopened: 4,
    Rejected: 4
  })[status] || 2;

  const latestTime = (keywords) => {
    const match = auditRows.find(a => keywords.some(k => String(a.action || '').toLowerCase().includes(k)));
    return match ? match.created_at : '';
  };

  const times = {
    'Complaint Submitted': c.created_at || '',
    'AI Processing': c.created_at || '',
    'Department Assigned': c.created_at || '',
    'Officer Review': latestTime(['status', 'escalation']) || (active >= 4 ? c.updated_at : ''),
    'Resolution Proof': c.resolution_date || latestTime(['resolution proof', 'shared resolution']),
    'Citizen Verification': latestTime(['citizen verification']),
    'Closed': c.closed_at || ''
  };

  box.innerHTML = order.map((name, i) => {
    const done = i < active - 1 || (status === 'Closed' || status === 'Resolved');
    const current = (i === active - 1 && status !== 'Closed' && status !== 'Resolved');
    const timeStr = times[name] ? `<span class="timeline-time">${esc(times[name])}</span>` : '';
    return `<div class="timeline-item ${done ? 'completed' : ''} ${current ? 'active' : ''}">
      <div class="timeline-icon"><i class="fa-solid ${done ? 'fa-check' : current ? 'fa-spinner' : 'fa-clock'}"></i></div>
      <div class="timeline-content"><h3>${name}</h3><p>${esc(timelineText(name, c))}</p>${timeStr}</div>
    </div>`;
  }).join('');
}

function timelineText(n, c) {
  const m = {
    'Complaint Submitted': 'Complaint received from citizen.',
    'AI Processing': 'Language (' + (c.language || 'English') + '), category and priority analysis completed.',
    'Department Assigned': 'Assigned to ' + c.department + '.',
    'Officer Review': c.status === 'Pending' ? 'Waiting for authority review.' : (c.remark ? 'Officer remark: ' + c.remark : 'Authority is processing the complaint.'),
    'Resolution Proof': c.resolution_photo || c.resolution_video ? 'Government resolution evidence uploaded.' : 'Officer must upload proof after completing the work.',
    'Citizen Verification': c.citizen_decision === 'confirmed' ? 'Citizen confirmed the resolution.' : c.citizen_decision === 'rejected' ? 'Citizen rejected the resolution and reopened the case.' : 'Waiting for citizen confirmation.',
    'Closed': 'Complaint officially closed after citizen confirmation.'
  };
  return m[n];
}

function renderProof(c) {
  const panel = document.getElementById('resolutionProof');
  if (!panel) return;
  if (!c.resolution_photo && !c.resolution_video) {
    panel.innerHTML = '<div class="proof-empty"><i class="fa-solid fa-camera"></i><div><strong>Resolution proof not submitted yet</strong><p>The government authority will upload photo/video evidence after resolving the issue.</p></div></div>';
    return;
  }
  const videoUrl = CivicAPI.mediaUrl ? CivicAPI.mediaUrl(c.resolution_video) : c.resolution_video;
  const photoUrl = CivicAPI.mediaUrl ? CivicAPI.mediaUrl(c.resolution_photo) : c.resolution_photo;
  const media = c.resolution_video
    ? `<video controls src="${esc(videoUrl)}"></video>`
    : `<img src="${esc(photoUrl)}" alt="Government resolution proof">`;
  panel.innerHTML = `<div class="proof-title"><div><span class="panel-eyebrow">GOVERNMENT EVIDENCE</span><h2>Resolution Proof</h2></div><span class="proof-score">AI relevance ${c.resolution_confidence || 0}%</span></div><div class="before-after"><div><label>Resolution Evidence</label>${media}</div><div class="proof-copy"><h3>${esc(c.resolution_remark || 'Issue marked as resolved by the authority.')}</h3><p><b>Submitted by:</b> ${esc(c.resolved_by || 'Government Officer')}</p><p><b>Submitted on:</b> ${esc(c.resolution_date || '')}</p><p class="proof-note"><i class="fa-solid fa-shield-check"></i> Evidence has been received and is ready for citizen verification.</p></div></div>${c.status === 'Citizen Verification' ? `<div class="citizen-verify"><h3>Has your issue actually been resolved?</h3><p>Review the government proof above and confirm whether the work is complete.</p><div><button class="verify-btn yes" id="confirmResolution"><i class="fa-solid fa-check"></i> Yes, Issue Is Resolved</button><button class="verify-btn no" id="rejectResolution"><i class="fa-solid fa-rotate-left"></i> No, Reopen Complaint</button></div><div id="feedbackBox"></div></div>` : ''}`;
  document.getElementById('confirmResolution')?.addEventListener('click', () => feedbackForm('confirmed', c));
  document.getElementById('rejectResolution')?.addEventListener('click', () => feedbackForm('rejected', c));
}

function feedbackForm(decision, c) {
  const b = document.getElementById('feedbackBox');
  b.innerHTML = `<div class="feedback-form"><textarea id="citizenFeedback" placeholder="${decision === 'confirmed' ? 'Optional feedback about the completed work...' : 'Tell the authority what is still unresolved...'}"></textarea>${decision === 'confirmed' ? '<select id="citizenRating"><option value="">Rate resolution (optional)</option><option value="5">★★★★★ Excellent</option><option value="4">★★★★ Very Good</option><option value="3">★★★ Good</option><option value="2">★★ Needs Improvement</option><option value="1">★ Not Satisfactory</option></select>' : ''}<button class="btn btn-primary" id="sendFeedback">Submit ${decision === 'confirmed' ? 'Confirmation' : 'Reopen Request'}</button></div>`;
  document.getElementById('sendFeedback').onclick = async () => {
    try {
      const rating = document.getElementById('citizenRating')?.value;
      await CivicAPI.api('/api/complaints/' + encodeURIComponent(c.id) + '/citizen-feedback', {
        method: 'POST',
        body: JSON.stringify({
          decision,
          feedback: document.getElementById('citizenFeedback').value,
          rating: rating ? Number(rating) : null
        })
      });
      await populateComplaintPicker();
      await loadComplaint(c.id);
    } catch (e) {
      b.insertAdjacentHTML('beforeend', '<p class="error-text">Unable to submit feedback.</p>');
    }
  };
}

function renderMap(c) {
  const el = document.getElementById('trackingMap');
  if (!el) return;
  if (trackingMapInstance) {
    trackingMapInstance.remove();
    trackingMapInstance = null;
  }
  if (c.latitude == null || c.longitude == null || typeof L === 'undefined') {
    el.innerHTML = `<div style="height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px;text-align:center;background:#f8fafc;color:#475569;font-size:12px"><i class="fa-solid fa-map-pin" style="font-size:22px;color:#1769e0;margin-bottom:8px"></i><strong>${esc(c.location || 'Manual Location')}</strong><span style="margin-top:4px;color:#64748b">No GPS coordinates were attached to this report.</span></div>`;
    return;
  }
  el.innerHTML = '';
  trackingMapInstance = L.map(el).setView([c.latitude, c.longitude], 16);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap contributors' }).addTo(trackingMapInstance);
  L.marker([c.latitude, c.longitude]).addTo(trackingMapInstance).bindPopup(`<b>${esc(c.id)}</b><br>${esc(c.title)}`).openPopup();
}

function setText(id, v) { const e = document.getElementById(id); if (e) e.textContent = v; }
function esc(v) { return String(v ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[m])); }
