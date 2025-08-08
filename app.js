
// Simple PWA app using IndexedDB. No framework.
import {openDB, tx} from './idb.js';

const EVENT_TYPES = [
  // type, label, category
  ['onsetContractions','Onset contractions','Labour'],
  ['admission','Admission','Labour'],
  ['rom','ROM (SROM/AROM)','Labour'],
  ['fullyDilated','Fully dilated','Labour'],
  ['startPushing','Start pushing','Labour'],
  ['birth','Birth','Labour'],
  ['placentaDelivered','Placenta delivered','Labour'],
  ['apgar1','Apgar 1 min','Neonatal'],
  ['apgar5','Apgar 5 min','Neonatal'],
  ['apgar10','Apgar 10 min','Neonatal'],
  ['apgar15','Apgar 15 min','Neonatal'],
  ['apgar20','Apgar 20 min','Neonatal'],
  ['epiduralRequest','Epidural request','Procedures'],
  ['epiduralStart','Epidural start','Procedures'],
  ['epiduralTopUp','Epidural top-up','Procedures'],
  ['oxytocinStart','Oxytocin start','Procedures'],
  ['oxytocinStop','Oxytocin stop','Procedures'],
  ['antibiotics','Antibiotics given','Procedures'],
  ['instrumentalDecision','Instrumental decision','Procedures'],
  ['perinealRepairStart','Perineal repair start','Procedures'],
  ['perinealRepairComplete','Perineal repair complete','Procedures'],
  ['skinToSkinStart','Skin-to-skin start','Postnatal'],
  ['firstFeed','First feed','Postnatal'],
  ['delayedCordClamping','Delayed cord clamping','Postnatal'],
  ['transferConsult','Transfer/consult','Other'],
  ['decisionToIncision','Decision-to-incision','Other'],
  ['incision','Incision','Other'],
  ['custom','Custom','Other'],
];

let db, currentCaseId = null;

// DOM refs
const installBtn = document.getElementById('installBtn');
const clientInitials = document.getElementById('clientInitials');
const newCaseBtn = document.getElementById('newCaseBtn');
const caseSelect = document.getElementById('caseSelect');
const deleteCaseBtn = document.getElementById('deleteCaseBtn');
const eventsList = document.getElementById('eventsList');
const buttonScroller = document.getElementById('buttonScroller');
const editorDialog = document.getElementById('editorDialog');
const aboutDialog = document.getElementById('aboutDialog');
const editType = document.getElementById('editType');
const editTime = document.getElementById('editTime');
const editNotes = document.getElementById('editNotes');
const deleteEventBtn = document.getElementById('deleteEventBtn');
const saveEventBtn = document.getElementById('saveEventBtn');
const exportCSVBtn = document.getElementById('exportCSVBtn');
const printBtn = document.getElementById('printBtn');
const aboutBtn = document.getElementById('aboutBtn');

// Install prompt
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e)=>{
  e.preventDefault();
  deferredPrompt = e;
  installBtn.style.display = 'inline-flex';
});
installBtn.addEventListener('click', async ()=>{
  if (deferredPrompt) {
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    installBtn.style.display = 'none';
  } else {
    alert('Use the Share menu → Add to Home Screen');
  }
});

// Service worker
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js');
}

init();

async function init(){
  db = await openDB('labour-timer-db', 1, (db, tx)=>{
    db.createObjectStore('cases', { keyPath:'id' });
    db.createObjectStore('events', { keyPath:'id' });
  });
  renderButtons();
  populateTypePicker();
  await loadCases();
  wireUI();
}

function renderButtons(){
  // Primary set + Custom
  const primary = ['admission','rom','fullyDilated','startPushing','birth','placentaDelivered','apgar1','apgar5'];
  for (const [type, label, category] of EVENT_TYPES) {
    if (!primary.includes(type)) continue;
    const btn = document.createElement('button');
    btn.className = 'event-btn';
    btn.dataset.cat = category;
    btn.textContent = label;
    btn.addEventListener('click', ()=>addEvent(type));
    buttonScroller.appendChild(btn);
  }
  // Custom button
  const custom = document.createElement('button');
  custom.className = 'event-btn';
  custom.dataset.cat = 'Other';
  custom.innerHTML = 'Custom';
  custom.addEventListener('click', ()=>{
    const now = new Date();
    openEditor({ id: crypto.randomUUID(), caseId: currentCaseId, type:'custom', ts: now.toISOString(), notes:'' }, true);
  });
  buttonScroller.appendChild(custom);
}

function populateTypePicker(){
  editType.innerHTML = '';
  for (const [type,label] of EVENT_TYPES) {
    const opt = document.createElement('option');
    opt.value = type; opt.textContent = label;
    editType.appendChild(opt);
  }
}

async function loadCases(){
  const [t, store] = tx(db, 'cases');
  const req = store.getAll();
  const cases = await new Promise(res=>{req.onsuccess=()=>res(req.result)});
  caseSelect.innerHTML='';
  for (const c of cases.sort((a,b)=>b.createdAt.localeCompare(a.createdAt))) {
    const opt = document.createElement('option');
    opt.value = c.id; opt.textContent = c.clientInitials + ' • ' + new Date(c.createdAt).toLocaleString();
    caseSelect.appendChild(opt);
  }
  if (cases.length) {
    currentCaseId = currentCaseId || cases[0].id;
    caseSelect.value = currentCaseId;
    renderEvents();
  }
}

function wireUI(){
  newCaseBtn.addEventListener('click', async ()=>{
    const initials = clientInitials.value.trim() || 'RN';
    const c = { id: crypto.randomUUID(), clientInitials: initials, createdAt: new Date().toISOString() };
    const [t, store] = tx(db, 'cases', 'readwrite');
    store.put(c);
    t.oncomplete = ()=>{ currentCaseId = c.id; loadCases(); };
  });
  caseSelect.addEventListener('change', ()=>{
    currentCaseId = caseSelect.value;
    renderEvents();
  });
  deleteCaseBtn.addEventListener('click', async ()=>{
    if (!currentCaseId) return;
    if (!confirm('Delete this case and all its events?')) return;
    const [t1, s1] = tx(db,'events','readwrite');
    // Delete all events for case
    const req = s1.getAll();
    req.onsuccess = ()=>{
      for (const e of req.result) if (e.caseId === currentCaseId) s1.delete(e.id);
      const [t2, s2] = tx(db,'cases','readwrite'); s2.delete(currentCaseId);
      Promise.all([wait(t1), wait(t2)]).then(loadCases);
    };
  });
  exportCSVBtn.addEventListener('click', exportCSV);
  printBtn.addEventListener('click', ()=>window.print());
  aboutBtn.addEventListener('click', ()=>aboutDialog.showModal());
  deleteEventBtn.addEventListener('click', removeEditing);
  saveEventBtn.addEventListener('click', saveEditing);
}

function wait(tr){
  return new Promise(res=>tr.oncomplete=()=>res());
}

async function renderEvents(){
  if (!currentCaseId) { eventsList.innerHTML = '<div class="empty">Create a case to start logging.</div>'; return; }
  const [t, store] = tx(db,'events');
  const req = store.getAll();
  const rows = await new Promise(res=>{req.onsuccess=()=>res(req.result)});
  const events = rows.filter(r=>r.caseId===currentCaseId).sort((a,b)=>new Date(b.ts)-new Date(a.ts));
  eventsList.innerHTML = '';
  if (!events.length) eventsList.innerHTML = '<div class="empty">No events yet. Use the buttons above.</div>';
  for (const e of events) {
    const card = document.createElement('div');
    card.className = 'card';
    const row = document.createElement('div');
    row.className = 'row';
    const title = document.createElement('div');
    const typeMeta = EVENT_TYPES.find(t=>t[0]===e.type);
    title.innerHTML = '<strong>'+ (typeMeta?typeMeta[1]:e.type) +'</strong>' + (e.notes? ' <small class="tag">'+escapeHtml(e.notes)+'</small>':'');
    const time = document.createElement('div');
    time.className = 'time'; time.textContent = new Date(e.ts).toLocaleTimeString();
    row.append(title, time);
    const actions = document.createElement('div');
    actions.className = 'actions';
    const editBtn = document.createElement('button'); editBtn.textContent = 'Edit'; editBtn.addEventListener('click', ()=>openEditor(e));
    const delBtn = document.createElement('button'); delBtn.textContent = 'Delete'; delBtn.className='danger'; delBtn.addEventListener('click', ()=>deleteEvent(e.id));
    actions.append(editBtn, delBtn);
    card.append(row, actions);
    eventsList.appendChild(card);
  }
}

async function addEvent(type){
  if (!currentCaseId) { alert('Create a case first.'); return; }
  const e = { id: crypto.randomUUID(), caseId: currentCaseId, type, ts: new Date().toISOString(), notes: '' };
  await putEvent(e);
  // If Birth: surface Apgar smart chips
  if (type === 'birth') {
    // Pre-insert helper chips as events with predicted times (no notes)
    // We won't insert automatically; instead show toasts (simple alert for now)
    const birthTime = new Date(e.ts);
    const plus1 = new Date(birthTime.getTime()+1*60*1000);
    const plus5 = new Date(birthTime.getTime()+5*60*1000);
    alert('Tip: Log Apgar at 1 and 5 minutes ('+ plus1.toLocaleTimeString() +' and '+ plus5.toLocaleTimeString() +').');
  }
  renderEvents();
}

async function deleteEvent(id){
  const [t, store] = tx(db,'events','readwrite');
  store.delete(id);
  await wait(t);
  renderEvents();
}

let editingObj = null;
function openEditor(e, isNew=false){
  editingObj = { ...e, isNew };
  // Fill form
  editType.value = e.type;
  editTime.value = toLocalInputValue(new Date(e.ts));
  editNotes.value = e.notes || '';
  editorDialog.showModal();
}
async function removeEditing(){
  if (!editingObj) return;
  await deleteEvent(editingObj.id);
  editorDialog.close();
}
async function saveEditing(){
  if (!editingObj) return;
  const updated = {
    ...editingObj,
    type: editType.value,
    ts: new Date(editTime.value).toISOString(),
    notes: editNotes.value.trim()
  };
  await putEvent(updated);
  editorDialog.close();
  renderEvents();
}

async function putEvent(e){
  const [t, store] = tx(db,'events','readwrite');
  store.put(e);
  await wait(t);
}

function exportCSV(){
  if (!currentCaseId) return;
  const [t, store] = tx(db,'events');
  const req = store.getAll();
  req.onsuccess = ()=>{
    const rows = req.result.filter(r=>r.caseId===currentCaseId).sort((a,b)=>new Date(a.ts)-new Date(b.ts));
    const map = Object.fromEntries(EVENT_TYPES.map(t=>[t[0], t[1]]));
    const header = 'event_time,label,category,notes\n';
    const body = rows.map(r=>{
      const label = map[r.type] || r.type;
      const cat = (EVENT_TYPES.find(t=>t[0]===r.type)||[])[2] || '';
      return [new Date(r.ts).toISOString(), csvSafe(label), csvSafe(cat), csvSafe(r.notes||'')].join(',');
    }).join('\n');
    const blob = new Blob([header+body], {type:'text/csv'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href=url; a.download='timeline.csv'; a.click();
    setTimeout(()=>URL.revokeObjectURL(url), 1000);
  };
}

function toLocalInputValue(d){
  const pad = n=>String(n).padStart(2,'0');
  const y=d.getFullYear(), m=pad(d.getMonth()+1), dd=pad(d.getDate());
  const h=pad(d.getHours()), mi=pad(d.getMinutes());
  return `${y}-${m}-${dd}T${h}:${mi}`;
}

function csvSafe(s){ return (s||'').replaceAll('"','""').includes(',')?`"${s.replaceAll('"','""')}"`:s; }
function escapeHtml(s){ return (s||'').replace(/[&<>"']/g, m=>({ "&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#039;" }[m])); }

// Print support — build a simple printable view
window.addEventListener('beforeprint', async ()=>{
  // Build a print-friendly table
  const [t, store] = tx(db,'events');
  const req = store.getAll();
  const rows = await new Promise(res=>{req.onsuccess=()=>res(req.result)});
  const events = rows.filter(r=>r.caseId===currentCaseId).sort((a,b)=>new Date(a.ts)-new Date(b.ts));
  const map = Object.fromEntries(EVENT_TYPES.map(t=>[t[0], t[1]]));
  const container = document.createElement('div');
  container.innerHTML = '<h1>Labour Timeline</h1>';
  const table = document.createElement('table');
  table.style.width='100%'; table.style.borderCollapse='collapse';
  table.innerHTML = '<tr><th style="text-align:left;border-bottom:1px solid #ccc">Time</th><th style="text-align:left;border-bottom:1px solid #ccc">Event</th><th style="text-align:left;border-bottom:1px solid #ccc">Notes</th></tr>';
  for (const r of events) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${new Date(r.ts).toLocaleString()}</td><td>${map[r.type]||r.type}</td><td>${escapeHtml(r.notes||'')}</td>`;
    table.appendChild(tr);
  }
  container.appendChild(table);
  document.body.appendChild(container);
});
