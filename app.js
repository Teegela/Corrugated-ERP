
(()=>{
'use strict';

/* =========================================================
   CORRUGATED ERP V3 — APPLICATION
   ========================================================= */

const $=s=>document.querySelector(s);
const $$=s=>[...document.querySelectorAll(s)];
const cfg=window.ERP_CONFIG||{};

const ok=window.supabase&&
cfg.SUPABASE_URL&&
!cfg.SUPABASE_URL.startsWith('PASTE_')&&
cfg.SUPABASE_ANON_KEY&&
!cfg.SUPABASE_ANON_KEY.startsWith('PASTE_');

const db=ok?window.supabase.createClient(
  cfg.SUPABASE_URL,
  cfg.SUPABASE_ANON_KEY
):null;

let rolls=[],purchases=[],jobs=[],issues=[],returns=[],wastes=[],costs={};
let accountEntries=[],accountPayments=[];
let editRequests=[],editHistory=[];
let suppliers=[],supplierRates=[];

// PURCHASE RETURNS V3
let purchaseReturns=[];
let purchaseReturnLines=[];
let supplierReturnCredits=[];
let supplierReturnCreditAllocations=[];
let purchaseReturnAudit=[];
   
let currentUser=null,isAdmin=false;
let activeReviewRequest=null;

const grades=['Kraft','White Duplex','Golden Yellow','Mixed'];

const fmt=(n,d=2)=>Number(n||0).toLocaleString('en-IN',{
  minimumFractionDigits:d,
  maximumFractionDigits:d
});

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[c]));

const today=()=>{
  const d=new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
};

function msg(s,e=false){
  const n=$('#notice');
  if(!n)return;
  n.textContent=s;
  n.className='show'+(e?' error':'');
}

function fd(f){
  return Object.fromEntries(new FormData(f).entries());
}

function req(){
  if(!db){
    msg('Supabase not configured. Check config.js.',true);
    return false;
  }
  if(!currentUser){
    msg('Please sign in first.',true);
    return false;
  }
  return true;
}

async function get(t){
  const {data,error}=await db.from(t).select('*');
  if(error)throw error;
  return data||[];
}

const sum=(a,k)=>a.reduce((s,x)=>s+Number(x[k]||0),0);
const empty=n=>`<tr><td colspan="${n}" class="empty">No records found.</td></tr>`;

const table=(h,rs)=>`
<table>
<thead><tr>${h.map(x=>`<th>${x}</th>`).join('')}</tr></thead>
<tbody>${rs.map(r=>`<tr>${r.map(x=>`<td>${x}</td>`).join('')}</tr>`).join('')}</tbody>
</table>`;

/* =========================================================
   USER ROLE
   ========================================================= */

async function loadRole(){
  if(!currentUser)return;

  const {data,error}=await db
    .from('erp_user_roles')
    .select('role')
    .eq('user_id',currentUser.id)
    .maybeSingle();

  if(error)throw error;

  isAdmin=data?.role==='admin';

  if($('#userRole')){
    $('#userRole').textContent=isAdmin?'ADMIN':'STAFF';
    $('#userRole').className='role-badge '+(isAdmin?'admin-role':'staff-role');
  }

  if($('#historyNav'))$('#historyNav').hidden=!isAdmin;

  if(!isAdmin&&$('#editHistory')?.classList.contains('active')){
    showTab('dashboard');
  }
}

function showTab(tab){
  const nav=$$('nav button');
  nav.forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
  $$('.page').forEach(p=>p.classList.toggle('active',p.id===tab));

  if(tab==='accounts')renderAccounts();
  if(tab==='editRequests')renderEditRequests();
  if(tab==='editHistory'&&isAdmin)renderEditHistory();
  if(tab==='suppliers')renderSuppliers();
}

/* =========================================================
   DATA LOADING
   ========================================================= */


async function load(){
  if(!db){
    window.location.replace('login.html');
    return;
  }

  try{
    const {data:sessionData,error:sessionError}=await db.auth.getSession();
    if(sessionError)throw sessionError;

    const session=sessionData.session;

    if(!session){
      currentUser=null;
      isAdmin=false;
      rolls=[];purchases=[];jobs=[];issues=[];returns=[];wastes=[];
      accountEntries=[];accountPayments=[];
      editRequests=[];editHistory=[];costs={};
      suppliers=[];supplierRates=[];

      window.location.replace('login.html');
      return;
    }

    currentUser=session.user;

    await loadRole();

    const results=await Promise.all([
  get('rolls'),
  get('purchase_receipts'),
  get('production_jobs'),
  get('roll_issues'),
  get('roll_returns'),
  get('wastage_entries'),
  get('credit_transactions'),
  get('credit_payments'),
  get('erp_edit_requests'),
  get('suppliers'),
  get('supplier_rate_history'),
  get('purchase_returns'),
  get('purchase_return_lines'),
  get('supplier_return_credits'),
  get('supplier_return_credit_allocations')
]);

    [
      rolls,purchases,jobs,issues,returns,wastes,
      accountEntries,accountPayments,editRequests,
      suppliers,supplierRates,
      purchaseReturns,purchaseReturnLines,
      supplierReturnCredits,supplierReturnCreditAllocations
    ]=results;

    const {data:costData,error:costError}=await db
      .from('weighted_average_cost').select('*');

    if(costError)throw costError;

    costs=Object.fromEntries((costData||[]).map(x=>[
      x.grade,Number(x.avg_price_per_kg)
    ]));

    if(isAdmin){
  const {data,error}=await db
    .from('erp_edit_history')
    .select('*')
    .order('changed_at',{ascending:false})
    .limit(500);

  if(error)throw error;
  editHistory=data||[];

  const {data:returnAuditData,error:returnAuditError}=await db
    .from('purchase_return_audit')
    .select('*')
    .order('changed_at',{ascending:false})
    .limit(500);

  if(returnAuditError)throw returnAuditError;
  purchaseReturnAudit=returnAuditData||[];

}else{
  editHistory=[];
  purchaseReturnAudit=[];
}
    if($('#connection'))$('#connection').textContent='Connected';

    render();
    renderAccounts();
    renderEditRequests();
    renderSuppliers();
     
    renderPurchaseReturnSupplierOptions();
    renderPurchaseReturnInvoiceOptions();
    renderPurchaseReturnRollOptions();
    renderPurchaseReturns();

    if(isAdmin)renderEditHistory();

  }catch(e){
    console.error('ERP loading error:',e);
    if($('#connection'))$('#connection').textContent='Database error';
    msg('Database error: '+(e.message||e),true);
  }
}

async function save(fn){
  if(!req())return;

  try{
    await fn();
    await load();
    msg('Saved successfully');
  }catch(e){
    console.error('ERP save error:',e);
    msg('Save failed: '+(e.message||e),true);
  }
}

/* =========================================================
   EDITABLE FIELD DEFINITIONS
   ========================================================= */

const editableFields={
  rolls:[
    ['reel_id','Reel ID','text'],
    ['grade','Grade','select',grades],
    ['gsm','GSM','number'],
    ['bf','BF','number'],
    ['width_mm','Width mm','number'],
    ['current_weight_kg','Current weight kg','number'],
    ['status','Status','select',['available','issued','depleted','hold']]
  ],

  purchase_receipts:[
    ['supplier','Supplier','text'],
    ['invoice_no','Invoice number','text'],
    ['purchase_date','Purchase date','date'],
    ['grade','Grade','select',['Kraft','White Duplex','Golden Yellow','Mixed']],
    ['gsm','GSM','number'],
    ['bf','BF','number'],
    ['price_per_kg','Price per kg','number'],
    ['total_weight_kg','Total weight kg','number'],
    ['total_cost','Total cost','number']
  ],

  production_jobs:[
    ['job_no','Job number','text'],
    ['customer','Customer','text'],
    ['product','Product','text'],
    ['order_qty','Order quantity','number'],
    ['due_date','Due date','date'],
    ['notes','Notes','text'],
    ['status','Status','select',['open','in_progress','completed','cancelled']]
  ],

  roll_issues:[
    ['weight_kg','Issued weight kg','number'],
    ['issue_method','Issue method','text'],
    ['unit_cost_per_kg','Unit cost per kg','number']
  ],

  roll_returns:[
    ['weight_kg','Returned weight kg','number'],
    ['return_date','Return date','date'],
    ['condition','Condition','select',['Reusable','Damaged']]
  ],

  wastage_entries:[
    ['weight_kg','Wastage weight kg','number'],
    ['reason','Reason','text'],
    ['waste_date','Wastage date','date']
  ],

  credit_transactions:[
    ['entry_type','Account type','select',['debtor','creditor']],
    ['party_name','Customer / Supplier','text'],
    ['transaction_date','Transaction date','date'],
    ['due_date','Due date','date'],
    ['amount','Invoice amount','number'],
    ['notes','Invoice number / Notes','text']
  ],

  credit_payments:[
    ['payment_date','Payment date','date'],
    ['amount','Payment amount','number'],
    ['notes','Payment notes','text']
  ]
};

const tableLabels={
  rolls:'Raw material stock',
  purchase_receipts:'Purchases',
  production_jobs:'Production jobs',
  roll_issues:'Paper issues',
  roll_returns:'Paper returns',
  wastage_entries:'Wastage',
  credit_transactions:'Debtors / Creditors',
  credit_payments:'Payment history'
};

function recordsFor(tableName){
  return {
    rolls,
    purchase_receipts:purchases,
    production_jobs:jobs,
    roll_issues:issues,
    roll_returns:returns,
    wastage_entries:wastes,
    credit_transactions:accountEntries,
    credit_payments:accountPayments
  }[tableName]||[];
}

function recordFor(tableName,id){
  return recordsFor(tableName).find(x=>String(x.id)===String(id));
}

function makeEditFields(tableName,record){
  const fields=editableFields[tableName];
  if(!fields)throw Error('This module cannot be edited.');

  return fields.map(([key,label,type,options])=>{
    const value=record[key]??'';

    if(type==='select'){
      return `<label>${esc(label)}
        <select name="${esc(key)}" required>
          ${options.map(o=>`
            <option value="${esc(o)}" ${String(value)===String(o)?'selected':''}>
              ${esc(o)}
            </option>`).join('')}
        </select>
      </label>`;
    }

    return `<label>${esc(label)}
      <input
        name="${esc(key)}"
        type="${type}"
        value="${esc(value)}"
        ${type==='number'?'step="any"':''}
        required
      >
    </label>`;
  }).join('');
}

function readEditValues(tableName,form){
  const values={};
  const fields=editableFields[tableName]||[];

  fields.forEach(([key,,type])=>{
    const el=form.elements.namedItem(key);
    if(!el)return;

    const value=el.value.trim();

    if(type==='number'){
      const n=Number(value);
      if(!Number.isFinite(n))throw Error('Enter a valid number for '+key);
      values[key]=n;
    }else{
      values[key]=value||null;
    }
  });

  if(tableName==='rolls'){
    if(!values.reel_id)throw Error('Reel ID is required.');
    if(!grades.includes(values.grade))throw Error('Invalid grade.');
    if(values.gsm<=0||values.bf<=0||values.width_mm<=0||values.current_weight_kg<0){
      throw Error('Enter valid reel specifications and weight.');
    }
  }

  if(tableName==='credit_transactions'){
    if(values.amount<=0)throw Error('Invoice amount must be greater than zero.');
    if(values.due_date<values.transaction_date)throw Error('Due date cannot be earlier than transaction date.');
  }

  if(tableName==='credit_payments'&&values.amount<=0){
    throw Error('Payment amount must be greater than zero.');
  }

  if(['roll_returns','wastage_entries','roll_issues'].includes(tableName)&&values.weight_kg<=0){
    throw Error('Weight must be greater than zero.');
  }

  return values;
}

/* =========================================================
   ADMIN DIRECT EDIT / STAFF EDIT REQUEST
   ========================================================= */

function openRecordEditor(tableName,id){
  if(!req())return;

  const record=recordFor(tableName,id);
  if(!record){
    msg('Record not found. Refresh and try again.',true);
    return;
  }

  if(!editableFields[tableName]){
    msg('Editing is not available for this record.',true);
    return;
  }

  $('#recordEditMode').textContent=isAdmin?'ADMIN DIRECT EDIT':'STAFF EDIT REQUEST';
  $('#recordEditTitle').textContent=(isAdmin?'Edit ':'Request correction: ')+(tableLabels[tableName]||tableName);

  $('#recordEditHelp').textContent=isAdmin
    ?'You are editing this record as an administrator. The database records the update in the edit history.'
    :'Enter the corrected values and explain the reason. An administrator must approve your request before the correction can be applied.';

  const form=$('#recordEditForm');
  form.reset();

  form.elements.table_name.value=tableName;
  form.elements.record_id.value=id;

  $('#recordEditFields').innerHTML=makeEditFields(tableName,record);
  $('#recordEditSubmit').textContent=isAdmin?'Save admin edit':'Submit edit request';

  $('#recordEditDialog').showModal();
}

$('#recordEditForm').onsubmit=async e=>{
  e.preventDefault();

  if(!req())return;

  const form=e.target;
  const tableName=form.elements.table_name.value;
  const id=form.elements.record_id.value;
  const record=recordFor(tableName,id);

  if(!record){
    msg('Record not found.',true);
    return;
  }

  const button=$('#recordEditSubmit');

  try{
    const values=readEditValues(tableName,form);
    const reason=form.elements.reason.value.trim();

    if(!reason){
      msg('Please enter a reason for the change.',true);
      return;
    }

    const changes=Object.fromEntries(
      Object.entries(values).filter(([key,value])=>
        String(record[key]??'')!==String(value??'')
      )
    );

    if(!Object.keys(changes).length){
      msg('No changes detected. Please change at least one field.',true);
      return;
    }

    button.disabled=true;

    if(isAdmin){
      const {error}=await db
        .from(tableName)
        .update(changes)
        .eq('id',id);

      if(error)throw error;

      $('#recordEditDialog').close();
      await load();
      msg('Admin edit saved. Check Admin Edit History.');
    }else{
      const {error}=await db
        .from('erp_edit_requests')
        .insert({
          table_name:tableName,
          record_id:id,
          proposed_changes:changes,
          reason,
          requested_by:currentUser.id
        });

      if(error)throw error;

      $('#recordEditDialog').close();
      await load();
      msg('Edit request submitted for admin approval.');
    }

  }catch(error){
    console.error('Edit submission error:',error);
    msg('Edit failed: '+(error.message||error),true);
  }finally{
    button.disabled=false;
  }
};

/* =========================================================
   RENDER FACTORY DATA
   ========================================================= */

function actionButton(tableName,id){
  return `<button class="secondary small-button"
    data-record-edit="${esc(tableName)}"
    data-record-id="${esc(id)}">
    ${isAdmin?'Edit':'Request edit'}
  </button>`;
}

function render(){
  const av=rolls.filter(x=>x.status==='available'&&Number(x.current_weight_kg)>0);
  const pw=sum(purchases,'total_weight_kg');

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

  const q=($('#stockSearch').value||'').toLowerCase();
  const g=$('#stockGrade').value;

  const filtered=rolls.filter(x=>
    (!g||x.grade===g)&&
    [x.reel_id,x.grade,x.width_mm].join(' ').toLowerCase().includes(q)
  );

  $('#rollRows').innerHTML=filtered.length?filtered.map(x=>`
    <tr>
      <td>${esc(x.reel_id)}</td>
      <td>${esc(x.grade)}</td>
      <td>${esc(x.gsm)}</td>
      <td>${esc(x.bf)}</td>
      <td>${fmt(x.width_mm,0)}</td>
      <td>${fmt(x.current_weight_kg)}</td>
      <td><span class="pill ${x.status==='available'?'':'warn'}">${esc(x.status)}</span></td>
      <td>${actionButton('rolls',x.id)}</td>
    </tr>
  `).join(''):empty(8);

  
$('#purchaseRows').innerHTML=purchases.map(x=>{
  const invoiceReels=rolls.filter(
    r=>r.purchase_receipt_id===x.id
  );

  return `
    <tr>
      <td>${esc(x.purchase_date)}</td>
      <td>${esc(x.supplier)}</td>
      <td>
        <details>
          <summary style="cursor:pointer;color:var(--primary);font-weight:600">
            ${esc(x.invoice_no||'View invoice')}
            (${invoiceReels.length} reels)
          </summary>

          <div class="scroll" style="min-width:650px;padding:10px 0">
            <table>
              <thead>
                <tr>
                  <th>Reel ID</th>
                  <th>Grade</th>
                  <th>GSM</th>
                  <th>BF</th>
                  <th>Width mm</th>
                  <th>Weight kg</th>
                  <th>Rate ₹/kg</th>
                  <th>Value ₹</th>
                </tr>
              </thead>
              <tbody>
                ${invoiceReels.map(r=>`
                  <tr>
                    <td>${esc(r.reel_id)}</td>
                    <td>${esc(r.grade)}</td>
                    <td>${fmt(r.gsm,0)}</td>
                    <td>${fmt(r.bf)}</td>
                    <td>${fmt(r.width_mm,0)}</td>
                    <td>${fmt(r.original_weight_kg)}</td>
                    <td>₹${fmt(r.unit_cost_per_kg)}</td>
                    <td>₹${fmt(r.original_weight_kg*r.unit_cost_per_kg)}</td>
                  </tr>
                `).join('')||'<tr><td colspan="8">No reel records found for this invoice.</td></tr>'}
              </tbody>
            </table>
          </div>

          <p><strong>Total reels:</strong> ${invoiceReels.length}</p>
          <p><strong>Total weight:</strong> ${fmt(invoiceReels.reduce((s,r)=>s+Number(r.original_weight_kg||0),0))} kg</p>
          <p><strong>Total value:</strong> ₹${fmt(invoiceReels.reduce((s,r)=>s+Number(r.original_weight_kg||0)*Number(r.unit_cost_per_kg||0),0))}</p>
        </details>
      </td>
      <td>${esc(x.grade)}</td>
      <td>${fmt(x.total_weight_kg)}</td>
      <td>₹${fmt(x.price_per_kg)}</td>
      <td>₹${fmt(x.total_cost)}</td>
      <td>${actionButton('purchase_receipts',x.id)}</td>
    </tr>
  `;
}).join('')||empty(8);


  const opts=jobs.filter(x=>!['completed','cancelled'].includes(x.status))
    .map(x=>`<option value="${esc(x.id)}">${esc(x.job_no)} — ${esc(x.product)}</option>`)
    .join('')||'<option value="">Create a job first</option>';

  $('#issueJob').innerHTML=opts;
  $$('.jobSelect').forEach(x=>x.innerHTML=opts);

  $('#jobRows').innerHTML=jobs.map(j=>`
    <tr>
      <td>${esc(j.job_no)}</td>
      <td>${esc(j.customer||'—')}</td>
      <td>${esc(j.product)}</td>
      <td>${fmt(j.order_qty,0)}</td>
      <td>${fmt(sum(issues.filter(x=>x.job_id===j.id),'weight_kg'))}</td>
      <td>${fmt(sum(returns.filter(x=>x.job_id===j.id),'weight_kg'))}</td>
      <td>${fmt(sum(wastes.filter(x=>x.job_id===j.id),'weight_kg'))}</td>
      <td>${esc(j.status)}</td>
      <td class="action-cell">
        ${j.status==='completed'?'':`<button class="secondary small-button" data-complete="${esc(j.id)}">Complete</button>`}
        ${actionButton('production_jobs',j.id)}
      </td>
    </tr>
  `).join('')||empty(9);

  $('#issueRows').innerHTML=issues.map(x=>`
    <tr>
      <td>${esc(jobs.find(j=>j.id===x.job_id)?.job_no||'—')}</td>
      <td>${esc(x.reel_id||'—')}</td>
      <td>${fmt(x.weight_kg)}</td>
      <td>${esc(x.issue_method||'—')}</td>
      <td>₹${fmt(x.unit_cost_per_kg)}</td>
      <td>${esc(String(x.created_at||'').slice(0,10))}</td>
      <td>${actionButton('roll_issues',x.id)}</td>
    </tr>
  `).join('')||empty(7);

  const adj=[
    ...returns.map(x=>({
      table:'roll_returns',id:x.id,t:'Return',d:x.return_date,
      j:jobs.find(j=>j.id===x.job_id)?.job_no,
      i:x.reel_id,w:x.weight_kg,c:x.condition
    })),
    ...wastes.map(x=>({
      table:'wastage_entries',id:x.id,t:'Wastage',d:x.waste_date,
      j:jobs.find(j=>j.id===x.job_id)?.job_no,
      i:x.reason,w:x.weight_kg,c:'—'
    }))
  ];

  $('#adjustmentRows').innerHTML=adj.length?adj.map(x=>`
    <tr>
      <td>${x.t}</td>
      <td>${esc(x.d)}</td>
      <td>${esc(x.j||'—')}</td>
      <td>${esc(x.i)}</td>
      <td>${fmt(x.w)}</td>
      <td>${esc(x.c)}</td>
      <td>${actionButton(x.table,x.id)}</td>
    </tr>
  `).join(''):empty(7);

  $('#rPurchased').textContent=fmt(pw);
  $('#rIssued').textContent=fmt(sum(issues,'weight_kg'));
  $('#rReturned').textContent=fmt(sum(returns,'weight_kg'));
  $('#rWaste').textContent=fmt(sum(wastes,'weight_kg'));

  $('#valuationRows').innerHTML=grades.map(g=>{
    const w=sum(av.filter(x=>x.grade===g),'current_weight_kg');
    const c=costs[g]||0;
    return `<tr>
      <td>${esc(g)}</td>
      <td>${fmt(w)}</td>
      <td>₹${fmt(c)}</td>
      <td>₹${fmt(w*c)}</td>
    </tr>`;
  }).join('');
}

/* =========================================================
   DEBTORS AND CREDITORS
   ========================================================= */

function paymentTotal(entryId){
  return sum(accountPayments.filter(p=>p.transaction_id===entryId),'amount');
}

function accountBalance(entry){
  const paid = paymentTotal(entry.id);

  const returnCreditAllocated = entry.entry_type === 'creditor'
    ? supplierReturnCreditAllocations
        .filter(a =>
          a.creditor_transaction_id === entry.id &&
          a.status === 'active'
        )
        .reduce((total,a) => total + Number(a.allocated_amount || 0), 0)
    : 0;

  return Math.max(
    0,
    Number(entry.amount || 0) - paid - returnCreditAllocated
  );
}

function dueStatus(entry){
  const balance=accountBalance(entry);
  if(balance<=0)return 'paid';

  const diff=Math.round(
    (new Date(entry.due_date+'T12:00:00')-
    new Date(today()+'T12:00:00'))/86400000
  );

  if(diff<0)return 'overdue';
  if(diff<=5)return 'due-soon';
  return 'open';
}

function statusLabel(status){
  return {
    paid:'Paid',
    overdue:'Overdue',
    'due-soon':'Due within 5 days',
    open:'Pending'
  }[status]||status;
}

function renderAccounts(){
  if(!$('#accountRows'))return;

  const active=accountEntries.map(e=>{
    const returnCreditAllocated = e.entry_type === 'creditor'
      ? sum(
          supplierReturnCreditAllocations.filter(a =>
            a.creditor_transaction_id === e.id &&
            a.status === 'active'
          ),
          'allocated_amount'
        )
      : 0;

    return {
      ...e,
      paid:paymentTotal(e.id),
      returnCreditAllocated,
      balance:accountBalance(e),
      status:dueStatus(e)
    };
  });

  $('#aDebtors').textContent='₹'+fmt(
    sum(active.filter(x=>x.entry_type==='debtor'),'balance')
  );

  $('#aCreditors').textContent='₹'+fmt(
    sum(active.filter(x=>x.entry_type==='creditor'),'balance')
  );

  $('#aNear').textContent='₹'+fmt(
    sum(active.filter(x=>x.status==='due-soon'),'balance')
  );

  $('#aOverdue').textContent='₹'+fmt(
    sum(active.filter(x=>x.status==='overdue'),'balance')
  );

  $('#accountRows').innerHTML=active.length?active.map(x=>{
    const cls=x.status==='overdue'?'payment-overdue':
      x.status==='due-soon'?'payment-near':
      x.status==='paid'?'payment-paid':'';

    return `<tr class="${cls}">
      <td>${x.entry_type==='debtor'?'Debtor':'Creditor'}</td>
      <td>${esc(x.party_name)}</td>
      <td>${esc(x.transaction_date)}</td>
      <td>${esc(x.due_date)}</td>
      <td>₹${fmt(x.amount)}</td>
      <td>₹${fmt(x.paid)}</td>
      <td>₹${fmt(x.returnCreditAllocated)}</td>
      <td><strong>₹${fmt(x.balance)}</strong></td>
      <td><span class="payment-status ${x.status}">${statusLabel(x.status)}</span></td>
      <td class="action-cell">
        ${x.balance>0?`<button class="small-button" data-add-payment="${esc(x.id)}">Add payment</button>`:''}
        <button class="secondary small-button" data-payment-history="${esc(x.id)}">History</button>
        ${actionButton('credit_transactions',x.id)}
      </td>
    </tr>`;
  }).join(''):empty(10);

  const sortedPayments=[...accountPayments].sort((a,b)=>
    String(b.payment_date).localeCompare(String(a.payment_date))
  );

  $('#paymentRows').innerHTML=sortedPayments.length?sortedPayments.map(p=>{
    const entry=accountEntries.find(e=>e.id===p.transaction_id);

    return `<tr>
      <td>${esc(p.payment_date)}</td>
      <td>${entry?.entry_type==='debtor'?'Debtor':'Creditor'}</td>
      <td>${esc(entry?.party_name||'Account unavailable')}</td>
      <td>₹${fmt(p.amount)}</td>
      <td>${esc(p.notes||'—')}</td>
      <td>${actionButton('credit_payments',p.id)}</td>
    </tr>`;
  }).join(''):empty(6);
}


/* =========================================================
   PAYMENTS
   ========================================================= */

async function addPayment(id){
  const entry=accountEntries.find(e=>e.id===id);
  if(!entry)return;

  const balance=accountBalance(entry);
  if(balance<=0){
    msg('This invoice is already fully paid.',true);
    return;
  }

  const amountText=prompt(
    `Outstanding balance: ₹${fmt(balance)}\nEnter payment amount ₹:`
  );
  if(amountText===null)return;

  const amount=Number(amountText);

  if(!Number.isFinite(amount)||amount<=0){
    msg('Enter a valid payment amount.',true);
    return;
  }

  if(amount>balance+0.001){
    msg('Payment cannot exceed outstanding balance.',true);
    return;
  }

  const paymentDate=prompt('Payment date (YYYY-MM-DD):',today());
  if(paymentDate===null)return;

  if(!/^\d{4}-\d{2}-\d{2}$/.test(paymentDate)||
    Number.isNaN(Date.parse(paymentDate+'T12:00:00'))){
    msg('Enter payment date in YYYY-MM-DD format.',true);
    return;
  }

  const notes=prompt('Payment notes / reference (optional):','');
  if(notes===null)return;

  await save(async()=>{
    const {error}=await db.from('credit_payments').insert({
      transaction_id:id,
      payment_date:paymentDate,
      amount,
      notes:notes.trim()||null
    });

    if(error)throw error;
  });
}

function showPaymentHistory(id){
  const entry=accountEntries.find(e=>e.id===id);
  if(!entry)return;

  const list=accountPayments.filter(p=>p.transaction_id===id);

  if(!list.length){
    alert(`No payments recorded yet for ${entry.party_name}.`);
    return;
  }

  const lines=list.map(p=>
    `${p.payment_date} — ₹${fmt(p.amount)}${p.notes?' — '+p.notes:''}`
  );

  alert(
    `Payment history: ${entry.party_name}\n\n${lines.join('\n')}\n\nTotal paid: ₹${fmt(paymentTotal(id))}\nOutstanding: ₹${fmt(accountBalance(entry))}`
  );
}

/* =========================================================
   EDIT REQUESTS — STAFF AND ADMIN
   ========================================================= */

function requestStatusLabel(s){
  return {
    pending:'Pending admin review',
    approved:'Approved — awaiting staff application',
    rejected:'Rejected',
    completed:'Completed'
  }[s]||s;
}

function renderEditRequests(){
  const body=$('#editRequestRows');
  if(!body)return;

  const list=[...editRequests].sort((a,b)=>
    String(b.requested_at).localeCompare(String(a.requested_at))
  );

  body.innerHTML=list.length?list.map(r=>{
    let action='';

    if(isAdmin&&r.status==='pending'){
      action=`<button class="secondary small-button" data-review-request="${esc(r.id)}">Review</button>`;
    }else if(!isAdmin&&r.requested_by===currentUser?.id&&r.status==='approved'){
      action=`<button class="small-button" data-apply-request="${esc(r.id)}">Apply approved edit</button>`;
    }

    return `<tr>
      <td>${esc(String(r.requested_at||'').replace('T',' ').slice(0,16))}</td>
      <td>${esc(tableLabels[r.table_name]||r.table_name)}</td>
      <td>${esc(r.record_id)}</td>
      <td>${esc(r.reason)}</td>
      <td><span class="payment-status ${r.status==='completed'?'paid':r.status==='rejected'?'overdue':r.status==='approved'?'due-soon':'open'}">${esc(requestStatusLabel(r.status))}</span></td>
      <td>${esc(r.admin_note||'—')}</td>
      <td class="action-cell">${action}</td>
    </tr>`;
  }).join(''):empty(7);
}

/* =========================================================
   ADMIN REVIEW — SHOW ONLY ACTUAL CHANGES
   ========================================================= */

async function reviewRequest(id){
  if(!isAdmin){
    msg('Only administrators can review edit requests.',true);
    return;
  }

  const request=editRequests.find(r=>r.id===id);
  if(!request)return;

  activeReviewRequest=request;

  const record=recordFor(request.table_name,request.record_id);
  const proposed=request.proposed_changes||{};

  const fieldLabels={};

  (editableFields[request.table_name]||[]).forEach(field=>{
    fieldLabels[field[0]]=field[1];
  });

  if(request.table_name==='credit_transactions'){
    fieldLabels.notes='Invoice number / Notes';
  }

  const displayValue=value=>{
    if(value===null||value===undefined||value===''){
      return '—';
    }
    return String(value);
  };

  const changedFields=Object.entries(proposed).filter(([key,newValue])=>{
    if(!record)return true;
    return String(record[key]??'')!==String(newValue??'');
  });

  const comparisonRows=changedFields.map(([key,newValue])=>`
    <tr>
      <td><strong>${esc(fieldLabels[key]||key)}</strong></td>
      <td>${esc(displayValue(record?.[key]))}</td>
      <td><strong style="color:#287044">
        ${esc(displayValue(newValue))}
      </strong></td>
    </tr>
  `).join('');

  $('#reviewRequestDetails').innerHTML=`
    <p><strong>Module:</strong>
      ${esc(tableLabels[request.table_name]||request.table_name)}
    </p>

    <p><strong>Record ID:</strong>
      ${esc(request.record_id)}
    </p>

    <p><strong>Reason from staff:</strong><br>
      ${esc(request.reason)}
    </p>

    <h3>Requested changes</h3>

    ${
      !record
      ? `<p class="danger-text">Current record not found. Please check this record before approving.</p>`
      : changedFields.length
        ? `
          <div class="scroll">
            <table>
              <thead>
                <tr>
                  <th>Field</th>
                  <th>Current value</th>
                  <th>Proposed value</th>
                </tr>
              </thead>
              <tbody>${comparisonRows}</tbody>
            </table>
          </div>
          <p class="muted">${changedFields.length} field(s) have changed.</p>
        `
        : `<p class="muted">No differences found between the current and proposed values.</p>`
    }
  `;

  $('#reviewAdminNote').value=request.admin_note||'';

  $('#approveEditRequest').disabled=!record||changedFields.length===0;
  $('#rejectEditRequest').disabled=false;

  $('#reviewRequestDialog').showModal();
}

async function decideRequest(approve){
  if(!isAdmin||!activeReviewRequest){
    msg('No request selected for review.',true);
    return;
  }

  const button=approve?$('#approveEditRequest'):$('#rejectEditRequest');
  button.disabled=true;

  try{
    const {error}=await db.rpc('approve_erp_edit_request',{
      p_request_id:activeReviewRequest.id,
      p_approve:approve,
      p_note:$('#reviewAdminNote').value.trim()||null
    });

    if(error)throw error;

    $('#reviewRequestDialog').close();
    activeReviewRequest=null;

    await load();
    msg(approve?'Edit request approved. The staff member can now apply it.':'Edit request rejected.');

  }catch(e){
    console.error('Request review error:',e);
    msg('Unable to update request: '+(e.message||e),true);
  }finally{
    button.disabled=false;
  }
}

async function applyApprovedRequest(id){
  if(isAdmin){
    msg('Sign in as the requesting staff member to apply their approved request.',true);
    return;
  }

  const request=editRequests.find(r=>r.id===id);

  if(!request||request.requested_by!==currentUser?.id||request.status!=='approved'){
    msg('This request is not available for application.',true);
    return;
  }

  if(!confirm('Apply the exact values approved by the administrator? This request can only be applied once.')){
    return;
  }

  try{
    const {data,error}=await db.rpc('apply_erp_edit_request',{
      p_request_id:id
    });

    if(error)throw error;

    await load();
    msg('Approved correction applied successfully.');

  }catch(e){
    console.error('Apply approved edit error:',e);
    msg('Could not apply approved edit: '+(e.message||e),true);
  }
}

$('#approveEditRequest').onclick=()=>decideRequest(true);
$('#rejectEditRequest').onclick=()=>decideRequest(false);
$('#closeReviewRequest').onclick=()=>{
  $('#reviewRequestDialog').close();
  activeReviewRequest=null;
};

/* =========================================================
   ADMIN EDIT HISTORY — READABLE OLD / NEW VALUES
   ========================================================= */

function renderEditHistory(){
  const body=$('#editHistoryRows');
  if(!body)return;

  if(!isAdmin){
    body.innerHTML=empty(7);
    return;
  }

  const fieldLabels={
    reel_id:'Reel ID',
    grade:'Grade',
    gsm:'GSM',
    bf:'BF',
    width_mm:'Width (mm)',
    original_weight_kg:'Original weight (kg)',
    current_weight_kg:'Current weight (kg)',
    status:'Status',
    source_type:'Source type',
    supplier:'Supplier',
    invoice_no:'Invoice number',
    purchase_date:'Purchase date',
    price_per_kg:'Price per kg',
    total_weight_kg:'Total weight (kg)',
    total_cost:'Total cost',
    job_no:'Job number',
    customer:'Customer',
    product:'Product',
    order_qty:'Order quantity',
    due_date:'Due date',
    notes:'Notes / Invoice number',
    weight_kg:'Weight (kg)',
    issue_method:'Issue method',
    unit_cost_per_kg:'Unit cost per kg',
    return_date:'Return date',
    condition:'Condition',
    reason:'Reason',
    waste_date:'Wastage date',
    entry_type:'Account type',
    party_name:'Customer / Supplier',
    transaction_date:'Transaction date',
    amount:'Amount (₹)',
    payment_date:'Payment date'
  };

  const normalizeValues=values=>{
    if(values&&typeof values==='object'&&!Array.isArray(values)){
      return values;
    }

    if(typeof values==='string'){
      try{
        const parsed=JSON.parse(values);
        if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed)){
          return parsed;
        }
      }catch(e){
        console.warn('Could not parse edit history values:',e);
      }
    }

    return {};
  };

  const displayValue=value=>{
    if(value===null||value===undefined||value===''){
      return '—';
    }

    if(typeof value==='object'){
      return JSON.stringify(value);
    }

    return String(value);
  };

  const renderChanges=(oldValues,newValues)=>{
    const oldData=normalizeValues(oldValues);
    const newData=normalizeValues(newValues);

    const keys=[...new Set([
      ...Object.keys(oldData),
      ...Object.keys(newData)
    ])];

    const changedKeys=keys.filter(key=>
      JSON.stringify(oldData[key]??null)!==
      JSON.stringify(newData[key]??null)
    );

    if(!changedKeys.length){
      return '<span class="muted">No field differences recorded.</span>';
    }

    return `
      <div class="history-values">
        <table>
          <thead>
            <tr>
              <th>Field</th>
              <th>Old value</th>
              <th>New value</th>
            </tr>
          </thead>
          <tbody>
            ${changedKeys.map(key=>`
              <tr>
                <td><strong>${esc(fieldLabels[key]||key)}</strong></td>
                <td>${esc(displayValue(oldData[key]))}</td>
                <td><strong>${esc(displayValue(newData[key]))}</strong></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
  };

  body.innerHTML=editHistory.length
    ?editHistory.map(h=>`
      <tr>
        <td>${esc(String(h.changed_at||'').replace('T',' ').slice(0,19))}</td>
        <td>${esc(tableLabels[h.table_name]||h.table_name)}</td>
        <td>${esc(h.record_id)}</td>
        <td>${esc(h.changed_by)}</td>
        <td>${esc(h.approved_by||'Direct admin edit')}</td>
        <td>${esc(h.reason||'—')}</td>
        <td>${renderChanges(h.old_values,h.new_values)}</td>
      </tr>
    `).join('')
    :empty(7);
}

// Sign out
const signOutButton = $('#signOut');

if (signOutButton) {
  signOutButton.addEventListener('click', async () => {
    if (!db) return;

    signOutButton.disabled = true;

    const { error } = await db.auth.signOut();

    if (error) {
      msg(error.message, true);
      signOutButton.disabled = false;
      return;
    }

    currentUser = null;
    isAdmin = false;

    window.location.replace('login.html');
  });
}

// Supabase authentication state changes
if (db) {
  db.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT' || !session) {
      currentUser = null;
      isAdmin = false;
      window.location.replace('login.html');
    }
  });
}


/* =========================================================
   NAVIGATION AND GENERAL BUTTONS
   ========================================================= */

$$('nav button').forEach(b=>{
  b.onclick=()=>{
    if(b.dataset.tab==='editHistory'&&!isAdmin){
      msg('Admin access required.',true);
      return;
    }
    showTab(b.dataset.tab);
  };
});

$('#refresh').onclick=load;
$('#refreshAccounts').onclick=load;
$('#refreshEditRequests').onclick=load;
$('#refreshEditHistory').onclick=()=>{
  if(!isAdmin){
    msg('Admin access required.',true);
    return;
  }
  load();
};

$('#stockSearch').oninput=render;
$('#stockGrade').onchange=render;

$$('[data-modal]').forEach(b=>b.onclick=()=>{
  $('#opening').showModal();
});

$('#closeModal').onclick=()=>$('#opening').close();
$('#closeRecordEdit').onclick=()=>$('#recordEditDialog').close();

$('#issueMethod').onchange=e=>{
  const bulk=e.target.value==='bulk';
  $('#reelField').hidden=bulk;
  $('#gradeField').hidden=!bulk;
  $('#weightField').hidden=!bulk;
};

/* =========================================================
   GLOBAL EDIT BUTTON HANDLING
   ========================================================= */

document.addEventListener('click',async e=>{
  const edit=e.target.closest('[data-record-edit]');
  if(edit){
    openRecordEditor(edit.dataset.recordEdit,edit.dataset.recordId);
    return;
  }

  const review=e.target.closest('[data-review-request]');
  if(review){
    reviewRequest(review.dataset.reviewRequest);
    return;
  }

  const apply=e.target.closest('[data-apply-request]');
  if(apply){
    applyApprovedRequest(apply.dataset.applyRequest);
  }
   
  // EDIT PURCHASE RETURN
  const editReturn=e.target.closest('[data-edit-purchase-return]');

  if(editReturn){
    if(!req()||!isAdmin){
      msg('Only administrators can edit purchase returns.',true);
      return;
    }

    const id=editReturn.dataset.editPurchaseReturn;
    const record=purchaseReturns.find(r=>String(r.id)===String(id));

    if(!record){
      msg('Purchase return not found. Refresh and try again.',true);
      return;
    }

    const line=purchaseReturnLines.find(
      l=>String(l.return_id)===String(id)
    );

    if(!line){
      msg('Purchase return reel details not found.',true);
      return;
    }

    const weightInput=prompt(
      'Enter revised return weight in kg:',
      String(line.returned_weight_kg)
    );

    if(weightInput===null)return;

    const newWeight=Number(weightInput);

    if(!Number.isFinite(newWeight)||newWeight<=0){
      msg('Enter a valid positive return weight.',true);
      return;
    }

    const dateInput=prompt(
      'Enter return date (YYYY-MM-DD):',
      record.return_date
    );

    if(dateInput===null)return;

    if(!/^\d{4}-\d{2}-\d{2}$/.test(dateInput)){
      msg('Enter the date in YYYY-MM-DD format.',true);
      return;
    }

    const reasonInput=prompt(
      'Enter reason for the return correction:',
      record.reason||''
    );

    if(reasonInput===null)return;

    const newReason=reasonInput.trim();

    if(!newReason){
      msg('Return reason cannot be empty.',true);
      return;
    }

    if(!confirm('Save these purchase return changes? Stock and supplier credits will be recalculated.')){
      return;
    }

    await save(async()=>{
      const {error}=await db.rpc('edit_purchase_return',{
        p_return_id:id,
        p_returned_weight_kg:newWeight,
        p_return_date:dateInput,
        p_reason:newReason
      });

      if(error)throw error;
    });

    return;
  }

  // CANCEL PURCHASE RETURN
  const cancelReturn=e.target.closest('[data-cancel-purchase-return]');

  if(cancelReturn){
    if(!req()||!isAdmin){
      msg('Only administrators can cancel purchase returns.',true);
      return;
    }

    const id=cancelReturn.dataset.cancelPurchaseReturn;
    const record=purchaseReturns.find(r=>String(r.id)===String(id));

    if(!record){
      msg('Purchase return not found. Refresh and try again.',true);
      return;
    }

    const reason=prompt('Enter the reason for cancelling this return:');

    if(reason===null)return;

    if(!reason.trim()){
      msg('Cancellation reason is required.',true);
      return;
    }

    if(!confirm('Cancel this purchase return? Its stock and supplier credit will be reversed.')){
      return;
    }

    await save(async()=>{
      const {error}=await db.rpc('cancel_purchase_return',{
        p_return_id:id,
        p_reason:reason.trim()
      });

      if(error)throw error;
    });

    return;
  }
});

/* =========================================================
   OPENING STOCK
   ========================================================= */

$('#openingForm').onsubmit=e=>{
  e.preventDefault();
  const x=fd(e.target);

  save(async()=>{
    const {error}=await db.from('rolls').insert({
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


/* =========================================================
   PURCHASES V3 — MULTIPLE REELS, INDIVIDUAL RATES
   ========================================================= */

function selectedSupplier(){
  const form=$('#purchaseForm');
  return form?.querySelector('[name="supplier_id"]')?.value||null;
}

function supplierNameById(id){
  return suppliers.find(s=>s.id===id)?.supplier_name||'';
}

function renderPurchaseSupplierOptions(){
  const field=$('#purchaseForm')?.querySelector('[name="supplier_id"]');
  if(!field)return;

  const current=field.value;

  field.innerHTML=`
    <option value="">Manual supplier name / not registered</option>
    ${suppliers.filter(s=>s.is_active).map(s=>`
      <option value="${esc(s.id)}">${esc(s.supplier_name)}</option>
    `).join('')}
  `;

  if(current&&suppliers.some(s=>s.id===current&&s.is_active)){
    field.value=current;
  }
}
  function renderPurchaseReturnSupplierOptions(){
  const field=$('#returnSupplier');
  if(!field)return;

  const current=field.value;

  const activeSuppliers=suppliers
    .filter(s=>s.is_active)
    .sort((a,b)=>a.supplier_name.localeCompare(b.supplier_name));

  field.innerHTML=
    '<option value="">Select supplier</option>'+
    activeSuppliers.map(s=>
      `<option value="${esc(s.id)}">${esc(s.supplier_name)}</option>`
    ).join('');

  if(current&&activeSuppliers.some(s=>s.id===current)){
    field.value=current;
  }
}
   function renderPurchaseReturnInvoiceOptions(){
  const field=$('#returnPurchase');
  if(!field)return;

  const supplierId=$('#returnSupplier')?.value||'';
  const current=field.value;

  const invoices=purchases
    .filter(p=>p.supplier_id===supplierId)
    .sort((a,b)=>
      String(b.purchase_date).localeCompare(String(a.purchase_date))
    );

  field.innerHTML=
    '<option value="">Select purchase invoice</option>'+
    invoices.map(p=>{
      const invoiceReels=rolls.filter(
        r=>r.purchase_receipt_id===p.id
      );

      return `<option value="${esc(p.id)}">
        ${esc(p.invoice_no||'No invoice number')} — ${esc(p.purchase_date)}
        (${invoiceReels.length} reels)
      </option>`;
    }).join('');

  if(current&&invoices.some(p=>p.id===current)){
    field.value=current;
  }
}
   function renderPurchaseReturnRollOptions(){
  const field=$('#returnRoll');
  if(!field)return;

  const purchaseId=$('#returnPurchase')?.value||'';
  const current=field.value;

  const availableReels=rolls
    .filter(r=>
      r.purchase_receipt_id===purchaseId&&
      (r.status==='available'||r.status==='hold') && Number(r.current_weight_kg)>0
    )
    .sort((a,b)=>a.reel_id.localeCompare(b.reel_id));

  field.innerHTML=
    '<option value="">Select reel</option>'+
    availableReels.map(r=>`
      <option value="${esc(r.id)}">
        ${esc(r.reel_id)} — ${esc(r.grade)} —
        ${fmt(r.current_weight_kg)} kg available
      </option>
    `).join('');

  if(current&&availableReels.some(r=>r.id===current)){
    field.value=current;
  }

  updatePurchaseReturnCalculation();
}
   function updatePurchaseReturnCalculation(){
  const rollId=$('#returnRoll')?.value||'';
  const roll=rolls.find(r=>r.id===rollId);

  const available=roll?Number(roll.current_weight_kg):0;
  const rate=roll?Number(roll.unit_cost_per_kg):0;
  const weight=Number($('#returnWeight')?.value||0);

  $('#returnAvailableWeight').value=roll?fmt(available):'';
  $('#returnRate').value=roll?'₹'+fmt(rate):'';
  $('#returnValue').value=
    roll&&weight>0&&weight<=available
      ?'₹'+fmt(weight*rate)
      :'₹0.00';
}
   // PURCHASE RETURNS — DROPDOWN EVENTS

$('#returnSupplier')?.addEventListener('change',()=>{
  $('#returnPurchase').value='';
  $('#returnRoll').innerHTML=
    '<option value="">Select reel</option>';

  renderPurchaseReturnInvoiceOptions();
  updatePurchaseReturnCalculation();
});

$('#returnPurchase')?.addEventListener('change',()=>{
  $('#returnRoll').value='';
  renderPurchaseReturnRollOptions();
});

$('#returnRoll')?.addEventListener('change',()=>{
  updatePurchaseReturnCalculation();
});

$('#returnWeight')?.addEventListener('input',()=>{
  updatePurchaseReturnCalculation();
});
   // PURCHASE RETURNS — REFRESH BUTTON

$('#refreshPurchaseReturns')?.addEventListener('click',()=>{
  load();
});

   // PURCHASE RETURNS — HISTORY

function renderPurchaseReturns(){

  const body=$('#purchaseReturnRows');
  if(!body)return;

  const dateField=$('#returnDate');
  if(dateField&&!dateField.value){
  dateField.value=today();
}

  const sorted=[...purchaseReturns].sort((a,b)=>
    String(b.return_date).localeCompare(String(a.return_date))
  );

  body.innerHTML=sorted.length?sorted.map(r=>{
    const supplier=supplierNameById(r.supplier_id)||'Unknown supplier';

    const purchase=purchases.find(
      p=>p.id===r.purchase_receipt_id
    );

    
const actions=r.status==='active'
  ? (isAdmin
      ? `<button class="small-button" data-edit-purchase-return="${esc(r.id)}">Edit</button>
         <button class="secondary small-button" data-cancel-purchase-return="${esc(r.id)}">Cancel</button>`
      : '—')
  : '—';

    return `<tr>
      <td>${esc(r.return_number)}</td>
      <td>${esc(r.return_date)}</td>
      <td>${esc(supplier)}</td>
      <td>${esc(purchase?.invoice_no||'—')}</td>
      <td>${fmt(r.total_weight_kg)} kg</td>
      <td>₹${fmt(r.total_value)}</td>
      <td>${esc(r.status)}</td>
      <td>${actions}</td>
    </tr>`;
  }).join(''):empty(8);

  const creditBox=$('#supplierReturnCreditSummary');
  if(!creditBox)return;

  const activeCredits=supplierReturnCredits.filter(
    c=>c.status==='active'
  );

  const supplierIds=[
    ...new Set(activeCredits.map(c=>c.supplier_id))
  ];

  creditBox.innerHTML=supplierIds.length?`
    <div class="scroll">
      <table>
        <thead>
          <tr>
            <th>Supplier</th>
            <th>Total return credit</th>
            <th>Applied</th>
            <th>Available credit</th>
          </tr>
        </thead>
        <tbody>
          ${supplierIds.map(id=>{
            const credits=activeCredits.filter(c=>c.supplier_id===id);
            const total=sum(credits,'credit_amount');
            const available=sum(credits,'available_amount');

            return `<tr>
              <td>${esc(supplierNameById(id)||'Unknown supplier')}</td>
              <td>₹${fmt(total)}</td>
              <td>₹${fmt(total-available)}</td>
              <td>₹${fmt(available)}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>
  `:'No supplier return credits available.';
}

   // PURCHASE RETURNS — SAVE
$('#purchaseReturnForm').onsubmit=async e=>{
  e.preventDefault();

  const form=e.target;
  const x=fd(form);

  if(!req())return;

  const supplierId=x.supplier_id;
  const purchaseId=x.purchase_receipt_id;
  const rollId=x.roll_id;
  const weight=Number(x.returned_weight_kg);
  const returnDate=x.return_date;
  const reason=(x.reason||'').trim();

  if(!supplierId||!purchaseId||!rollId){
    msg('Select supplier, purchase invoice and reel.',true);
    return;
  }

  if(!Number.isFinite(weight)||weight<=0){
    msg('Enter a valid return weight.',true);
    return;
  }

  if(!returnDate||!reason){
    msg('Enter return date and reason.',true);
    return;
  }

  const selectedRoll=rolls.find(r=>r.id===rollId);

  if(!selectedRoll||selectedRoll.purchase_receipt_id!==purchaseId){
    msg('The selected reel does not belong to this invoice.',true);
    return;
  }

  if(weight>Number(selectedRoll.current_weight_kg)){
    msg('Return weight cannot exceed available reel weight.',true);
    return;
  }

  await save(async()=>{
    const {error}=await db.rpc('create_purchase_return',{
      p_supplier_id:supplierId,
      p_purchase_receipt_id:purchaseId,
      p_roll_id:rollId,
      p_returned_weight_kg:weight,
      p_return_date:returnDate,
      p_reason:reason
    });

    if(error)throw error;

    form.reset();
    updatePurchaseReturnCalculation();
  });
};

function purchaseReelRowHTML(){
  return `
    <tr data-purchase-reel>
      <td><input data-field="reel_id" required placeholder="R-001"></td>
      <td>
     <select data-field="grade" required>
        <option value="Kraft">Kraft</option>
        <option value="White Duplex">White Duplex</option>
        <option value="Golden Yellow">Golden Yellow</option>
        <option value="Mixed">Mixed</option>
      </select>
      </td>
      <td><input data-field="gsm" type="number" min="1" required></td>
      <td><input data-field="bf" type="number" min="1" step=".1" required></td>
      <td><input data-field="width_mm" type="number" min="1" required></td>
      <td><input data-field="weight_kg" type="number" min=".01" step=".01" required></td>
      <td><input data-field="rate_per_kg" type="number" min="0" step=".01" required></td>
      <td><output data-field="amount">₹0.00</output></td>
      <td><button type="button" data-remove-reel class="secondary">Remove</button></td>
    </tr>
  `;
}

function getPurchaseReelValues(){
  return [...$('#purchaseReelRows').querySelectorAll('[data-purchase-reel]')]
    .map(row=>{
      const value=field=>row.querySelector(`[data-field="${field}"]`)?.value.trim()||'';

      return {
        reel_id:value('reel_id'),
        grade:value('grade'),
        gsm:Number(value('gsm')),
        bf:Number(value('bf')),
        width_mm:Number(value('width_mm')),
        weight_kg:Number(value('weight_kg')),
        rate_per_kg:Number(value('rate_per_kg'))
      };
    });
}

function updatePurchaseSummary(){
  const body=$('#purchaseReelRows');
  if(!body)return;

  const reels=getPurchaseReelValues();

  let totalWeight=0;
  let totalCost=0;

  body.querySelectorAll('[data-purchase-reel]').forEach(row=>{
    const weight=Number(row.querySelector('[data-field="weight_kg"]').value);
    const rate=Number(row.querySelector('[data-field="rate_per_kg"]').value);

    const amount=weight>0&&rate>=0?weight*rate:0;

    row.querySelector('[data-field="amount"]').textContent='₹'+fmt(amount);

    if(weight>0&&rate>=0){
      totalWeight+=weight;
      totalCost+=amount;
    }
  });

  $('#purchaseReelCount').textContent=reels.length;
  $('#purchaseTotalWeight').textContent=fmt(totalWeight);
  $('#purchaseTotalCost').textContent='₹'+fmt(totalCost);
  $('#purchaseAverageRate').textContent='₹'+fmt(
    totalWeight>0?totalCost/totalWeight:0
  );
}

function resetPurchaseReels(){
  $('#purchaseReelRows').innerHTML=purchaseReelRowHTML();
  updatePurchaseSummary();
}

$('#addPurchaseReel').onclick=()=>{
  $('#purchaseReelRows').insertAdjacentHTML('beforeend',purchaseReelRowHTML());
  updatePurchaseSummary();
};

$('#purchaseReelRows').addEventListener('input',updatePurchaseSummary);
$('#purchaseReelRows').addEventListener('change',updatePurchaseSummary);

$('#purchaseReelRows').addEventListener('click',e=>{
  const button=e.target.closest('[data-remove-reel]');
  if(!button)return;

  const rows=$$('#purchaseReelRows [data-purchase-reel]');

  if(rows.length===1){
    rows[0].querySelectorAll('input').forEach(input=>input.value='');
    rows[0].querySelector('[data-field="grade"]').value='Kraft';
  }else{
    button.closest('[data-purchase-reel]').remove();
  }

  updatePurchaseSummary();
});

$('#purchaseForm').onsubmit=e=>{
  e.preventDefault();

  const form=e.target;
  const x=fd(form);
  const reels=getPurchaseReelValues();

  if(!req())return;

  if(!x.purchase_date){
    msg('Select the purchase date.',true);
    return;
  }

  if(!reels.length){
    msg('Add at least one reel.',true);
    return;
  }

  if(reels.some(r=>
    !r.reel_id||
    !grades.includes(r.grade)||
    !Number.isFinite(r.gsm)||r.gsm<=0||
    !Number.isFinite(r.bf)||r.bf<=0||
    !Number.isFinite(r.width_mm)||r.width_mm<=0||
    !Number.isFinite(r.weight_kg)||r.weight_kg<=0||
    !Number.isFinite(r.rate_per_kg)||r.rate_per_kg<=0
  )){
    msg('Check every reel. All specifications, weight and rate must be valid and greater than zero.',true);
    return;
  }

  const reelIds=reels.map(r=>r.reel_id.toLowerCase());

  if(new Set(reelIds).size!==reelIds.length){
    msg('Duplicate Reel IDs found in this invoice. Each reel ID must be unique.',true);
    return;
  }

  const totalWeight=reels.reduce((s,r)=>s+r.weight_kg,0);
  const totalCost=reels.reduce((s,r)=>s+r.weight_kg*r.rate_per_kg,0);
  const averageRate=totalCost/totalWeight;

  const uniqueGrades=[...new Set(reels.map(r=>r.grade))];
  const uniqueGsm=[...new Set(reels.map(r=>r.gsm))];
  const uniqueBf=[...new Set(reels.map(r=>r.bf))];

  const supplierId=selectedSupplier();
  const registeredName=supplierNameById(supplierId);
  const supplierText=(x.supplier||registeredName||'').trim();

  if(!supplierText){
    msg('Select a registered supplier or enter the supplier name.',true);
    return;
  }

  const purchaseData={
    supplier:supplierText,
    invoice_no:x.invoice_no?.trim()||null,
    purchase_date:x.purchase_date,
    grade:uniqueGrades.length===1?uniqueGrades[0]:'Mixed',
    gsm:uniqueGsm.length===1?uniqueGsm[0]:null,
    bf:uniqueBf.length===1?uniqueBf[0]:null,
    total_weight_kg:totalWeight,
    price_per_kg:averageRate,
    total_cost:totalCost
  };

  if(supplierId)purchaseData.supplier_id=supplierId;

  save(async()=>{
    // Save invoice header
    const {data:p,error}=await db
      .from('purchase_receipts')
      .insert(purchaseData)
      .select()
      .single();

    if(error)throw error;

    // Save every reel with its own specifications and rate
    const reelRecords=reels.map(r=>({
      reel_id:r.reel_id,
      grade:r.grade,
      gsm:r.gsm,
      bf:r.bf,
      width_mm:r.width_mm,
      original_weight_kg:r.weight_kg,
      current_weight_kg:r.weight_kg,
      status:'available',
      source_type:'purchase',
      purchase_receipt_id:p.id,
      unit_cost_per_kg:r.rate_per_kg
    }));

    const {error:reelError}=await db
      .from('rolls')
      .insert(reelRecords);

    if(reelError){
      throw Error(
        'Invoice header was saved, but reel records failed: '+reelError.message+
        '. Please contact the administrator before retrying this invoice.'
      );
    }

    form.reset();
    resetPurchaseReels();
    renderPurchaseSupplierOptions();
  });
};

// Initialize purchase form
updatePurchaseSummary();


/* =========================================================
   PRODUCTION JOB
   ========================================================= */

$('#jobForm').onsubmit=e=>{
  e.preventDefault();
  const x=fd(e.target);

  save(async()=>{
    const {error}=await db.from('production_jobs').insert({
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

/* =========================================================
   ISSUE PAPER
   ========================================================= */

$('#issueForm').onsubmit=e=>{
  e.preventDefault();
  const x=fd(e.target);

  save(async()=>{
    if(!x.job_id)throw Error('Select a job');

    let r;

    if(x.method==='exact'){
      const ids=x.reel_ids.split(',').map(s=>s.trim()).filter(Boolean);
      if(!ids.length)throw Error('Enter reel IDs');

      r=await db.rpc('issue_exact_reels',{
        p_job_id:x.job_id,
        p_reel_ids:ids
      });
    }else{
      if(!(Number(x.issue_weight)>0))throw Error('Enter issue weight');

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

/* =========================================================
   RETURN PAPER
   ========================================================= */

$('#returnForm').onsubmit=e=>{
  e.preventDefault();
  const x=fd(e.target);

  save(async()=>{
    const {data:i,error:ie}=await db.from('roll_issues')
      .select('*')
      .eq('job_id',x.job_id)
      .eq('reel_id',x.reel_id)
      .order('created_at',{ascending:false})
      .limit(1)
      .maybeSingle();

    if(ie)throw ie;
    if(!i)throw Error('No issue found for this job and reel');

    const {error}=await db.rpc('record_roll_return',{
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

/* =========================================================
   WASTAGE
   ========================================================= */

$('#wasteForm').onsubmit=e=>{
  e.preventDefault();
  const x=fd(e.target);

  save(async()=>{
    const {error}=await db.from('wastage_entries').insert({
      job_id:x.job_id,
      weight_kg:+x.weight_kg,
      reason:x.reason,
      waste_date:x.waste_date
    });

    if(error)throw error;
    e.target.reset();
  });
};


/* =========================================================
   PRODUCTION COMPLETION
   ========================================================= */

let completionIssues = [];

function closeCompletionForm(){
  const panel = $('#completionPanel');
  const form = $('#completionForm');

  if(panel) panel.hidden = true;
  if(form) form.reset();

  completionIssues = [];

  if($('#completionReturnRows')){
    $('#completionReturnRows').innerHTML = '';
  }
}

function addCompletionReturnRow(){
  const container = $('#completionReturnRows');
  if(!container) return;

  const row = document.createElement('div');
  row.className = 'form';
  row.style.marginBottom = '12px';

  const options = completionIssues.map(issue => `
    <option value="${esc(issue.id)}">
      ${esc(issue.reel_id)} — Issued ${fmt(issue.weight_kg,3)} kg
    </option>
  `).join('');

  row.innerHTML = `
    <label class="wide">Original reel issue
      <select name="issue_id" required>
        <option value="">Select issued reel</option>
        ${options}
      </select>
    </label>

    <label>Returned weight KG
      <input name="weight_kg" type="number"
        min="0.001" step="0.001" required>
    </label>

    <label>Condition
      <select name="condition" required>
        <option value="Reusable">Reusable</option>
        <option value="Damaged">Damaged</option>
      </select>
    </label>

    <div class="wide">
      <button type="button"
        class="secondary small-button"
        data-remove-completion-return>
        Remove this return
      </button>
    </div>
  `;

  container.appendChild(row);
}

async function openCompletionForm(jobId){
  if(!isAdmin){
    msg('Only an administrator can complete a job.',true);
    return;
  }

  try{
    const job = jobs.find(j=>j.id===jobId);

    if(!job){
      msg('Production job not found. Refresh and try again.',true);
      return;
    }

    if(job.status==='completed'){
      msg('This job is already completed.',true);
      return;
    }

    const {data,error} = await db
      .from('roll_issues')
      .select('id,job_id,reel_id,weight_kg')
      .eq('job_id',jobId)
      .order('created_at');

    if(error) throw error;

    completionIssues = data || [];

    if(!completionIssues.length){
      msg('Issue paper to this job before completing it.',true);
      return;
    }

    const panel = $('#completionPanel');
    const form = $('#completionForm');

    if(!panel || !form){
      throw new Error('Completion form HTML was not found.');
    }

    form.reset();

    $('#completionReturnRows').innerHTML = '';

    form.elements.job_id.value = jobId;

    $('#completionJobInfo').textContent =
      `Job ${job.job_no} | ${job.customer || 'No customer'} | ${job.product}`;

    panel.hidden = false;
    panel.scrollIntoView({behavior:'smooth',block:'start'});

  }catch(e){
    console.error(e);
    msg('Could not open completion form: '+e.message,true);
  }
}

// Open completion form
const productionJobRows = $('#jobRows');

if(productionJobRows){
  productionJobRows.onclick = e=>{
    const button = e.target.closest('[data-complete]');
    if(!button) return;

    openCompletionForm(button.dataset.complete);
  };
}

// Add multiple reel returns
const addReturnButton = $('#addCompletionReturn');

if(addReturnButton){
  addReturnButton.onclick = ()=>{
    if(!completionIssues.length){
      msg('No issued reels found.',true);
      return;
    }

    addCompletionReturnRow();
  };
}

// Remove a reel return row
const completionReturnRows = $('#completionReturnRows');

if(completionReturnRows){
  completionReturnRows.onclick = e=>{
    const button = e.target.closest('[data-remove-completion-return]');
    if(button){
      button.closest('.form')?.remove();
    }
  };
}

// Cancel completion
const cancelCompletionButton = $('#cancelCompletion');

if(cancelCompletionButton){
  cancelCompletionButton.onclick = closeCompletionForm;
}
   
// Save production completion to Supabase
const completionFormElement = $('#completionForm');

if(completionFormElement){
  completionFormElement.addEventListener('submit', async e=>{
    e.preventDefault();

    if(!isAdmin){
      msg('Only an administrator can complete a job.',true);
      return;
    }

    const form = completionFormElement;

    const jobId = form.elements.job_id.value;
    const finishedQty = Number(form.elements.finished_qty.value);
    const rejectedQty = Number(form.elements.rejected_qty.value);
    const consumedKg = Number(form.elements.paper_consumed_kg.value);
    const returnedKg = Number(form.elements.paper_returned_kg.value);
    const wastageKg = Number(form.elements.wastage_kg.value);
    const remarks = form.elements.remarks.value.trim();

    const issuedKg = completionIssues.reduce(
      (total, issue)=>total+Number(issue.weight_kg),0
    );

    const returnRows = [
      ...$('#completionReturnRows').querySelectorAll('.form')
    ];

    const returns = returnRows.map(row=>({
      issue_id: row.querySelector('[name="issue_id"]').value,
      weight_kg: Number(row.querySelector('[name="weight_kg"]').value),
      condition: row.querySelector('[name="condition"]').value
    }));

    if(!jobId){
      msg('Production job is missing.',true);
      return;
    }

    if(
      !Number.isInteger(finishedQty) || finishedQty < 0 ||
      !Number.isInteger(rejectedQty) || rejectedQty < 0 ||
      !Number.isFinite(consumedKg) || consumedKg < 0 ||
      !Number.isFinite(returnedKg) || returnedKg < 0 ||
      !Number.isFinite(wastageKg) || wastageKg < 0
    ){
      msg('Please enter valid completion quantities.',true);
      return;
    }

    if(returns.some(r=>
      !r.issue_id ||
      !Number.isFinite(r.weight_kg) ||
      r.weight_kg <= 0
    )){
      msg('Please complete every reel return row correctly.',true);
      return;
    }

    const returnTotal = returns.reduce(
      (total,r)=>total+r.weight_kg,0
    );

    if(Math.abs(returnTotal-returnedKg)>0.001){
      msg('Individual reel returns must equal the total returned paper weight.',true);
      return;
    }

    if(Math.abs(issuedKg-(consumedKg+returnedKg+wastageKg))>0.001){
      msg(
        `Paper reconciliation failed. Total issued: ${issuedKg.toFixed(3)} kg.`,
        true
      );
      return;
    }

    const issueTotals = {};

    returns.forEach(r=>{
      issueTotals[r.issue_id] =
        (issueTotals[r.issue_id]||0)+r.weight_kg;
    });

    for(const [issueId,weight] of Object.entries(issueTotals)){
      const issue = completionIssues.find(i=>i.id===issueId);

      if(!issue || weight>Number(issue.weight_kg)+0.001){
        msg('Returned weight exceeds the original reel issue.',true);
        return;
      }
    }

    save(async()=>{
      const {data,error} = await db.rpc(
        'complete_production_job',
        {
          p_job_id: jobId,
          p_finished_qty: finishedQty,
          p_rejected_qty: rejectedQty,
          p_paper_consumed_kg: consumedKg,
          p_paper_returned_kg: returnedKg,
          p_wastage_kg: wastageKg,
          p_remarks: remarks || null,
          p_returns: returns
        }
      );

      if(error) throw error;

      closeCompletionForm();

      console.log('Production completion result:',data);
    });
  });
}



/* =========================================================
   SAVE DEBTOR / CREDITOR INVOICE
   ========================================================= */

const accountForm=$('#accountForm');

if(accountForm){
  accountForm.addEventListener('submit',async e=>{
    e.preventDefault();
    e.stopPropagation();

    if(!req())return;

    const x=fd(accountForm);

    if(!x.party_name?.trim()){
      msg('Enter customer or supplier name.',true);
      return;
    }

    if(!Number.isFinite(Number(x.amount))||Number(x.amount)<=0){
      msg('Invoice amount must be greater than zero.',true);
      return;
    }

    if(!x.transaction_date||!x.due_date){
      msg('Please enter invoice date and due date.',true);
      return;
    }

    if(x.due_date<x.transaction_date){
      msg('Due date cannot be earlier than invoice date.',true);
      return;
    }

    const button=accountForm.querySelector('button[type="submit"],button:not([type])');

    if(button){
      button.disabled=true;
      button.textContent='Saving invoice...';
    }

    try{
      const normalizedPartyName = x.party_name.trim().replace(/\s+/g,' ').toLowerCase();

const matchedSuppliers = x.entry_type === 'creditor'
  ? suppliers.filter(s =>
      String(s.supplier_name || '').trim().replace(/\s+/g,' ').toLowerCase()
      === normalizedPartyName
    )
  : [];

const supplierId = matchedSuppliers.length === 1
  ? matchedSuppliers[0].id
  : null;

const {data,error}=await db.from('credit_transactions')
  .insert({
  entry_type:x.entry_type,
  party_name:x.party_name.trim(),
  supplier_id:supplierId,
  transaction_date:x.transaction_date,
  due_date:x.due_date,
  amount:Number(x.amount),
  notes:x.notes?.trim()||null
})
.select()
.single();

      if(error)throw error;

      console.log('Invoice saved:',data);

      accountForm.reset();
      accountForm.querySelector('[name="transaction_date"]').value=today();
      accountForm.querySelector('[name="due_date"]').value=today();

      await load();
      msg('Invoice saved successfully.');

    }catch(error){
      console.error('Invoice save error:',error);
      msg('Invoice not saved: '+(error.message||error),true);
    }finally{
      if(button){
        button.disabled=false;
        button.textContent='Save invoice';
      }
    }
  });
}else{
  console.error('ERROR: accountForm was not found in index.html');
}

/* =========================================================
   ACCOUNT BUTTONS
   ========================================================= */

const accountRowsElement = $('#accountRows');

if(accountRowsElement){
  accountRowsElement.onclick=e=>{
    const paymentId=e.target.closest('[data-add-payment]')?.dataset.addPayment;
    const historyId=e.target.closest('[data-payment-history]')?.dataset.paymentHistory;

    if(paymentId)addPayment(paymentId);
    if(historyId)showPaymentHistory(historyId);
  };
}

/* =========================================================
   SUPPLIER MANAGEMENT — V3
   ========================================================= */

const countryCodes = ['+91', '+1', '+44', '+971', '+65', '+61', '+966', '+974'];

function splitSupplierPhone(phone) {
  const value = String(phone || '').replace(/\s+/g, '');

  for (const code of countryCodes) {
    if (value.startsWith(code)) {
      return {
        code,
        number: value.slice(code.length).replace(/\D/g, '')
      };
    }
  }

  return {
    code: '+91',
    number: value.replace(/\D/g, '')
  };
}
function getSupplierPhone(code, number) {
  const digits = String(number || '').replace(/\D/g, '');

  if (digits.length !== 10) {
    throw Error('Phone number must contain exactly 10 digits.');
  }

  return code + digits;
}


function renderSuppliers() {
  const body = $('#supplierRows');
  if (!body) return;

  const search = ($('#supplierSearch')?.value || '').toLowerCase();

  const filtered = suppliers.filter(s =>
    [s.supplier_name, s.contact_person, s.phone, s.gst_number]
      .join(' ').toLowerCase().includes(search)
  );

  body.innerHTML = filtered.length ? filtered.map(s => {
    const purchaseCount = purchases.filter(p =>
      p.supplier_id === s.id
    ).length;

    const latestRate = supplierRates
      .filter(r => r.supplier_id === s.id)
      .sort((a, b) =>
        String(b.effective_date).localeCompare(String(a.effective_date))
      )[0];

    
const actions = isAdmin
  ? `
    <button class="secondary small-button"
      data-edit-supplier="${esc(s.id)}">Edit</button>

    ${
      s.is_active
        ? `<button class="secondary small-button"
            data-disable-supplier="${esc(s.id)}">Deactivate</button>`
        : `<button class="secondary small-button"
            data-activate-supplier="${esc(s.id)}">Activate</button>`
    }

    <button class="secondary small-button"
      data-delete-supplier="${esc(s.id)}">Delete</button>
  `
  : '—';


    return `<tr>
      <td>${esc(s.supplier_name)}</td>
      <td>${esc(s.contact_person || '—')}</td>
      <td>${esc(s.phone || '—')}</td>
      <td>${esc(s.gst_number || '—')}</td>
      <td>${purchaseCount}</td>
      <td>${latestRate
        ? '₹' + fmt(latestRate.rate_per_kg) + '/kg'
        : '—'
      }</td>
      <td>${s.is_active ? 'Active' : 'Inactive'}</td>
      <td>${actions}</td>
    </tr>`;
  }).join('') : empty(8);

    renderPurchaseSupplierOptions();

  // Populate active suppliers in the paper-rate form
  const rateSupplier = $('#rateSupplier');

  if (rateSupplier) {
    const selected = rateSupplier.value;

    const activeSuppliers = suppliers
      .filter(s => s.is_active)
      .sort((a, b) =>
        a.supplier_name.localeCompare(b.supplier_name)
      );

    rateSupplier.innerHTML =
      '<option value="">Select supplier</option>' +
      activeSuppliers.map(s =>
        `<option value="${esc(s.id)}">${esc(s.supplier_name)}</option>`
      ).join('');

    if (selected && activeSuppliers.some(
      s => String(s.id) === String(selected)
    )) {
      rateSupplier.value = selected;
    }
  }

    renderSupplierRates();
}

function renderSupplierRates() {
  const body = $('#supplierRateRows');
  if (!body) return;

  const sorted = [...supplierRates].sort((a, b) =>
    String(b.effective_date).localeCompare(String(a.effective_date))
  );

  body.innerHTML = sorted.length ? sorted.map(r => `
    <tr>
      <td>${esc(supplierNameById(r.supplier_id) || 'Supplier unavailable')}</td>
      <td>${esc(r.grade)}</td>
      <td>${esc(r.gsm)}</td>
      <td>${esc(r.bf)}</td>
      <td>${fmt(r.width_mm, 0)}</td>
      <td>₹${fmt(r.rate_per_kg)}</td>
      <td>${esc(r.effective_date)}</td>
      <td>${esc(r.notes || '—')}</td>
    </tr>
  `).join('') : empty(8);

  const compare = $('#supplierComparisonRows');

  if (compare) {
    const groups = {};

    supplierRates.forEach(r => {
      const key = [r.grade, r.gsm, r.bf, r.width_mm].join('|');
      (groups[key] ??= []).push(r);
    });

    const rows = Object.values(groups).map(group => {
      const latest = [...group].sort((a, b) =>
        String(b.effective_date).localeCompare(String(a.effective_date))
      );

      return latest.map(r => `
        <tr>
          <td>${esc(r.grade)}</td>
          <td>${esc(r.gsm)}</td>
          <td>${esc(r.bf)}</td>
          <td>${fmt(r.width_mm, 0)}</td>
          <td>${esc(supplierNameById(r.supplier_id) || '—')}</td>
          <td>₹${fmt(r.rate_per_kg)}</td>
          <td>${esc(r.effective_date)}</td>
        </tr>
      `).join('');
    }).join('');

    compare.innerHTML = rows || empty(7);
  }
}

/* REGISTER SUPPLIER */

const supplierForm = $('#supplierForm');

if (supplierForm) {
  supplierForm.onsubmit = e => {
    e.preventDefault();

    if (!req()) return;

    const x = fd(supplierForm);

    if (!x.supplier_name?.trim()) {
      msg('Enter supplier name.', true);
      return;
    }

    let phone;

    try {
      phone = getSupplierPhone(
        x.phone_country_code || '+91',
        x.phone
      );
    } catch (error) {
      msg(error.message, true);
      return;
    }

    save(async () => {
      const { error } = await db.from('suppliers').insert({
        supplier_name: x.supplier_name.trim(),
        contact_person: x.contact_person?.trim() || null,
        phone,
        email: x.email?.trim() || null,
        address: x.address?.trim() || null,
        gst_number: x.gst_number?.trim() || null,
        notes: x.notes?.trim() || null
      });

      if (error) throw error;

      supplierForm.reset();
    });
  };
}

/* ADD SUPPLIER RATE */

const supplierRateForm = $('#supplierRateForm');

if (supplierRateForm) {
  supplierRateForm.onsubmit = e => {
    e.preventDefault();

    if (!req()) return;

    const x = fd(supplierRateForm);

    if (!x.supplier_id) {
      msg('Select a supplier for this rate.', true);
      return;
    }

    if (!(Number(x.rate_per_kg) > 0)) {
      msg('Enter a valid rate per kg.', true);
      return;
    }

    save(async () => {
      const { error } = await db.from('supplier_rate_history').insert({
        supplier_id: x.supplier_id,
        grade: x.grade,
        gsm: Number(x.gsm),
        bf: Number(x.bf),
        width_mm: Number(x.width_mm),
        rate_per_kg: Number(x.rate_per_kg),
        effective_date: x.effective_date || today(),
        notes: x.notes?.trim() || null
      });

      if (error) throw error;

      supplierRateForm.reset();

      if (supplierRateForm.elements.effective_date) {
        supplierRateForm.elements.effective_date.value = today();
      }
    });
  };
}

/* EDIT SUPPLIER */

function openSupplierEditor(id) {
  if (!req() || !isAdmin) {
    msg('Only administrators can edit suppliers.', true);
    return;
  }

  const supplier = suppliers.find(s => String(s.id) === String(id));
  if (!supplier) {
    msg('Supplier not found. Refresh and try again.', true);
    return;
  }

  const form = $('#supplierEditForm');
  const dialog = $('#supplierEditDialog');

  if (!form || !dialog) {
    msg('Supplier edit form is missing from index.html.', true);
    return;
  }

  form.reset();

  const phone = splitSupplierPhone(supplier.phone);

  form.elements.namedItem('id').value = supplier.id;
  form.elements.namedItem('supplier_name').value = supplier.supplier_name || '';
  form.elements.namedItem('contact_person').value = supplier.contact_person || '';
  form.elements.namedItem('phone_country_code').value = phone.code;
  form.elements.namedItem('phone').value = phone.number;
  form.elements.namedItem('email').value = supplier.email || '';
  form.elements.namedItem('gst_number').value = supplier.gst_number || '';
  form.elements.namedItem('address').value = supplier.address || '';
  form.elements.namedItem('notes').value = supplier.notes || '';

  dialog.showModal();
}

const supplierEditForm = $('#supplierEditForm');

if (supplierEditForm) {
  supplierEditForm.onsubmit = async e => {
    e.preventDefault();

    if (!req() || !isAdmin) {
      msg('Only administrators can edit suppliers.', true);
      return;
    }

    const x = fd(supplierEditForm);

    if (!x.supplier_name?.trim()) {
      msg('Enter supplier name.', true);
      return;
    }

    let phone;

    try {
      phone = getSupplierPhone(
        x.phone_country_code || '+91',
        x.phone
      );
    } catch (error) {
      msg(error.message, true);
      return;
    }

    const button = supplierEditForm.querySelector('button[type="submit"]');
    if (button) button.disabled = true;

    try {
      const { error } = await db.from('suppliers')
        .update({
          supplier_name: x.supplier_name.trim(),
          contact_person: x.contact_person?.trim() || null,
          phone,
          email: x.email?.trim() || null,
          gst_number: x.gst_number?.trim() || null,
          address: x.address?.trim() || null,
          notes: x.notes?.trim() || null
        })
        .eq('id', x.id);

      if (error) throw error;

      $('#supplierEditDialog').close();
      await load();
      msg('Supplier updated successfully.');

    } catch (error) {
      console.error('Supplier update error:', error);
      msg('Supplier update failed: ' + (error.message || error), true);
    } finally {
      if (button) button.disabled = false;
    }
  };
}

$('#closeSupplierEdit')?.addEventListener('click', () => {
  $('#supplierEditDialog')?.close();
});


/* SUPPLIER SEARCH AND ACTIONS */

$('#supplierSearch')?.addEventListener('input', renderSuppliers);

document.addEventListener('click', e => {

  // EDIT SUPPLIER
  const editButton = e.target.closest('[data-edit-supplier]');

  if (editButton) {
    if (!req() || !isAdmin) {
      msg('Only administrators can edit suppliers.', true);
      return;
    }

    openSupplierEditor(editButton.dataset.editSupplier);
    return;
  }

  // ACTIVATE SUPPLIER
  const activateButton = e.target.closest('[data-activate-supplier]');

  if (activateButton) {
    if (!req() || !isAdmin) {
      msg('Only administrators can activate suppliers.', true);
      return;
    }

    const id = activateButton.dataset.activateSupplier;
    const supplier = suppliers.find(s => String(s.id) === String(id));

    if (!supplier) return;

    if (!confirm(`Activate supplier "${supplier.supplier_name}"?`)) return;

    save(async () => {
      const { error } = await db.from('suppliers')
        .update({ is_active: true })
        .eq('id', id);

      if (error) throw error;
    });

    return;
  }

  // DEACTIVATE SUPPLIER
  const disableButton = e.target.closest('[data-disable-supplier]');

  if (disableButton) {
    if (!req() || !isAdmin) {
      msg('Only administrators can deactivate suppliers.', true);
      return;
    }

    const id = disableButton.dataset.disableSupplier;
    const supplier = suppliers.find(s => String(s.id) === String(id));

    if (!supplier) return;

    if (!confirm(
      `Deactivate supplier "${supplier.supplier_name}"? Existing purchase and rate history will be retained.`
    )) return;

    save(async () => {
      const { error } = await db.from('suppliers')
        .update({ is_active: false })
        .eq('id', id);

      if (error) throw error;
    });

    return;
  }

  // DELETE SUPPLIER
  const deleteButton = e.target.closest('[data-delete-supplier]');

  if (deleteButton) {
    if (!req() || !isAdmin) {
      msg('Only administrators can delete suppliers.', true);
      return;
    }

    const id = deleteButton.dataset.deleteSupplier;
    const supplier = suppliers.find(s => String(s.id) === String(id));

    if (!supplier) return;

    const linkedPurchases = purchases.filter(p =>
      String(p.supplier_id) === String(id)
    ).length;

    const linkedRates = supplierRates.filter(r =>
      String(r.supplier_id) === String(id)
    ).length;

    if (linkedPurchases || linkedRates) {
      msg(
        'This supplier has purchase or rate history. Deactivate it instead of deleting it.',
        true
      );
      return;
    }

    if (!confirm(
      `Permanently delete supplier "${supplier.supplier_name}"? This cannot be undone.`
    )) return;

    save(async () => {
      const { error } = await db.from('suppliers')
        .delete()
        .eq('id', id);

      if (error) throw error;
    });

    return;
  }

});


/* =========================================================
   EXPORT STOCK CSV
   ========================================================= */
$('#exportCsv').onclick=()=>{
  const rows=[
    ['Reel ID','Grade','GSM','BF','Width mm','Current kg','Status'],
    ...rolls.map(x=>[
      x.reel_id,x.grade,x.gsm,x.bf,
      x.width_mm,x.current_weight_kg,x.status
    ])
  ];

  const csv=rows.map(r=>
    r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')
  ).join('\n');

  const a=document.createElement('a');
  const u=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));

  a.href=u;
  a.download='corrugated-erp-stock.csv';
  a.click();

  URL.revokeObjectURL(u);
};

/* =========================================================
   INITIAL LOAD
   ========================================================= */

load();

})();
