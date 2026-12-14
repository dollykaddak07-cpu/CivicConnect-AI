document.addEventListener('DOMContentLoaded', () => {
  const f = document.getElementById('complaintForm');
  if (f) f.addEventListener('submit', submitComplaint);

  const evidenceInput = document.getElementById('complaintEvidence');
  const evidenceFileName = document.getElementById('evidenceFileName');
  const evidencePreview = document.getElementById('evidencePreview');
  if (evidenceInput && evidenceFileName) {
    evidenceInput.addEventListener('change', () => {
      const file = evidenceInput.files && evidenceInput.files[0];
      if (file) {
        evidenceFileName.textContent = `Selected: ${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`;
        if (evidencePreview && file.type.startsWith('image/')) {
          evidencePreview.src = URL.createObjectURL(file);
          evidencePreview.style.display = 'block';
        }
      } else {
        evidenceFileName.textContent = 'No evidence selected yet (optional JPG, PNG, WEBP, GIF)';
        if (evidencePreview) evidencePreview.style.display = 'none';
      }
    });
  }
});

async function submitComplaint(e) {
  e.preventDefault();
  const title = v('complaintTitle');
  const description = v('complaintDescription');
  const locationText = v('complaintLocation');
  if (!title || !description || !locationText) {
    return alert('Please complete title, description and location.');
  }

  const b = e.target.querySelector('button[type="submit"]');
  b.disabled = true;
  b.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> AI Processing...';

  try {
    const file = document.getElementById('complaintEvidence')?.files?.[0] || null;
    let c = await CivicAPI.api('/api/complaints', {
      method: 'POST',
      body: JSON.stringify({
        title,
        description,
        location: locationText,
        latitude: num('complaintLatitude'),
        longitude: num('complaintLongitude'),
        category: v('complaintCategory'),
        evidence_name: file ? file.name : null
      })
    });

    let evidenceStatus = 'None attached';
    if (file) {
      b.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Uploading Evidence...';
      const fd = new FormData();
      fd.append('evidence_file', file);
      c = await CivicAPI.api('/api/complaints/' + encodeURIComponent(c.id) + '/evidence', {
        method: 'POST',
        body: fd
      });
      evidenceStatus = `Uploaded (${file.name})`;
    }

    localStorage.setItem('selectedComplaintId', c.id);
    const box = document.getElementById('aiResult');
    if (box) box.style.display = 'block';
    const s = document.getElementById('aiSummary');
    if (s) {
      s.innerHTML =
        `Complaint ID: <strong>#${esc(c.id)}</strong><br>` +
        `Category: <strong>${esc(c.category)}</strong><br>` +
        `Priority: <strong>${esc(c.priority)}</strong> (${c.priority_score ?? 0}/100 · SLA ${c.sla_hours ?? 168}h)<br>` +
        `Department: <strong>${esc(c.department)}</strong><br>` +
        `Language: <strong>${esc(c.language)}</strong><br>` +
        (c.translated_text ? `Authority Translation: <strong>${esc(c.translated_text)}</strong><br>` : '') +
        `AI Confidence: <strong>${c.confidence}%</strong>` +
        (c.ml_model ? `<br>ML Model: <strong>${esc(c.ml_model)}</strong><br>ML Prediction: <strong>${esc(c.ml_category || c.category)}</strong> (${esc(c.ml_confidence ?? c.confidence)}%)` : '') +
        `<br>GPS: <strong>${c.latitude != null && c.longitude != null ? `${Number(c.latitude).toFixed(5)}, ${Number(c.longitude).toFixed(5)}` : 'Manual location'}</strong>` +
        `<br>Citizen Evidence: <strong>${esc(evidenceStatus)}</strong>` +
        (c.duplicate_group_id
          ? `<br><span style="color:#d97706"><strong>⚠ Possible Duplicate Detected</strong> — linked to <strong>${esc(c.primary_complaint_id || c.duplicate_of)}</strong> (${esc(c.duplicate_score)}% similarity). Unified case: <strong>${esc(c.duplicate_group_id)}</strong> (${esc(c.affected_citizens_count || 1)} reports).</span>`
          : '<br><span style="color:#16a34a"><strong>✓ No duplicate detected</strong></span>') +
        `<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:14px">
          <a href="tracking.html" class="btn btn-primary" style="padding:10px 14px;text-decoration:none"><i class="fa-solid fa-location-dot"></i> Track Complaint #${esc(c.id)}</a>
          <button type="button" class="btn btn-secondary" id="submitAnotherBtn" style="padding:10px 14px">Submit Another</button>
        </div>`;

      document.getElementById('submitAnotherBtn')?.addEventListener('click', () => {
        document.getElementById('complaintForm')?.reset();
        const fn = document.getElementById('evidenceFileName');
        if (fn) fn.textContent = 'No evidence selected yet (optional JPG, PNG, WEBP, GIF)';
        const pv = document.getElementById('evidencePreview');
        if (pv) pv.style.display = 'none';
        if (box) box.style.display = 'none';
        b.disabled = false;
        b.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Submit Complaint';
      });
    }

    b.disabled = false;
    b.innerHTML = '<i class="fa-solid fa-check"></i> Submitted Successfully';
  } catch (err) {
    alert(err.message || 'Backend connection failed. Start the server, then try again.');
    b.disabled = false;
    b.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Submit Complaint';
  }
}

function v(id) { return document.getElementById(id)?.value.trim() || ''; }
function num(id) { const x = parseFloat(document.getElementById(id)?.value); return Number.isFinite(x) ? x : null; }
function esc(v) { return String(v ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[m])); }
