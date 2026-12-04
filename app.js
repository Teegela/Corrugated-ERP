
(()=>{
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)],cfg=window.ERP_CONFIG||{};
const ok=window.supabase&&cfg.SUPABASE_URL&&!cfg.SUPABASE_URL.startsWith('PASTE_')&&cfg.SUPABASE_ANON_KEY&&!cfg.SUPABASE_ANON_KEY.startsWith('PASTE_');
const db=ok?window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_ANON_KEY):null;
let rolls=[],purchases=[],jobs=[],issues=[],returns=[],wastes=[],costs={};
const grades=['Kraft','White Duplex','Golden Yellow'];
const fmt=(n,d=2)=>Number(n||0).toLocaleString('en-IN',{minimumFractionDigits:d,maximumFractionDigits:d});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
$$('input[type=date]').forEach(x=>x.value=new Date().toISOString().slice(0,10));

function msg(s,e=false){
let n=$('#notice');
n.textContent=s;
n.className='show'+(e?' error':'');
setTimeout(()=>n.className='',5000);
}

function fd(f){return Object.fromEntries(new FormData(f).entries())}

function req(){
if(!db){
msg('Supabase not configured. Follow README.md and edit config.js.',true);
return false;
}
return true;
}

async function get(t){
let {data,error}=await db.from(t).select('*');
if(error)throw error;
return data||[];
}

async function load(){
if(!req())return;
const {data:sessionData}=await db.auth.getSession();
if(!sessionData.session){
$('#connection').textContent='Please sign in';
$('#authPanel').hidden=false;
return;
}
$('#authPanel').hidden=false;
try{
[rolls,purchases,jobs,issues,returns,wastes]=await Promise.all(
['rolls','purchase_receipts','production_jobs','roll_issues','roll_returns','wastage_entries'].map(get)
);
let {data,error}=await db.from('weighted_average_cost').select('*');
if(error)throw error;
costs=Object.fromEntries((data||[]).map(x=>[x.grade,+x.avg_price_per_kg]));
$('#connection').textContent='Connected';
render();
}catch(e){
$('#connection').textContent='Database error';
msg(e.message,true);
}
}

async function save(fn){
if(!req())return;
try{
await fn();
await load();
msg('Saved successfully');
}catch(e){
msg(e.message||'Save failed',true);
}
}

const sum=(a,k)=>a.reduce((s,x)=>s+Number(x[k]||0),0);
const empty=n=>`<tr><td colspan="${n}" class="empty">No records found.</td></tr>`;
const table=(h,rs)=>`<table><thead><tr>${h.map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${rs.map(r=>`<tr>${r.map(x=>`<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

// EDIT ROLL - ALL SEVEN FIELDS
async function editRoll(id){
const x=rolls.find(r=>String(r.id)===String(id));
if(!x)return;

// Protect reels with production issue history
if(issues.some(i=>i.reel_id===x.reel_id)){
msg('This reel has production issue history. Editing is locked to protect transaction records.',true);
return;
}

const reel_id=prompt('Reel ID:',x.reel_id);
if(reel_id===null)return;

const grade=prompt('Grade (Kraft, White Duplex, Golden Yellow):',x.grade);
if(grade===null)return;

const gsm=prompt('GSM:',x.gsm);
if(gsm===null)return;

const bf=prompt('BF:',x.bf);
if(bf===null)return;

const width=prompt('Width in mm:',x.width_mm);
if(width===null)return;

const current=prompt('Current weight in kg:',x.current_weight_kg);
if(current===null)return;

const status=prompt('Status (available, issued, consumed):',x.status);
if(status===null)return;

const values={
reel_id:reel_id.trim(),
grade:grade.trim(),
gsm:Number(gsm),
bf:Number(bf),
width_mm:Number(width),
current_weight_kg:Number(current),
status:status.trim()
};

if(!values.reel_id){
msg('Reel ID is required',true);
return;
}

if(!grades.includes(values.grade)){
msg('Invalid grade. Use Kraft, White Duplex or Golden Yellow.',true);
return;
}

if(!Number.isFinite(values.gsm)||values.gsm<=0||
!Number.isFinite(values.bf)||values.bf<=0||
!Number.isFinite(values.width_mm)||values.width_mm<=0||
!Number.isFinite(values.current_weight_kg)||values.current_weight_kg<0){
msg('Enter valid GSM, BF, width and current weight.',true);
return;
}

if(!['available','issued','consumed'].includes(values.status)){
msg('Status must be available, issued or consumed.',true);
return;
}

if(rolls.some(r=>String(r.id)!==String(x.id)&&r.reel_id===values.reel_id)){
msg('This Reel ID already exists.',true);
return;
}

await save(async()=>{
const {error}=await db.from('rolls')
.update(values)
.eq('id',x.id);
if(error)throw error;
});
}

function render(){
let av=rolls.filter(x=>x.status==='available'&&+x.current_weight_kg>0),pw=sum(purchases,'total_weight_kg');

$('#mReels').textContent=av.length;
$('#mStock').textContent=fmt(sum(av,'current_weight_kg'));
$('#mJobs').textContent=jobs.filter(x=>!['completed','cancelled'].includes(x.status)).length;
$('#mCost').textContent=pw?fmt(sum(purchases,'total_cost')/pw):'—';

$('#gradeSummary').innerHTML=table(
['Grade','Reels','Available kg','Avg ₹/kg'],
grades.map(g=>[
g,
av.filter(x=>x.grade===g).length,
fmt(sum(av.filter(x=>x.grade===g),'current_weight_kg')),
fmt(costs[g]||0)
])
);

let q=($('#stockSearch').value||'').toLowerCase();
let g=$('#stockGrade').value;

let filtered=rolls.filter(x=>
(!g||x.grade===g)&&
[x.reel_id,x.grade,x.width_mm].join(' ').toLowerCase().includes(q)
);

// Stock table with EDIT button
$('#rollRows').innerHTML=filtered.length?filtered.map(x=>`<tr>
<td>${esc(x.reel_id)}</td>
<td>${esc(x.grade)}</td>
<td>${x.gsm}</td>
<td>${x.bf}</td>
<td>${fmt(x.width_mm,0)}</td>
<td>${fmt(x.current_weight_kg)}</td>
<td><span class="pill ${x.status==='available'?'':'warn'}">${esc(x.status)}</span></td>
<td><button class="secondary" data-edit-roll="${esc(x.id)}">Edit</button></td>
</tr>`).join(''):empty(8);

$('#purchaseRows').innerHTML=purchases.map(x=>`<tr>
<td>${esc(x.purchase_date)}</td>
<td>${esc(x.supplier)}</td>
<td>${esc(x.invoice_no||'—')}</td>
<td>${esc(x.grade)}</td>
<td>${fmt(x.total_weight_kg)}</td>
<td>₹${fmt(x.price_per_kg)}</td>
<td>₹${fmt(x.total_cost)}</td>
</tr>`).join('')||empty(7);

let opts=jobs.filter(x=>!['completed','cancelled'].includes(x.status))
.map(x=>`<option value="${x.id}">${esc(x.job_no)} — ${esc(x.product)}</option>`)
.join('')||'<option value="">Create a job first</option>';

$('#issueJob').innerHTML=opts;
$$('.jobSelect').forEach(x=>x.innerHTML=opts);

$('#jobRows').innerHTML=jobs.map(j=>`<tr>
<td>${esc(j.job_no)}</td>
<td>${esc(j.customer||'—')}</td>
<td>${esc(j.product)}</td>
<td>${fmt(j.order_qty,0)}</td>
<td>${fmt(sum(issues.filter(x=>x.job_id===j.id),'weight_kg'))}</td>
<td>${fmt(sum(returns.filter(x=>x.job_id===j.id),'weight_kg'))}</td>
<td>${fmt(sum(wastes.filter(x=>x.job_id===j.id),'weight_kg'))}</td>
<td>${esc(j.status)}</td>
<td>${j.status==='completed'?'':`<button class="secondary" data-complete="${j.id}">Complete</button>`}</td>
</tr>`).join('')||empty(9);

let adj=[
...returns.map(x=>({
t:'Return',d:x.return_date,
j:jobs.find(j=>j.id===x.job_id)?.job_no,
i:x.reel_id,w:x.weight_kg,c:x.condition
})),
...wastes.map(x=>({
t:'Wastage',d:x.waste_date,
j:jobs.find(j=>j.id===x.job_id)?.job_no,
i:x.reason,w:x.weight_kg,c:'—'
}))
];

$('#adjustmentRows').innerHTML=adj.map(x=>`<tr>
<td>${x.t}</td>
<td>${esc(x.d)}</td>
<td>${esc(x.j||'—')}</td>
<td>${esc(x.i)}</td>
<td>${fmt(x.w)}</td>
<td>${esc(x.c)}</td>
</tr>`).join('')||empty(6);

$('#rPurchased').textContent=fmt(pw);
$('#rIssued').textContent=fmt(sum(issues,'weight_kg'));
$('#rReturned').textContent=fmt(sum(returns,'weight_kg'));
$('#rWaste').textContent=fmt(sum(wastes,'weight_kg'));

$('#valuationRows').innerHTML=grades.map(g=>{
let w=sum(av.filter(x=>x.grade===g),'current_weight_kg');
let c=costs[g]||0;
return `<tr><td>${g}</td><td>${fmt(w)}</td><td>₹${fmt(c)}</td><td>₹${fmt(w*c)}</td></tr>`;
}).join('');
}

// LOGIN
$('#loginForm').onsubmit=async e=>{
e.preventDefault();
if(!req())return;
let x=fd(e.target);
let {error}=await db.auth.signInWithPassword({
email:x.email,password:x.password
});
if(error){
msg(error.message,true);
return;
}
msg('Signed in');
load();
};

$('#signOut').onclick=async()=>{
if(db){
await db.auth.signOut();
$('#connection').textContent='Signed out';
msg('Signed out');
}
};

if(db)db.auth.onAuthStateChange((_event,session)=>{
if(session)load();
else $('#connection').textContent='Please sign in';
});

// NAVIGATION
$$('nav button').forEach(b=>b.onclick=()=>{
$$('nav button').forEach(x=>x.classList.toggle('active',x===b));
$$('.page').forEach(x=>x.classList.toggle('active',x.id===b.dataset.tab));
});

$('#refresh').onclick=load;
$('#stockSearch').oninput=render;
$('#stockGrade').onchange=render;

$$('[data-modal]').forEach(b=>b.onclick=()=>$('#opening').showModal());
$('#closeModal').onclick=()=>$('#opening').close();

$('#issueMethod').onchange=e=>{
let bulk=e.target.value==='bulk';
$('#reelField').hidden=bulk;
$('#gradeField').hidden=!bulk;
$('#weightField').hidden=!bulk;
};

// EDIT BUTTON EVENT
$('#rollRows').onclick=e=>{
const id=e.target.dataset.editRoll;
if(id)editRoll(id);
};

// OPENING STOCK
$('#openingForm').onsubmit=e=>{
e.preventDefault();
let x=fd(e.target);
save(async()=>{
let {error}=await db.from('rolls').insert({
reel_id:x.reel_id,
grade:x.grade,
gsm:+x.gsm,
bf:+x.bf,
width_mm:+x.width_mm,
original_weight_kg:+x.weight_kg,
current_weight_kg:+x.weight_kg,
status:'available',
source_type:'opening',
unit_cost_per_kg:+x.price_per_kg
});
if(error)throw error;
e.target.reset();
$('#opening').close();
});
};

// PURCHASE
$('#purchaseForm').onsubmit=e=>{
e.preventDefault();
let x=fd(e.target);
let lines=x.reels.split(/\n/)
.map(s=>s.trim())
.filter(Boolean)
.map(s=>s.split(',').map(t=>t.trim()));

if(!lines.length||lines.some(a=>a.length!==3||a.some(v=>!v))){
msg('Each reel line: Reel ID, width mm, weight kg',true);
return;
}

save(async()=>{
let rr=lines.map(a=>({
reel_id:a[0],width_mm:+a[1],weight_kg:+a[2]
}));

if(rr.some(a=>!Number.isFinite(a.width_mm)||!Number.isFinite(a.weight_kg)||a.width_mm<=0||a.weight_kg<=0))
throw Error('Enter positive reel widths and weights');

let total=sum(rr,'weight_kg');

let {data:p,error}=await db.from('purchase_receipts').insert({
supplier:x.supplier,
invoice_no:x.invoice_no,
purchase_date:x.purchase_date,
grade:x.grade,
gsm:+x.gsm,
bf:+x.bf,
total_weight_kg:total,
price_per_kg:+x.price_per_kg,
total_cost:total*+x.price_per_kg
}).select().single();

if(error)throw error;

let {error:re}=await db.from('rolls').insert(rr.map(a=>({
reel_id:a.reel_id,
grade:x.grade,
gsm:+x.gsm,
bf:+x.bf,
width_mm:a.width_mm,
original_weight_kg:a.weight_kg,
current_weight_kg:a.weight_kg,
status:'available',
source_type:'purchase',
purchase_receipt_id:p.id,
unit_cost_per_kg:+x.price_per_kg
})));

if(re)throw re;
e.target.reset();
});
};

// PRODUCTION JOB
$('#jobForm').onsubmit=e=>{
e.preventDefault();
let x=fd(e.target);
save(async()=>{
let {error}=await db.from('production_jobs').insert({
job_no:x.job_no,
customer:x.customer,
product:x.product,
order_qty:+x.order_qty,
due_date:x.due_date||null,
notes:x.notes,
status:'open'
});
if(error)throw error;
e.target.reset();
});
};

// ISSUE PAPER
$('#issueForm').onsubmit=e=>{
e.preventDefault();
let x=fd(e.target);
save(async()=>{
if(!x.job_id)throw Error('Select a job');
let r;

if(x.method==='exact'){
let ids=x.reel_ids.split(',').map(s=>s.trim()).filter(Boolean);
if(!ids.length)throw Error('Enter reel IDs');
r=await db.rpc('issue_exact_reels',{
p_job_id:x.job_id,p_reel_ids:ids
});
}else{
if(!(+x.issue_weight>0))throw Error('Enter issue weight');
r=await db.rpc('issue_bulk_fifo',{
p_job_id:x.job_id,
p_grade:x.material_grade,
p_weight_kg:+x.issue_weight
});
}

if(r.error)throw r.error;
e.target.reset();
});
};

// RETURN PAPER
$('#returnForm').onsubmit=e=>{
e.preventDefault();
let x=fd(e.target);
save(async()=>{
let {data:i,error:ie}=await db.from('roll_issues')
.select('*')
.eq('job_id',x.job_id)
.eq('reel_id',x.reel_id)
.order('created_at',{ascending:false})
.limit(1)
.maybeSingle();

if(ie)throw ie;
if(!i)throw Error('No issue found for this job and reel');

let {error}=await db.rpc('record_roll_return',{
p_job_id:x.job_id,
p_issue_id:i.id,
p_reel_id:x.reel_id,
p_weight_kg:+x.weight_kg,
p_return_date:x.return_date,
p_condition:x.condition
});

if(error)throw error;
e.target.reset();
});
};

// WASTAGE
$('#wasteForm').onsubmit=e=>{
e.preventDefault();
let x=fd(e.target);
save(async()=>{
let {error}=await db.from('wastage_entries').insert({
job_id:x.job_id,
weight_kg:+x.weight_kg,
reason:x.reason,
waste_date:x.waste_date
});
if(error)throw error;
e.target.reset();
});
};

// COMPLETE JOB
$('#jobRows').onclick=e=>{
let id=e.target.dataset.complete;
if(id)save(async()=>{
let {error}=await db.from('production_jobs')
.update({status:'completed'}).eq('id',id);
if(error)throw error;
});
};

// EXPORT CSV
$('#exportCsv').onclick=()=>{
let rows=[
['Reel ID','Grade','GSM','BF','Width mm','Current kg','Status'],
...rolls.map(x=>[
x.reel_id,x.grade,x.gsm,x.bf,
x.width_mm,x.current_weight_kg,x.status
])
];

let csv=rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\n');
let a=document.createElement('a');
let u=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));
a.href=u;
a.download='corrugated-erp-stock.csv';
a.click();
URL.revokeObjectURL(u);
};

load();
})();
