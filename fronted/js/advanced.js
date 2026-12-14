async function loadMLModel(){
  try{
    const m=await CivicAPI.api('/api/ml/info');
    const set=(id,v)=>{const el=document.getElementById(id);if(el)el.textContent=v};
    set('mlModelName',m.model||'—');
    set('mlDatasetRows',m.dataset_rows||0);
    set('mlAccuracy',(m.test_accuracy||0)+'%');
    set('mlF1',(m.weighted_f1||0)+'%');
    set('mlTestRows',m.test_rows||0);
  }catch(e){
    const el=document.getElementById('mlModelName'); if(el)el.textContent='Model unavailable';
  }
}

async function predictMLComplaint(){
  const input=document.getElementById('mlTestText'), out=document.getElementById('mlPredictionResult'), btn=document.getElementById('mlPredictBtn');
  if(!input||!out)return; const text=input.value.trim(); if(!text){out.textContent='Enter a complaint first.';return;}
  btn.disabled=true; btn.textContent='Predicting…'; out.className='ml-prediction-result loading'; out.textContent='Running the trained ML model…';
  try{
    const r=await CivicAPI.api('/api/ml/predict',{method:'POST',body:JSON.stringify({text})});
    const ranked=Object.entries(r.probabilities||{}).sort((a,b)=>b[1]-a[1]).slice(0,3);
    out.className='ml-prediction-result success';
    out.innerHTML=`<span>MODEL PREDICTION</span><strong>${esc(r.category)}</strong><b>${r.confidence}% confidence</b><small>${esc(r.model)}</small><div class="ml-probabilities">${ranked.map(([k,v])=>`<i><em>${esc(k)}</em><em>${v}%</em></i>`).join('')}</div>`;
  }catch(e){out.className='ml-prediction-result error';out.textContent='Prediction failed. Please try again.';}
  btn.disabled=false; btn.textContent='Predict Category';
}

let advMap=null, markers=[], priorityChart=null, deptChart=null, allComplaints=[];
const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));

function openCaseTracking(id){
  localStorage.setItem('selectedComplaintId', id);
  location.href='tracking.html';
}

async function loadAdvanced(){
  const [complaints,insights,sla,notifs]=await Promise.all([
    CivicAPI.api('/api/complaints'),
    CivicAPI.api('/api/advanced/insights'),
    CivicAPI.api('/api/advanced/sla'),
    CivicAPI.api('/api/advanced/notifications')
  ]);
  allComplaints=complaints;
  document.getElementById('heroTotal').textContent=complaints.length;
  document.getElementById('activeCases').textContent=insights.active;
  document.getElementById('avgPriority').textContent=insights.avg_priority_score+'/100';
  const risks=sla.filter(x=>x.sla_breached||(!x.sla_breached&&x.hours_remaining!==null&&x.hours_remaining<8)).length;
  document.getElementById('slaRisk').textContent=risks;
  document.getElementById('escalated').textContent=complaints.filter(x=>x.escalated).length;
  const ratings=complaints.filter(x=>x.citizen_rating).map(x=>x.citizen_rating);
  document.getElementById('trustScore').textContent=ratings.length?(ratings.reduce((a,b)=>a+b,0)/ratings.length).toFixed(1)+'/5':'—';
  document.getElementById('insightText').textContent=insights.insight;
  document.getElementById('topCategory').textContent=insights.top_category;
  document.getElementById('topDepartment').textContent=insights.top_department;
  document.getElementById('topZone').textContent=insights.top_zone;
  renderMap(); renderSla(sla); renderCharts(); fillAuditSelect();
  await Promise.all([loadAudit(), loadDuplicateFeed(), loadDuplicateGroups()]);
  renderNotifications(notifs);
}

function renderNotifications(rows){
  const el=document.getElementById('notificationList');
  if(!el)return;
  el.innerHTML=rows.length
    ? rows.slice(0,10).map(x=>`<div class="notification-card ${x.is_read?'':'unread'}" data-nid="${x.id}" data-cid="${esc(x.complaint_id)}" style="cursor:pointer" title="Click to mark as read"><b>${esc(x.title)}</b><p>${esc(x.message)}</p><small>${esc(x.created_at)} · ${x.is_read?'Read':'New (click to mark read)'}</small></div>`).join('')
    : '<div class="empty-state">No notifications yet.</div>';
  el.querySelectorAll('.notification-card[data-nid]').forEach(card=>{
    card.addEventListener('click', async ()=>{
      const nid=card.dataset.nid;
      try{
        await CivicAPI.api('/api/advanced/notifications/'+encodeURIComponent(nid)+'/read',{method:'POST'});
        card.classList.remove('unread');
        const sm=card.querySelector('small');
        if(sm) sm.textContent=sm.textContent.replace(/New.*$/,'Read');
      }catch(_){}
    });
  });
}

function renderMap(){
  if(!window.L)return;
  if(!advMap){
    advMap=L.map('advancedMap').setView([20.5937,78.9629],13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(advMap);
  }
  markers.forEach(m=>advMap.removeLayer(m));
  markers=[];
  const f=document.getElementById('mapFilter').value;
  allComplaints.filter(x=>x.latitude!=null&&x.longitude!=null&&(f==='All'||x.category===f)).forEach(x=>{
    const color=x.priority==='Critical'?'red':x.priority==='Medium'?'orange':'green';
    const m=L.circleMarker([x.latitude,x.longitude],{radius:9,color,fillColor:color,fillOpacity:.7,weight:2}).addTo(advMap)
      .bindPopup(`<b>${esc(x.id)}</b><br>${esc(x.title)}<br><small>${esc(x.category)} • ${esc(x.status)}</small>`);
    markers.push(m);
  });
}

function renderSla(rows){
  const el=document.getElementById('slaTable');
  if(!rows.length){el.innerHTML='<div class="empty-state">No active SLA cases.</div>';return}
  el.innerHTML='<div class="sla-row head"><span>CASE</span><span>PRIORITY</span><span>REMAINING</span><span>STATUS</span><span>ACTION</span></div>'+
    rows.map(x=>`<div class="sla-row"><span class="sla-id">${esc(x.id)}<br><small>${esc(x.department)}</small></span><span class="risk ${x.priority.toLowerCase()}">${esc(x.priority)} · ${x.priority_score||0}</span><span class="${x.sla_breached?'breach':''}">${x.sla_breached?'BREACHED':(x.hours_remaining===null?'—':x.hours_remaining+'h')}</span><span>${x.escalated?'<span class="escalated-tag">ESCALATED</span>':esc(x.status)}</span>${x.escalated?`<button class="small-btn" onclick="openCaseTracking('${esc(x.id)}')">View</button>`:`<button class="small-btn" onclick="escalateCase('${esc(x.id)}')">Escalate</button>`}</div>`).join('');
}

async function escalateCase(id){
  try{
    await CivicAPI.api('/api/advanced/escalate/'+encodeURIComponent(id),{method:'POST'});
    loadAdvanced();
  }catch(e){
    alert('Escalation failed. '+e.message);
  }
}

function renderCharts(){
  const bands={Low:0,Medium:0,Critical:0};
  allComplaints.forEach(x=>{bands[x.priority]=(bands[x.priority]||0)+1});
  if(priorityChart)priorityChart.destroy();
  priorityChart=new Chart(document.getElementById('priorityChart'),{type:'doughnut',data:{labels:Object.keys(bands),datasets:[{data:Object.values(bands)}]},options:{plugins:{legend:{position:'bottom'}},cutout:'68%'}});
  const d={};
  allComplaints.forEach(x=>d[x.department]=(d[x.department]||0)+1);
  if(deptChart)deptChart.destroy();
  deptChart=new Chart(document.getElementById('departmentChart'),{type:'bar',data:{labels:Object.keys(d),datasets:[{label:'Complaints',data:Object.values(d),borderRadius:7}]},options:{plugins:{legend:{display:false}},scales:{y:{beginAtZero:true,ticks:{precision:0}}}}});
}

function fillAuditSelect(){
  const s=document.getElementById('auditComplaint');
  const prev=s.value;
  s.innerHTML=allComplaints.map(x=>`<option value="${esc(x.id)}">${esc(x.id)} — ${esc(x.title)}</option>`).join('');
  if(prev && allComplaints.some(x=>x.id===prev)) s.value=prev;
}

async function loadAudit(){
  const id=document.getElementById('auditComplaint').value;
  if(!id)return;
  const rows=await CivicAPI.api('/api/advanced/audit/'+encodeURIComponent(id));
  document.getElementById('auditTrail').innerHTML=rows.length
    ? rows.map(x=>`<div class="audit-item"><i class="audit-dot"></i><div><b>${esc(x.action)}</b><span>${esc(x.actor)} · ${esc(x.created_at)}<br>${esc(x.details)}</span></div></div>`).join('')
    : '<div class="empty-state">No audit events yet.</div>';
}

async function loadDuplicateFeed(){
  const el=document.getElementById('duplicateResults');
  if(!el)return;
  try{
    const rows=await CivicAPI.api('/api/advanced/duplicate-feed');
    el.innerHTML=rows.length
      ? rows.map(x=>`<div class="duplicate-card duplicate-highlight" style="cursor:pointer" onclick="openCaseTracking('${esc(x.related_id)}')"><div class="duplicate-card-top"><span class="duplicate-label">Possible Duplicate</span><strong>${x.similarity}%</strong></div><div class="related-label">Related to ${esc(x.complaint_id)}</div><b>${esc(x.related_id)}</b><p>${esc(x.related_title)}<br><span>📍 ${esc(x.related_location||'Location not available')}</span></p><div class="duplicate-meta"><span>Status: <b>${esc(x.related_status)}</b></span><span>${esc(x.category)}</span></div></div>`).join('')
      : '<div class="empty-state success-empty">✓ No strong related open complaints detected right now.</div>';
  }catch(e){
    el.innerHTML='<div class="empty-state">Duplicate analysis is temporarily unavailable.</div>';
  }
}

async function loadDuplicateGroups(){
  const el=document.getElementById('duplicateGroups');
  if(!el)return;
  try{
    const groups=await CivicAPI.api('/api/advanced/groups');
    el.innerHTML=groups.length
      ? groups.map(g=>`<div class="group-card"><div class="group-card-head"><div><span class="duplicate-label">UNIFIED ISSUE GROUP</span><h3>${esc(g.primary_complaint_id)}</h3></div><strong>${g.affected_citizens_count} affected reports</strong></div><p class="group-title">${esc(g.primary_title)}</p><div class="group-meta"><span>${esc(g.department)}</span><span>${esc(g.category)}</span><span>${esc(g.priority)}</span><span>Status: <b>${esc(g.status)}</b></span></div><div class="group-members">${g.members.map(m=>`<div class="group-member" style="cursor:pointer" onclick="openCaseTracking('${esc(m.id)}')"><div><b>${esc(m.id)}</b><span>${esc(m.title)}</span></div><span>${m.citizen_decision==='confirmed'?'✓ Verified':m.citizen_decision==='rejected'?'↻ Reopened':esc(m.status)}</span></div>`).join('')}</div><div class="group-flow"><span>Detect</span><i>→</i><span>Group</span><i>→</i><span>One Government Action</span><i>→</i><span>Evidence</span><i>→</i><span>Citizen Verification</span></div></div>`).join('')
      : '<div class="empty-state success-empty">No duplicate groups have been created yet. Submit two similar complaints to demonstrate automatic grouping.</div>';
  }catch(e){
    el.innerHTML='<div class="empty-state">Duplicate groups are temporarily unavailable.</div>';
  }
}

async function findDuplicates(){
  const id=document.getElementById('duplicateId').value.trim().toUpperCase();
  if(!id)return alert('Enter a complaint ID.');
  try{
    const rows=await CivicAPI.api('/api/advanced/duplicates/'+encodeURIComponent(id));
    document.getElementById('duplicateResults').innerHTML=rows.length
      ? rows.map(x=>`<div class="duplicate-card duplicate-highlight" style="cursor:pointer" onclick="openCaseTracking('${esc(x.id)}')"><div class="duplicate-card-top"><span class="duplicate-label">Possible Duplicate</span><strong>${x.similarity}%</strong></div><div class="related-label">Related Complaint</div><b>${esc(x.id)}</b><p>${esc(x.title)}<br><span>📍 ${esc(x.location||'Location not available')}</span></p><div class="duplicate-meta"><span>Status: <b>${esc(x.status)}</b></span><span>${esc(x.category)}</span></div></div>`).join('')
      : '<div class="empty-state success-empty">✓ No strong related complaint found for this case.</div>';
  }catch(e){
    alert('Complaint not found or duplicate analysis failed.');
  }
}

document.addEventListener('DOMContentLoaded',()=>{
  loadAdvanced();
  loadMLModel();
  document.getElementById('refreshAdvanced').onclick=loadAdvanced;
  document.getElementById('refreshSla').onclick=loadAdvanced;
  document.getElementById('mapFilter').onchange=renderMap;
  document.getElementById('auditComplaint').onchange=loadAudit;
  document.getElementById('findDuplicates').onclick=findDuplicates;
  document.getElementById('duplicateId')?.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();findDuplicates();}});
  document.getElementById('refreshNotifications').onclick=async()=>renderNotifications(await CivicAPI.api('/api/advanced/notifications'));
  const mlBtn=document.getElementById('mlPredictBtn');
  if(mlBtn)mlBtn.onclick=predictMLComplaint;
  document.getElementById('mlTestText')?.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();predictMLComplaint();}});
});
