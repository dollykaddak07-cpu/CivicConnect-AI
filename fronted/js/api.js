const API_BASE = window.location.origin.includes(':8000') ? '' : 'http://127.0.0.1:8000';
async function api(path, options={}){
  const request = {...options};
  const isFormData = request.body instanceof FormData;
  request.headers = {...(options.headers || {})};
  // Do not set Content-Type for FormData: the browser must add the multipart boundary.
  if (!isFormData && request.body !== undefined && !request.headers['Content-Type']) {
    request.headers['Content-Type'] = 'application/json';
  }
  const r = await fetch(API_BASE + path, request);
  if(!r.ok) throw new Error(await r.text() || `HTTP ${r.status}`);
  return r.json();
}

function _escNotif(v){
  return String(v ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));
}

async function initNotifications(buttonEl){
  if(!buttonEl) return;
  let badge = buttonEl.querySelector('.notification-count');
  if(!badge){
    badge = document.createElement('span');
    badge.className = 'notification-count';
    badge.textContent = '0';
    buttonEl.style.position = 'relative';
    buttonEl.appendChild(badge);
  }

  let panel = document.getElementById('ccNotifPopover');
  if(!panel){
    panel = document.createElement('div');
    panel.id = 'ccNotifPopover';
    panel.style.cssText = 'position:fixed;top:68px;right:12px;width:min(360px,calc(100vw - 24px));max-height:70vh;overflow:auto;background:#fff;border:1px solid #dbe5f1;border-radius:16px;box-shadow:0 22px 55px rgba(7,27,52,.22);z-index:2147483002;display:none;padding:12px;font-family:Inter,system-ui,sans-serif;color:#10233f';
    document.body.appendChild(panel);
  }

  async function refresh(){
    try{
      const rows = await api('/api/advanced/notifications');
      const unread = rows.filter(x => !x.is_read).length;
      badge.textContent = String(unread);
      badge.style.display = unread > 0 ? 'grid' : 'none';
      panel.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;padding:4px 4px 10px;border-bottom:1px solid #eef2f7;margin-bottom:8px"><strong style="font-size:13px">Live Notifications</strong><span style="font-size:11px;color:#64748b">${unread} unread</span></div>` +
        (rows.length ? rows.slice(0, 12).map(n => `
          <div data-nid="${n.id}" data-cid="${_escNotif(n.complaint_id)}" style="padding:10px;border-radius:10px;margin-bottom:6px;cursor:pointer;border:1px solid ${n.is_read?'#eef2f7':'#cfe0f7'};background:${n.is_read?'#fafcff':'#f2f7ff'}">
            <div style="display:flex;justify-content:space-between;gap:8px;align-items:center">
              <strong style="font-size:12px;color:#0f2948">${_escNotif(n.title)}</strong>
              ${n.is_read ? '' : '<span style="font-size:9px;background:#1769e0;color:#fff;padding:2px 6px;border-radius:99px;font-weight:700">NEW</span>'}
            </div>
            <div style="font-size:11px;color:#52637a;margin-top:3px;line-height:1.4">${_escNotif(n.message)}</div>
            <div style="font-size:10px;color:#8a99aa;margin-top:4px">${_escNotif(n.created_at)}</div>
          </div>`).join('') : '<div style="padding:20px;text-align:center;font-size:12px;color:#64748b">No notifications yet.</div>');

      panel.querySelectorAll('[data-nid]').forEach(card => {
        card.addEventListener('click', async () => {
          const nid = card.dataset.nid;
          const cid = card.dataset.cid;
          try { await api('/api/advanced/notifications/' + encodeURIComponent(nid) + '/read', {method:'POST'}); } catch(_){}
          if(cid){
            localStorage.setItem('selectedComplaintId', cid);
            location.href = 'tracking.html';
          } else {
            refresh();
          }
        });
      });
    }catch(_){
      badge.textContent = '0';
      badge.style.display = 'none';
    }
  }

  buttonEl.addEventListener('click', (ev) => {
    ev.stopPropagation();
    const open = panel.style.display === 'block';
    panel.style.display = open ? 'none' : 'block';
    if(!open) refresh();
  });
  document.addEventListener('click', (ev) => {
    if(panel.style.display === 'block' && !panel.contains(ev.target) && !buttonEl.contains(ev.target)){
      panel.style.display = 'none';
    }
  });
  await refresh();
}

function mediaUrl(path){
  if(!path) return '';
  if(/^https?:\/\//i.test(path)) return path;
  return API_BASE + (path.startsWith('/') ? path : '/' + path);
}

window.CivicAPI={api,base:API_BASE,mediaUrl,initNotifications};
