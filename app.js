
(()=>{
'use strict';

/* =========================================================
   CORRUGATED ERP V2 — APPLICATION
   ========================================================= */

const $=s=>document.querySelector(s);
const $$=s=>[...document.querySelectorAll(s)];
const sum=(a,k)=>a.reduce((s,x)=>s+Number(x[k]||0),0);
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
let productionStages=[],productionProgress=[],productionAudit=[];
let accountEntries=[],accountPayments=[];
let editRequests=[],editHistory=[];
let suppliers=[],supplierRates=[];
let employees=[],employeeDepartments=[];
let currentUser=null,isAdmin=false,isAttendanceSupervisor=false;
let attendanceCorrectionBatch=[];
let reminderRecipients=[];
let activeReviewRequest=null;
let editingEmployeeId=null;

const grades=['Kraft','White Duplex','Golden Yellow'];

const fmt=(n,d=2)=>Number(n||0).toLocaleString('en-IN',{
  minimumFractionDigits:d,
  maximumFractionDigits:d
});

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[c]));

   const table=(headers,rows)=>`
  <table>
    <thead>
      <tr>${headers.map(h=>`<th>${esc(h)}</th>`).join('')}</tr>
    </thead>
    <tbody>
      ${rows.map(row=>`
        <tr>${row.map(cell=>`<td>${esc(cell)}</td>`).join('')}</tr>
      `).join('')}
    </tbody>
  </table>
`;
   
const today=()=>{
  const d=new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
};



let noticeTimer=null;
let activeNoticeContext=null;

function makeActionNotice(){
  const notice=document.createElement('p');
  notice.className='form-notice';
  notice.dataset.actionNotice='true';
  notice.setAttribute('role','status');
  notice.setAttribute('aria-live','polite');
  return notice;
}

function clearNoticeElement(notice){
  if(!notice)return;
  clearTimeout(notice.noticeTimer);
  notice.classList.remove('show','success','error');
  notice.textContent='';
}

function actionNoticeFor(context){
  if(!context)return null;

  if(context instanceof HTMLFormElement){
    const existing=context.querySelector('.form-notice');
    if(existing)return existing;

    const submitButton=context.querySelector('button[type="submit"],input[type="submit"]');
    const anchor=submitButton?.closest('.wide,.actions,.form-actions,.review-actions')||submitButton?.parentElement;
    const notice=makeActionNotice();

    if(anchor?.parentElement)anchor.insertAdjacentElement('afterend',notice);
    else context.appendChild(notice);

    return notice;
  }

  if(context instanceof HTMLButtonElement){
    if(context.closest('nav, #authPanel, #resetPasswordPanel'))return null;

    if(context.closest('td,th,tr')){
      const panel=context.closest('.panel,.subpage,.page');
      if(!panel)return null;
      let notice=panel.querySelector(':scope > .form-notice[data-action-notice]');
      if(!notice){notice=makeActionNotice();panel.appendChild(notice);}
      return notice;
    }

    const anchor=context.closest('.review-actions,.actions,.form-actions,.heading,.filters,.wide,.button-row')||context.parentElement;
    if(!anchor)return null;

    if(anchor.matches('.panel,.subpage,.page')){
      let notice=anchor.querySelector(':scope > .form-notice[data-action-notice]');
      if(!notice){notice=makeActionNotice();anchor.appendChild(notice);}
      return notice;
    }

    const next=anchor.nextElementSibling;
    if(next?.matches('.form-notice[data-action-notice]'))return next;

    const notice=makeActionNotice();
    anchor.insertAdjacentElement('afterend',notice);
    return notice;
  }

  return null;
}

function activePageNotice(){
  const panel=document.querySelector('.page.active .subpage.active')||document.querySelector('.page.active');
  if(!panel)return null;

  const existing=panel.querySelector('.form-notice');
  if(existing)return existing;

  const notice=makeActionNotice();
  const heading=panel.querySelector(':scope > .heading, :scope > h2, :scope > h3');
  if(heading)heading.insertAdjacentElement('afterend',notice);
  else panel.insertBefore(notice,panel.firstChild);
  return notice;
}

function clearContextNotice(context){
  if(!context)return;
  let notice=null;

  if(context instanceof HTMLFormElement){
    notice=context.querySelector('.form-notice');
  }else if(context instanceof HTMLButtonElement){
    const anchor=context.closest('.review-actions,.actions,.form-actions,.heading,.filters,.wide,.button-row')||context.parentElement;

    if(anchor?.matches('.panel,.subpage,.page')){
      notice=anchor.querySelector(':scope > .form-notice[data-action-notice]');
    }

    if(!notice&&anchor?.nextElementSibling?.matches('.form-notice[data-action-notice]')){
      notice=anchor.nextElementSibling;
    }

    if(!notice&&context.closest('td,th,tr')){
      notice=context.closest('.panel,.subpage,.page')?.querySelector(':scope > .form-notice[data-action-notice]');
    }
  }

  clearNoticeElement(notice);
}

function msg(s,e=false){
  const context=activeNoticeContext;
  activeNoticeContext=null;

  if(!currentUser || context?.closest?.('#authPanel, #resetPasswordPanel')){
    const n=$('#notice');
    if(!n)return;

    clearTimeout(noticeTimer);
    n.textContent=(e?'⚠ ':'✓ ')+s;
    n.className='show '+(e?'error':'success');

    noticeTimer=setTimeout(()=>{
      n.classList.remove('show','error','success');
      n.textContent='';
    },5000);
    return;
  }

  const notice=actionNoticeFor(context)||activePageNotice();
  if(notice)showFormNotice(notice,s,e);
}

document.addEventListener('click',event=>{
  const button=event.target.closest('button');

  if(!button){
    if(!event.target.closest('a'))activeNoticeContext=null;
    return;
  }

  if(
    button.closest('nav, #authPanel, #resetPasswordPanel') ||
    button.type==='reset' ||
    button.id.startsWith('close') ||
    button.textContent.trim()==='Close' ||
    button.classList.contains('password-toggle') ||
    button.dataset.tab || button.dataset.menu || button.dataset.modal
  ){
    activeNoticeContext=null;
    return;
  }

  activeNoticeContext=button;
  clearContextNotice(button);
},true);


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


async function saveCurrentBoxCalculation() {
  if (!req() || !isAdmin || !activeCalculationSet) {
    msg('Create or select an active calculation set first.', true);
    return false;
  }

  if (!latestBlankCalculation || !latestPaperCalculation) {
    msg('Complete the paper calculation first.', true);
    return false;
  }

 if (activeCalculationRecordId && !isEditingSavedBox) return true;

if (activeCalculationRecordId && isEditingSavedBox) {
  try {
    const { error } = await db
      .from('box_calculations')
      .update({
        calculation_data: {
          blank: latestBlankCalculation,
          paper: latestPaperCalculation
        },
        updated_at: new Date().toISOString()
      })
      .eq('id', activeCalculationRecordId);

    if (error) throw error;

    isEditingSavedBox = false;
    await loadSavedBoxCalculations();

    msg('Box ' + activeCalculationBoxNumber + ' updated successfully.');
    return true;

  } catch (error) {
    console.error('Update box calculation error:', error);
    msg('Could not update box calculation: ' + error.message, true);
    return false;
  }
}
  try {
    const { data: lastBox, error: lastBoxError } = await db
      .from('box_calculations')
      .select('box_number')
      .eq('calculation_set_id', activeCalculationSet.id)
      .order('box_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (lastBoxError) throw lastBoxError;

    const nextBoxNumber = (lastBox?.box_number || 0) + 1;

    const { data, error } = await db
      .from('box_calculations')
      .insert({
        calculation_set_id: activeCalculationSet.id,
        box_number: nextBoxNumber,
        calculation_data: {
          blank: latestBlankCalculation,
          paper: latestPaperCalculation
        },
        costing_data: {}
      })
      .select()
      .single();

    if (error) throw error;

    activeCalculationRecordId = data.id;
    activeCalculationBoxNumber = nextBoxNumber;

    await loadSavedBoxCalculations();

    msg('Box ' + nextBoxNumber + ' saved successfully.');
    return true;
     
  } catch (error) {
    console.error('Save box calculation error:', error);
    msg('Could not save box calculation: ' + error.message, true);
    return false;
  }
}

   
async function createCalculationSet() {
  if (!req() || !isAdmin) {
    msg('Administrator access is required.', true);
    return;
  }

  const name = $('#calculationSetName')?.value.trim();

  if (!name) {
    msg('Enter a calculation set name.', true);
    return;
  }

  try {
    const { data, error } = await db
      .from('calculation_sets')
      .insert({
        set_name: name,
        status: 'draft',
        created_by: currentUser.id
      })
      .select()
      .single();

    if (error) throw error;

    activeCalculationSet = data;
    activeCalculationRecordId = null;
    activeCalculationBoxNumber = 0;
    await loadSavedBoxCalculations();

    $('#activeCalculationSet').textContent =
      'Active set: ' + data.set_name;

    $('#calculationSetName').value = '';

    msg('Calculation set created successfully.');
  } catch (error) {
    console.error('Create calculation set error:', error);
    msg('Could not create calculation set. ' + error.message, true);
  }
}

$('#createCalculationSet')?.addEventListener(
  'click',
  createCalculationSet
);

// Keep the ERP navigation and modules hidden until Supabase confirms a session.

function setAuthenticatedUI(signedIn){
  document.body.classList.toggle('erp-authenticated',!!signedIn);
  if(signedIn){
  resetInactivityLogoutTimer();
}else{
  clearTimeout(inactivityLogoutTimer);
  inactivityLogoutTimer=null;
}

  if($('#authPanel'))$('#authPanel').hidden=!!signedIn;

  if($('#signOut'))$('#signOut').hidden=!signedIn;

  const lastLoginInfo=$('#lastLoginInfo');

  if(lastLoginInfo){
    if(signedIn && currentUser?.last_sign_in_at){
      const loginDate=new Date(currentUser.last_sign_in_at);

      lastLoginInfo.textContent=
        'Last login: '+loginDate.toLocaleString('en-IN',{
          dateStyle:'medium',
          timeStyle:'short'
        });

      lastLoginInfo.hidden=false;
    }else{
      lastLoginInfo.textContent='';
      lastLoginInfo.hidden=true;
    }
  }
}

// =========================================================
// AUTO LOGOUT AFTER 5 MINUTES OF INACTIVITY
// =========================================================

let inactivityLogoutTimer = null;

function resetInactivityLogoutTimer(){

  if(!currentUser)return;

  clearTimeout(inactivityLogoutTimer);

  inactivityLogoutTimer = setTimeout(async()=>{

    if(!currentUser)return;

    msg('Automatically signed out due to 5 minutes of inactivity.');

    await db.auth.signOut();

  }, 5 * 60 * 1000);
}

// Monitor user activity and reset the inactivity timer
['click', 'mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart'].forEach(eventName => {
  document.addEventListener(eventName, resetInactivityLogoutTimer, { passive: true });
});
   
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
  const {data:supervisorData,error:supervisorError}=await db
  .from('attendance_correction_supervisors')
  .select('is_enabled')
  .eq('user_id',currentUser.id)
  .maybeSingle();

if(supervisorError)throw supervisorError;

isAttendanceSupervisor=supervisorData?.is_enabled===true;
if($('#attendanceCorrectionRequestPanel')){
  $('#attendanceCorrectionRequestPanel').hidden=
    !isAdmin&&!isAttendanceSupervisor;
}

  if($('#userRole')){
    $('#userRole').textContent=isAdmin?'ADMIN':'STAFF';
    $('#userRole').className='role-badge '+(isAdmin?'admin-role':'staff-role');
  }

  if($('#historyNav'))$('#historyNav').hidden=!isAdmin;
  if($('#emailSettingsNav'))$('#emailSettingsNav').hidden=!isAdmin;
  if($('#paperCalculatorNav'))$('#paperCalculatorNav').hidden=!isAdmin;
  if($('#paperCalculatorPanel'))$('#paperCalculatorPanel').hidden=!isAdmin;
  if($('#adminJobRequirements'))$('#adminJobRequirements').hidden=!isAdmin;
  if($('#attendanceSupervisorAdminPanel')){
  $('#attendanceSupervisorAdminPanel').hidden=!isAdmin;
}
  if(isAdmin)updateCalculatorFields();
  if(!isAdmin&&$('#paperCalculatorPanel')?.classList.contains('active'))showTab('production');

  if(!isAdmin&&$('#editHistory')?.classList.contains('active')){
    showTab('dashboard');
  }
}



const defaultSubpages = {
  dashboard: 'factory-dashboard',
  stock: 'stock-overview',
  purchases: 'record-purchase',
  suppliers: 'register-supplier',
  production: 'create-job',
  adjustments: 'return-unused-paper',
  accounts: 'add-invoice',
  reports: 'stock-summary',
  editRequests: 'approval-process',
  editHistory: 'admin-edit-history',
  emailSettings: 'email-reminder-settings',
  employees: 'employee-dashboard'
};


const productionSubpages = {
  'paper-calculator': 'Paper Requirement Calculator',
  'create-job': 'Create Production Job',
  'issue-paper': 'Issue Paper to Job',
  'production-wip': 'Production Jobs / WIP',
  'production-management': 'Production Management',
  'production-audit': 'Production Audit History',
  'paper-issue-records': 'Paper Issue Records'
};

function showTab(tab, subpage = null) {
  if (tab === 'editHistory' && !isAdmin) {
    msg('Admin access required.', true);
    return;
  }

   if (tab === 'emailSettings' && !isAdmin) {
  msg('Admin access required.', true);
  return;
}

  if (subpage === 'paper-calculator' && !isAdmin) {
    msg('Admin access required.', true);
    return;
  }

  const selectedSubpage = subpage || defaultSubpages[tab];
  // Remember the currently selected ERP page
    localStorage.setItem('slpc_last_tab', tab);
    localStorage.setItem('slpc_last_subpage', selectedSubpage);

  // Show the selected main page
  $$('.page').forEach(page => {
    page.classList.toggle('active', page.id === tab);
  });

  // Close all dropdown menus
  $$('.nav-dropdown').forEach(menu => {
    menu.classList.remove('open');
  });

  // Highlight the selected main heading
  $$('nav .nav-heading').forEach(button => {
    button.classList.toggle('active', button.dataset.menu === tab);
  });

  // Highlight the selected submenu item
  $$('nav .nav-submenu button[data-tab]').forEach(button => {
    button.classList.toggle(
      'active',
      button.dataset.tab === tab &&
      button.dataset.subpage === selectedSubpage
    );
  });

  // Show only the selected subpage
  const section = document.getElementById(tab);

  if (section) {
    section.querySelectorAll('.subpage').forEach(panel => {
      panel.classList.toggle(
        'active',
        panel.dataset.subpage === selectedSubpage
      );
    });
  }

  // Update Production page title
  if (tab === 'production') {
    const title = $('#productionPageTitle');

    if (title) {
      title.textContent =
        productionSubpages[selectedSubpage] ||
        'Production & work in progress';
    }
  }

  // Refresh section data
  if (tab === 'accounts') renderAccounts();
  if (tab === 'suppliers') renderSuppliers();
  if (tab === 'editRequests') renderEditRequests();
  if (tab === 'editHistory' && isAdmin) renderEditHistory();
  if (tab === 'employees' && selectedSubpage === 'bulk-attendance') {
  loadBulkAttendance();
}
   if(tab==='employees' && selectedSubpage==='monthly-attendance'){
  populateMonthlyAttendanceEmployeeFilter();

  const monthInput=$('#monthlyAttendanceMonth');

  if(monthInput&&!monthInput.value){
    const today=new Date();

    monthInput.value=
      `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}`;
  }

  updateAttendanceReportFields();
}

if(tab==='employees' && selectedSubpage==='individual-attendance'){
  populateIndividualAttendanceEmployee();
}
if(tab==='employees' && selectedSubpage==='attendance-corrections'){

  loadAttendanceCorrectionHistory();

  if(isAdmin){
    loadAttendanceSupervisorAccounts();
  }
}

}

   // Close navigation dropdowns when clicking outside them
document.addEventListener('click', function(event) {
  if (!event.target.closest('.nav-dropdown')) {
    document.querySelectorAll('.nav-dropdown.open').forEach(menu => {
      menu.classList.remove('open');
    });
  }
});

/* =========================================================
   DATA LOADING
   ========================================================= */


function renderEmployeeDashboard(){
  // Employee summary
  const total=employees.length;

  const active=employees.filter(
    e=>e.status==='active'
  ).length;

  const inactive=employees.filter(
    e=>e.status==='inactive'
  ).length;

  const resigned=employees.filter(
    e=>e.status==='resigned'
  ).length;

  if($('#totalEmployees'))
    $('#totalEmployees').textContent=total;

  if($('#activeEmployees'))
    $('#activeEmployees').textContent=active;

  if($('#inactiveEmployees'))
    $('#inactiveEmployees').textContent=inactive;

  if($('#resignedEmployees'))
    $('#resignedEmployees').textContent=resigned;


  // Workforce by designation
  const designationBody=$('#designationSummaryBody');

  if(designationBody){
    const summary={};

    employees
      .filter(e=>e.status==='active')
      .forEach(e=>{
        const designation=e.designation||'Not specified';

        summary[designation]=(summary[designation]||0)+1;
      });

    const designations=Object.entries(summary)
      .sort((a,b)=>a[0].localeCompare(b[0]));

    designationBody.innerHTML=designations.length
      ? designations.map(([name,count])=>`
          <tr>
            <td>${esc(name)}</td>
            <td>${count}</td>
          </tr>
        `).join('')
      : '<tr><td colspan="2">No active employees found.</td></tr>';
  }


  // Recently joined employees
   
  const recentBody=$('#recentEmployeesBody');

  if(recentBody){
    const recent=[...employees]
      .filter(e=>e.joining_date)
      .sort((a,b)=>
        new Date(b.joining_date)-new Date(a.joining_date)
      )
      .slice(0,5);

    recentBody.innerHTML=recent.length
      ? recent.map(e=>`
          <tr>
            <td>${esc(e.employee_code||'')}</td>
            <td>${esc(e.employee_name||'')}</td>
            <td>${esc(e.designation||'—')}</td>
            <td>${esc(e.joining_date||'—')}</td>
            <td>${esc(e.status||'')}</td>
          </tr>
        `).join('')
      : '<tr><td colspan="5">No joining dates available.</td></tr>';
  }


  // Load today's attendance summary
loadEmployeeAttendanceSummary();
}

function openEmployeeForEdit(id){
  const employee=employees.find(e=>e.id===id);

  if(!employee){
    msg('Employee record not found.',true);
    return;
  }

  editingEmployeeId=employee.id;

  $('#employeeCode').value=employee.employee_code||'';
  $('#employeeName').value=employee.employee_name||'';
  $('#employeePhone').value=(employee.phone||'').replace(/^\+91/,'');
  $('#employeeDesignation').value=employee.designation||'';
  $('#employeeJoiningDate').value=employee.joining_date||'';
  $('#employeeStatus').value=employee.status||'active';

  const saveButton=$('#employeeForm button[type="submit"]');
  if(saveButton)saveButton.textContent='Update Employee';

  const addButton=$('button[data-subpage="add-employee"]');
  if(addButton)addButton.click();
}
   

async function loadEmployeeAttendanceSummary(){
  const cardIds=[
    'presentToday',
    'absentToday',
    'leaveToday',
    'notMarkedToday'
  ];

  if(!db||!currentUser)return;

  const dateInput=$('#dashboardAttendanceDate');

  // Default to today's local date
  if(dateInput&&!dateInput.value){
    const today=new Date();
    const year=today.getFullYear();
    const month=String(today.getMonth()+1).padStart(2,'0');
    const day=String(today.getDate()).padStart(2,'0');

    dateInput.value=`${year}-${month}-${day}`;
  }

  const date=dateInput?.value;
  console.log('Dashboard attendance date selected:',date);

  if(!date)return;

  cardIds.forEach(id=>{
    const element=$('#'+id);
    if(element)element.textContent='Loading...';
  });

  try{
    const {data,error}=await db
      .from('employee_attendance')
      .select('employee_id,attendance_status')
      .eq('attendance_date',date);

    if(error)throw error;

    const activeEmployees=employees.filter(
      e=>e.status==='active'
    );

    const activeIds=new Set(
      activeEmployees.map(e=>e.id)
    );

    const attendance=(data||[]).filter(
      record=>activeIds.has(record.employee_id)
    );

    const present=attendance.filter(
      record=>record.attendance_status==='present'||
              record.attendance_status==='half_day'
    ).length;

    const absent=attendance.filter(
      record=>record.attendance_status==='absent'
    ).length;

    const leave=attendance.filter(
      record=>record.attendance_status==='paid_leave'||
              record.attendance_status==='unpaid_leave'
    ).length;

    const markedIds=new Set(
      attendance.map(record=>record.employee_id)
    );

    const notMarked=activeEmployees.filter(
      employee=>!markedIds.has(employee.id)
    ).length;

    const values={
      presentToday:present,
      absentToday:absent,
      leaveToday:leave,
      notMarkedToday:notMarked
    };

    Object.entries(values).forEach(([id,value])=>{
      const element=$('#'+id);
      if(element)element.textContent=value;
    });

  }catch(e){
    console.error('Employee attendance summary error:',e);

    cardIds.forEach(id=>{
      const element=$('#'+id);
      if(element)element.textContent='—';
    });
  }
}
   

function populateMonthlyAttendanceEmployeeFilter(){
  const select=$('#monthlyAttendanceEmployee');

  if(!select)return;

  const previousValue=select.value||'all';

  select.innerHTML=
    '<option value="all">All Employees</option>'+
    employees
      .slice()
      .sort((a,b)=>
        (a.employee_name||'').localeCompare(b.employee_name||'')
      )
      .map(e=>`
        <option value="${esc(e.id)}">
          ${esc(e.employee_code||'')} - ${esc(e.employee_name||'')}
        </option>
      `).join('');

  if(
    previousValue==='all'||
    employees.some(e=>e.id===previousValue)
  ){
    select.value=previousValue;
  }else{
    select.value='all';
  }
}

function populateIndividualAttendanceEmployee(){

  const select=$('#individualAttendanceEmployee');

  if(!select)return;

  const previousValue=select.value;

  select.innerHTML=
    '<option value="">Select Employee</option>'+
    employees
      .slice()
      .sort((a,b)=>
        (a.employee_name||'').localeCompare(b.employee_name||'')
      )
      .map(e=>`
        <option value="${esc(e.id)}">
          ${esc(e.employee_code||'')} - ${esc(e.employee_name||'')}
        </option>
      `).join('');

  if(employees.some(e=>e.id===previousValue)){
    select.value=previousValue;
  }
}

 function populateAttendanceCorrectionEmployee(){

  const select=$('#attendanceCorrectionEmployee');

  if(!select)return;

  const previousValue=select.value;

  select.innerHTML=
    '<option value="">Select Employee</option>'+
    employees
      .slice()
      .sort((a,b)=>
        (a.employee_name||'').localeCompare(b.employee_name||'')
      )
      .map(e=>`
        <option value="${esc(e.id)}">
          ${esc(e.employee_code||'')} - ${esc(e.employee_name||'')}
        </option>
      `).join('');

  if(employees.some(e=>e.id===previousValue)){
    select.value=previousValue;
  }
}
   function openAttendanceCorrectionForm(record){

  if(!record||(!isAdmin&&!isAttendanceSupervisor)){
    msg('You do not have permission to request attendance corrections.',true);
    return;
  }

  $('#correctionAttendanceId').value=record.id;

  $('#correctionOriginalValues').innerHTML=`
    <p><strong>Date:</strong> ${esc(record.attendance_date||'')}</p>
    <p><strong>Status:</strong> ${esc(record.attendance_status||'—')}</p>
    <p><strong>Actual Start:</strong> ${esc(record.actual_start_time||'—')}</p>
    <p><strong>Actual End:</strong> ${esc(record.actual_end_time||'—')}</p>
    <p><strong>Overtime Hours:</strong> ${esc(record.overtime_hours??'—')}</p>
    <p><strong>Remarks:</strong> ${esc(record.remarks||'—')}</p>
  `;

  $('#correctionProposedStatus').value='';
  $('#correctionProposedStart').value='';
  $('#correctionProposedEnd').value='';
  $('#correctionProposedOvertime').value='';
  $('#correctionProposedRemarks').value='';
  $('#correctionRequestReason').value='';

  $('#correctionProposedStart').oninput=()=>calculateCorrectionOvertime(record.actual_start_time,record.actual_end_time);
  $('#correctionProposedEnd').oninput=()=>calculateCorrectionOvertime(record.actual_start_time,record.actual_end_time);
  $('#attendanceCorrectionEditPanel').hidden=false;
}
function calculateCorrectionOvertime(originalStart,originalEnd){

  const proposedStart=$('#correctionProposedStart').value;
  const proposedEnd=$('#correctionProposedEnd').value;
  const overtimeInput=$('#correctionProposedOvertime');

  const start=proposedStart||originalStart||'';
  const end=proposedEnd||originalEnd||'';

  if(!start||!end){
    overtimeInput.value='';
    return;
  }

  const [sh,sm]=start.split(':').map(Number);
  const [eh,em]=end.split(':').map(Number);

  let startMinutes=sh*60+sm;
  let endMinutes=eh*60+em;

  if(endMinutes<startMinutes){
    endMinutes+=24*60;
  }

  const difference=endMinutes-startMinutes-480;
  const sign=difference>0?'+':difference<0?'-':'';
  const absoluteMinutes=Math.abs(difference);

  const hours=Math.floor(absoluteMinutes/60);
  const minutes=absoluteMinutes%60;

  overtimeInput.value=
    sign+hours+':'+String(minutes).padStart(2,'0');
}
   

async function submitAttendanceCorrection(){
  if(!isAdmin&&!isAttendanceSupervisor){
    msg('You do not have permission to submit corrections.',true);
    return;
  }

  const attendanceId=$('#correctionAttendanceId').value;
  const reason=$('#correctionRequestReason').value.trim();

  if(!attendanceId){
    msg('Attendance record is missing.',true);
    return;
  }

  if(!reason){
    msg('Please enter the reason for correction.',true);
    return;
  }

  const changes={};

  const status=$('#correctionProposedStatus').value;
  const start=$('#correctionProposedStart').value;
  const end=$('#correctionProposedEnd').value;
  const overtime=$('#correctionProposedOvertime').value;
  const remarks=$('#correctionProposedRemarks').value;

  if(status)changes.attendance_status=status;
  if(start)changes.actual_start_time=start;
  if(end)changes.actual_end_time=end;

    if(overtime.trim()!==''){

    const match=overtime.trim().match(/^([+-]?)(\d+):([0-5]\d)$/);

    if(!match){
      msg('Enter overtime in HH:MM format, e.g. -1:00 or +2:30.',true);
      return;
    }

    const sign=match[1]==='-'?-1:1;
    const hours=Number(match[2]);
    const minutes=Number(match[3]);

    const value=sign*(hours+(minutes/60));

    changes.overtime_hours=Number(value.toFixed(2));
  }

  if(remarks.trim()){
    changes.remarks=remarks.trim();
  }

  if(!Object.keys(changes).length){
    msg('Please change at least one attendance field.',true);
    return;
  }

  // Supervisor: add request to temporary batch
  if(!isAdmin){

    if(attendanceCorrectionBatch.length>=10){
      msg('Maximum 10 correction requests allowed per batch.',true);
      return;
    }

    if(attendanceCorrectionBatch.some(
      item=>item.attendance_id===attendanceId
    )){
      msg('This attendance record is already in the batch.',true);
      return;
    }

    const employeeSelect=$('#individualAttendanceEmployee');

    const employeeLabel=employeeSelect
      ?.options[employeeSelect.selectedIndex]
      ?.text||'Selected employee';

    attendanceCorrectionBatch.push({
      attendance_id:attendanceId,
      employee_label:employeeLabel,
      attendance_date:$('#correctionOriginalValues').textContent
        .match(/Date:\s*([^\n]+)/)?.[1]?.trim()||'',
      changes:changes,
      reason:reason
    });

    renderAttendanceCorrectionBatch();

    $('#attendanceCorrectionEditPanel').hidden=true;

    msg('Correction added to batch. You can add more requests.');

    return;
  }

  // Admin: immediate correction
  const button=$('#submitAttendanceCorrection');
  button.disabled=true;

  try{

    const {data,error}=await db.rpc(
      'admin_correct_attendance',
      {
        p_attendance_id:attendanceId,
        p_changes:changes,
        p_reason:reason
      }
    );

    if(error)throw error;

    $('#attendanceCorrectionEditPanel').hidden=true;

    msg('Attendance corrected successfully. Audit history recorded.');

    await loadIndividualAttendanceReport();

  }catch(error){

    console.error('Attendance correction error:',error);
    msg('Unable to process correction: '+error.message,true);

  }finally{

    button.disabled=false;
  }
}

   
function renderAttendanceCorrectionBatch(){

  const list=$('#attendanceCorrectionBatchList');
  const count=$('#attendanceCorrectionBatchCount');

  if(!list||!count)return;

  count.textContent=
    attendanceCorrectionBatch.length+' of 10 requests added.';

  if(!attendanceCorrectionBatch.length){
    list.innerHTML='No correction requests added yet.';
    return;
  }

  list.innerHTML=attendanceCorrectionBatch.map((item,index)=>`
    <div class="panel">
      <strong>Request ${index+1}</strong>
      <p>Employee: ${esc(item.employee_label)}</p>
      <p>Attendance ID: ${esc(item.attendance_id)}</p>
      <p>Reason: ${esc(item.reason)}</p>
      <p>Changes: ${esc(JSON.stringify(item.changes))}</p>
      <button type="button"
        class="secondary remove-attendance-batch-item"
        data-index="${index}">
        Remove
      </button>
    </div>
  `).join('');

  list.querySelectorAll('.remove-attendance-batch-item')
    .forEach(button=>{
      button.addEventListener('click',()=>{
        const index=Number(button.dataset.index);

        attendanceCorrectionBatch.splice(index,1);

        renderAttendanceCorrectionBatch();
      });
    });

  $('#attendanceCorrectionBatchPanel').hidden=false;
}

   
async function submitAttendanceCorrectionBatchRequests(){

  if(!isAttendanceSupervisor||isAdmin){
    msg('Only authorized supervisors can submit correction batches.',true);
    return;
  }

  if(attendanceCorrectionBatch.length===0){
    msg('Please add at least one correction request.',true);
    return;
  }

  if(attendanceCorrectionBatch.length>10){
    msg('Maximum 10 requests allowed per batch.',true);
    return;
  }

  const button=$('#submitAttendanceCorrectionBatch');
  button.disabled=true;

  try{

    const requests=attendanceCorrectionBatch.map(item=>({
      attendance_id:item.attendance_id,
      changes:item.changes,
      reason:item.reason
    }));

    const {data,error}=await db.rpc(
      'submit_attendance_correction_batch',
      {p_requests:requests}
    );

    if(error)throw error;

    const submittedCount=data?.count||requests.length;

    attendanceCorrectionBatch=[];

    renderAttendanceCorrectionBatch();

    $('#attendanceCorrectionBatchPanel').hidden=true;

    msg(submittedCount+' correction requests submitted for Admin approval.');

    await loadAttendanceCorrectionHistory();

  }catch(error){

    console.error('Batch correction submission error:',error);
    msg('Unable to submit correction batch: '+error.message,true);

  }finally{

    button.disabled=false;
  }
}


   async function loadAttendanceSupervisorAccounts(){

  const container=$('#attendanceSupervisorAccounts');

  if(!container||!isAdmin)return;

  container.textContent='Loading supervisor accounts...';

  try{

    const {data,error}=await db.rpc(
      'list_attendance_supervisor_accounts'
    );

    if(error)throw error;

    if(!data||!data.length){
      container.textContent='No login accounts found.';
      return;
    }

    container.innerHTML=`
      <div style="overflow-x:auto">
        <table>
          <thead>
            <tr>
              <th>Login Email</th>
              <th>Supervisor Permission</th>
            </tr>
          </thead>
          <tbody>
            ${data.map(account=>`
              <tr>
                <td>${esc(account.email||'')}</td>
                <td>
                  <label>
                    <input
                      type="checkbox"
                      class="attendance-supervisor-toggle"
                      data-user-id="${esc(account.user_id)}"
                      ${account.is_enabled?'checked':''}
                    >
                    Enabled
                  </label>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;

    container.querySelectorAll('.attendance-supervisor-toggle')
      .forEach(toggle=>{
        toggle.addEventListener('change',async()=>{
          const userId=toggle.dataset.userId;
          const enabled=toggle.checked;

          toggle.disabled=true;

          try{
            if(enabled){
              const {error}=await db
                .from('attendance_correction_supervisors')
                .upsert({
                  user_id:userId,
                  is_enabled:true,
                  created_by:currentUser.id
                },{onConflict:'user_id'});

              if(error)throw error;

            }else{
              const {error}=await db
                .from('attendance_correction_supervisors')
                .delete()
                .eq('user_id',userId);

              if(error)throw error;
            }

            msg(enabled
              ?'Supervisor permission enabled.'
              :'Supervisor permission disabled.');

          }catch(error){

            console.error('Supervisor permission update error:',error);
            toggle.checked=!enabled;
            msg('Unable to update supervisor permission: '+error.message,true);

          }finally{
            toggle.disabled=false;
          }
        });
      });

  }catch(error){

    console.error('Supervisor account loading error:',error);
    container.textContent=
      'Unable to load supervisor accounts: '+error.message;
  }
}

   async function loadAttendanceCorrectionHistory(){
   console.log('Attendance correction history function started');

  const body=$('#attendanceCorrectionHistoryBody');
  const message=$('#attendanceCorrectionHistoryMessage');

  if(!body)return;

  body.innerHTML=
    '<tr><td colspan="8">Loading correction history...</td></tr>';

  try{

    const {data:corrections,error}=await db
      .from('employee_attendance_corrections')
      .select('*')
      .order('created_at',{ascending:false});

    if(error)throw error;

    if(!corrections||!corrections.length){
      body.innerHTML=
        '<tr><td colspan="8">No correction history found.</td></tr>';

      if(message)message.textContent='No correction records found.';
      return;
    }

    const attendanceIds=[
      ...new Set(corrections.map(item=>item.attendance_id))
    ];

    const {data:attendance,error:attendanceError}=await db
      .from('employee_attendance')
      .select('id,employee_id,attendance_date')
      .in('id',attendanceIds);

    if(attendanceError)throw attendanceError;

    const employeeIds=[
      ...new Set((attendance||[]).map(item=>item.employee_id))
    ];

    const {data:employeeData,error:employeeError}=await db
      .from('employees')
      .select('id,employee_name,employee_code')
      .in('id',employeeIds);

    if(employeeError)throw employeeError;

    const attendanceMap=new Map(
      (attendance||[]).map(item=>[item.id,item])
    );

    const employeeMap=new Map(
      (employeeData||[]).map(item=>[item.id,item])
    );

    body.innerHTML=corrections.map(item=>{

      const attendanceRecord=attendanceMap.get(item.attendance_id);
      const employee=attendanceRecord
        ?employeeMap.get(attendanceRecord.employee_id)
        :null;

      const employeeName=employee
        ?`${employee.employee_code||''} - ${employee.employee_name||''}`
        :'Employee record unavailable';

      const requestedBy=item.requested_by===currentUser?.id
        ?(currentUser.email||'You')
        :'User '+String(item.requested_by||'').slice(0,8);

      const reviewedBy=item.reviewed_by
        ?item.reviewed_by===currentUser?.id
          ?(currentUser.email||'You')
          :'User '+String(item.reviewed_by).slice(0,8)
        :'—';

      const status=item.applied_at
        ?'Applied'
        :item.approval_status==='approved'
          ?'Approved - Awaiting Apply'
          :item.approval_status==='rejected'
            ?'Rejected'
            :'Pending';

      return `
        <tr>
          <td>${esc(attendanceRecord?.attendance_date||'—')}</td>
          <td>${esc(employeeName)}</td>
          <td>${esc(requestedBy)}</td>
          <td>${esc(item.reason||'—')}</td>
          <td>${esc(status)}</td>
          <td>${esc(reviewedBy)}</td>
          <td>${esc(item.applied_at||'—')}</td>
        <td>
  ${isAdmin&&item.approval_status==='pending'?`
    <button
      type="button"
      class="attendance-correction-review-btn"
      data-request-id="${esc(item.id)}">
      Review
    </button>
  `:''}

  ${isAdmin&&item.approval_status==='approved'&&!item.applied_at?`
    <button
      type="button"
      class="attendance-correction-apply-btn"
      data-request-id="${esc(item.id)}">
      Apply Correction
    </button>
  `:''}

  ${item.applied_at?'Applied':''}
</td>
        </tr>
      `;

    }).join('');

    if(message){
      message.textContent=
        `${corrections.length} correction record(s) found.`;
    }
body.querySelectorAll('.attendance-correction-review-btn')
  .forEach(button=>{
    button.addEventListener('click',()=>{
      const request=corrections.find(
        item=>item.id===button.dataset.requestId
      );

      if(request){
        openAttendanceCorrectionReview(request);
      }
    });
  });
     body.querySelectorAll('.attendance-correction-review-btn')
  .forEach(button=>{
    button.addEventListener('click',()=>{
      const request=corrections.find(
        item=>item.id===button.dataset.requestId
      );

      if(request){
        openAttendanceCorrectionReview(request);
      }
    });
  });

body.querySelectorAll('.attendance-correction-apply-btn')
  .forEach(button=>{
    button.addEventListener('click',()=>{
      const requestId=button.dataset.requestId;
      applyAttendanceCorrection(requestId);
    });
  });

}catch(error){
     
    console.error('Attendance correction history error:',error);

    body.innerHTML=
      '<tr><td colspan="8">Unable to load correction history.</td></tr>';

    if(message){
      message.textContent='Error: '+error.message;
    }
  }
}

   function openAttendanceCorrectionReview(request){

  if(!isAdmin||!request){
    msg('Only Admin can review correction requests.',true);
    return;
  }

  const original=request.original_values||{};
  const proposed=request.proposed_changes||{};

  $('#reviewCorrectionRequestId').value=request.id;

  $('#reviewCorrectionOriginalValues').innerHTML=`
    <p><strong>Status:</strong> ${esc(original.attendance_status||'—')}</p>
    <p><strong>Actual Start:</strong> ${esc(original.actual_start_time||'—')}</p>
    <p><strong>Actual End:</strong> ${esc(original.actual_end_time||'—')}</p>
    <p><strong>Overtime:</strong> ${esc(original.overtime_hours??'—')}</p>
    <p><strong>Remarks:</strong> ${esc(original.remarks||'—')}</p>
  `;

  $('#reviewCorrectionProposedValues').innerHTML=`
    <p><strong>Status:</strong> ${esc(proposed.attendance_status??'No change')}</p>
    <p><strong>Actual Start:</strong> ${esc(proposed.actual_start_time??'No change')}</p>
    <p><strong>Actual End:</strong> ${esc(proposed.actual_end_time??'No change')}</p>
    <p><strong>Overtime:</strong> ${esc(proposed.overtime_hours??'No change')}</p>
    <p><strong>Remarks:</strong> ${esc(proposed.remarks??'No change')}</p>
    <p><strong>Reason:</strong> ${esc(request.reason||'—')}</p>
  `;

  $('#reviewCorrectionStatus').value=
    proposed.attendance_status||'';

  $('#reviewCorrectionStart').value=
    proposed.actual_start_time||'';

  $('#reviewCorrectionEnd').value=
    proposed.actual_end_time||'';

  $('#reviewCorrectionOvertime').value=
    proposed.overtime_hours??'';

  $('#reviewCorrectionRemarks').value=
    proposed.remarks||'';

  $('#reviewCorrectionAdminRemarks').value=
    request.admin_remarks||'';

  $('#approveAttendanceCorrection').hidden=false;
  $('#rejectAttendanceCorrection').hidden=false;
  $('#applyAttendanceCorrection').hidden=true;

  $('#attendanceCorrectionReviewPanel').hidden=false;

  $('#attendanceCorrectionReviewPanel').scrollIntoView({
    behavior:'smooth',
    block:'start'
  });
}

async function approveAttendanceCorrection(){

  if(!isAdmin){
    msg('Only Admin can approve corrections.',true);
    return;
  }

  const requestId=$('#reviewCorrectionRequestId').value;
  const adminRemarks=$('#reviewCorrectionAdminRemarks').value.trim();

  if(!requestId){
    msg('Correction request not found.',true);
    return;
  }

  try{

    const {data:request,error:requestError}=await db
      .from('employee_attendance_corrections')
      .select('proposed_changes,approval_status')
      .eq('id',requestId)
      .single();

    if(requestError)throw requestError;

    if(request.approval_status!=='pending'){
      msg('This request is no longer pending.',true);
      return;
    }

    const finalChanges={...request.proposed_changes};

    if('attendance_status' in finalChanges){
      finalChanges.attendance_status=
        $('#reviewCorrectionStatus').value;
    }

    if('actual_start_time' in finalChanges){
      finalChanges.actual_start_time=
        $('#reviewCorrectionStart').value||null;
    }

    if('actual_end_time' in finalChanges){
      finalChanges.actual_end_time=
        $('#reviewCorrectionEnd').value||null;
    }

    if('overtime_hours' in finalChanges){
      const value=$('#reviewCorrectionOvertime').value;

      if(value===''||!Number.isFinite(Number(value))||Number(value)<0){
        msg('Enter valid non-negative overtime hours.',true);
        return;
      }

      finalChanges.overtime_hours=Number(value);
    }

    if('remarks' in finalChanges){
      finalChanges.remarks=
        $('#reviewCorrectionRemarks').value.trim()||null;
    }

    const {error}=await db.rpc(
      'review_attendance_correction',
      {
        p_request_id:requestId,
        p_decision:'approved',
        p_admin_final_changes:finalChanges,
        p_admin_remarks:adminRemarks
      }
    );

    if(error)throw error;

    $('#attendanceCorrectionReviewPanel').hidden=true;

    msg('Correction approved. Admin can now apply it.');

    await loadAttendanceCorrectionHistory();

  }catch(error){

    console.error('Approve attendance correction error:',error);
    msg('Unable to approve correction: '+error.message,true);
  }
}

   async function rejectAttendanceCorrection(){

  if(!isAdmin){
    msg('Only Admin can reject corrections.',true);
    return;
  }

  const requestId=$('#reviewCorrectionRequestId').value;
  const adminRemarks=$('#reviewCorrectionAdminRemarks').value.trim();

  if(!requestId){
    msg('Correction request not found.',true);
    return;
  }

  if(!adminRemarks){
    msg('Please enter Admin remarks before rejecting.',true);
    return;
  }

  if(!confirm('Reject this attendance correction request?')){
    return;
  }

  try{

    const {error}=await db.rpc(
      'review_attendance_correction',
      {
        p_request_id:requestId,
        p_decision:'rejected',
        p_admin_final_changes:{},
        p_admin_remarks:adminRemarks
      }
    );

    if(error)throw error;

    $('#attendanceCorrectionReviewPanel').hidden=true;

    msg('Correction request rejected. Attendance remains unchanged.');

    await loadAttendanceCorrectionHistory();

  }catch(error){

    console.error('Reject attendance correction error:',error);
    msg('Unable to reject correction: '+error.message,true);
  }
}

   async function applyAttendanceCorrection(requestId){

  if(!isAdmin){
    msg('Only Admin can apply attendance corrections.',true);
    return;
  }

  if(!requestId){
    msg('Correction request not found.',true);
    return;
  }

  if(!confirm('Apply this approved attendance correction?')){
    return;
  }

  try{

    const {error}=await db.rpc(
      'apply_attendance_correction',
      {
        p_request_id:requestId
      }
    );

    if(error)throw error;

    msg('Attendance correction applied successfully. Audit history updated.');

    $('#attendanceCorrectionReviewPanel').hidden=true;

    await loadAttendanceCorrectionHistory();

  }catch(error){

    console.error('Apply attendance correction error:',error);
    msg('Unable to apply correction: '+error.message,true);
  }
}
   
   async function loadIndividualAttendanceReport(){

  if(!req())return;

  const employeeId=$('#individualAttendanceEmployee')?.value;
  const fromDate=$('#individualAttendanceFrom')?.value;
  const toDate=$('#individualAttendanceTo')?.value;

  const body=$('#individualAttendanceBody');
  const message=$('#individualAttendanceMessage');

  if(!employeeId){
    msg('Please select an employee.',true);
    return;
  }

  if(!fromDate||!toDate){
    msg('Please select both From Date and To Date.',true);
    return;
  }

  if(fromDate>toDate){
    msg('From Date cannot be later than To Date.',true);
    return;
  }

  body.innerHTML='<tr><td colspan="9">Loading attendance...</td></tr>';

  try{

    const {data,error}=await db
      .from('employee_attendance')
      .select('*')
      .eq('employee_id',employeeId)
      .gte('attendance_date',fromDate)
      .lte('attendance_date',toDate)
      .order('attendance_date',{ascending:true});

    if(error)throw error;

    let present=0;
    let absent=0;
    let totalHours=0;
    let netOvertime=0;

    const rows=(data||[]).map(record=>{

      const date=record.attendance_date;
      const day=new Date(date+'T00:00:00')
        .toLocaleDateString('en-IN',{weekday:'long'});

      const status=record.attendance_status||'';

      if(status==='present')present++;
      if(status==='absent')absent++;

      const inTime=record.actual_start_time||'';
      const outTime=record.actual_end_time||'';

      let worked=0;
      let overtime=null;

      if(inTime&&outTime){

        const toMinutes=value=>{
          const parts=value.split(':').map(Number);
          return parts[0]*60+(parts[1]||0);
        };

        let start=toMinutes(inTime);
        let end=toMinutes(outTime);

        if(end<start)end+=1440;

        worked=(end-start)/60;
        overtime=worked-8;

        totalHours+=worked;
        netOvertime+=overtime;
      }

      const overtimeText=overtime===null
        ?'—'
        :overtime>0
          ?'+'+overtime.toFixed(2)
          :overtime.toFixed(2);

      return `
        <tr>
          <td>${esc(date)}</td>
          <td>${esc(day)}</td>
          <td>${esc(status.replace('_',' '))}</td>
          <td>${esc(inTime)}</td>
          <td>${esc(outTime)}</td>
          <td>${overtime===null?'—':worked.toFixed(2)}</td>
          <td>${overtimeText}</td>
          <td>${esc(record.remarks||'')}</td>
          <td>
  ${(isAdmin||isAttendanceSupervisor)?`
    <button
      type="button"
      class="attendance-correction-edit-btn"
      data-attendance-id="${esc(record.id)}">
      Edit
    </button>
  `:'—'}
</td>
        </tr>
      `;
    });

    body.innerHTML=rows.length
      ?rows.join('')
      :'<tr><td colspan="9">No attendance records found.</td></tr>';
     body.querySelectorAll('.attendance-correction-edit-btn')
  .forEach(button=>{
    button.addEventListener('click',()=>{
      const record=(data||[]).find(
        item=>item.id===button.dataset.attendanceId
      );

      console.log('Edit clicked:',button.dataset.attendanceId);
      console.log('Attendance record found:',record);

      if(record){
        openAttendanceCorrectionForm(record);
      }
    });
  });

    $('#individualPresentDays').textContent=present;
    $('#individualAbsentDays').textContent=absent;
    $('#individualWorkingHours').textContent=totalHours.toFixed(2);
    $('#individualOvertimeHours').textContent=
      (netOvertime>0?'+':'')+netOvertime.toFixed(2);

    if(message){
      message.textContent=`${rows.length} attendance record(s) found.`;
    }

  }catch(error){

    console.error('Individual attendance report error:',error);
    msg('Unable to load attendance report: '+error.message,true);

    body.innerHTML=
      '<tr><td colspan="9">Error loading attendance.</td></tr>';
  }
}

   function printIndividualAttendancePDF(){

  const table=$('#individualAttendanceBody')?.closest('table');

  if(!table){
    msg('Attendance report not found.',true);
    return;
  }

  const employee=$('#individualAttendanceEmployee');
  const employeeName=
    employee?.selectedOptions[0]?.textContent||'Employee';

  const fromDate=$('#individualAttendanceFrom')?.value||'';
  const toDate=$('#individualAttendanceTo')?.value||'';

  const printWindow=window.open('','_blank');

  if(!printWindow){
    msg('Please allow pop-ups to export PDF.',true);
    return;
  }

  const tableHTML=table.outerHTML;

  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Individual Attendance Report</title>
      <style>
        body{
          font-family:Arial,sans-serif;
          padding:25px;
          color:#222;
        }
        h2{text-align:center;}
        .details{margin-bottom:20px;line-height:1.8;}
        table{
          width:100%;
          border-collapse:collapse;
          font-size:11px;
        }
        th,td{
          border:1px solid #ccc;
          padding:8px;
          text-align:left;
        }
        th{
          background:#e9eef5;
        }
        .summary{
          display:flex;
          gap:25px;
          flex-wrap:wrap;
          margin:20px 0;
        }
        @media print{
          body{padding:5px;}
        }
      </style>
    </head>
    <body>
      <h2>SRI LAKSHMI PACKAGING COMPANY</h2>
      <h3>Individual Attendance Report</h3>

      <div class="details">
        <strong>Employee:</strong> ${esc(employeeName)}<br>
        <strong>Period:</strong> ${esc(fromDate)} to ${esc(toDate)}
      </div>

      <div class="summary">
        <div>Present Days: ${$('#individualPresentDays').textContent}</div>
        <div>Absent Days: ${$('#individualAbsentDays').textContent}</div>
        <div>Total Working Hours: ${$('#individualWorkingHours').textContent}</div>
        <div>Net Overtime: ${$('#individualOvertimeHours').textContent}</div>
      </div>

      ${tableHTML}

      <script>
        window.onload=function(){
          window.print();
        };
      <\/script>
    </body>
    </html>
  `);

  printWindow.document.close();
}

   function exportIndividualAttendanceExcel(){

  const table=$('#individualAttendanceBody')?.closest('table');

  if(!table){
    msg('Attendance report not found.',true);
    return;
  }

  const employee=$('#individualAttendanceEmployee');
  const employeeName=
    employee?.selectedOptions[0]?.textContent||'Employee';

  const fromDate=$('#individualAttendanceFrom')?.value||'';
  const toDate=$('#individualAttendanceTo')?.value||'';

  const rows=[
    ['SRI LAKSHMI PACKAGING COMPANY'],
    ['Individual Attendance Report'],
    ['Employee',employeeName],
    ['From Date',fromDate],
    ['To Date',toDate],
    [],
    ['Present Days',$('#individualPresentDays').textContent],
    ['Absent Days',$('#individualAbsentDays').textContent],
    ['Total Working Hours',$('#individualWorkingHours').textContent],
    ['Net Overtime',$('#individualOvertimeHours').textContent],
    [],
    ...Array.from(table.rows).map(row=>
      Array.from(row.cells).map(cell=>cell.innerText.trim())
    )
  ];

  const csv=rows.map(row=>
    row.map(value=>
      '"'+String(value??'').replace(/"/g,'""')+'"'
    ).join(',')
  ).join('\r\n');

  const blob=new Blob(['\uFEFF'+csv],{
    type:'text/csv;charset=utf-8;'
  });

  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');

  link.href=url;
  link.download='Individual-Attendance-Report.csv';
  link.click();

  URL.revokeObjectURL(url);

  msg('Attendance Excel-compatible file downloaded.');
}
   
async function loadMonthlyAttendanceReport(){
  if(!req())return;

  const reportType=$('#attendanceReportType')?.value||'monthly';
  const monthInput=$('#monthlyAttendanceMonth');
  const fromInput=$('#monthlyAttendanceFrom');
  const toInput=$('#monthlyAttendanceTo');
  const employeeSelect=$('#monthlyAttendanceEmployee');
  const body=$('#monthlyAttendanceBody');
  const message=$('#monthlyAttendanceMessage');

  if(!body)return;

  populateMonthlyAttendanceEmployeeFilter();

  let startDate='';
  let endDate='';

  if(reportType==='monthly'){
    if(!monthInput.value){
      const today=new Date();
      monthInput.value=
        `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}`;
    }

    const [year,month]=monthInput.value.split('-').map(Number);

    startDate=
      `${year}-${String(month).padStart(2,'0')}-01`;

    const nextYear=month===12?year+1:year;
    const nextMonth=month===12?1:month+1;

    endDate=
      `${nextYear}-${String(nextMonth).padStart(2,'0')}-01`;

  }else{
    startDate=fromInput?.value||'';
    const toDate=toInput?.value||'';

    if(!startDate||!toDate){
      msg('Please select both From Date and To Date.',true);
      return;
    }

    if(startDate>toDate){
      msg('From Date cannot be later than To Date.',true);
      return;
    }

    const [y,m,d]=toDate.split('-').map(Number);

    endDate=new Date(Date.UTC(y,m-1,d+1))
      .toISOString().slice(0,10);
  }

  const selectedEmployee=employeeSelect?.value||'all';

  body.innerHTML=
    '<tr><td colspan="12">Loading monthly attendance...</td></tr>';

  if(message)message.textContent='Loading attendance records...';

  try{
    let query=db
      .from('employee_attendance')
      .select('employee_id,attendance_status,overtime_hours')
      .gte('attendance_date',startDate)
      .lt('attendance_date',endDate);

    if(selectedEmployee!=='all'){
      query=query.eq('employee_id',selectedEmployee);
    }

    const {data,error}=await query;

    if(error)throw error;

    const reportEmployees=employees.filter(e=>
      selectedEmployee==='all'||e.id===selectedEmployee
    );

    const summary={};

    reportEmployees.forEach(e=>{
      summary[e.id]={
        employee:e,
        present:0,
        absent:0,
        half_day:0,
        paid_leave:0,
        unpaid_leave:0,
        weekly_off:0,
        holiday:0,
        overtime:0
      };
    });

    (data||[]).forEach(record=>{
      const item=summary[record.employee_id];

      if(!item)return;

      if(Object.prototype.hasOwnProperty.call(
        item,record.attendance_status
      )){
        item[record.attendance_status]++;
      }

      item.overtime+=Number(record.overtime_hours)||0;
    });

    const totals={
      present:0,
      absent:0,
      leave:0,
      overtime:0
    };

    const rows=Object.values(summary);

    body.innerHTML=rows.length
      ?rows.map(item=>{
        const e=item.employee;

        const workingDays=
          item.present+item.absent+item.half_day;

        const percentage=workingDays
          ?((item.present+item.half_day*0.5)/workingDays)*100
          :0;

        totals.present+=item.present;
        totals.absent+=item.absent;
        totals.leave+=item.paid_leave+item.unpaid_leave;
        totals.overtime+=item.overtime;

        return `
          <tr>
            <td>${esc(e.employee_code||'')}</td>
            <td>${esc(e.employee_name||'')}</td>
            <td>${esc(e.designation||'—')}</td>
            <td>${item.present}</td>
            <td>${item.absent}</td>
            <td>${item.half_day}</td>
            <td>${item.paid_leave}</td>
            <td>${item.unpaid_leave}</td>
            <td>${item.weekly_off}</td>
            <td>${item.holiday}</td>
            <td>${item.overtime.toFixed(2)}</td>
            <td>${percentage.toFixed(1)}%</td>
          </tr>
        `;
      }).join('')
      :'<tr><td colspan="12">No employees found.</td></tr>';

    $('#monthlyPresent').textContent=totals.present;
    $('#monthlyAbsent').textContent=totals.absent;
    $('#monthlyLeave').textContent=totals.leave;
    $('#monthlyOvertime').textContent=totals.overtime.toFixed(2);

    if(message){
      message.textContent=
        `Attendance report loaded from ${startDate} to ${endDate}. ${rows.length} employees included.`;
    }

  }catch(e){
    console.error('Monthly attendance report error:',e);

    body.innerHTML=
      '<tr><td colspan="12">Unable to load monthly attendance.</td></tr>';

    if(message){
      message.textContent='Error: '+(e.message||e);
    }
  }
}


function printMonthlyAttendanceReport(includeOvertime=true){
  const reportBody=$('#monthlyAttendanceBody');

  if(!reportBody){
    msg('Attendance report not found.',true);
    return;
  }

  const reportContent=reportBody.closest('.panel');

  if(!reportContent){
    msg('Unable to prepare attendance report.',true);
    return;
  }

  const reportType=$('#attendanceReportType')?.value||'monthly';

  let period='';

  if(reportType==='monthly'){
    period=$('#monthlyAttendanceMonth')?.value||'';
  }else{
    period=
      `${$('#monthlyAttendanceFrom')?.value||''} to ${$('#monthlyAttendanceTo')?.value||''}`;
  }

  const employeeSelect=$('#monthlyAttendanceEmployee');
  const employeeName=
    employeeSelect?.selectedOptions[0]?.textContent||'All Employees';

  // Calculate total overtime from the report table
  let totalOvertime=0;

  reportBody.querySelectorAll('tr').forEach(row=>{
    const overtimeCell=row.cells[10];

    if(overtimeCell){
      totalOvertime+=Number(overtimeCell.textContent)||0;
    }
  });

  const preparedBy=currentUser?.email||'________________';

  const today=new Date().toLocaleDateString('en-IN');
  
const overtimeSummary=includeOvertime?`
  <div>
    Total Overtime Hours
    <strong>${totalOvertime.toFixed(2)}</strong>
  </div>
`:'';


const printableContent=reportContent.cloneNode(true);


printableContent.querySelectorAll('tr').forEach(row=>{

  // Remove Paid Leave, Unpaid Leave and Weekly Off
  [8,7,6].forEach(index=>{
    if(row.cells[index]){
      row.deleteCell(index);
    }
  });

  // Remove Overtime column when not requested
  if(!includeOvertime && row.cells[7]){
  row.deleteCell(7);
}
});


  const printWindow=window.open('','_blank');

  if(!printWindow){
    msg('Please allow pop-ups to print the report.',true);
    return;
  }

  
const styles=`
  *{box-sizing:border-box}

  body{
    font-family:Arial,Helvetica,sans-serif;
    margin:0;
    padding:25px;
    color:#243247;
    background:#fff;
  }

  .company-header{
    background:#172d4d;
    color:#fff;
    text-align:left;
    padding:25px 30px;
    border-radius:10px;
    margin-bottom:22px;
  }

  .company-header h1{
    margin:0;
    font-size:25px;
    font-weight:700;
    letter-spacing:1px;
  }

  .company-header h2{
    margin:9px 0 0;
    font-size:14px;
    font-weight:400;
    letter-spacing:2px;
    color:#d9e6f5;
  }

  .report-info{
    display:grid;
    grid-template-columns:repeat(3,1fr);
    gap:12px;
    margin-bottom:22px;
  }

  .report-info div{
    background:#f3f6fa;
    border:1px solid #e1e7ef;
    padding:12px;
    border-radius:7px;
    font-size:12px;
  }

  .summary{
    display:grid;
    grid-template-columns:repeat(4,1fr);
    gap:12px;
    margin:20px 0;
  }

  .summary div{
    background:#f5f8fc;
    border:1px solid #e0e7f0;
    border-radius:9px;
    padding:15px 10px;
    text-align:center;
    color:#526176;
    font-size:11px;
    font-weight:600;
  }

  .summary strong{
    display:block;
    color:#172d4d;
    font-size:23px;
    margin-top:8px;
  }

  .panel{
    margin-top:15px;
  }

  table{
    width:100%;
    border-collapse:collapse;
    font-size:9px;
    border:1px solid #dce3ec;
  }

  thead th{
    background:#263f60;
    color:#fff;
    font-weight:600;
    padding:10px 5px;
    text-align:center;
    border:1px solid #263f60;
  }

  tbody td{
    padding:9px 5px;
    border:1px solid #e1e7ef;
    text-align:center;
  }

  tbody tr:nth-child(even){
    background:#f2f6fb;
  }

  tbody tr:nth-child(odd){
    background:#fff;
  }

  .signature-section{
    display:flex;
    justify-content:space-between;
    gap:50px;
    margin-top:85px;
    page-break-inside:avoid;
  }

  .signature{
    width:40%;
    border-top:1px solid #718096;
    padding-top:10px;
    text-align:center;
    font-size:12px;
    color:#34445a;
  }

  button{
    display:none!important;
  }

  @page{
    size:A4 landscape;
    margin:12mm;
  }

  @media print{
    body{
      padding:0;
      -webkit-print-color-adjust:exact;
      print-color-adjust:exact;
    }

    .company-header,
    .summary div,
    thead th,
    tbody tr:nth-child(even){
      -webkit-print-color-adjust:exact;
      print-color-adjust:exact;
    }

    .panel{
      border:0!important;
      box-shadow:none!important;
    }

    table{
      font-size:8px;
    }

    th,td{
      padding:6px 3px;
    }
  }
`;


  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Employee Attendance Register</title>
      <style>${styles}</style>
    </head>
    <body>

      <div class="company-header">
        <h1>SRI LAKSHMI PACKAGING COMPANY</h1>
        <h2>EMPLOYEE ATTENDANCE REGISTER</h2>
      </div>

      <div class="report-info">
        <div><strong>Report Period:</strong> ${esc(period)}</div>
        <div><strong>Employee:</strong> ${esc(employeeName)}</div>
        <div><strong>Printed Date:</strong> ${esc(today)}</div>
      </div>

      
<div class="summary">
  <div>
    Present Days
    <strong>${esc($('#monthlyPresent')?.textContent||'0')}</strong>
  </div>

  <div>
    Absent Days
    <strong>${esc($('#monthlyAbsent')?.textContent||'0')}</strong>
  </div>

  ${overtimeSummary}
</div>

      ${printableContent.outerHTML}

      <script>
        window.onload=function(){
          window.print();
        };
      <\/script>

    </body>
    </html>
  `);

  printWindow.document.close();
}

function exportMonthlyAttendancePDF(){
  printMonthlyAttendanceReport();
}

function renderEmployeeDirectory(){
  const body=$('#employeeDirectoryBody');
  if(!body)return;

  const search=($('#employeeSearch')?.value||'')
    .trim().toLowerCase();

  const filtered=employees.filter(e=>
    (e.employee_code||'').toLowerCase().includes(search)||
    (e.employee_name||'').toLowerCase().includes(search)
  );

  body.innerHTML=filtered.map(e=>`
    <tr>
      <td>${esc(e.employee_code||'')}</td>
      <td>${esc(e.employee_name||'')}</td>
      <td>${esc(e.phone||'—')}</td>
      <td>${esc(e.designation||'—')}</td>
      <td>${esc(e.joining_date||'—')}</td>
      <td>${esc(e.status||'')}</td>
      <td>
        <button type="button"
          class="editEmployee"
          data-id="${esc(e.id)}">
          Edit
        </button>
      </td>
    </tr>
  `).join('');

  const message=$('#employeeDirectoryMessage');

  if(message){
    message.textContent=filtered.length
      ? `${filtered.length} employee(s) found.`
      : 'No employees found.';
  }
}

function renderEmployeeDepartments(){
  const select=$('#employeeDepartment');
  if(!select)return;

  const selected=select.value;

  select.innerHTML=`
    <option value="">Select department</option>
    ${employeeDepartments.map(d=>`
      <option value="${esc(d.id)}">
        ${esc(d.department_name)}
      </option>
    `).join('')}
  `;

  if(selected){
    select.value=selected;
  }
}

async function loadBulkAttendance(){
  const dateInput=$('#attendanceDate');
  const body=$('#bulkAttendanceBody');
  const message=$('#bulkAttendanceMessage');

  if(!dateInput||!body)return;

  if(!req())return;

  // Set today's local date if no date is selected
  if(!dateInput.value){
    const today=new Date();
    const year=today.getFullYear();
    const month=String(today.getMonth()+1).padStart(2,'0');
    const day=String(today.getDate()).padStart(2,'0');

    dateInput.value=`${year}-${month}-${day}`;
  }

  const date=dateInput.value;

  if(!date){
    msg('Please select an attendance date.',true);
    return;
  }

  body.innerHTML='<tr><td colspan="8">Loading employees...</td></tr>';

  if(message)message.textContent='Loading attendance records...';

  try{
    // Get existing attendance for selected date
    const {data:attendanceData,error}=await db
      .from('employee_attendance')
      .select('*')
      .eq('attendance_date',date);

    if(error)throw error;

    const attendanceMap=new Map(
      (attendanceData||[]).map(record=>[
        record.employee_id,
        record
      ])
    );

    // Show all active employees
    const activeEmployees=[...employees]
      .filter(e=>e.status==='active')
      .sort((a,b)=>
        (a.employee_code||'').localeCompare(b.employee_code||'')
      );

    
const statuses=[
  ['present','Present'],
  ['absent','Absent'],
  ['half_day','Half Day'],
  ['holiday','Holiday']
];


    if(!activeEmployees.length){
      body.innerHTML='<tr><td colspan="8">No active employees found.</td></tr>';
      if(message)message.textContent='No active employees available.';
      return;
    }

    body.innerHTML=activeEmployees.map(employee=>{
      const record=attendanceMap.get(employee.id)||{};

      return `
        <tr data-employee-id="${esc(employee.id)}">
          <td>${esc(employee.employee_code||'')}</td>
          <td>${esc(employee.employee_name||'')}</td>
          <td>${esc(employee.designation||'—')}</td>

          <td>
            <select data-field="status">
              <option value="">Select status</option>
              ${statuses.map(([value,label])=>`
                <option value="${value}"
                  ${record.attendance_status===value?'selected':''}>
                  ${label}
                </option>
              `).join('')}
            </select>
          </td>

          <td>
            <input type="time"
              data-field="start"
              value="${esc(record.actual_start_time||'')}">
          </td>

          <td>
            <input type="time"
              data-field="end"
              value="${esc(record.actual_end_time||'')}">
          </td>

          <td>
            <input type="number"
            data-field="overtime"
            step="0.25"
            value="${record.overtime_hours??0}"
            readonly>
          </td>

          <td>
            <input type="text"
              data-field="remarks"
              value="${esc(record.remarks||'')}"
              placeholder="Optional remarks">
          </td>
        </tr>
      `;
    }).join('');
     // Automatically calculate overtime using an 8-hour shift
body.querySelectorAll('tr[data-employee-id]').forEach(row => {
  const startInput = row.querySelector('[data-field="start"]');
  const endInput = row.querySelector('[data-field="end"]');
  const overtimeInput = row.querySelector('[data-field="overtime"]');

  function calculateOvertime() {
    const start = startInput.value;
    const end = endInput.value;

    if (!start || !end) {
      overtimeInput.value = '0';
      return;
    }

    const [startHour, startMinute] = start.split(':').map(Number);
    const [endHour, endMinute] = end.split(':').map(Number);

    let startMinutes = startHour * 60 + startMinute;
    let endMinutes = endHour * 60 + endMinute;

    // Support shifts that cross midnight
    if (endMinutes < startMinutes) {
      endMinutes += 24 * 60;
    }

    const workedHours = (endMinutes - startMinutes) / 60;
    const overtime = workedHours - 8;

    overtimeInput.value = overtime.toFixed(2);
  }

  startInput.addEventListener('change', calculateOvertime);
  endInput.addEventListener('change', calculateOvertime);
});

    if(message){
      message.textContent=
        `${activeEmployees.length} active employees loaded for ${date}.`;
    }

  }catch(e){
    console.error('Bulk attendance loading error:',e);

    body.innerHTML='<tr><td colspan="8">Unable to load attendance.</td></tr>';

    if(message){
      message.textContent='Error: '+(e.message||e);
    }
  }
}
   


async function saveBulkAttendance(){
  if(!req())return;

  if(!isAdmin){
    msg('Admin access required to save bulk attendance.',true);
    return;
  }

  const date=$('#attendanceDate')?.value;

  if(!date){
    msg('Please select an attendance date.',true);
    return;
  }

  const rows=$$('#bulkAttendanceBody tr[data-employee-id]');

  if(!rows.length){
    msg('No employees available to save.',true);
    return;
  }

  const records=[];

  for(const row of rows){
    const employeeId=row.dataset.employeeId;

    const status=row.querySelector('[data-field="status"]').value;
    const start=row.querySelector('[data-field="start"]').value;
    const end=row.querySelector('[data-field="end"]').value;
    const overtime=row.querySelector('[data-field="overtime"]').value;
    const remarks=row.querySelector('[data-field="remarks"]').value.trim();

    // Skip employees whose attendance status is blank
    if(!status){
      continue;
    }

    const overtimeHours=Number(overtime);

    if(!Number.isFinite(overtimeHours)){
      msg('Invalid overtime calculation.',true);
      return;
    }

    records.push({
      employee_id:employeeId,
      attendance_date:date,
      attendance_status:status,
      actual_start_time:start||null,
      actual_end_time:end||null,
      overtime_hours:overtimeHours,
      remarks:remarks||null,
      entered_by:currentUser.id,
      updated_at:new Date().toISOString()
    });
  }

  if(!records.length){
    msg('Please select attendance status for at least one employee.',true);
    return;
  }

  try{
    const {error}=await db
      .from('employee_attendance')
      .upsert(records,{
        onConflict:'employee_id,attendance_date'
      });

    if(error)throw error;

    const skipped=rows.length-records.length;

    msg(
      `Attendance saved for ${records.length} employees. ${skipped} employees left unmarked.`
    );

    await loadBulkAttendance();

  }catch(e){
    console.error('Bulk attendance save error:',e);
    msg('Unable to save attendance: '+(e.message||e),true);
  }
}

   async function get(t){
  const {data,error}=await db.from(t).select('*');
  if(error)throw error;
  return data||[];
}

   
async function load(){
  if(!db){
    setAuthenticatedUI(false);
    document.body.classList.remove('erp-session-checking');
    if($('#connection'))$('#connection').textContent='Not connected';
    return;
  }

  try{
    const {data:sessionData,error:sessionError}=await db.auth.getSession();
    if(sessionError)throw sessionError;

    const session=sessionData.session;

    if(!session){
      setAuthenticatedUI(false);
      document.body.classList.remove('erp-session-checking');
      currentUser=null;
      isAdmin=false;
      isAttendanceSupervisor=false;
      rolls=[];purchases=[];jobs=[];issues=[];returns=[];wastes=[];
      accountEntries=[];accountPayments=[];
      editRequests=[];editHistory=[];costs={};
      suppliers=[];supplierRates=[];

      if($('#connection'))$('#connection').textContent='Please sign in';
      if($('#userRole')){
        $('#userRole').textContent='Not signed in';
        $('#userRole').className='role-badge';
      }
      if($('#historyNav'))$('#historyNav').hidden=true;
      return;
    }

    currentUser=session.user;
    await loadRole();
    if (isAdmin) {
  await loadActiveCalculationSet();
  await loadSavedBoxCalculations();
}
    setAuthenticatedUI(true);

    const results=await Promise.all([
      get('rolls'),
      get('purchase_receipts'),
      get('production_jobs'),
      get('production_stage_runs'),
      get('production_progress_entries'),
      get('production_audit_log'),
      get('roll_issues'),
      get('roll_returns'),
      get('wastage_entries'),
      get('credit_transactions'),
      get('credit_payments'),
      get('erp_edit_requests'),
      get('suppliers'),
      get('supplier_rate_history'),
      get('employees'),
      get('employee_departments')
    ]);

   [
  rolls,
  purchases,
  jobs,
  productionStages,
  productionProgress,
  productionAudit,
  issues,
  returns,
  wastes,
  accountEntries,
  accountPayments,
  editRequests,
  suppliers,
  supplierRates,
  employees,
  employeeDepartments
]=results;
   renderEmployeeDepartments();
   renderEmployeeDirectory();
   renderEmployeeDashboard();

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
    }else{
      editHistory=[];
    }

    if($('#connection'))$('#connection').textContent='Connected';

    render();
    renderAccounts();
    renderEditRequests();

   if(isAdmin)renderEditHistory();

// Restore the last selected ERP page
const savedTab = localStorage.getItem('slpc_last_tab');
const savedSubpage = localStorage.getItem('slpc_last_subpage');

if (
  savedTab &&
  document.getElementById(savedTab) &&
  (isAdmin || !['editHistory', 'emailSettings'].includes(savedTab)) &&
  (isAdmin || savedSubpage !== 'paper-calculator')
) {
  showTab(savedTab, savedSubpage);
} else {
  showTab('dashboard');
}

if(isAdmin && $('#emailSettings')?.classList.contains('active')){
  await loadEmailReminderSettings();
}

document.body.classList.remove('erp-session-checking');
  }catch(e){

  let activeSession=null;

  try{
    const {data}=await db.auth.getSession();
    activeSession=data?.session||null;
  }catch(err){}

  if(!activeSession){
    setAuthenticatedUI(false);
    document.body.classList.remove('erp-session-checking');
    return;
  }

  document.body.classList.remove('erp-session-checking');

  console.error('ERP loading error:',e);
  if($('#connection'))$('#connection').textContent='Database error';
  msg('Database error: '+(e.message||e),true);
}
}

   async function loadActiveCalculationSet() {
  if (!req() || !isAdmin) return;

  try {
    const { data, error } = await db
      .from('calculation_sets')
      .select('*')
      .eq('created_by', currentUser.id)
      .eq('status', 'draft')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;

    activeCalculationSet = data;
    activeCalculationBoxNumber = 0;

    $('#activeCalculationSet').textContent = data
      ? 'Active set: ' + data.set_name
      : 'No active calculation set.';
  } catch (error) {
    console.error('Load calculation set error:', error);
    msg('Could not restore calculation set.', true);
  }
}

  

async function loadSavedBoxCalculations() {
  const list = $('#savedBoxCalculationsList');

  if (!list || !req() || !isAdmin) return;

  list.replaceChildren();

  const loading = document.createElement('p');
  loading.className = 'muted';
  loading.textContent = 'Loading calculation sets...';
  list.appendChild(loading);

  try {
    const { data: sets, error } = await db
      .from('calculation_sets')
      .select('*')
      .eq('created_by', currentUser.id)
      .order('created_at', { ascending: false });

    if (error) throw error;

    list.replaceChildren();

    if (!sets || sets.length === 0) {
      list.textContent = 'No calculation sets found.';
      return;
    }

    for (const set of sets) {
  const folder = document.createElement('details');
  folder.className = 'panel';
  folder.style.padding = '0';
  folder.style.margin = '6px 0';
       
  const setActions = document.createElement('div');
  setActions.style.display = 'flex';
setActions.style.gap = '8px';
setActions.style.padding = '0 12px 8px';

const pdfButton = document.createElement('button');
pdfButton.type = 'button';
pdfButton.textContent = 'Download PDF';
pdfButton.className = 'secondary';

pdfButton.addEventListener('click', async (event) => {
  event.preventDefault();
  event.stopPropagation();
  await generateCalculationSetPdf(set);
});

 setActions.appendChild(pdfButton);
 const customerPdfButton = document.createElement('button');
customerPdfButton.type = 'button';
customerPdfButton.textContent = 'Download Customer PDF';
customerPdfButton.className = 'secondary';

customerPdfButton.addEventListener('click', async (event) => {
  event.preventDefault();
  event.stopPropagation();
  await generateCustomerCalculationSetPdf(set);
});

setActions.appendChild(customerPdfButton);

const customerWordButton = document.createElement('button');
customerWordButton.type = 'button';
customerWordButton.textContent = 'Download Customer Word';
customerWordButton.className = 'secondary';

customerWordButton.addEventListener('click', async (event) => {
  event.preventDefault();
  event.stopPropagation();
  await generateCustomerCalculationSetWord(set);
});

setActions.appendChild(customerWordButton);
 const wordButton = document.createElement('button');
wordButton.type = 'button';
wordButton.textContent = 'Download Word';
wordButton.className = 'secondary';

wordButton.addEventListener('click', async (event) => {
  event.preventDefault();
  event.stopPropagation();
  await generateCalculationSetWord(set);
});

setActions.appendChild(wordButton);
       

const deleteButton = document.createElement('button');
deleteButton.type = 'button';
deleteButton.textContent = 'Delete Set';
deleteButton.className = 'secondary';

deleteButton.addEventListener('click', async (event) => {
  event.preventDefault();
  event.stopPropagation();

  const confirmed = window.confirm(
    `Are you sure you want to delete "${set.set_name}"? This action cannot be undone.`
  );

  if (!confirmed) return;

  try {
    // Delete all boxes belonging to this set first.
    const { error: boxesError } = await db
      .from('box_calculations')
      .delete()
      .eq('calculation_set_id', set.id);

    if (boxesError) throw boxesError;

    // Delete the parent calculation set.
    const { error: setError } = await db
      .from('calculation_sets')
      .delete()
      .eq('id', set.id);

    if (setError) throw setError;

    // Clear active selection if the deleted set was active.
    if (activeCalculationSet?.id === set.id) {
      activeCalculationSet = null;
      activeCalculationRecordId = null;
      activeCalculationBoxNumber = 0;
      isEditingSavedBox = false;

      $('#activeCalculationSet').textContent =
        'No active calculation set';
    }

    msg('Calculation set and its boxes deleted successfully.');

    await loadSavedBoxCalculations();

  } catch (error) {
    console.error('Delete calculation set error:', error);
    msg('Unable to delete calculation set: ' + error.message, true);
  }
});

setActions.appendChild(deleteButton);

  const summary = document.createElement('summary');
  summary.textContent = set.set_name;
  summary.style.cursor = 'pointer';
  summary.style.fontWeight = '600';
  summary.style.fontSize = '14px';
  summary.style.padding = '8px 12px';
  summary.style.minHeight = '40px';
  summary.style.boxSizing = 'border-box';
  
  const boxesContainer = document.createElement('div');
  boxesContainer.style.padding = '8px 12px';

 folder.append(summary, setActions, boxesContainer);
  list.appendChild(folder);

  folder.addEventListener('toggle', async () => {
  if (!folder.open) return;

  activeCalculationSet = set;
  activeCalculationRecordId = null;
  activeCalculationBoxNumber = 0;
  isEditingSavedBox = false;

  $('#activeCalculationSet').textContent =
    'Active set: ' + set.set_name;

  if (folder.dataset.loaded === 'true') return;

  boxesContainer.textContent = 'Loading boxes...';

        try {
          const { data: boxes, error: boxesError } = await db
            .from('box_calculations')
            .select('*')
            .eq('calculation_set_id', set.id)
            .order('box_number', { ascending: true });

          if (boxesError) throw boxesError;

          boxesContainer.replaceChildren();

          if (!boxes || boxes.length === 0) {
            boxesContainer.textContent = 'No boxes saved in this set.';
            folder.dataset.loaded = 'true';
            return;
          }

          boxes.forEach(box => {
            const boxDetails = document.createElement('div');
            boxDetails.className = 'panel saved-box-card';
            boxDetails.style.padding = '10px';
            boxDetails.style.margin = '8px 0';

            const boxSummary = document.createElement('h4');
            boxSummary.textContent = 'Box ' + box.box_number;

            const calculation = box.calculation_data || {};
            const blank = calculation.blank || {};
            const paper = calculation.paper || {};
            const dimensions = blank.dimensions || {};
            const content = document.createElement('div');
            content.style.display = 'grid';
            content.style.gridTemplateColumns = 'repeat(auto-fit, minmax(220px, 1fr))';
            content.style.gap = '4px 16px';
            content.style.padding = '6px 0';

            const rows = [
              'Box type: ' + (blank.boxType || '-'),
              'Dimensions: ' +
                (dimensions.boxLength ?? '-') + ' × ' +
                (dimensions.boxWidth ?? '-') + ' × ' +
                (dimensions.boxHeight ?? '-') + ' mm',
              'Ply: ' + (blank.ply ?? '-') + '-ply',
              'Blank width: ' + (blank.blankWidth ?? '-') + ' mm',
              'Blank length: ' + (blank.blankLength ?? '-') + ' mm',
              'Reel width: ' + (paper.availableWidth ?? '-') + ' mm',
              'Deckle: ' + (paper.deckleCm ?? '-') + ' cm',
              'Paper length: ' + (paper.lengthMm ?? '-') + ' mm',
              'Total paper weight: ' +
              (paper.totalWeightKg != null ? Math.ceil(paper.totalWeightKg) : '-') + ' kg',

               'Weight per box: ' +
              (paper.weightPerBoxKg != null
               ? Math.ceil(paper.weightPerBoxKg * 100) / 100
               : '-') + ' kg',
              'Costing method: ' +
                (box.costing_data?.method || 'Not entered')
            ];

            rows.forEach(value => {
            const paragraph = document.createElement('p');
            const separator = value.indexOf(':');

            const label = document.createElement('strong');
            label.textContent = value.substring(0, separator + 1);

             const text = document.createTextNode(
            ' ' + value.substring(separator + 1).trim()
  );

  paragraph.append(label, text);
  paragraph.style.fontSize = '13px';
  paragraph.style.margin = '3px 0';
  paragraph.style.lineHeight = '1.4';
  paragraph.style.color = '#555';

  content.appendChild(paragraph);
});
            const actions = document.createElement('div');
actions.style.display = 'flex';
actions.style.gap = '8px';
actions.style.marginTop = '10px';

const editButton = document.createElement('button');
editButton.type = 'button';
editButton.textContent = 'Edit';
editButton.className = 'secondary';
editButton.addEventListener('click', () => {
  if (set.status !== 'draft') {
    msg('Only draft calculation sets can be edited.', true);
    return;
  }

  const calculation = box.calculation_data || {};
  const blank = calculation.blank || {};
  const paper = calculation.paper || {};
  const dimensions = blank.dimensions || {};

  activeCalculationSet = set;
  activeCalculationRecordId = box.id;
  activeCalculationBoxNumber = box.box_number;
  isEditingSavedBox = true;

  $('#activeCalculationSet').textContent =
    'Active set: ' + set.set_name;

  // Restore box dimensions
  $('#calcBoxType').value = blank.boxType || 'rsc';
  $('#calcPly').value = String(blank.ply || 3);
  $('#calcBoxLength').value = dimensions.boxLength || '';
  $('#calcBoxWidth').value = dimensions.boxWidth || '';
  $('#calcBoxHeight').value = dimensions.boxHeight || '';
  $('#calcJoint').value = dimensions.joint ?? 0;

  // Restore die-cut dimensions
  $('#calcFlatWidth').value = dimensions.flatWidth || '';
  $('#calcFlatLength').value = dimensions.flatLength || '';

  // Restore allowances
  $('#calcExtraLength').value = dimensions.extraLength ?? 0;
  $('#calcExtraWidth').value = dimensions.extraWidth ?? 0;
  $('#calcExtraHeight').value = dimensions.extraHeight ?? 0;

  // Restore production settings
  $('#calcQuantity').value = blank.quantity || '';
  $('#calcLeftTrim').value = paper.leftTrim ?? 0;
  $('#calcRightTrim').value = paper.rightTrim ?? 0;
  $('#calcSheetGap').value = paper.gap ?? 0;
  $('#calcFluteFactor').value = paper.fluteFactor ?? 1.4;
  $('#calcReelWidth').value = paper.availableWidth || '';

  // Restore individual GSM values
  for (const layer of paper.layerWeights || []) {
    const match = layer.name.match(/^(Liner|Fluting) (\d+)$/i);

    if (!match) continue;

    const type = match[1].toLowerCase() === 'liner'
      ? 'liner'
      : 'flute';

    const field = $('#calc' +
      type.charAt(0).toUpperCase() + type.slice(1) +
      match[2]
    );

    if (field) field.value = layer.gsm;
  }

  $('#calcBoxType').dispatchEvent(new Event('change'));
  $('#calcPly').dispatchEvent(new Event('change'));

  $('#blankSizeResults').hidden = true;
  $('#paperCalcResults').hidden = true;
  $('#reelLayoutFields').hidden = true;

  window.scrollTo({
    top: $('#paperCalculatorPanel').offsetTop,
    behavior: 'smooth'
  });

  msg('Box ' + box.box_number +
      ' loaded. Review the inputs and calculate again.');
});
const removeButton = document.createElement('button');
removeButton.type = 'button';
removeButton.textContent = 'Remove';
removeButton.className = 'secondary';

removeButton.addEventListener('click', async () => {
  if (set.status !== 'draft') {
    msg('Only draft calculation sets can be modified.', true);
    return;
  }

  const confirmed = window.confirm(
    'Permanently remove Box ' + box.box_number + '?'
  );

  if (!confirmed) return;

  try {
    const { error } = await db
      .from('box_calculations')
      .delete()
      .eq('id', box.id);

    if (error) throw error;

    if (activeCalculationRecordId === box.id) {
      activeCalculationRecordId = null;
      activeCalculationBoxNumber = 0;
      isEditingSavedBox = false;
      latestBlankCalculation = null;
      latestPaperCalculation = null;
    }

    folder.dataset.loaded = 'false';
    await loadSavedBoxCalculations();

    msg('Box ' + box.box_number + ' removed successfully.');

  } catch (error) {
    console.error('Remove box error:', error);
    msg('Could not remove box: ' + error.message, true);
  }
});
actions.append(editButton, removeButton);
boxDetails.append(boxSummary, content, actions);
            boxesContainer.appendChild(boxDetails);
          });

          folder.dataset.loaded = 'true';

        } catch (error) {
          console.error('Load boxes error:', error);
          boxesContainer.textContent =
            'Could not load boxes: ' + error.message;
        }
      });
    }

  } catch (error) {
    console.error('Load saved calculation sets error:', error);
    list.replaceChildren();
    list.textContent = 'Could not load calculation sets.';
    msg('Could not load saved calculations: ' + error.message, true);
  }
}

const REPORT_CONTACTS = {
  name1: 'T Subrahmanyam',
  mobile1: '+91 9866075805',
  name2: 'P Someswara Rao',
  mobile2: '+91 9849109478',
  email: 'slpc.2002@gmail.com',
  website: 'srilakshmipackaging.unaux.com'
};


async function loadCalculationReportLogo() {
  const response = await fetch(
    './Sri_Lakshmi_Packaging_Logo_Cropped.png',
    { cache: 'no-store' }
  );

  if (!response.ok) {
    throw new Error('Company logo image could not be loaded.');
  }

  const blob = await response.blob();

  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(
      new Error('Unable to read company logo.')
    );

    reader.readAsDataURL(blob);
  });

  return {
    dataUrl,
    bytes: new Uint8Array(await blob.arrayBuffer())
  };
}


async function generateCalculationSetPdf(selectedSet = activeCalculationSet) {
  if (!req() || !isAdmin) return;

    if (!selectedSet) {
    msg('Please select a calculation set.', true);
    return;
  }

  if (typeof window.jspdf?.jsPDF !== 'function') {
    msg('PDF library is not loaded.', true);
    return;
  }

  try {
    const { data: boxes, error } = await db
      .from('box_calculations')
      .select('*')
      .eq('calculation_set_id', selectedSet.id)
      .order('box_number', { ascending: true });

    if (error) throw error;

    if (!boxes || boxes.length === 0) {
      msg('No box calculations found in this set.', true);
      return;
    }

   
const reportLogo = await loadCalculationReportLogo();

const { jsPDF } = window.jspdf;
const doc = new jsPDF('p', 'mm', 'a4');

const pageWidth = 210;
const pageHeight = 297;
const left = 15;
const right = 15;
const usableWidth = pageWidth - left - right;

let y = 41;

const drawPdfHeader = () => {
  // Original company logo
  doc.addImage(
    reportLogo.dataUrl,
    'PNG',
    left,
    6,
    20,
    22
  );

  // Company name
  doc.setTextColor(23, 54, 93);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);

  doc.text(
    'SRI LAKSHMI PACKAGING COMPANY',
    pageWidth / 2,
    11,
    { align: 'center' }
  );

  // Company address
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);

  doc.text(
    'Plot No. S-15 to S-18, Rami Reddy Nagar, IDA, Jeedimetla, Hyderabad, T.G, 500055.',
    pageWidth / 2,
    18,
    { align: 'center' }
  );

  // Header divider
  doc.setDrawColor(23, 54, 93);
  doc.setLineWidth(0.35);
  doc.line(left, 33, pageWidth - right, 33);

  // Date at top-right below header
  doc.setTextColor(23, 54, 93);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);

  doc.text(
    `Date: ${new Date().toLocaleDateString('en-GB')}`,
    pageWidth - right,
    40,
    { align: 'right' }
  );

  // Calculation set name below company header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);

  doc.text(
    String(selectedSet.set_name || 'Calculation'),
    pageWidth / 2,
    49,
    { align: 'center' }
  );

  // Divider below calculation set name
  doc.line(left, 54, pageWidth - right, 54);

  doc.setTextColor(0, 0, 0);
  y = 62;
};

drawPdfHeader();

    const date = new Date();
    const dateText =
      String(date.getDate()).padStart(2, '0') + '-' +
      String(date.getMonth() + 1).padStart(2, '0') + '-' +
      date.getFullYear();

    const safeName = String(selectedSet.set_name || 'Calculation')
      .replace(/[^a-z0-9_-]+/gi, '_')
      .replace(/^_+|_+$/g, '');

    const number = value =>
      Number(value || 0).toLocaleString('en-IN', {
        maximumFractionDigits: 2
      });

    const addPageIfNeeded = (needed = 8) => {
  if (y + needed > pageHeight - 30) {
    doc.addPage();
    drawPdfHeader();
  }
};

    const write = (text, options = {}) => {
      const {
        size = 10,
        bold = false,
        gap = 2
      } = options;

      doc.setFont('helvetica', bold ? 'bold' : 'normal');
      doc.setFontSize(size);

      const lines = doc.splitTextToSize(
        String(text),
        usableWidth
      );

      addPageIfNeeded(lines.length * 5 + gap);
      doc.setTextColor(0, 0, 0);
      doc.text(lines, left, y);
      y += lines.length * 5 + gap;
    };

    boxes.forEach((box, index) => {
      const blank = box.calculation_data?.blank || {};
      const paper = box.calculation_data?.paper || {};
      const dimensions = blank.dimensions || {};
      const layers = paper.layerWeights || [];

       // Identify top liner and remaining Kraft GSM.
const topLiner = layers.find(layer => layer.isTopLiner);

const topGsm = topLiner ? Number(topLiner.gsm) : 0;

const kraftGsms = [
  ...new Set(
    layers
      .filter(layer => !layer.isTopLiner)
      .map(layer => Number(layer.gsm))
      .filter(gsm => gsm > 0)
  )
];

const kraftGsmText = kraftGsms.join(' / ');

      const blankWidth = Number(blank.blankWidth || 0);
      const blankLength = Number(blank.blankLength || 0);

      const boxLength = Number(dimensions.boxLength || 0);
      const boxWidth = Number(dimensions.boxWidth || 0);
      const boxHeight = Number(dimensions.boxHeight || 0);

      const quantity = Number(blank.quantity || paper.quantity || 0);
      const ply = Number(blank.ply || paper.ply || 0);

      const availableWidth = Number(
        paper.availableWidth || paper.deckleCm * 10 || 0
      );

      const lengthFormula = blank.lengthFormula || '';
      const deckleFormula = blank.deckleFormula || '';

      if (index > 0) {
        y += 4;
      }

    write(
  `BOX ${box.box_number}: ${ply} Ply, Top WDX ${number(topGsm)} GSM, Remaining Kraft ${kraftGsmText} GSM, Quantity: ${number(quantity)}`,
  { size: 11, bold: true, gap: 3 }
);

      write(
        `Box Size: ${number(boxLength)} × ${number(boxWidth)} × ${number(boxHeight)} MM`
      );

      write(
        `Length (L) - ${lengthFormula}`
      );

      write(
        `Deckle (D) - ${deckleFormula}`
      );

      write(
        `Available reel Deckle: ${number(availableWidth)} MM`,
        { gap: 3 }
      );

      const deckleM = availableWidth / 1000;
      const lengthM = blankLength / 1000;

      // Group layers having the same GSM.
      const groupedLayers = new Map();

      layers.forEach(layer => {
        const gsm = Number(layer.gsm || 0);
        const factor = Number(layer.factor || 1);

        if (gsm <= 0) return;

        if (!groupedLayers.has(gsm)) {
          groupedLayers.set(gsm, 0);
        }

        groupedLayers.set(
          gsm,
          groupedLayers.get(gsm) + factor
        );
      });

      let boxTotalGrams = 0;

      groupedLayers.forEach((combinedFactor, gsm) => {
        const baseGrams =
          deckleM *
          lengthM *
          (gsm / 1000) *
          combinedFactor *
          1000;

        const finalGrams = Math.round(baseGrams * 1.05);

        boxTotalGrams += finalGrams;

        let formula =
          `${deckleM.toFixed(3)} × ` +
          `${lengthM.toFixed(3)} × ` +
          `${(gsm / 1000).toFixed(3)}`;

        if (combinedFactor !== 1) {
          formula += ` × ${number(combinedFactor)}`;
        }

        write(
          `${formula} × 5% = ${number(finalGrams)} Grams`
        );
      });

      write(
        `Total Weight per box: ${number(boxTotalGrams)} grams / box`,
        { size: 11, bold: true, gap: 3 }
      );

      write(
        `Total Production Paper Weight: ${number(paper.totalWeightKg)} KG`,
        { size: 10, gap: 3 }
      );

// Display rounded-up prices when saved costing data exists.
const costing = box.costing_data || {};

if (
  costing.sellingPricePerBox != null &&
  costing.orderValue != null
) {
  const roundedPricePerBox = Math.ceil(
    Number(costing.sellingPricePerBox)
  );

  const roundedTotalPrice = Math.ceil(
    Number(costing.orderValue)
  );

  write(
    `Price Per box: ${number(roundedPricePerBox)} Rs`
  );

  write(
    `Total Price: ${number(roundedTotalPrice)} Rs`
  );
}
    }); // End of boxes.forEach()
const drawPdfFooter = () => {
  doc.setDrawColor(23, 54, 93);
  doc.setLineWidth(0.35);
  doc.line(left, 277, pageWidth - right, 277);

  doc.setTextColor(23, 54, 93);
  doc.setFontSize(7.5);

  doc.setFont('helvetica', 'bold');
  doc.text('Contact:', left, 282);

  doc.setFont('helvetica', 'normal');
  doc.text(
    `${REPORT_CONTACTS.name1}: ${REPORT_CONTACTS.mobile1}`,
    left,
    287
  );

  doc.text(
    `${REPORT_CONTACTS.name2}: ${REPORT_CONTACTS.mobile2}`,
    left,
    292
  );

  doc.text(
    `Email: ${REPORT_CONTACTS.email}`,
    pageWidth - right,
    287,
    { align: 'right' }
  );

  doc.text(
    `Website: ${REPORT_CONTACTS.website}`,
    pageWidth - right,
    292,
    { align: 'right' }
  );

  doc.setTextColor(0, 0, 0);
};

for (let page = 1; page <= doc.getNumberOfPages(); page++) {
  doc.setPage(page);
  drawPdfFooter();
}

// Add a thin black border around every PDF page.
for (let page = 1; page <= doc.getNumberOfPages(); page++) {
  doc.setPage(page);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.4);
  doc.rect(5, 5, 200, 289);
}

   // Add a thin black border around every PDF page.
for (let page = 1; page <= doc.getNumberOfPages(); page++) {
  doc.setPage(page);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.4);
  doc.rect(5, 5, 200, 289);
}
    doc.save(safeName + '_' + dateText + '.pdf');

    msg('Detailed calculation PDF downloaded successfully.');

  } catch (error) {
    console.error('Generate calculation PDF error:', error);
    msg('Could not generate PDF: ' + error.message, true);
  }
} // End of generateCalculationSetPdf

   
async function generateCustomerCalculationSetPdf(selectedSet = activeCalculationSet) {
  if (!req() || !isAdmin) return;

  if (!selectedSet) {
    msg('Please select a calculation set.', true);
    return;
  }

  if (typeof window.jspdf?.jsPDF !== 'function') {
    msg('PDF library is not loaded.', true);
    return;
  }

  try {
    const { data: boxes, error } = await db
      .from('box_calculations')
      .select('*')
      .eq('calculation_set_id', selectedSet.id)
      .order('box_number', { ascending: true });

    if (error) throw error;

    if (!boxes || boxes.length === 0) {
      msg('No box calculations found in this set.', true);
      return;
    }

    const reportLogo = await loadCalculationReportLogo();

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('p', 'mm', 'a4');

    const pageWidth = 210;
    const pageHeight = 297;
    const left = 15;
    const right = 15;
    const usableWidth = pageWidth - left - right;

    let y = 41;

    const drawPdfHeader = () => {
      doc.addImage(
        reportLogo.dataUrl,
        'PNG',
        left,
        6,
        20,
        22
      );

      doc.setTextColor(23, 54, 93);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);

      doc.text(
        'SRI LAKSHMI PACKAGING COMPANY',
        pageWidth / 2,
        11,
        { align: 'center' }
      );

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);

      doc.text(
        'Plot No. S-15 to S-18, Rami Reddy Nagar, IDA, Jeedimetla, Hyderabad, T.G, 500055.',
        pageWidth / 2,
        18,
        { align: 'center' }
      );

      doc.setDrawColor(23, 54, 93);
      doc.setLineWidth(0.35);
      doc.line(left, 33, pageWidth - right, 33);

      doc.setTextColor(23, 54, 93);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);

      doc.text(
        `Date: ${new Date().toLocaleDateString('en-GB')}`,
        pageWidth - right,
        40,
        { align: 'right' }
      );

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);

      doc.text(
        String(selectedSet.set_name || 'Calculation'),
        pageWidth / 2,
        49,
        { align: 'center' }
      );

      doc.line(left, 54, pageWidth - right, 54);

      doc.setTextColor(0, 0, 0);
      y = 62;
    };

    drawPdfHeader();

    const date = new Date();
    const dateText =
      String(date.getDate()).padStart(2, '0') + '-' +
      String(date.getMonth() + 1).padStart(2, '0') + '-' +
      date.getFullYear();

    const safeName = String(selectedSet.set_name || 'Calculation')
      .replace(/[^a-z0-9_-]+/gi, '_')
      .replace(/^_+|_+$/g, '');

    const number = value =>
      Number(value || 0).toLocaleString('en-IN', {
        maximumFractionDigits: 2
      });

    const addPageIfNeeded = (needed = 8) => {
      if (y + needed > pageHeight - 30) {
        doc.addPage();
        drawPdfHeader();
      }
    };

    const write = (text, options = {}) => {
      const {
        size = 10,
        bold = false,
        gap = 2
      } = options;

      doc.setFont('helvetica', bold ? 'bold' : 'normal');
      doc.setFontSize(size);

      const lines = doc.splitTextToSize(
        String(text),
        usableWidth
      );

      addPageIfNeeded(lines.length * 5 + gap);

      doc.setTextColor(0, 0, 0);
      doc.text(lines, left, y);

      y += lines.length * 5 + gap;
    };

    boxes.forEach((box, index) => {
      const blank = box.calculation_data?.blank || {};
      const dimensions = blank.dimensions || {};

      const boxLength = Number(dimensions.boxLength || 0);
      const boxWidth = Number(dimensions.boxWidth || 0);
      const boxHeight = Number(dimensions.boxHeight || 0);

      const lengthFormula = blank.lengthFormula || '';
      const deckleFormula = blank.deckleFormula || '';

      if (index > 0) {
        y += 4;
      }

      write(
        `BOX ${box.box_number}:`,
        { size: 11, bold: true, gap: 3 }
      );

      write(
        `Box Size: ${number(boxLength)} × ${number(boxWidth)} × ${number(boxHeight)} MM`
      );

      write(
        `Length (L) - ${lengthFormula}`
      );

      write(
        `Deckle (D) - ${deckleFormula}`,
        { gap: 3 }
      );
    });

    const drawPdfFooter = () => {
      doc.setDrawColor(23, 54, 93);
      doc.setLineWidth(0.35);
      doc.line(left, 277, pageWidth - right, 277);

      doc.setTextColor(23, 54, 93);
      doc.setFontSize(7.5);

      doc.setFont('helvetica', 'bold');
      doc.text('Contact:', left, 282);

      doc.setFont('helvetica', 'normal');
      doc.text(
        `${REPORT_CONTACTS.name1}: ${REPORT_CONTACTS.mobile1}`,
        left,
        287
      );

      doc.text(
        `${REPORT_CONTACTS.name2}: ${REPORT_CONTACTS.mobile2}`,
        left,
        292
      );

      doc.text(
        `Email: ${REPORT_CONTACTS.email}`,
        pageWidth - right,
        287,
        { align: 'right' }
      );

      doc.text(
        `Website: ${REPORT_CONTACTS.website}`,
        pageWidth - right,
        292,
        { align: 'right' }
      );

      doc.setTextColor(0, 0, 0);
    };

        for (let page = 1; page <= doc.getNumberOfPages(); page++) {
      doc.setPage(page);
      drawPdfFooter();
    }

    // Add a thin black border around every PDF page.
    for (let page = 1; page <= doc.getNumberOfPages(); page++) {
      doc.setPage(page);
      doc.setDrawColor(0, 0, 0);
      doc.setLineWidth(0.4);
      doc.rect(5, 5, 200, 289);
    }

    doc.save(safeName + '_Customer_' + dateText + '.pdf');

    doc.save(safeName + '_Customer_' + dateText + '.pdf');

    msg('Customer PDF downloaded successfully.');

  } catch (error) {
    console.error('Generate customer PDF error:', error);
    msg('Could not generate Customer PDF: ' + error.message, true);
  }
}

async function generateCalculationSetWord(selectedSet = activeCalculationSet) {
  if (!req() || !isAdmin) return;

  if (!selectedSet) {
    msg('Please select a calculation set.', true);
    return;
  }

  if (!window.docx) {
    msg('Word library is not loaded. Please refresh the page.', true);
    return;
  }

  try {
    const { data: boxes, error } = await db
      .from('box_calculations')
      .select('*')
      .eq('calculation_set_id', selectedSet.id)
      .order('box_number', { ascending: true });

    if (error) throw error;

    if (!boxes || boxes.length === 0) {
      msg('No box calculations found in this set.', true);
      return;
    }

const {
  Document,
  Packer,
  Paragraph,
  TextRun,
  AlignmentType,
  Header,
  Footer,
  ImageRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle
} = window.docx;

const reportLogo = await loadCalculationReportLogo();


const FONT = 'Calibri';
const BLUE = '17365D';

const noBorders = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
};

const children = [];

children.push(
  new Paragraph({
    border: {
      top: {
        style: BorderStyle.SINGLE,
        size: 6,
        color: BLUE,
        space: 1
      }
    },
    children: [new TextRun({ text: '' })]
  }),
  new Paragraph({
    alignment: AlignmentType.RIGHT,
    children: [
      new TextRun({
        text: `Date: ${new Date().toLocaleDateString('en-GB')}`,
        font: FONT,
        size: 16,
        color: BLUE
      })
    ]
  }),
  new Paragraph({
    alignment: AlignmentType.CENTER,
    children: [
      new TextRun({
        text: String(selectedSet.set_name || 'Calculation'),
        bold: true,
        font: FONT,
        size: 21,
        color: BLUE
      })
    ]
  }),
  new Paragraph({
    border: {
      bottom: {
        style: BorderStyle.SINGLE,
        size: 6,
        color: BLUE,
        space: 1
      }
    },
    children: [new TextRun({ text: '' })]
  })
);

const companyHeaderTable = new Table({
  width: { size: 100, type: WidthType.PERCENTAGE },
  columnWidths: [1100, 8000, 1100],
  borders: noBorders,
  rows: [
    new TableRow({
      children: [
        new TableCell({
          width: { size: 1100, type: WidthType.DXA },
          borders: noBorders,
          children: [
            new Paragraph({
              children: [
                new ImageRun({
                  data: reportLogo.bytes,
                  transformation: { width: 57, height: 63 }
                })
              ]
            })
          ]
        }),
        new TableCell({
          width: { size: 8000, type: WidthType.DXA },
          borders: noBorders,
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                new TextRun({
                  text: 'SRI LAKSHMI PACKAGING COMPANY',
                  bold: true,
                  font: FONT,
                  size: 32,
                  color: BLUE
                })
              ]
            }),
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                new TextRun({
                  text: 'Plot No. S-15 to S-18, Rami Reddy Nagar, IDA, Jeedimetla, Hyderabad, T.G, 500055.',
                  font: FONT,
                  size: 19,
                  color: BLUE
                })
              ]
            })
          ]
        }),
        new TableCell({
          width: { size: 1100, type: WidthType.DXA },
          borders: noBorders,
          children: [new Paragraph('')]
        })
      ]
    })
  ]
});


const reportHeader = new Header({
  children: [
    companyHeaderTable
  ]
});

   const footerTable = new Table({
  width: { size: 100, type: WidthType.PERCENTAGE },
  columnWidths: [5100, 5100],
  borders: noBorders,
  rows: [
    new TableRow({
      children: [
        new TableCell({
          width: { size: 5100, type: WidthType.DXA },
          borders: noBorders,
          children: [
            new Paragraph({
              children: [
                new TextRun({
                  text: 'Contact:',
                  bold: true,
                  font: FONT,
                  size: 15,
                  color: BLUE
                })
              ]
            }),
            new Paragraph({
              children: [
                new TextRun({
                  text: `${REPORT_CONTACTS.name1}: ${REPORT_CONTACTS.mobile1}`,
                  font: FONT,
                  size: 15,
                  color: BLUE
                })
              ]
            }),
            new Paragraph({
              children: [
                new TextRun({
                  text: `${REPORT_CONTACTS.name2}: ${REPORT_CONTACTS.mobile2}`,
                  font: FONT,
                  size: 15,
                  color: BLUE
                })
              ]
            })
          ]
        }),
        new TableCell({
          width: { size: 5100, type: WidthType.DXA },
          borders: noBorders,
          children: [
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              children: [
                new TextRun({
                  text: `Email: ${REPORT_CONTACTS.email}`,
                  font: FONT,
                  size: 15,
                  color: BLUE
                })
              ]
            }),
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              children: [
                new TextRun({
                  text: `Website: ${REPORT_CONTACTS.website}`,
                  font: FONT,
                  size: 15,
                  color: BLUE
                })
              ]
            })
          ]
        })
      ]
    })
  ]
});

const reportFooter = new Footer({
  children: [
    new Paragraph({
      border: {
        top: {
          style: BorderStyle.SINGLE,
          size: 6,
          color: BLUE,
          space: 1
        }
      },
      children: [new TextRun({ text: '' })]
    }),
    footerTable
  ]
});
     
    const number = value =>
      Number(value || 0).toLocaleString('en-IN', {
        maximumFractionDigits: 2
      });

    // Standard paragraph formatting with pagination control.
let keepBoxTogether = false;

const addParagraph = (runs, options = {}) => {
  children.push(
    new Paragraph({
      children: runs,
      alignment: options.alignment,
      keepLines: true,
      keepNext: options.keepNext ?? keepBoxTogether,
      spacing: {
        before: options.before ?? 0,
        after: options.after ?? 60
      }
    })
  );
};
   
    // Add a label in bold and its value in normal font.
    const addLine = (label, value) => {
      addParagraph([
        new TextRun({
          text: label,
          bold: true,
          font: FONT,
          size: 22
        }),
        new TextRun({
          text: String(value ?? '-'),
          font: FONT,
          size: 22
        })
      ]);
    };

    // Convert old deckle formulas into allowance totals.
    // Example: (250 + 3) + (510 + 3) + (250 + 3)
    // Becomes: (253) + (513) + (253)
   const formatDeckleFormula = formula => {
  if (!formula) return '-';

  return String(formula)
    // Convert old allowance calculations into totals.
    .replace(
      /\(\s*([\d.]+)\s*\+\s*([\d.]+)\s*\)/g,
      (match, first, second) => number(Number(first) + Number(second))
    )
    // Remove brackets around already calculated values.
    .replace(/\(\s*([\d.]+)\s*\)/g, '$1');
};

      boxes.forEach((box, index) => {
      keepBoxTogether = true;
         
      const blank = box.calculation_data?.blank || {};
      const paper = box.calculation_data?.paper || {};
      const dimensions = blank.dimensions || {};
      const layers = paper.layerWeights || [];
      const costing = box.costing_data || {};

      const blankLength = Number(blank.blankLength || 0);

      const boxLength = Number(dimensions.boxLength || 0);
      const boxWidth = Number(dimensions.boxWidth || 0);
      const boxHeight = Number(dimensions.boxHeight || 0);

      const quantity = Number(blank.quantity || paper.quantity || 0);
      const ply = Number(blank.ply || paper.ply || 0);

      const availableWidth = Number(
        paper.availableWidth || paper.deckleCm * 10 || 0
      );

      // Identify the top liner and its selected grade.
      const topLiner = layers.find(layer => layer.isTopLiner) || layers[0];

      const topGsm = Number(topLiner?.gsm || 0);

      const topGradeMap = {
        'White Duplex': 'WDX',
        'Golden Yellow': 'Golden Yellow',
        'Kraft': 'Kraft'
      };

      const selectedTopGrade = costing.topGrade || '';

      const topGradeName =
        topGradeMap[selectedTopGrade] || selectedTopGrade || 'Not specified';

      // Collect distinct GSM values from all remaining layers.
      const remainingGsms = [
        ...new Set(
          layers
            .filter(layer => layer !== topLiner)
            .map(layer => Number(layer.gsm || 0))
            .filter(gsm => gsm > 0)
        )
      ];

      const remainingDescription = remainingGsms.length
        ? `Remaining Kraft ${remainingGsms.map(gsm => `${number(gsm)} GSM`).join(', ')}`
        : '';

      const boxDescription =
        `${ply}Ply, Top ${topGradeName} ${number(topGsm)} GSM` +
        (remainingDescription ? `, ${remainingDescription}` : '') +
        '.';

      // Box heading.
      addParagraph(
        [
          new TextRun({
            text: `BOX ${box.box_number}: ${boxDescription}`,
            bold: true,
            font: FONT,
            size: 24
          })
        ],
        {
          before: index === 0 ? 0 : 200,
          after: 100
        }
      );

      // Box details.
      addLine('Quantity: ', number(quantity));

      addLine(
        'Box Size: ',
        `${number(boxLength)} × ${number(boxWidth)} × ${number(boxHeight)} MM`
      );

      addLine(
        'Length (L): ',
        blank.lengthFormula || '-'
      );

      addLine(
        'Deckle (D): ',
        formatDeckleFormula(blank.deckleFormula)
      );

      addLine(
        'Available Reel Deckle: ',
        `${number(availableWidth)} MM = ${number(availableWidth / 10)} CM`
      );

      // Calculate paper weight by GSM.
      const deckleM = availableWidth / 1000;
      const lengthM = blankLength / 1000;

      let boxTotalGrams = 0;

      const groupedLayers = new Map();

      layers.forEach(layer => {
        const gsm = Number(layer.gsm || 0);
        const factor = Number(layer.factor || 1);

        if (gsm <= 0) return;

        groupedLayers.set(
          gsm,
          (groupedLayers.get(gsm) || 0) + factor
        );
      });

      groupedLayers.forEach((combinedFactor, gsm) => {
        const baseGrams =
          deckleM *
          lengthM *
          (gsm / 1000) *
          combinedFactor *
          1000;

        const finalGrams = Math.round(baseGrams * 1.05);

        boxTotalGrams += finalGrams;

        let formula =
          `${deckleM.toFixed(3)} × ${lengthM.toFixed(3)} × ` +
          `${(gsm / 1000).toFixed(3)}`;

        if (combinedFactor !== 1) {
          formula += ` × ${number(combinedFactor)}`;
        }

        addParagraph([
        new TextRun({
           text: `${formula} × 5% = ${number(finalGrams)} Grams`,
           font: FONT,
           size: 22
         })
        ]);
      });

      addLine(
      'Total Weight per box: ',
      `${number(boxTotalGrams)} grams / box`
    );

      addLine(
        'Total Production Paper Weight: ',
        `${number(paper.totalWeightKg)} KG`
      );
      if (
  costing.sellingPricePerBox != null &&
  costing.orderValue != null
) {
  addLine(
    'Price Per box: ',
    `${number(Math.ceil(Number(costing.sellingPricePerBox)))} Rs`
  );

  addLine(
    'Total Price: ',
    `${number(Math.ceil(Number(costing.orderValue)))} Rs`
  );
}   
       keepBoxTogether = false;
    });

 const doc = new Document({
  sections: [{
    properties: {
      page: {
        margin: {
          top: 2400,
          bottom: 1200,
          left: 850,
          right: 850,
          header: 850,
          footer: 300
        },
        borders: {
          pageBorders: {
            display: 'allPages',
            offsetFrom: 'page',
            zOrder: 'front'
          },
          pageBorderTop: {
            style: BorderStyle.SINGLE,
            size: 6,
            color: '000000',
            space: 12
          },
          pageBorderBottom: {
            style: BorderStyle.SINGLE,
            size: 6,
            color: '000000',
            space: 12
          },
          pageBorderLeft: {
            style: BorderStyle.SINGLE,
            size: 6,
            color: '000000',
            space: 12
          },
          pageBorderRight: {
            style: BorderStyle.SINGLE,
            size: 6,
            color: '000000',
            space: 12
          }
        }
      }
    },
    headers: {
      default: reportHeader
    },
    footers: {
      default: reportFooter
    },
    children
  }]
});
    const blob = await Packer.toBlob(doc);

    const safeName = String(selectedSet.set_name || 'Calculation')
      .replace(/[^a-z0-9_-]+/gi, '_')
      .replace(/^_+|_+$/g, '');

    const date = new Date();

    const dateText =
      String(date.getDate()).padStart(2, '0') + '-' +
      String(date.getMonth() + 1).padStart(2, '0') + '-' +
      date.getFullYear();

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = url;
    link.download = safeName + '_' + dateText + '.docx';

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);

    msg('Word calculation report downloaded successfully.');

  } catch (error) {
    console.error('Generate calculation Word error:', error);
    msg('Could not generate Word file: ' + error.message, true);
  }
}


async function generateCustomerCalculationSetWord(selectedSet = activeCalculationSet) {
  if (!req() || !isAdmin) return;

  if (!selectedSet) {
    msg('Please select a calculation set.', true);
    return;
  }

  if (!window.docx) {
    msg('Word library is not loaded. Please refresh the page.', true);
    return;
  }

  try {
    const { data: boxes, error } = await db
      .from('box_calculations')
      .select('*')
      .eq('calculation_set_id', selectedSet.id)
      .order('box_number', { ascending: true });

    if (error) throw error;

    if (!boxes || boxes.length === 0) {
      msg('No box calculations found in this set.', true);
      return;
    }

    const {
      Document,
      Packer,
      Paragraph,
      TextRun,
      AlignmentType,
      Header,
      Footer,
      ImageRun,
      Table,
      TableRow,
      TableCell,
      WidthType,
      BorderStyle
    } = window.docx;

    const reportLogo = await loadCalculationReportLogo();

    const FONT = 'Calibri';
    const BLUE = '17365D';

    const noBorders = {
      top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
    };

    const children = [];

    // Header divider and date.
    children.push(
      new Paragraph({
        border: {
          top: {
            style: BorderStyle.SINGLE,
            size: 6,
            color: BLUE,
            space: 1
          }
        },
        children: [new TextRun({ text: '' })]
      }),
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        children: [
          new TextRun({
            text: `Date: ${new Date().toLocaleDateString('en-GB')}`,
            font: FONT,
            size: 16,
            color: BLUE
          })
        ]
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({
            text: String(selectedSet.set_name || 'Calculation'),
            bold: true,
            font: FONT,
            size: 21,
            color: BLUE
          })
        ]
      }),
      new Paragraph({
        border: {
          bottom: {
            style: BorderStyle.SINGLE,
            size: 6,
            color: BLUE,
            space: 1
          }
        },
        children: [new TextRun({ text: '' })]
      })
    );

    // Original company logo and company header.
    const companyHeaderTable = new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      columnWidths: [1100, 8000, 1100],
      borders: noBorders,
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 1100, type: WidthType.DXA },
              borders: noBorders,
              children: [
                new Paragraph({
                  children: [
                    new ImageRun({
                      data: reportLogo.bytes,
                      transformation: { width: 57, height: 63 }
                    })
                  ]
                })
              ]
            }),
            new TableCell({
              width: { size: 8000, type: WidthType.DXA },
              borders: noBorders,
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: 'SRI LAKSHMI PACKAGING COMPANY',
                      bold: true,
                      font: FONT,
                      size: 32,
                      color: BLUE
                    })
                  ]
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: 'Plot No. S-15 to S-18, Rami Reddy Nagar, IDA, Jeedimetla, Hyderabad, T.G, 500055.',
                      font: FONT,
                      size: 19,
                      color: BLUE
                    })
                  ]
                })
              ]
            }),
            new TableCell({
              width: { size: 1100, type: WidthType.DXA },
              borders: noBorders,
              children: [new Paragraph('')]
            })
          ]
        })
      ]
    });

    const reportHeader = new Header({
      children: [companyHeaderTable]
    });

    // Original footer contact table.
    const footerTable = new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      columnWidths: [5100, 5100],
      borders: noBorders,
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 5100, type: WidthType.DXA },
              borders: noBorders,
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: 'Contact:',
                      bold: true,
                      font: FONT,
                      size: 15,
                      color: BLUE
                    })
                  ]
                }),
                new Paragraph({
                  children: [
                    new TextRun({
                      text: `${REPORT_CONTACTS.name1}: ${REPORT_CONTACTS.mobile1}`,
                      font: FONT,
                      size: 15,
                      color: BLUE
                    })
                  ]
                }),
                new Paragraph({
                  children: [
                    new TextRun({
                      text: `${REPORT_CONTACTS.name2}: ${REPORT_CONTACTS.mobile2}`,
                      font: FONT,
                      size: 15,
                      color: BLUE
                    })
                  ]
                })
              ]
            }),
            new TableCell({
              width: { size: 5100, type: WidthType.DXA },
              borders: noBorders,
              children: [
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  children: [
                    new TextRun({
                      text: `Email: ${REPORT_CONTACTS.email}`,
                      font: FONT,
                      size: 15,
                      color: BLUE
                    })
                  ]
                }),
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  children: [
                    new TextRun({
                      text: `Website: ${REPORT_CONTACTS.website}`,
                      font: FONT,
                      size: 15,
                      color: BLUE
                    })
                  ]
                })
              ]
            })
          ]
        })
      ]
    });

    const reportFooter = new Footer({
      children: [
        new Paragraph({
          border: {
            top: {
              style: BorderStyle.SINGLE,
              size: 6,
              color: BLUE,
              space: 1
            }
          },
          children: [new TextRun({ text: '' })]
        }),
        footerTable
      ]
    });

    const number = value =>
      Number(value || 0).toLocaleString('en-IN', {
        maximumFractionDigits: 2
      });

    let keepBoxTogether = false;

    const addParagraph = (runs, options = {}) => {
      children.push(
        new Paragraph({
          children: runs,
          alignment: options.alignment,
          keepLines: true,
          keepNext: options.keepNext ?? keepBoxTogether,
          spacing: {
            before: options.before ?? 0,
            after: options.after ?? 60
          }
        })
      );
    };

    const addLine = (label, value) => {
      addParagraph([
        new TextRun({
          text: label,
          bold: true,
          font: FONT,
          size: 22
        }),
        new TextRun({
          text: String(value ?? '-'),
          font: FONT,
          size: 22
        })
      ]);
    };

    // Keep the existing formula formatting.
    const formatDeckleFormula = formula => {
      if (!formula) return '-';

      return String(formula)
        .replace(
          /\(\s*([\d.]+)\s*\+\s*([\d.]+)\s*\)/g,
          (match, first, second) =>
            number(Number(first) + Number(second))
        )
        .replace(/\(\s*([\d.]+)\s*\)/g, '$1');
    };

    boxes.forEach((box, index) => {
      keepBoxTogether = true;

      const blank = box.calculation_data?.blank || {};
      const dimensions = blank.dimensions || {};

      const boxLength = Number(dimensions.boxLength || 0);
      const boxWidth = Number(dimensions.boxWidth || 0);
      const boxHeight = Number(dimensions.boxHeight || 0);

      // Customer-facing box heading.
      addParagraph(
        [
          new TextRun({
            text: `BOX ${box.box_number}:`,
            bold: true,
            font: FONT,
            size: 24
          })
        ],
        {
          before: index === 0 ? 0 : 200,
          after: 100
        }
      );

      addLine(
        'Box Size: ',
        `${number(boxLength)} × ${number(boxWidth)} × ${number(boxHeight)} MM`
      );

      addLine(
        'Length (L) - ',
        blank.lengthFormula || '-'
      );

      addLine(
        'Deckle (D) - ',
        formatDeckleFormula(blank.deckleFormula)
      );

      keepBoxTogether = false;
    });

      const doc = new Document({
      sections: [{
        properties: {
          page: {
            margin: {
              top: 2400,
              bottom: 1200,
              left: 850,
              right: 850,
              header: 850,
              footer: 300
            },
            borders: {
              pageBorders: {
                display: 'allPages',
                offsetFrom: 'page',
                zOrder: 'front'
              },
              pageBorderTop: {
                style: BorderStyle.SINGLE,
                size: 6,
                color: '000000',
                space: 12
              },
              pageBorderBottom: {
                style: BorderStyle.SINGLE,
                size: 6,
                color: '000000',
                space: 12
              },
              pageBorderLeft: {
                style: BorderStyle.SINGLE,
                size: 6,
                color: '000000',
                space: 12
              },
              pageBorderRight: {
                style: BorderStyle.SINGLE,
                size: 6,
                color: '000000',
                space: 12
              }
            }
          }
        },
        headers: {
          default: reportHeader
        },
        footers: {
          default: reportFooter
        },
        children
      }]
    });
    const blob = await Packer.toBlob(doc);

    const safeName = String(selectedSet.set_name || 'Calculation')
      .replace(/[^a-z0-9_-]+/gi, '_')
      .replace(/^_+|_+$/g, '');

    const date = new Date();

    const dateText =
      String(date.getDate()).padStart(2, '0') + '-' +
      String(date.getMonth() + 1).padStart(2, '0') + '-' +
      date.getFullYear();

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = url;
    link.download = safeName + '_Customer_' + dateText + '.docx';

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);

    msg('Customer Word report downloaded successfully.');

  } catch (error) {
    console.error('Generate customer Word error:', error);
    msg('Could not generate Customer Word file: ' + error.message, true);
  }
}


   async function saveEmployee(event){
  event.preventDefault();

  if(!req())return;

  if(!isAdmin){
    msg('Admin access required.',true);
    return;
  }

  const phone=$('#employeePhone').value.trim();

  if(phone && !/^[0-9]{10}$/.test(phone)){
    msg('Phone number must contain exactly 10 digits.',true);
    return;
  }

  const employee={
    employee_code:$('#employeeCode').value.trim(),
    employee_name:$('#employeeName').value.trim(),
    phone:phone?'+91'+phone:null,
    department_id:null,
    designation:$('#employeeDesignation').value.trim(),
    joining_date:$('#employeeJoiningDate').value||null,
    status:$('#employeeStatus').value
  };

  if(!employee.employee_code||
     !employee.employee_name||
     !employee.designation){
    msg('Please complete all required employee fields.',true);
    return;
  }

  try{
    const wasEditing=!!editingEmployeeId;

    if(wasEditing){
      const {error}=await db
        .from('employees')
        .update(employee)
        .eq('id',editingEmployeeId);

      if(error)throw error;
    }else{
      const {error}=await db
        .from('employees')
        .insert(employee);

      if(error)throw error;
    }

    editingEmployeeId=null;
    $('#employeeForm').reset();

    const saveButton=$('#employeeForm button[type="submit"]');
    if(saveButton)saveButton.textContent='Save Employee';

    await load();

    msg(wasEditing
      ? 'Employee updated successfully.'
      : 'Employee registered successfully.');

  }catch(e){
    console.error('Employee registration error:',e);
    msg('Unable to register employee: '+(e.message||e),true);
  }
}


function validateRequiredFields(form){
  if(!form) return false;

  const fields = [...form.querySelectorAll(
    'input[required], select[required], textarea[required]'
  )];

  let firstInvalid = null;

  fields.forEach(field=>{
    const existing = field.parentElement.querySelector(
      '.field-error-message[data-field-error]'
    );

    if(existing) existing.remove();

    field.classList.remove('form-field-error');

    if(!field.checkValidity()){
      field.classList.add('form-field-error');

      const error = document.createElement('span');
      error.className = 'field-error-message';
      error.dataset.fieldError = 'true';
      error.textContent = field.validity.valueMissing
        ? 'This field is required.'
        : 'Please enter a valid value.';

      field.insertAdjacentElement('afterend', error);

      if(!firstInvalid) firstInvalid = field;
    }
  });

  if(firstInvalid){
    firstInvalid.scrollIntoView({
      behavior: 'smooth',
      block: 'center'
    });

    firstInvalid.focus();
    return false;
  }

  return true;
}


document.addEventListener('input', e=>{
  const field = e.target;

  if (
  !field.matches('input, select, textarea') ||
  !field.classList.contains('form-field-error')
) {
  return;
}

  if(field.checkValidity()){
    field.classList.remove('form-field-error');

    const error = field.parentElement.querySelector(
      '.field-error-message[data-field-error]'
    );

    if(error) error.remove();
  }
});

document.addEventListener('change', e=>{
  const field = e.target;

 if (
  !field.matches('input, select, textarea') ||
  !field.classList.contains('form-field-error')
) {
  return;
}
  if(field.checkValidity()){
    field.classList.remove('form-field-error');

    const error = field.parentElement.querySelector(
      '.field-error-message[data-field-error]'
    );

    if(error) error.remove();
  }
});

   

function showFormNotice(target, message, isError = false){
  const notice = typeof target === 'string'
    ? document.querySelector(target)
    : target;

  if(!notice) return;

  clearTimeout(notice.noticeTimer);

  notice.textContent = (isError ? '⚠ ' : '✓ ') + message;

  notice.className = 'form-notice show' +
    (isError ? ' error' : ' success');

  if(!isError){
    notice.noticeTimer = setTimeout(()=>{
      notice.classList.remove('show', 'success');
      notice.textContent = '';
    }, 5000);
  }
}

   

async function save(fn, noticeTarget = null){
  if(!req()) return;

  try{
    await fn();
    await load();

    if(noticeTarget && typeof noticeTarget === 'object'){
      showFormNotice(noticeTarget.success, 'Saved successfully');
    } else if(noticeTarget){
      showFormNotice(noticeTarget, 'Saved successfully');
    } else {
      msg('Saved successfully');
    }

  }catch(e){
    console.error('ERP save error:',e);

    if(noticeTarget && typeof noticeTarget === 'object'){
      showFormNotice(
        noticeTarget.error,
        'Save failed: ' + (e.message || e),
        true
      );
    } else if(noticeTarget){
      showFormNotice(
        noticeTarget,
        'Save failed: ' + (e.message || e),
        true
      );
    } else {
      msg('Save failed: ' + (e.message || e), true);
    }
  }
}


   async function sendPaymentEmailAlert(entry, amount, remainingBalance, paymentDate){
  try{
    const isDebtor=entry.entry_type==='debtor';

    const subject=isDebtor
      ? 'Sri Lakshmi Packaging - Customer Payment Received'
      : 'Sri Lakshmi Packaging - Supplier Payment Made';

    const body=[
      'SRI LAKSHMI PACKAGING COMPANY',
      '',
      isDebtor?'CUSTOMER PAYMENT RECEIVED':'SUPPLIER PAYMENT MADE',
      '',
      'Customer / Supplier: '+(entry.party_name||'-'),
      'Invoice Date: '+(entry.transaction_date||'-'),
      'Due Date: '+(entry.due_date||'-'),
      'Payment Date: '+paymentDate,
      'Invoice Amount: Rs. '+Number(entry.amount||0).toFixed(2),
      'Payment Amount: Rs. '+Number(amount).toFixed(2),
      'Remaining Balance: Rs. '+Number(remainingBalance).toFixed(2),
      '',
      'This is an automatic notification from Sri Lakshmi Packaging ERP.'
    ].join('\n');

    const {error}=await db.functions.invoke('payment-email-alerts',{
      body:{subject,body}
    });

    if(error)throw error;

    msg('Payment saved and email alerts sent.');

  }catch(e){
    console.error('Payment email alert error:',e);
    msg('Payment saved, but email alert failed. '+(e.message||e),true);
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
    ['status','Status','select',['available','issued','consumed']]
  ],

  purchase_receipts:[
    ['supplier','Supplier','text'],
    ['invoice_no','Invoice number','text'],
    ['purchase_date','Purchase date','date'],
    ['grade','Grade','select',grades],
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

    try{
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
    }finally{
      button.disabled=false;
    }

  }catch(error){
    console.error('Edit submission error:',error);
    msg('Edit failed: '+(error.message||error),true);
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


function renderProductionManagement() {
  const container = $('#productionManagementRows');

  if (!container) return;

  if (!jobs.length || !productionStages.length) {
    container.innerHTML = '<p class="muted">No production stage records found.</p>';
    return;
  }

  container.innerHTML = jobs.map(job => {
    const orderQty = Number(job.order_qty || 0);

    const stages = productionStages
      .filter(stage => stage.job_id === job.id)
      .sort((a, b) => Number(a.sequence_no) - Number(b.sequence_no));

    const stageRows = stages.map(stage => {
      const entries = productionProgress.filter(
        entry => entry.stage_run_id === stage.id
      );

      const produced = entries.reduce(
        (sum, entry) => sum + Number(entry.produced_qty || 0), 0
      );

      const rejected = entries.reduce(
        (sum, entry) => sum + Number(entry.rejected_qty || 0), 0
      );

      const good = produced - rejected;

      const pending = stage.status === 'transferred' &&
        stage.remaining_qty != null
        ? Number(stage.remaining_qty)
        : Math.max(orderQty - good, 0);

      return `
        <tr>
          <td>${esc(stage.stage_name || stage.stage_code)}</td>
          <td>${esc(stage.machine_name || 'Not assigned')}</td>
          <td>${esc(stage.rs4_mode || '—')}</td>
          <td>${esc(stage.status || 'pending')}</td>
          <td>${fmt(produced, 0)}</td>
          <td>${fmt(rejected, 0)}</td>
          <td>${fmt(good, 0)}</td>
          <td>${fmt(pending, 0)}</td>
          <td>
  ${stage.status === 'pending' ? `
    <button
      type="button"
      class="production-stage-action"
      data-stage-id="${stage.id}"
      data-action="start">
      Start Stage
    </button>
  ` : ''}

  ${stage.status === 'in_progress' ? `
  <details>
    <summary>Record Production</summary>

    <form class="production-progress-form"
      data-stage-id="${stage.id}">

      <label>Produced quantity (pcs)
        <input name="produced_qty"
          type="number" min="0" step="1" required>
      </label>

      <label>Rejected quantity (pcs)
        <input name="rejected_qty"
          type="number" min="0" step="1" value="0" required>
      </label>

      <label>Production date
        <input name="production_date"
          type="date" required>
      </label>

      <label>Production time
        <input name="production_time"
          type="time">
      </label>

      <label>Notes
        <input name="notes"
          type="text" placeholder="Optional notes">
      </label>

      <button type="submit">Save Production Entry</button>
    </form>
  </details>
` : ''}

  ${['completed', 'skipped', 'transferred'].includes(stage.status)
    ? '—' : ''}
</td>
        </tr>
      `;
    }).join('');

    return `
      <div class="panel">
        <h4>${esc(job.job_no)} — ${esc(job.customer)}</h4>
        <p class="muted">
          ${esc(job.product)} | Order quantity: ${fmt(orderQty, 0)} pcs
        </p>
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>Stage</th>
                <th>Machine</th>
                <th>RS4 mode</th>
                <th>Status</th>
                <th>Produced</th>
                <th>Rejected</th>
                <th>Good qty</th>
                <th>Pending</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>${stageRows}</tbody>
          </table>
        </div>
      </div>
    `;
  }).join('');
}

function renderProductionAudit() {
  const container = $('#productionAuditRows');

  if (!container) return;

  if (!productionAudit.length) {
    container.innerHTML = '<p class="muted">No production audit records found.</p>';
    return;
  }

  const records = [...productionAudit].sort(
    (a, b) => new Date(b.changed_at) - new Date(a.changed_at)
  );

  container.innerHTML = `
    <div class="scroll">
      <table>
        <thead>
          <tr>
            <th>Date / Time</th>
            <th>Job</th>
            <th>Action</th>
            <th>Description</th>
            <th>Reason</th>
            <th>User ID</th>
          </tr>
        </thead>
        <tbody>
          ${records.map(record => {
            const job = jobs.find(j => j.id === record.job_id);

            return `
              <tr>
                <td>${esc(record.changed_at || '—')}</td>
                <td>${esc(job?.job_no || record.job_id || '—')}</td>
                <td>${esc(record.action_type || '—')}</td>
                <td>${esc(record.description || '—')}</td>
                <td>${esc(record.reason || '—')}</td>
                <td>${esc(record.changed_by || '—')}</td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    </div>
  `;
}
   
/* Start production stage */
$('#productionManagementRows').addEventListener('click', async e => {
  const button = e.target.closest(
    '.production-stage-action[data-action="start"]'
  );

  if (!button) return;

  const stageId = button.dataset.stageId;

  button.disabled = true;

  try {
    const { error } = await db.rpc(
      'update_production_stage_status',
      {
        p_stage_run_id: stageId,
        p_action: 'start',
        p_reason: null
      }
    );

    if (error) throw error;

    msg('Production stage started successfully.');
    await load();

  } catch (error) {
    msg('Could not start stage: ' + error.message, true);
    button.disabled = false;
  }
});
  
/* Save daily production entry */
$('#productionManagementRows').addEventListener('submit', async e => {
  const form = e.target.closest('.production-progress-form');

  if (!form) return;

  e.preventDefault();

  const stageId = form.dataset.stageId;
  const produced = Number(form.elements.produced_qty.value);
  const rejected = Number(form.elements.rejected_qty.value);
  const productionDate = form.elements.production_date.value;
  const productionTime = form.elements.production_time.value;
  const notes = form.elements.notes.value.trim();

  if (
    !Number.isInteger(produced) ||
    !Number.isInteger(rejected) ||
    produced < 0 ||
    rejected < 0 ||
    rejected > produced ||
    produced + rejected === 0 ||
    !productionDate
  ) {
    msg('Please check the production quantities and date.', true);
    return;
  }

  const submitButton = form.querySelector(
    'button[type="submit"]'
  );

  submitButton.disabled = true;

  try {
    const { error } = await db.rpc(
      'record_production_progress',
      {
        p_stage_run_id: stageId,
        p_produced_qty: produced,
        p_rejected_qty: rejected,
        p_production_date: productionDate,
        p_production_time: productionTime || null,
        p_notes: notes || null
      }
    );

    if (error) throw error;

    msg('Daily production entry saved successfully.');
    await load();

  } catch (error) {
    msg('Could not save production entry: ' + error.message, true);
    submitButton.disabled = false;
  }
});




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

  $('#purchaseRows').innerHTML=purchases.map(x=>`
    <tr>
      <td>${esc(x.purchase_date)}</td>
      <td>${esc(x.supplier)}</td>
      <td>${esc(x.invoice_no||'—')}</td>
      <td>${esc(x.grade)}</td>
      <td>${fmt(x.total_weight_kg)}</td>
      <td>₹${fmt(x.price_per_kg)}</td>
      <td>₹${fmt(x.total_cost)}</td>
      <td>${actionButton('purchase_receipts',x.id)}</td>
    </tr>
  `).join('')||empty(8);

  const opts=jobs.filter(x=>!['completed','cancelled'].includes(x.status))
    .map(x=>`<option value="${esc(x.id)}">${esc(x.job_no)} — ${esc(x.product)}</option>`)
    .join('')||'<option value="">Create a job first</option>';

  

$('#issueJob').innerHTML=opts;
$$('.jobSelect').forEach(x=>x.innerHTML=opts);

/* Refresh Liner and Fluting reel dropdowns from available inventory */
$$('#linerReelRows .issue-reel-select, #flutingReelRows .issue-reel-select')
  .forEach(select => {
    const previousReel = select.value;

    select.innerHTML = '<option value="">Select an available reel</option>';

    av.forEach(r => {
      const option = document.createElement('option');
      option.value = r.reel_id;
      option.textContent = `${r.reel_id} — ${r.grade} — ${r.gsm} GSM`;
      select.appendChild(option);
    });

    if (av.some(r => r.reel_id === previousReel)) {
      select.value = previousReel;
    }

    select.dispatchEvent(new Event('change'));
  });


  $('#jobRows').innerHTML=jobs.map(j=>`
    <tr>
      <td>${esc(j.job_no)}</td>
      <td>${esc(j.customer||'—')}</td>
      <td>${esc(j.product)}</td>
      <td>${fmt(j.order_qty,0)}</td>
      <td>${esc(j.ply_type||'—')}</td>
      <td>${j.paper_deckle_cm==null?'—':fmt(j.paper_deckle_cm)}</td>
      <td>${j.paper_length_mm==null?'—':fmt(j.paper_length_mm/10,2)}</td>
      <td>${fmt(sum(issues.filter(x=>x.job_id===j.id),'weight_kg'))}</td>
      <td>${fmt(sum(returns.filter(x=>x.job_id===j.id),'weight_kg'))}</td>
      <td>${fmt(sum(wastes.filter(x=>x.job_id===j.id),'weight_kg'))}</td>
      <td>${esc(j.status)}</td>
      <td class="action-cell">
        ${j.status==='completed'?'':`<button class="secondary small-button" data-complete="${esc(j.id)}">Complete</button>`}
        ${actionButton('production_jobs',j.id)}
      </td>
    </tr>
  `).join('')||empty(12);

  $$('#issueRows').innerHTML=issues.map(x=>`
  <tr>
    <td>${esc(jobs.find(j=>j.id===x.job_id)?.job_no||'—')}</td>
    <td>${esc(x.reel_id||'—')}</td>
    <td>${esc(x.layer_position||'—')}</td>
    <td>${fmt(x.weight_kg)}</td>
    <td>${esc(x.issue_method||'—')}</td>
    <td>₹${fmt(x.unit_cost_per_kg)}</td>
    <td>${esc(String(x.created_at||'').slice(0,10))}</td>
    <td>${actionButton('roll_issues',x.id)}</td>
  </tr>
`).join('')||empty(8);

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

  renderSuppliers();
  renderProductionManagement();
  renderProductionAudit();
}

/* =========================================================
   SUPPLIER MANAGEMENT V3
   ========================================================= */

function renderSuppliers(){
  const select=$('#purchaseSupplierSelect');
  if(select){
    const selected=select.value;
    select.innerHTML='<option value="">Manual supplier name / not registered</option>'+
      suppliers.filter(x=>x.is_active).sort((a,b)=>a.supplier_name.localeCompare(b.supplier_name)).map(x=>
        `<option value="${esc(x.id)}">${esc(x.supplier_name)}</option>`
      ).join('');
    if(selected&&suppliers.some(x=>x.id===selected))select.value=selected;
  }

  const rows=$('#supplierRows');
  if(rows){
    rows.innerHTML=suppliers.length?suppliers.slice().sort((a,b)=>a.supplier_name.localeCompare(b.supplier_name)).map(x=>{
      const count=purchases.filter(p=>p.supplier_id===x.id).length;
      const latest=supplierRates.filter(r=>r.supplier_id===x.id).sort((a,b)=>String(b.effective_date).localeCompare(String(a.effective_date)))[0];
      return `<tr>
        <td>${esc(x.supplier_name)}</td><td>${esc(x.contact_person||'—')}</td>
        <td>${esc(x.phone||'—')}</td><td>${esc(x.gst_number||'—')}</td>
        <td>${count}</td><td>${latest?'₹'+fmt(latest.rate_per_kg)+'/kg':'—'}</td>
        <td><span class="pill ${x.is_active?'':'warn'}">${x.is_active?'Active':'Inactive'}</span></td>
        <td>${isAdmin?`<button class="secondary small-button" data-edit-supplier="${esc(x.id)}">Edit</button> <button class="secondary small-button" data-delete-supplier="${esc(x.id)}">Delete</button> ${x.is_active?`<button class="secondary small-button" data-deactivate-supplier="${esc(x.id)}">Deactivate</button>`:`<button class="secondary small-button" data-activate-supplier="${esc(x.id)}">Activate</button>`}`:'—'}</td>
      </tr>`;
    }).join(''):empty(8);
  }

  const rateRows=$('#supplierRateRows');
  if(rateRows){
    const ordered=supplierRates.slice().sort((a,b)=>String(b.effective_date).localeCompare(String(a.effective_date)));
    rateRows.innerHTML=ordered.length?ordered.map(r=>`<tr>
      <td>${esc(suppliers.find(x=>x.id===r.supplier_id)?.supplier_name||'Unknown supplier')}</td>
      <td>${esc(r.grade)}</td><td>${esc(r.bf??'—')}</td><td>${esc(r.gsm??'—')}</td>
      <td>${esc(r.width_mm??'—')}</td><td>₹${fmt(r.rate_per_kg)}</td><td>${esc(r.effective_date)}</td>
    </tr>`).join(''):empty(7);
  }

  const rateSupplier=$('#rateSupplier');
  if(rateSupplier){
    const selected=rateSupplier.value;
    rateSupplier.innerHTML='<option value="">Select supplier</option>'+
      suppliers.filter(x=>x.is_active).map(x=>`<option value="${esc(x.id)}">${esc(x.supplier_name)}</option>`).join('');
    if(selected&&suppliers.some(x=>x.id===selected&&x.is_active))rateSupplier.value=selected;
  }

  const compare=$('#supplierComparisonRows');
  if(compare){
    // Keep the latest rate for each supplier + exact paper specification.
    // This lets the user compare suppliers only when grade/BF/GSM/width match.
    const latestBySupplierSpec=new Map();
    suppliers.filter(x=>x.is_active).forEach(s=>{
      supplierRates.filter(r=>r.supplier_id===s.id).forEach(r=>{
        const spec=[r.grade??'',r.bf??'',r.gsm??'',r.width_mm??''].join('|');
        const key=s.id+'|'+spec;
        const previous=latestBySupplierSpec.get(key);
        if(!previous||String(r.effective_date)>String(previous.effective_date)){
          latestBySupplierSpec.set(key,r);
        }
      });
    });
    const comparisonRows=[...latestBySupplierSpec.values()].sort((a,b)=>{
      const specA=[a.grade??'',a.bf??'',a.gsm??'',a.width_mm??''].join('|');
      const specB=[b.grade??'',b.bf??'',b.gsm??'',b.width_mm??''].join('|');
      return specA.localeCompare(specB)||Number(a.rate_per_kg)-Number(b.rate_per_kg);
    });
    compare.innerHTML=comparisonRows.length?comparisonRows.map(r=>`<tr>
      <td>${esc(suppliers.find(x=>x.id===r.supplier_id)?.supplier_name||'—')}</td>
      <td>${esc(r.grade)}</td><td>${esc(r.bf??'—')}</td><td>${esc(r.gsm??'—')}</td>
      <td>${esc(r.width_mm??'—')}</td><td>₹${fmt(r.rate_per_kg)}</td><td>${esc(r.effective_date)}</td>
    </tr>`).join(''):empty(7);
  }
}

function supplierPhoneParts(value){
  const raw=String(value||'').trim();
  const match=raw.match(/^(\+\d{1,4})\s*(.*)$/);
  return {code:match?match[1]:'+91',number:(match?match[2]:raw).replace(/\D/g,'')};
}
function validSupplierPhone(number){
  const digits=String(number||'').replace(/\D/g,'');
  return !digits || (digits.length>=10 && digits.length<=15);
}
function supplierPhoneValue(code,number){
  const digits=String(number||'').replace(/\D/g,'');
  return digits ? `${code||'+91'} ${digits}` : null;
}

const supplierForm=$('#supplierForm');
if(supplierForm){
  supplierForm.addEventListener('submit',async e=>{
    e.preventDefault();
    if(!req())return;
    const x=fd(supplierForm);
    const name=(x.supplier_name||'').trim();
    if(!name){msg('Enter supplier name.',true);return;}
    if(!validSupplierPhone(x.phone)){msg('Phone number must contain at least 10 digits (maximum 15).',true);return;}
    try{
      const {error}=await db.from('suppliers').insert({
        supplier_name:name,contact_person:x.contact_person?.trim()||null,
        phone:supplierPhoneValue(x.phone_country_code,x.phone),email:x.email?.trim()||null,
        address:x.address?.trim()||null,gst_number:x.gst_number?.trim()||null,
        notes:x.notes?.trim()||null
      });
      if(error)throw error;
      supplierForm.reset();await load();msg('Supplier saved successfully.');
    }catch(error){msg('Supplier not saved: '+(error.message||error),true);}
  });
}

const supplierEditForm=$('#supplierEditForm');
if(supplierEditForm){
  supplierEditForm.addEventListener('submit',async e=>{
    e.preventDefault();
    if(!req())return;
    if(!isAdmin){msg('Only an admin can edit suppliers.',true);return;}
    const x=fd(supplierEditForm),id=x.id;
    if(!id){msg('Supplier record not found.',true);return;}
    if(!String(x.supplier_name||'').trim()){msg('Enter supplier name.',true);return;}
    if(!validSupplierPhone(x.phone)){msg('Phone number must contain at least 10 digits (maximum 15).',true);return;}
    try{
      const {error}=await db.from('suppliers').update({
        supplier_name:x.supplier_name.trim(),contact_person:x.contact_person?.trim()||null,
        phone:supplierPhoneValue(x.phone_country_code,x.phone),email:x.email?.trim()||null,
        gst_number:x.gst_number?.trim()||null,address:x.address?.trim()||null,
        notes:x.notes?.trim()||null
      }).eq('id',id);
      if(error)throw error;
      $('#supplierEditDialog')?.close();await load();msg('Supplier updated successfully.');
    }catch(error){msg('Supplier update failed: '+(error.message||error),true);}
  });
}

const supplierRateForm=$('#supplierRateForm');
if(supplierRateForm){
  supplierRateForm.addEventListener('submit',async e=>{
    e.preventDefault();
    if(!req())return;
    const x=fd(supplierRateForm);
    if(!x.supplier_id){msg('Select a supplier.',true);return;}
    if(!Number.isFinite(Number(x.rate_per_kg))||Number(x.rate_per_kg)<0){msg('Enter a valid rate.',true);return;}
    try{
      const {error}=await db.from('supplier_rate_history').insert({
        supplier_id:x.supplier_id,grade:x.grade,gsm:x.gsm?Number(x.gsm):null,
        bf:x.bf?Number(x.bf):null,width_mm:x.width_mm?Number(x.width_mm):null,
        rate_per_kg:Number(x.rate_per_kg),effective_date:x.effective_date||today(),
        notes:x.notes?.trim()||null
      });
      if(error)throw error;
      supplierRateForm.reset();supplierRateForm.querySelector('[name=effective_date]').value=today();
      await load();msg('Supplier rate saved successfully.');
    }catch(error){msg('Rate not saved: '+(error.message||error),true);}
  });
}

const supplierSearch=$('#supplierSearch');
if(supplierSearch)supplierSearch.addEventListener('input',()=>{
  const q=supplierSearch.value.toLowerCase();
  const rows=$$('#supplierRows tr');
  rows.forEach(row=>row.hidden=!row.textContent.toLowerCase().includes(q));
});

document.addEventListener('click',async e=>{
  const edit=e.target.closest('[data-edit-supplier]');
  if(edit){
    if(!isAdmin){msg('Admin access required.',true);return;}
    const supplier=suppliers.find(x=>x.id===edit.dataset.editSupplier);
    if(!supplier){msg('Supplier not found.',true);return;}
    const form=$('#supplierEditForm');
    if(!form||!$('#supplierEditDialog')){msg('Supplier edit window is missing. Please confirm the updated index.html is published.',true);return;}
    const phone=supplierPhoneParts(supplier.phone);
    for(const [key,value] of Object.entries({id:supplier.id,supplier_name:supplier.supplier_name||'',contact_person:supplier.contact_person||'',phone_country_code:phone.code,phone:phone.number,email:supplier.email||'',gst_number:supplier.gst_number||'',address:supplier.address||'',notes:supplier.notes||''})){
      const field=form.elements.namedItem(key);if(field)field.value=value;
    }
    $('#supplierEditDialog').showModal();return;
  }
  const del=e.target.closest('[data-delete-supplier]');
  if(del){
    if(!isAdmin){msg('Admin access required.',true);return;}
    const id=del.dataset.deleteSupplier;
    const linkedPurchases=purchases.filter(x=>x.supplier_id===id).length;
    const linkedRates=supplierRates.filter(x=>x.supplier_id===id).length;
    if(linkedPurchases||linkedRates){msg('This supplier has linked purchase or rate history. Deactivate it instead of deleting.',true);return;}
    if(!confirm('Permanently delete this supplier? This cannot be undone.'))return;
    try{const {error}=await db.from('suppliers').delete().eq('id',id);if(error)throw error;await load();msg('Supplier deleted.');}
    catch(error){msg('Could not delete supplier: '+(error.message||error),true);}return;
  }
  const deactivate=e.target.closest('[data-deactivate-supplier]');
  const activate=e.target.closest('[data-activate-supplier]');
  const toggle=deactivate||activate;
  if(!toggle)return;
  if(!isAdmin){msg('Admin access required.',true);return;}
  const active=!!activate,id=toggle.dataset[active?'activateSupplier':'deactivateSupplier'];
  if(!confirm(active?'Activate this supplier?':'Deactivate this supplier? Existing purchase records will be preserved.'))return;
  try{
    const {error}=await db.from('suppliers').update({is_active:active}).eq('id',id);
    if(error)throw error;await load();msg(active?'Supplier activated.':'Supplier deactivated.');
  }catch(error){msg('Could not update supplier: '+(error.message||error),true);}
});

/* =========================================================
   DEBTORS AND CREDITORS
   ========================================================= */

function paymentTotal(entryId){
  return sum(accountPayments.filter(p=>p.transaction_id===entryId),'amount');
}

function accountBalance(entry){
  return Math.max(0,Number(entry.amount)-paymentTotal(entry.id));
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

  const active=accountEntries.map(e=>({
    ...e,
    paid:paymentTotal(e.id),
    balance:accountBalance(e),
    status:dueStatus(e)
  }));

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
      <td><strong>₹${fmt(x.balance)}</strong></td>
      <td><span class="payment-status ${x.status}">${statusLabel(x.status)}</span></td>
      <td class="action-cell">
        ${x.balance>0?`<button class="small-button" data-add-payment="${esc(x.id)}">Add payment</button>`:''}
        <button class="secondary small-button" data-payment-history="${esc(x.id)}">History</button>
        ${actionButton('credit_transactions',x.id)}
      </td>
    </tr>`;
  }).join(''):empty(9);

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

  // Save payment first.
  try{
    const {error}=await db.from('credit_payments').insert({
      transaction_id:id,
      payment_date:paymentDate,
      amount,
      notes:notes.trim()||null
    });

    if(error)throw error;

  }catch(e){
    console.error('Payment save error:',e);
    msg('Payment could not be saved: '+(e.message||e),true);
    return;
  }

  // Calculate the updated balance from the database.
  try{
    const {data:payments,error}=await db
      .from('credit_payments')
      .select('amount')
      .eq('transaction_id',id);

    if(error)throw error;

    const totalPaid=(payments||[]).reduce(
      (sum,p)=>sum+Number(p.amount||0),0
    );

    const remainingBalance=Math.max(
      0,
      Number(entry.amount||0)-totalPaid
    );

    await load();

    msg('Payment saved successfully.');

    await sendPaymentEmailAlert(
      entry,
      amount,
      remainingBalance,
      paymentDate
    );

  }catch(e){
    console.error('Payment saved, but follow-up failed:',e);
    msg('Payment saved, but balance refresh or email alert failed: '+(e.message||e),true);
  }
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
$('#employeeDirectoryBody')?.addEventListener('click',event=>{
const button=event.target.closest('.editEmployee');

  if(button){
    openEmployeeForEdit(button.dataset.id);
  }
});
const employeeForm=$('#employeeForm');

if(employeeForm){
  employeeForm.addEventListener('submit',saveEmployee);
}
$('#employeeSearch')?.addEventListener('input',renderEmployeeDirectory);

$('#refreshEmployees')?.addEventListener('click',async()=>{
  try{
    await load();
    msg('Employee directory refreshed.');
  }catch(e){
    console.error(e);
    msg('Unable to refresh employees: '+(e.message||e),true);
  }
});
   
$('#approveEditRequest').onclick=()=>decideRequest(true);
$('#rejectEditRequest').onclick=()=>decideRequest(false);
$('#closeReviewRequest').onclick=()=>{
  $('#reviewRequestDialog').close();
  activeReviewRequest=null;
};

/* =========================================================
   ADMIN EDIT HISTORY — COMBINED CHANGE DISPLAY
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
    notes:'Invoice number / Notes',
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
    if(!values)return {};

    if(typeof values==='string'){
      try{
        values=JSON.parse(values);
      }catch(e){
        return {};
      }
    }

    return typeof values==='object'&&!Array.isArray(values)
      ?values:{};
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

    const allKeys=[...new Set([
      ...Object.keys(oldData),
      ...Object.keys(newData)
    ])];

    const changedKeys=allKeys.filter(key=>
      JSON.stringify(oldData[key]??null)!==
      JSON.stringify(newData[key]??null)
    );

    if(!changedKeys.length){
      return '<span class="muted">No changes recorded</span>';
    }

    return `
      <div class="history-values">
        <table class="history-change-table">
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

  body.innerHTML=editHistory.length?editHistory.map(h=>`
    <tr>
      <td>${esc(String(h.changed_at||'').replace('T',' ').slice(0,19))}</td>
      <td>${esc(tableLabels[h.table_name]||h.table_name)}</td>
      <td>${esc(h.record_id)}</td>
      <td>${esc(h.changed_by)}</td>
      <td>${esc(h.approved_by||'Direct admin edit')}</td>
      <td>${esc(h.reason||'—')}</td>
      <td>${renderChanges(h.old_values,h.new_values)}</td>
    </tr>
  `).join(''):empty(7);
}
   
 
async function loadEmailReminderSettings(){
  if(!isAdmin)return;

  const {data,error}=await db
    .from('email_reminder_settings')
    .select('*')
    .eq('id',1)
    .single();

  if(error){
    console.error('Email reminder settings error:',error);
    msg('Could not load email reminder settings: '+error.message,true);
    return;
  }

  if($('#emailRemindersEnabled')){
    $('#emailRemindersEnabled').checked=data.enabled;
  }

  if($('#emailReminderTime')){
    $('#emailReminderTime').value=String(data.reminder_time||'09:00').slice(0,5);
  }

  reminderRecipients=Array.isArray(data.recipients)?data.recipients:[];
  renderReminderRecipients(reminderRecipients);
}

function renderReminderRecipients(recipients=[]){
  const container=$('#reminderRecipientList');
  if(!container)return;

  if(!recipients.length){
    container.innerHTML='<p class="muted">No recipients added yet.</p>';
    return;
  }

  container.innerHTML=recipients.map((email,index)=>`
    <div class="reminder-recipient">
      <span>${esc(email)}</span>
      <button type="button"
        class="remove-reminder-recipient"
        data-index="${index}">
        Remove
      </button>
    </div>
  `).join('');
}

   $('#addReminderRecipient')?.addEventListener('click',()=>{
  if(!isAdmin){
    msg('Admin access required.',true);
    return;
  }

  const input=$('#reminderRecipientEmail');
  const email=(input?.value||'').trim().toLowerCase();

  if(!email||!input.checkValidity()){
    msg('Enter a valid email address.',true);
    return;
  }

  if(reminderRecipients.includes(email)){
    msg('This email address is already added.',true);
    return;
  }

  reminderRecipients.push(email);
  renderReminderRecipients(reminderRecipients);
  input.value='';
});

   $('#reminderRecipientList')?.addEventListener('click',e=>{
  const button=e.target.closest('.remove-reminder-recipient');
  if(!button)return;

  if(!isAdmin){
    msg('Admin access required.',true);
    return;
  }

  const index=Number(button.dataset.index);

  if(!Number.isInteger(index)||index<0||index>=reminderRecipients.length){
    return;
  }

  reminderRecipients.splice(index,1);
  renderReminderRecipients(reminderRecipients);
});

/* =========================================================
   LOGIN AND SIGN OUT
   ========================================================= */


$('#loginForm').onsubmit=async e=>{
  e.preventDefault();

  if(!db){
    msg('Supabase is not configured.',true);
    return;
  }

  const loginButton=$('#loginSubmitButton');
  const originalButtonText=loginButton?.textContent.trim() || 'Sign in to ERP';

  if(loginButton){
    loginButton.disabled=true;
    loginButton.textContent='⏳ Signing in…';
  }

  try {
    const x=fd(e.target);

    const {data,error}=await db.auth.signInWithPassword({
      email:x.email,
      password:x.password
    });

    if(error){
      const errorMessage=error.message || '';

      if(
        errorMessage.toLowerCase().includes('invalid login credentials') ||
        error.status===400
      ){
        msg('Incorrect email or password. Please try again.',true);
      }else if(
        errorMessage.toLowerCase().includes('network') ||
        errorMessage.toLowerCase().includes('fetch')
      ){
        msg('Unable to connect. Please check your internet connection.',true);
      }else{
        msg('Sign-in failed. Please try again later.',true);
      }

      return;
    }

    msg('Signed in successfully.');
    await load();

  } catch(err) {
    console.error('Login failed:',err);
    msg('Unable to connect. Please check your internet connection.',true);

  } finally {
    if(loginButton){
      loginButton.disabled=false;
      loginButton.textContent=originalButtonText;
    }
  }
};


// FORGOT PASSWORD
const forgotPasswordLink=$('#forgotPasswordLink');

if(forgotPasswordLink){
  forgotPasswordLink.onclick=async e=>{
    e.preventDefault();

    if(!db){
      msg('Supabase is not configured.',true);
      return;
    }

    const email=$('#loginForm').elements.email.value.trim();

    if(!email){
      msg('Please enter your email address first.',true);
      $('#loginForm').elements.email.focus();
      return;
    }

    forgotPasswordLink.textContent='Sending reset email…';
    forgotPasswordLink.style.pointerEvents='none';

    try {
      const {error}=await db.auth.resetPasswordForEmail(email,{
        redirectTo:'https://slpc.slpc2002.workers.dev'
      });

      if(error){
        console.error('Password reset error:',error);
        msg('Unable to send reset email. Please try again.',true);
      }else{
        msg('If your account is registered, a password reset email will be sent.');
      }

    } catch(err) {
      console.error('Password reset failed:',err);
      msg('Unable to connect. Please try again.',true);

    } finally {
      forgotPasswordLink.textContent='Forgot password?';
      forgotPasswordLink.style.pointerEvents='';
    }
  };
}


// SAVE NEW PASSWORD
const resetPasswordForm=$('#resetPasswordForm');

if(resetPasswordForm){
  resetPasswordForm.onsubmit=async e=>{
    e.preventDefault();

    const password=$('#newPassword').value;
    const confirmPassword=$('#confirmNewPassword').value;
    const button=$('#saveNewPasswordButton');
    const notice=$('#resetPasswordNotice');

    const showResetMessage=(message,isError=false)=>{
      notice.textContent=message;
      notice.style.display='block';
      notice.style.padding='10px';
      notice.style.borderRadius='7px';
      notice.style.background=isError?'#fff0ed':'#e8f4ed';
      notice.style.color=isError?'#a3402e':'#286344';
    };

    if(password.length<8){
      showResetMessage('Password must contain at least 8 characters.',true);
      return;
    }

    if(password!==confirmPassword){
      showResetMessage('Passwords do not match.',true);
      return;
    }

    button.disabled=true;
    button.textContent='Updating password…';

    try{
      const {error}=await db.auth.updateUser({
        password:password
      });

      if(error){
        showResetMessage(error.message,true);
        return;
      }

      showResetMessage('Password updated successfully. Returning to login…');

      await db.auth.signOut();

      document.body.classList.remove('erp-password-recovery');
      document.body.classList.remove('erp-authenticated');

      $('#resetPasswordPanel').hidden=true;
      $('#authPanel').hidden=false;

      await load();

      msg('Password updated successfully. Please sign in with your new password.');

    }catch(err){
      console.error('Password update failed:',err);
      showResetMessage('Unable to update password. Please try again.',true);

    }finally{
      button.disabled=false;
      button.textContent='Update password';
    }
  };
}

   
$('#signOut').onclick=async()=>{
  if(!db)return;

  const {error}=await db.auth.signOut();
  if(error){
    msg(error.message,true);
    return;
  }

  currentUser=null;
  isAdmin=false;
  setAuthenticatedUI(false);
  $('#connection').textContent='Signed out';
  $('#userRole').textContent='Not signed in';
  $('#userRole').className='role-badge';
  $('#historyNav').hidden=true;

  await load();
  showTab('dashboard');
  msg('Signed out.');
};


if(db){
  db.auth.onAuthStateChange((event,session)=>{

    if(event==='PASSWORD_RECOVERY' && session){
      document.body.classList.remove('erp-authenticated');
      document.body.classList.add('erp-password-recovery');

      if($('#authPanel'))$('#authPanel').hidden=true;
      if($('#resetPasswordPanel'))$('#resetPasswordPanel').hidden=false;

      return;
    }

    if(session){
      currentUser=session.user;
      setTimeout(load,0);
   }else if(event==='SIGNED_OUT' || event==='INITIAL_SESSION'){
      document.body.classList.remove('erp-password-recovery');

      currentUser=null;
      isAdmin=false;

      setTimeout(load,0);
    }
  });
}


/* =========================================================
   NAVIGATION AND GENERAL BUTTONS
   ========================================================= */

// Main navigation dropdown headings
$$('nav .nav-heading').forEach(button => {
  button.addEventListener('click', () => {
    const dropdown = button.closest('.nav-dropdown');
    const willOpen = !dropdown.classList.contains('open');

    $$('.nav-dropdown').forEach(item => {
      item.classList.remove('open');
    });

    if (willOpen) {
      dropdown.classList.add('open');
    }
  });
});

// Navigation submenu buttons
$$('nav .nav-submenu button[data-tab]').forEach(button => {
  button.addEventListener('click', () => {
    const tab = button.dataset.tab;
    const subpage = button.dataset.subpage;

    if (tab === 'editHistory' && !isAdmin) {
      msg('Admin access required.', true);
      return;
    }

    if (subpage === 'paper-calculator' && !isAdmin) {
      msg('Admin access required.', true);
      return;
    }

    showTab(tab, subpage);
  });
});
   
const companyHome = $('#companyHome');

if (companyHome) {
  companyHome.addEventListener('click', (event) => {
    event.preventDefault();
    showTab('dashboard');
  });
}
   

// Employee Dashboard Quick Actions
$$('[data-subpage="employee-dashboard"] button[data-subpage]').forEach(button => {
  button.addEventListener('click', () => {
    const subpage = button.dataset.subpage;

    if (!subpage) return;

    showTab('employees', subpage);
  });
});


$('#refresh').onclick=load;
   
// Dashboard attendance date filter
const dashboardAttendanceDateInput=$('#dashboardAttendanceDate');
const refreshDashboardAttendanceButton=$('#refreshDashboardAttendance');

if(refreshDashboardAttendanceButton){
  refreshDashboardAttendanceButton.addEventListener(
    'click',
    loadEmployeeAttendanceSummary
  );
}

if(dashboardAttendanceDateInput){
  dashboardAttendanceDateInput.addEventListener(
    'change',
    loadEmployeeAttendanceSummary
  );
}
   

// Monthly attendance report events
const monthlyAttendanceMonth=$('#monthlyAttendanceMonth');
const monthlyAttendanceEmployee=$('#monthlyAttendanceEmployee');
const loadMonthlyAttendanceButton=$('#loadMonthlyAttendance');
const attendanceReportType=$('#attendanceReportType');

function updateAttendanceReportFields(){
  const monthly=$('#monthlyAttendanceMonthField');
  const from=$('#monthlyAttendanceFromField');
  const to=$('#monthlyAttendanceToField');

  const isMonthly=attendanceReportType?.value==='monthly';

  if(monthly)monthly.hidden=!isMonthly;
  if(from)from.hidden=isMonthly;
  if(to)to.hidden=isMonthly;
}

updateAttendanceReportFields();

if(attendanceReportType){
  attendanceReportType.addEventListener('change',()=>{
    updateAttendanceReportFields();
  });
}

if(loadMonthlyAttendanceButton){
  loadMonthlyAttendanceButton.addEventListener(
    'click',
    loadMonthlyAttendanceReport
  );
}

if(monthlyAttendanceMonth){
  monthlyAttendanceMonth.addEventListener(
    'change',
    loadMonthlyAttendanceReport
  );
}

if(monthlyAttendanceEmployee){
  monthlyAttendanceEmployee.addEventListener(
    'change',
    loadMonthlyAttendanceReport
  );
}
   
document.addEventListener('click',function(event){

  if(event.target.closest('#exportMonthlyAttendanceWithOvertimePDF')){
    printMonthlyAttendanceReport(true);
  }

  if(event.target.closest('#exportMonthlyAttendanceWithoutOvertimePDF')){
    printMonthlyAttendanceReport(false);
  }

});

// Individual attendance report
   const individualAttendancePDFButton =
  $('#exportIndividualAttendancePDF');

if(individualAttendancePDFButton){
  individualAttendancePDFButton.addEventListener(
    'click',
    printIndividualAttendancePDF
  );
}
   const individualAttendanceExcelButton =
  $('#exportIndividualAttendanceExcel');

if(individualAttendanceExcelButton){
  individualAttendanceExcelButton.addEventListener(
    'click',
    exportIndividualAttendanceExcel
  );
}
const loadIndividualAttendanceButton=
  $('#loadIndividualAttendance');

if(loadIndividualAttendanceButton){
  loadIndividualAttendanceButton.addEventListener(
    'click',
    loadIndividualAttendanceReport
  );
}

const submitAttendanceCorrectionButton =
  $('#submitAttendanceCorrection');

if(submitAttendanceCorrectionButton){
  submitAttendanceCorrectionButton.addEventListener(
    'click',
    submitAttendanceCorrection
  );
}

   
const submitAttendanceCorrectionBatchButton =
  $('#submitAttendanceCorrectionBatch');

if(submitAttendanceCorrectionBatchButton){
  submitAttendanceCorrectionBatchButton.addEventListener(
    'click',
    submitAttendanceCorrectionBatchRequests
  );
}

const clearAttendanceCorrectionBatchButton =
  $('#clearAttendanceCorrectionBatch');

if(clearAttendanceCorrectionBatchButton){
  clearAttendanceCorrectionBatchButton.addEventListener('click',()=>{
    if(!confirm('Clear all correction requests in this batch?'))return;

    attendanceCorrectionBatch=[];
    renderAttendanceCorrectionBatch();

    msg('Correction batch cleared.');
  });
}

const cancelAttendanceCorrectionButton =
  $('#cancelAttendanceCorrection');

if(cancelAttendanceCorrectionButton){
  cancelAttendanceCorrectionButton.addEventListener('click',()=>{
    $('#attendanceCorrectionEditPanel').hidden=true;
  });
}

   const approveAttendanceCorrectionButton =
  $('#approveAttendanceCorrection');

if(approveAttendanceCorrectionButton){
  approveAttendanceCorrectionButton.addEventListener(
    'click',
    approveAttendanceCorrection
  );
}

const rejectAttendanceCorrectionButton =
  $('#rejectAttendanceCorrection');

if(rejectAttendanceCorrectionButton){
  rejectAttendanceCorrectionButton.addEventListener(
    'click',
    rejectAttendanceCorrection
  );
}

const applyAttendanceCorrectionButton =
  $('#applyAttendanceCorrection');

if(applyAttendanceCorrectionButton){
  applyAttendanceCorrectionButton.addEventListener(
    'click',
    applyAttendanceCorrection
  );
}

const closeAttendanceCorrectionReviewButton =
  $('#closeAttendanceCorrectionReview');

if(closeAttendanceCorrectionReviewButton){
  closeAttendanceCorrectionReviewButton.addEventListener('click',()=>{
    $('#attendanceCorrectionReviewPanel').hidden=true;
  });
}

// Bulk attendance loading
const attendanceDate=$('#attendanceDate');
const refreshBulkAttendance=$('#refreshBulkAttendance');

if(refreshBulkAttendance){
  refreshBulkAttendance.addEventListener('click',loadBulkAttendance);
}

if(attendanceDate){
  attendanceDate.addEventListener('change',loadBulkAttendance);
}
 // Save bulk attendance
const saveBulkAttendanceButton=$('#saveBulkAttendance');

if(saveBulkAttendanceButton){
  saveBulkAttendanceButton.addEventListener('click',saveBulkAttendance);
}
$('#refreshAccounts').onclick=load;
$('#refreshEditRequests').onclick=load;
$('#refreshSuppliers').onclick=load;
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


function updateIssueMethodFields() {
  const method = $('#issueMethod').value;
  const dual = method === 'dual';
  const bulk = method === 'bulk';

  $('#dualIssueFields').hidden = !dual;
  $('#reelField').hidden = dual || bulk;
  $('#gradeField').hidden = !bulk;
  $('#weightField').hidden = !bulk;
}

$('#issueMethod').addEventListener('change', updateIssueMethodFields);

updateIssueMethodFields();

/* =========================================================
   GLOBAL EDIT BUTTON HANDLING
   ========================================================= */

document.addEventListener('click',e=>{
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
});

/* =========================================================
   OPENING STOCK
   ========================================================= */


$('#openingForm').onsubmit=e=>{
  e.preventDefault();

if(!validateRequiredFields(e.target)){
  return;
}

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

  }, {
    success: '#stockNotice',
    error: '#opening .form-notice'
  });
};


// Global validation for all ERP forms.
document.addEventListener('submit', e => {
  const form = e.target;

  if (!(form instanceof HTMLFormElement)) return;

  // Skip forms that already validate explicitly.
  if (form.id === 'openingForm') return;

  if (!validateRequiredFields(form)) {
    e.preventDefault();
    e.stopImmediatePropagation();
  }
}, true);

   
/* =========================================================
   PURCHASES
   ========================================================= */

$('#purchaseForm').onsubmit=e=>{
  e.preventDefault();

  const x=fd(e.target);
  const lines=x.reels.split(/\n/).map(s=>s.trim()).filter(Boolean)
    .map(s=>s.split(',').map(t=>t.trim()));

  if(!lines.length||lines.some(a=>a.length!==3||a.some(v=>!v))){
    msg('Each reel line: Reel ID, width mm, weight kg',true);
    return;
  }

  save(async()=>{
    const rr=lines.map(a=>({
      reel_id:a[0],
      width_mm:+a[1],
      weight_kg:+a[2]
    }));

    if(rr.some(a=>!Number.isFinite(a.width_mm)||!Number.isFinite(a.weight_kg)||a.width_mm<=0||a.weight_kg<=0)){
      throw Error('Enter positive reel widths and weights');
    }

    const total=sum(rr,'weight_kg');

    const selectedSupplier=suppliers.find(s=>s.id===x.supplier_id);
    const supplierName=selectedSupplier?.supplier_name||(x.supplier||'').trim();
    if(!supplierName)throw Error('Select a registered supplier or enter a supplier name');

    const {data:p,error}=await db.from('purchase_receipts').insert({
      supplier:supplierName,
      supplier_id:selectedSupplier?.id||null,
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

    const {error:re}=await db.from('rolls').insert(rr.map(a=>({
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

/* =========================================================
   PRODUCTION JOB
   ========================================================= */



/* Show RS4 mode only when RS4 is selected */
function updateJobRouteFields() {
  const route = $('#jobProductionRoute').value;
  const isRS4 = route === 'rs4';

  $('#rs4ModeField').hidden = !isRS4;
  $('#jobRs4Mode').required = isRS4;

  if (!isRS4) {
    $('#jobRs4Mode').value = '';
  }
}

$('#jobProductionRoute').addEventListener(
  'change',
  updateJobRouteFields
);

updateJobRouteFields();


/* Save production job */
$('#jobForm').onsubmit = e => {
  e.preventDefault();

  const x = fd(e.target);

  if (!req()) return;

  if (!x.production_route) {
    msg('Please select a production route.', true);
    return;
  }

  if (x.production_route === 'rs4' && !x.rs4_mode) {
    msg('Please select an RS4 operating mode.', true);
    return;
  }

  if (
    !isAdmin &&
    (
      x.ply_type ||
      x.paper_deckle_cm ||
      x.paper_length_cm ||
      x.paper_requirement_kg ||
      x.box_type
    )
  ) {
    msg('Only administrators can set production paper requirements.', true);
    return;
  }

 
save(async () => {
  const { data: newJob, error } = await db
    .from('production_jobs')
    .insert({
      job_no: x.job_no,
      customer: x.customer,
      product: x.product,
      order_qty: +x.order_qty,
      due_date: x.due_date || null,
      notes: x.notes,

      production_route: x.production_route,
      rs4_mode: x.production_route === 'rs4'
        ? x.rs4_mode
        : null,

      ply_type: isAdmin ? (x.ply_type || null) : null,

      paper_deckle_cm:
        isAdmin && x.paper_deckle_cm !== ''
          ? +x.paper_deckle_cm
          : null,

      paper_length_mm:
        isAdmin && x.paper_length_cm !== ''
          ? Number(x.paper_length_cm) * 10
          : null,

      paper_requirement_kg:
        isAdmin && x.paper_requirement_kg !== ''
          ? +x.paper_requirement_kg
          : null,

      box_type: isAdmin ? (x.box_type || null) : null,
      status: 'open'
    })
    .select('id')
    .single();

  if (error) throw error;

  const { error: stageError } = await db.rpc(
    'initialize_production_job_stages',
    {
      p_job_id: newJob.id
    }
  );

  if (stageError) {
    throw new Error(
      'Job was saved, but production stages could not be created: ' +
      stageError.message
    );
  }

  e.target.reset();
  updateJobRouteFields();

  msg('Production job and workflow stages created successfully.');
});
};

/* =========================================================
   ADMIN-ONLY PAPER REQUIREMENT CALCULATOR V2
   ========================================================= */

let latestPaperCalculation = null;
let activeCalculationSet = null;
let activeCalculationBoxNumber = 0;
let activeCalculationRecordId = null;
let isEditingSavedBox = false;
let latestBlankCalculation = null;

function updateCalculatorFields() {
  if (!isAdmin) return;

  const ply = Number($('#calcPly')?.value || 3);
  const diecut = $('#calcBoxType')?.value === 'diecut';

  const setHidden = (id, hidden) => {
    const el = $('#' + id);
    if (el) el.hidden = hidden;
  };

  setHidden('diecutWidthField', !diecut);
  setHidden('diecutLengthField', !diecut);

  ['calcBoxLength', 'calcBoxWidth', 'calcBoxHeight', 'calcJoint'].forEach(id => {
    const el = $('#' + id);
    if (el) el.closest('label').hidden = diecut;
  });

  setHidden('calcExtraHeight', false);
  if ($('#calcExtraHeight')) {
    $('#calcExtraHeight').closest('label').hidden = diecut;
  }

  setHidden('flute2Field', ply < 5);
  setHidden('liner3Field', ply < 5);
  setHidden('flute3Field', ply < 7);
  setHidden('liner4Field', ply < 7);
}

function resetPaperCalculation() {
  latestPaperCalculation = null;
  latestBlankCalculation = null;

  if ($('#blankSizeResults')) $('#blankSizeResults').hidden = true;
  if ($('#reelLayoutFields')) $('#reelLayoutFields').hidden = true;
  if ($('#paperCalcResults')) $('#paperCalcResults').hidden = true;
  if ($('#usePaperCalculation')) $('#usePaperCalculation').hidden = true;
}

['calcPly', 'calcBoxType'].forEach(id => {
  const el = $('#' + id);
  if (el) {
    el.addEventListener('change', () => {
      updateCalculatorFields();
      resetPaperCalculation();
    });
  }
});

$('#paperCalculatorForm')?.addEventListener('input', e => {
  if (e.target.id !== 'calcReelWidth') resetPaperCalculation();
});

function validateCalculationFields(fields) {
  let firstInvalid = null;

  fields.forEach(field => {
    if (!field) return;

    const existing = field.parentElement.querySelector(
      '.field-error-message[data-field-error]'
    );

    if (existing) existing.remove();

    field.classList.remove('form-field-error');

    const value = String(field.value ?? '').trim();

    if (value === '' || !field.checkValidity()) {
      field.classList.add('form-field-error');

      const error = document.createElement('span');
      error.className = 'field-error-message';
      error.dataset.fieldError = 'true';

      error.textContent = value === ''
        ? 'This field is required.'
        : 'Please enter a valid value.';

      field.insertAdjacentElement('afterend', error);

      if (!firstInvalid) firstInvalid = field;
    }
  });

  if (firstInvalid) {
    firstInvalid.scrollIntoView({
      behavior: 'smooth',
      block: 'center'
    });

    firstInvalid.focus();
    return false;
  }

  return true;
}

/* STEP 1: CALCULATE BOX BLANK SIZE */

$('#calculateBlankSize')?.addEventListener('click', () => {
  if (!req() || !isAdmin) {
    msg('Only administrators can use the paper requirement calculator.', true);
    return;
  }

 const form = $('#paperCalculatorForm');
const x = fd(form);

const requiredForBlank = [
  $('#calcJoint'),
  $('#calcQuantity'),
  ...(x.box_type === 'diecut'
    ? [$('#calcFlatWidth'), $('#calcFlatLength')]
    : [
        $('#calcBoxLength'),
        $('#calcBoxWidth'),
        $('#calcBoxHeight')
      ])
];

if (!validateCalculationFields(requiredForBlank)) {
  msg('Please correct the highlighted fields.', true);
  return;
}

const ply = Number(x.ply);
const quantityInput = String(x.quantity ?? '').trim();
const quantity = Number(quantityInput);

if (!['3', '5', '7'].includes(String(x.ply))) {
  msg('Please select a valid ply.', true);
  return;
}

if (
  quantityInput === '' ||
  !Number.isFinite(quantity) ||
  quantity <= 0 ||
  !Number.isInteger(quantity)
) {
  msg('Enter a valid whole-number production quantity.', true);
  return;
}
  const extraLength = Number(x.extra_length || 0);
  const extraWidth = Number(x.extra_width || 0);
  const extraHeight = Number(x.extra_height || 0);

let blankWidth;
let blankLength;
let lengthFormula = '';
let deckleFormula = '';

if (x.box_type === 'diecut') {
  const flatWidth = Number(x.flat_width);
  const flatLength = Number(x.flat_length);

  if (flatWidth <= 0 || flatLength <= 0) {
    msg('Enter the actual die-line flat blank width and length.', true);
    return;
  }

  blankWidth = flatWidth + extraWidth;
  blankLength = flatLength + extraLength;

  lengthFormula =
    `${flatLength} + ${extraLength} = ${blankLength} MM`;

  deckleFormula =
    `${flatWidth} + ${extraWidth} = ${blankWidth} MM`;

} else {
  const L = Number(x.box_length) + extraLength;
  const W = Number(x.box_width) + extraWidth;
  const H = Number(x.box_height) + extraHeight;
  const joint = Number(x.joint || 0);

  if (L <= 0 || W <= 0 || H <= 0) {
    msg('Enter valid box length, width and height.', true);
    return;
  }

  if (joint < 0) {
    msg('Joint allowance cannot be negative.', true);
    return;
  }

  const singleFlapBlankLength = 2 * (L + W) + joint;

blankLength = singleFlapBlankLength > 1800
  ? 2 * (L + W) + (joint * 2)
  : singleFlapBlankLength;

  blankWidth =
    (Number(x.box_width) / 2 + extraWidth) +
    (Number(x.box_height) + extraHeight) +
    (Number(x.box_width) / 2 + extraWidth);

  lengthFormula = singleFlapBlankLength > 1800
  ? `${L} + ${W} + ${joint} x 2 = ${blankLength} MM`
  : `${L} + ${W} + ${L} + ${W} + ${joint} = ${blankLength} MM`;
   
  deckleFormula =
  `${Number(x.box_width) / 2 + extraWidth} + ` +
  `${Number(x.box_height) + extraHeight} + ` +
  `${Number(x.box_width) / 2 + extraWidth} = ${blankWidth} MM`;
}

latestBlankCalculation = {
  blankWidth,
  blankLength,
  lengthFormula,
  deckleFormula,
  ply,
  quantity,
  boxType: x.box_type,
  dimensions: {
    boxLength: Number(x.box_length || 0),
    boxWidth: Number(x.box_width || 0),
    boxHeight: Number(x.box_height || 0),
    flatWidth: Number(x.flat_width || 0),
    flatLength: Number(x.flat_length || 0),
    extraLength,
    extraWidth,
    extraHeight,
    joint: Number(x.joint || 0)
  }
};
if (!isEditingSavedBox) {
  activeCalculationRecordId = null;
}
  $('#blankSizeResults').hidden = false;
  $('#blankSizeResults').innerHTML = `
    <h4>Calculated blank size</h4>
    <p><strong>Blank width / theoretical deckle:</strong>
      ${fmt(blankWidth, 1)} mm (${fmt(blankWidth / 10, 2)} cm)
    </p>
    <p><strong>Blank length:</strong> ${fmt(blankLength, 1)} mm</p>
    <p><strong>Production quantity:</strong> ${fmt(quantity, 0)} pcs</p>
    <p><strong>Ply:</strong> ${ply}-ply</p>
    <p class="muted">This is the theoretical size of one blank. Enter your actual stock reel width below to calculate the production layout.</p>
  `;

  $('#reelLayoutFields').hidden = false;
  $('#paperCalcResults').hidden = true;
  $('#usePaperCalculation').hidden = true;

  msg('Blank size calculated. Now enter the actual available reel width.');
});

/* STEP 2: CALCULATE ACTUAL REEL LAYOUT AND PAPER WEIGHT */

$('#calculateReelLayout')?.addEventListener('click', async () => {
   console.log('STEP 2 HANDLER STARTED');
  if (!req() || !isAdmin || !latestBlankCalculation) {
    msg('Calculate blank size first. Administrator access is required.', true);
    return;
  }

  const x = fd($('#paperCalculatorForm'));

const layoutPly = latestBlankCalculation.ply;
const linerCount = (layoutPly + 1) / 2;
const fluteCount = (layoutPly - 1) / 2;

const requiredForLayout = [
  $('#calcReelWidth'),
  $('#calcFluteFactor')
];

for (let i = 1; i <= linerCount; i++) {
  requiredForLayout.push($('#calcLiner' + i));

  if (i <= fluteCount) {
    requiredForLayout.push($('#calcFlute' + i));
  }
}

let firstInvalid = null;

requiredForLayout.forEach(field => {
  if (!field) return;

  const existing = field.parentElement.querySelector(
    '.field-error-message[data-field-error]'
  );

  if (existing) existing.remove();

  field.classList.remove('form-field-error');

  const value = field.value.trim();
  const number = Number(value);

  if (
    value === '' ||
    !Number.isFinite(number) ||
    number <= 0
  ) {
    field.classList.add('form-field-error');

    const error = document.createElement('span');
    error.className = 'field-error-message';
    error.dataset.fieldError = 'true';
    error.textContent = value === ''
      ? 'This field is required.'
      : 'Enter a value greater than zero.';

    field.insertAdjacentElement('afterend', error);

    if (!firstInvalid) firstInvalid = field;
  }
});
console.log('STEP 2 VALIDATION:', {
  ply: layoutPly,
  linerCount,
  fluteCount,
  fields: requiredForLayout.map(field => ({
    id: field?.id,
    value: field?.value
  })),
  firstInvalid: firstInvalid?.id || null
});
if (firstInvalid) {
  firstInvalid.scrollIntoView({
    behavior: 'smooth',
    block: 'center'
  });

  firstInvalid.focus();
  msg('Please enter the reel width, flute factor and all required paper GSM values.', true);
  return;
}

const availableWidth = Number($('#calcReelWidth').value);
const leftTrim = Number(x.left_trim || 0);
  const rightTrim = Number(x.right_trim || 0);
  const gap = Number(x.sheet_gap || 0);
  const factor = Number(x.flute_factor);

  const { blankWidth, blankLength, ply, quantity, boxType } = latestBlankCalculation;

  if (availableWidth <= 0 || factor <= 0) {
    msg('Enter a valid reel width and flute take-up factor.', true);
    return;
  }

  if (leftTrim < 0 || rightTrim < 0 || gap < 0) {
    msg('Trims and gap cannot be negative.', true);
    return;
  }

  const usableWidth = availableWidth - leftTrim - rightTrim;

  if (usableWidth <= 0) {
    msg('Edge trims exceed the available reel width.', true);
    return;
  }

  const across = Math.floor((usableWidth + gap) / (blankWidth + gap));

  if (across < 1) {
    msg('One blank does not fit within the usable reel width. Select a wider reel.', true);
    return;
  }

  const blankWidthUsed = across * blankWidth + Math.max(0, across - 1) * gap;
  const layoutWidth = blankWidthUsed + leftTrim + rightTrim;
  const remainingWidth = availableWidth - layoutWidth;

  const runs = Math.ceil(quantity / across);
  const paperLengthMm = blankLength * runs;
  const paperLengthCm = paperLengthMm / 10;

  // Use the full actual reel width for consumption.
  // Edge trims, gaps and unused side width are physically consumed.
  const areaM2 = availableWidth * paperLengthMm / 1000000;

  const layers = [];

  for (let i = 1; i <= linerCount; i++) {
    const gsm = Number(x['liner' + i]);

    if (gsm <= 0) {
      msg(`Enter GSM for liner layer ${i}.`, true);
      return;
    }

    layers.push({
  name: `Liner ${i}`,
  gsm,
  factor: 1,
  isTopLiner: i === 1
});

    if (i <= fluteCount) {
      const fluteGsm = Number(x['flute' + i]);

      if (fluteGsm <= 0) {
        msg(`Enter GSM for fluting layer ${i}.`, true);
        return;
      }

      layers.push({
        name: `Fluting ${i}`,
        gsm: fluteGsm,
        factor
      });
    }
  }

  // Calculate net weight and add 5% wastage separately to every layer.
  const layerWeights = layers.map(layer => {
    const netWeight = areaM2 * layer.gsm * layer.factor / 1000;
    const wastageWeight = netWeight * 0.05;
    const grossWeight = netWeight + wastageWeight;

    return {
      ...layer,
      netWeight,
      wastageWeight,
      grossWeight
    };
  });

  const totalNetWeight = layerWeights.reduce((sum, l) => sum + l.netWeight, 0);
  const totalWastage = layerWeights.reduce((sum, l) => sum + l.wastageWeight, 0);
  const totalWeight = layerWeights.reduce((sum, l) => sum + l.grossWeight, 0);
   
const roundedTotalWeight = Math.ceil(totalWeight);
const roundedWeightPerBox =
Math.ceil((totalWeight / quantity) * 100) / 100;
latestPaperCalculation = {
  deckleCm: availableWidth / 10,
  lengthMm: paperLengthMm,
  paperLengthCm,
  totalWeightKg: roundedTotalWeight,
  totalNetWeightKg: totalNetWeight,
  totalWastageKg: totalWastage,
  weightPerBoxKg: roundedWeightPerBox,
  quantity,
  layerWeights,
  ply,
  boxType,
  across,
  runs,
  blankWidth,
  blankLength,
  blankWidthUsed,
  availableWidth,
  leftTrim,
  rightTrim,
  gap,
  fluteFactor: factor,
  usableWidth,
  layoutWidth,
  remainingWidth,
  areaM2
};
const boxSaved = await saveCurrentBoxCalculation();

if (!boxSaved) return;

  $('#paperCalcResults').hidden = false;

  $('#paperCalcResults').innerHTML = `
    <h4>Final production paper requirement</h4>

    <p><strong>Single blank size:</strong>
      ${fmt(blankWidth, 1)} × ${fmt(blankLength, 1)} mm
    </p>

    <p><strong>Actual reel width:</strong>
      ${fmt(availableWidth, 1)} mm (${fmt(availableWidth / 10, 2)} cm)
    </p>

    <p><strong>Blanks across:</strong> ${across}</p>

    <p><strong>Blank width used:</strong> ${fmt(blankWidthUsed, 1)} mm</p>

    <p><strong>Production layout width including trims and gaps:</strong>
      ${fmt(layoutWidth, 1)} mm
    </p>

    <p><strong>Remaining width:</strong>
      ${fmt(remainingWidth, 1)} mm
    </p>

    <p><strong>Number of running sheets:</strong> ${fmt(runs, 0)}</p>

    <p><strong>Total paper length:</strong>
      ${fmt(paperLengthCm, 2)} cm
    </p>

    <p><strong>Total net paper weight:</strong> ${fmt(totalNetWeight, 3)} kg</p>
    <p><strong>Total 5% layer wastage:</strong> ${fmt(totalWastage, 3)} kg</p>
   <p><strong>Total estimated paper weight:</strong> ${fmt(roundedTotalWeight, 0)} kg</p>
   <p><strong>Estimated paper weight per box:</strong>
     ${fmt(roundedWeightPerBox, 2)} kg
</p>

    <div class="scroll">
      <table>
        <thead>
          <tr>
            <th>Layer</th>
            <th>GSM</th>
            <th>Take-up</th>
            <th>Net kg</th>
            <th>5% wastage kg</th>
            <th>Total kg</th>
          </tr>
        </thead>
        <tbody>
          ${layerWeights.map(l => `
            <tr>
              <td>${l.name}</td>
              <td>${l.gsm}</td>
              <td>${l.factor}</td>
              <td>${fmt(l.netWeight, 3)}</td>
              <td>${fmt(l.wastageWeight, 3)}</td>
              <td>${fmt(l.grossWeight, 3)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>

    <p class="muted">
      Paper weight uses the full actual reel width, including edge trims,
      gaps and unused side width. Flute take-up is applied before the
      individual 5% layer wastage calculation.
    </p>
    <hr>
    <h4>Choose Costing Method</h4>

<p>
  <label for="costingMethod">Costing method</label>
  <select id="costingMethod">
    <option value="detailed">Existing Detailed Costing</option>
    <option value="direct">Direct Selling Price per kg</option>
  </select>
</p>

<div id="detailedCostingSection">

<h4>Paper Costing</h4>

    <p>
      <label for="paperTopLinerGrade">Top liner grade</label>
      <select id="paperTopLinerGrade">
        <option value="Kraft">Kraft</option>
        <option value="White Duplex">White Duplex</option>
        <option value="Golden Yellow">Golden Yellow</option>
      </select>
    </p>

    <p>
      <label for="paperKraftRate">Kraft rate (₹/kg)</label>
      <input type="number" id="paperKraftRate"
        min="0" step="0.01" placeholder="Enter rate">
    </p>

    <p>
      <label for="paperWhiteDuplexRate">White Duplex rate (₹/kg)</label>
      <input type="number" id="paperWhiteDuplexRate"
        min="0" step="0.01" placeholder="Enter rate">
    </p>

    <p>
      <label for="paperGoldenYellowRate">Golden Yellow rate (₹/kg)</label>
      <input type="number" id="paperGoldenYellowRate"
        min="0" step="0.01" placeholder="Enter rate">
    </p>
<p>
  <button type="button" id="calculatePaperCost">
    Calculate Paper Cost
  </button>
</p>

<div id="paperCostResults"></div>
<hr>
<h4>Manufacturing Cost</h4>

<p>
  <label for="productionChargeMode">Production charge mode</label>
  <select id="productionChargeMode">
    <option value="simple">Simple – Combined charge per box</option>
    <option value="detailed">Detailed – Individual charges</option>
  </select>
</p>

<div id="simpleProductionCharges">
  <p>
    <label for="simpleProductionCharge">Combined production charge per kg (₹)</label>
    <input type="number" id="simpleProductionCharge"
    min="0" step="0.01" placeholder="Enter production cost per kg">
  </p>
</div>

<div id="detailedProductionCharges" hidden>
  <p>
    <label for="chargeCorrugation">Corrugation per box (₹)</label>
    <input type="number" id="chargeCorrugation" min="0" step="0.01" value="0">
  </p>
  <p>
    <label for="chargePasting">Pasting per box (₹)</label>
    <input type="number" id="chargePasting" min="0" step="0.01" value="0">
  </p>
  <p>
    <label for="chargeCutting">Cutting / Slotting per box (₹)</label>
    <input type="number" id="chargeCutting" min="0" step="0.01" value="0">
  </p>
  <p>
    <label for="chargePunching">Punching / Die cutting per box (₹)</label>
    <input type="number" id="chargePunching" min="0" step="0.01" value="0">
  </p>
  <p>
    <label for="chargeStitching">Stitching / Pasting per box (₹)</label>
    <input type="number" id="chargeStitching" min="0" step="0.01" value="0">
  </p>
  <p>
    <label for="chargePrinting">Printing per box (₹)</label>
    <input type="number" id="chargePrinting" min="0" step="0.01" value="0">
  </p>
  <p>
    <label for="chargeLabour">Labour per box (₹)</label>
    <input type="number" id="chargeLabour" min="0" step="0.01" value="0">
  </p>
  <p>
    <label for="chargeElectricity">Electricity per box (₹)</label>
    <input type="number" id="chargeElectricity" min="0" step="0.01" value="0">
  </p>
  <p>
    <label for="chargeOther">Other expenses per box (₹)</label>
    <input type="number" id="chargeOther" min="0" step="0.01" value="0">
  </p>
</div>

<hr>
<h4>Profit & Selling Price</h4>

<p>
  <label for="profitMarkup">Profit markup (%)</label>
  <input type="number" id="profitMarkup"
    min="0" step="0.01" placeholder="Enter profit markup">
</p>

<p class="muted">
  Profit is calculated as a markup on total manufacturing cost.
  Example: ₹22 cost + 20% markup = ₹26.40 selling price.
</p>

<p>
  <label for="sellingGst">GST (%) – separate from selling price</label>
  <input type="number" id="sellingGst"
    min="0" step="0.01" placeholder="Enter GST rate">
</p>

<button type="button" id="calculateFinalCost">
  Calculate Final Cost
</button>

<div id="finalCostResults"></div>

</div>

<div id="directCostingSection" hidden>
  <hr>
  <h4>Direct Selling Price</h4>

  <p>
    <label for="directSellingRate">Final selling price per kg (₹)</label>
    <input type="number" id="directSellingRate"
      min="0.01" step="0.01"
      placeholder="Enter final selling price per kg">
  </p>

  <p>
    <label for="directSellingGst">GST (%)</label>
    <input type="number" id="directSellingGst"
      min="0" step="0.01"
      placeholder="Enter GST rate">
  </p>

  <button type="button" id="calculateDirectCost">
    Calculate Final Selling Price
  </button>

  <div id="directCostResults"></div>
</div>
  `;

   $('#costingMethod')?.addEventListener('change', () => {
  const direct = $('#costingMethod').value === 'direct';

  $('#detailedCostingSection').hidden = direct;
  $('#directCostingSection').hidden = !direct;
});

$('#calculateDirectCost')?.addEventListener('click', async () => {
  const rateInput = $('#directSellingRate').value.trim();
  const gstInput = $('#directSellingGst').value.trim();

  const ratePerKg = Number(rateInput);
  const gstRate = gstInput === '' ? 0 : Number(gstInput);

  if (rateInput === '' || !Number.isFinite(ratePerKg) || ratePerKg <= 0) {
    msg('Enter a valid final selling price per kg.', true);
    return;
  }

  if (!Number.isFinite(gstRate) || gstRate < 0) {
    msg('Enter a valid GST percentage.', true);
    return;
  }

  const weightPerBox = latestPaperCalculation.weightPerBoxKg;
  const sellingPricePerBox = weightPerBox * ratePerKg;
  const orderValue = sellingPricePerBox * quantity;
  const gstAmount = orderValue * gstRate / 100;
  const orderValueWithGst = orderValue + gstAmount;

  $('#directCostResults').innerHTML = `
    <hr>
    <h4>Final Costing Summary – Direct Price</h4>
    <p><strong>Paper weight per box:</strong> ${fmt(weightPerBox, 3)} kg</p>
    <p><strong>Final selling price per kg:</strong> ₹${fmt(ratePerKg, 2)}</p>
    <p><strong>Final selling price per box (before GST):</strong> ₹${fmt(sellingPricePerBox, 2)}</p>
    <hr>
    <p><strong>Order quantity:</strong> ${fmt(quantity, 0)} boxes</p>
    <p><strong>Total order value (before GST):</strong> ₹${fmt(orderValue, 2)}</p>
    <p><strong>GST (${fmt(gstRate, 2)}%):</strong> ₹${fmt(gstAmount, 2)}</p>
    <p><strong>Order value including GST:</strong> ₹${fmt(orderValueWithGst, 2)}</p>
  `;

     if (!activeCalculationRecordId) {
    msg('Box calculation is not saved yet. Please calculate the paper requirement again.', true);
    return;
  }

  const { error: directCostSaveError } = await db
    .from('box_calculations')
    .update({
      costing_data: {
        method: 'direct',
        ratePerKg,
        weightPerBox,
        gstRate,
        sellingPricePerBox,
        orderValue,
        gstAmount,
        orderValueWithGst
      },
      updated_at: new Date().toISOString()
    })
    .eq('id', activeCalculationRecordId);

  if (directCostSaveError) {
    console.error('Save direct costing error:', directCostSaveError);
    msg('Direct selling price calculated, but could not be saved: ' + directCostSaveError.message, true);
    return;
  }

  msg('Direct selling price saved successfully.');
});
   
  $('#calculatePaperCost')?.addEventListener('click', async () => {
    const topGrade = $('#paperTopLinerGrade').value;

    const kraftInput = $('#paperKraftRate').value.trim();
    const whiteInput = $('#paperWhiteDuplexRate').value.trim();
    const yellowInput = $('#paperGoldenYellowRate').value.trim();

    const kraftRate = Number(kraftInput);
    const whiteRate = Number(whiteInput);
    const yellowRate = Number(yellowInput);

    const topRate = topGrade === 'Kraft'
      ? kraftRate
      : topGrade === 'White Duplex'
        ? whiteRate
        : yellowRate;

    if (kraftInput === '' || !Number.isFinite(kraftRate) || kraftRate <= 0) {
      msg('Enter a valid Kraft rate per kg.', true);
      return;
    }

    if (
      (topGrade === 'White Duplex' && (whiteInput === '' || !Number.isFinite(whiteRate) || whiteRate <= 0)) ||
      (topGrade === 'Golden Yellow' && (yellowInput === '' || !Number.isFinite(yellowRate) || yellowRate <= 0))
    ) {
      msg('Enter a valid rate for the selected top liner grade.', true);
      return;
    }

    const totalPaperCost = layerWeights.reduce((sum, layer) => {
      const rate = layer.isTopLiner ? topRate : kraftRate;
      return sum + layer.grossWeight * rate;
    }, 0);

    const paperCostPerBox = totalPaperCost / quantity;

    $('#paperCostResults').innerHTML = `
      <hr>
      <h4>Paper Cost Results</h4>
      <p><strong>Total paper cost:</strong> ₹${fmt(totalPaperCost, 2)}</p>
      <p><strong>Paper cost per box:</strong> ₹${fmt(paperCostPerBox, 2)}</p>
    `;
    if (!activeCalculationRecordId) {
      msg('Box calculation is not saved yet. Please calculate the paper requirement again.', true);
      return;
    }

    const { error: paperCostSaveError } = await db
      .from('box_calculations')
      .update({
        costing_data: {
          method: 'paper_only',
          topGrade,
          kraftRate,
          whiteRate,
          yellowRate,
          topRate,
          totalPaperCost,
          paperCostPerBox
        },
        updated_at: new Date().toISOString()
      })
      .eq('id', activeCalculationRecordId);

    if (paperCostSaveError) {
      console.error('Save paper cost error:', paperCostSaveError);
      msg('Paper cost calculated, but could not be saved: ' + paperCostSaveError.message, true);
      return;
    }

    msg('Paper cost saved successfully.');
     
  });

   
  $('#productionChargeMode')?.addEventListener('change', () => {
    const detailed = $('#productionChargeMode').value === 'detailed';
    $('#simpleProductionCharges').hidden = detailed;
    $('#detailedProductionCharges').hidden = !detailed;
  });

  $('#calculateFinalCost')?.addEventListener('click', async () => {
    const topGrade = $('#paperTopLinerGrade').value;

    const kraftInput = $('#paperKraftRate').value.trim();
    const whiteInput = $('#paperWhiteDuplexRate').value.trim();
    const yellowInput = $('#paperGoldenYellowRate').value.trim();

    const kraftRate = Number(kraftInput);
    const whiteRate = Number(whiteInput);
    const yellowRate = Number(yellowInput);

    const topRate = topGrade === 'Kraft'
      ? kraftRate
      : topGrade === 'White Duplex'
        ? whiteRate
        : yellowRate;

    if (kraftInput === '' || !Number.isFinite(kraftRate) || kraftRate <= 0) {
      msg('Enter a valid Kraft rate per kg.', true);
      return;
    }

    if (
      (topGrade === 'White Duplex' && (whiteInput === '' || !Number.isFinite(whiteRate) || whiteRate <= 0)) ||
      (topGrade === 'Golden Yellow' && (yellowInput === '' || !Number.isFinite(yellowRate) || yellowRate <= 0))
    ) {
      msg('Enter a valid rate for the selected top liner grade.', true);
      return;
    }

    const totalPaperCost = layerWeights.reduce((sum, layer) => {
      const rate = layer.isTopLiner ? topRate : kraftRate;
      return sum + layer.grossWeight * rate;
    }, 0);

    const paperCostPerBox = totalPaperCost / quantity;
    let productionCostPerBox = 0;

    if ($('#productionChargeMode').value === 'simple') {
      const value = $('#simpleProductionCharge').value.trim();

      if (value === '' || !Number.isFinite(Number(value)) || Number(value) < 0) {
        msg('Enter a valid combined production charge per box.', true);
        return;
      }

      productionCostPerBox = Number(value) * latestPaperCalculation.weightPerBoxKg;
    } else {
      const chargeIds = [
        'chargeCorrugation',
        'chargePasting',
        'chargeCutting',
        'chargePunching',
        'chargeStitching',
        'chargePrinting',
        'chargeLabour',
        'chargeElectricity',
        'chargeOther'
      ];

      for (const id of chargeIds) {
        const value = $('#' + id).value.trim();

        if (value === '' || !Number.isFinite(Number(value)) || Number(value) < 0) {
          msg('Enter valid values for all detailed production charges.', true);
          return;
        }

        productionCostPerBox += Number(value);
      }
    }

    const profitInput = $('#profitMarkup').value.trim();

    if (profitInput === '' || !Number.isFinite(Number(profitInput)) || Number(profitInput) < 0) {
      msg('Enter a valid profit markup percentage. Zero is allowed.', true);
      return;
    }

    const gstInput = $('#sellingGst').value.trim();
    const gstRate = gstInput === '' ? 0 : Number(gstInput);

    if (!Number.isFinite(gstRate) || gstRate < 0) {
      msg('Enter a valid GST percentage.', true);
      return;
    }

    const manufacturingCostPerBox = paperCostPerBox + productionCostPerBox;
    const profitMarkup = Number(profitInput);
    const profitPerBox = manufacturingCostPerBox * profitMarkup / 100;
    const sellingPricePerBox = manufacturingCostPerBox + profitPerBox;

    const orderValue = sellingPricePerBox * quantity;
    const totalExpectedProfit = profitPerBox * quantity;
    const gstAmount = orderValue * gstRate / 100;
    const orderValueWithGst = orderValue + gstAmount;

    $('#finalCostResults').innerHTML = `
      <hr>
      <h4>Final Costing Summary</h4>
      <p><strong>Paper cost per box:</strong> ₹${fmt(paperCostPerBox, 2)}</p>
      <p><strong>Production cost per box:</strong> ₹${fmt(productionCostPerBox, 2)}</p>
      <p><strong>Total manufacturing cost per box:</strong> ₹${fmt(manufacturingCostPerBox, 2)}</p>
      <p><strong>Profit markup:</strong> ${fmt(profitMarkup, 2)}%</p>
      <p><strong>Profit amount per box:</strong> ₹${fmt(profitPerBox, 2)}</p>
      <p><strong>Final selling price per box (before GST):</strong> ₹${fmt(sellingPricePerBox, 2)}</p>
      <hr>
      <p><strong>Order quantity:</strong> ${fmt(quantity, 0)} boxes</p>
      <p><strong>Total order value (before GST):</strong> ₹${fmt(orderValue, 2)}</p>
      <p><strong>Total expected profit:</strong> ₹${fmt(totalExpectedProfit, 2)}</p>
      <p><strong>GST (${fmt(gstRate, 2)}%):</strong> ₹${fmt(gstAmount, 2)}</p>
      <p><strong>Order value including GST:</strong> ₹${fmt(orderValueWithGst, 2)}</p>
    `;
  

    if (!activeCalculationRecordId) {
      msg('Box calculation is not saved yet. Please calculate the paper requirement again.', true);
      return;
    }

    const { error: costingSaveError } = await db
      .from('box_calculations')
      .update({
        costing_data: {
          method: 'detailed',
          topGrade,
          topRate,
          kraftRate,
          productionChargeMode: $('#productionChargeMode').value,
          productionCostPerBox,
          profitMarkup,
          gstRate,
          paperCostPerBox,
          manufacturingCostPerBox,
          profitPerBox,
          sellingPricePerBox,
          orderValue,
          totalExpectedProfit,
          gstAmount,
          orderValueWithGst
        },
        updated_at: new Date().toISOString()
      })
      .eq('id', activeCalculationRecordId);

    if (costingSaveError) {
      console.error('Save detailed costing error:', costingSaveError);
      msg('Costing calculated, but could not be saved: ' + costingSaveError.message, true);
      return;
    }

    msg('Detailed costing saved successfully.');
  });
   
  $('#usePaperCalculation').hidden = false;

  msg('Production layout and paper requirement calculated successfully.');
});

/* COPY SUGGESTED VALUES TO PRODUCTION JOB */

$('#usePaperCalculation')?.addEventListener('click', () => {
  if (!req() || !isAdmin) {
    msg('Admin access required.', true);
    return;
  }
   
$('#addLinerReel').addEventListener('click', () => {
  createIssueReelRow('Liner');
});

$('#addFlutingReel').addEventListener('click', () => {
  createIssueReelRow('Fluting');
});


  if (!latestPaperCalculation) {
    msg('Calculate the production layout first.', true);
    return;
  }

  $('#jobDeckle').value = latestPaperCalculation.deckleCm.toFixed(2);

  // Existing job field currently expects millimetres.
  $('#jobPaperLength').value = (latestPaperCalculation.lengthMm / 10).toFixed(2);

  $('#jobPaperWeight').value = latestPaperCalculation.totalWeightKg.toFixed(3);
  $('#jobForm [name="order_qty"]').value = $('#calcQuantity').value;
  $('#jobPly').value = `${latestPaperCalculation.ply}-ply`;
  $('#jobBoxType').value = latestPaperCalculation.boxType === 'diecut' ? 'Die-cut' : 'RSC';

  msg('Suggested values copied to the job form. You can edit them before creating the job.');

  $('#jobForm').scrollIntoView({
    behavior: 'smooth',
    block: 'center'
  });
});

updateCalculatorFields();



/* =========================================================
   ISSUE PAPER - MULTIPLE LINER AND FLUTING REELS
   ========================================================= */



function createIssueReelRow(type) {
  const container = type === 'Liner'
    ? $('#linerReelRows')
    : $('#flutingReelRows');

  const row = document.createElement('div');
  row.className = 'panel issue-reel-row';
  row.dataset.layerPosition = type;

  row.innerHTML = `
    <label class="wide">${type} reel
      <select class="issue-reel-select" required>
        <option value="">Select available reel</option>
      </select>
    </label>

    <div class="wide muted issue-reel-details">
      Select a reel to see its details.
    </div>

    <label class="wide">Issue weight (kg)
      <input class="issue-reel-weight"
        type="number" min="0.01" step="0.01" required>
    </label>

    <button type="button" class="remove-issue-reel">
      Remove this reel
    </button>
  `;

  const select = row.querySelector('.issue-reel-select');
  const details = row.querySelector('.issue-reel-details');
  const weight = row.querySelector('.issue-reel-weight');

  select.addEventListener('change', () => {
    const selected = rolls.find(r =>
      r.reel_id === select.value &&
      r.status === 'available' &&
      Number(r.current_weight_kg) > 0
    );

    if (!selected) {
      details.textContent = 'Select a reel to see its details.';
      weight.removeAttribute('max');
      return;
    }

    details.innerHTML = `
      <p><strong>Reel ID:</strong> ${esc(selected.reel_id)}</p>
      <p><strong>Grade:</strong> ${esc(selected.grade)}</p>
      <p><strong>GSM:</strong> ${esc(selected.gsm)}</p>
      <p><strong>BF:</strong> ${esc(selected.bf)}</p>
      <p><strong>Width:</strong> ${fmt(selected.width_mm, 1)} mm</p>
      <p><strong>Available weight:</strong>
        ${fmt(selected.current_weight_kg, 3)} kg
      </p>
    `;

    weight.max = selected.current_weight_kg;
  });

  row.querySelector('.remove-issue-reel').addEventListener('click', () => {
    row.remove();
  });

  container.appendChild(row);
}

/* Connect Add Another buttons */
$('#addLinerReel').addEventListener('click', () => {
  createIssueReelRow('Liner');
});

$('#addFlutingReel').addEventListener('click', () => {
  createIssueReelRow('Fluting');
});

/* Reset initial reel rows */
function resetDualIssueRows() {
  $('#linerReelRows').innerHTML = '';
  $('#flutingReelRows').innerHTML = '';

  createIssueReelRow('Liner');
  createIssueReelRow('Fluting');
}

resetDualIssueRows();



/* =========================================================
   ISSUE PAPER SUBMISSION
   ========================================================= */

$('#issueForm').onsubmit = e => {
  e.preventDefault();

  const x = fd(e.target);

  save(async () => {
    if (!x.job_id) {
      throw Error('Select a production job');
    }

    let r;

    if (x.method === 'dual') {
      const reels = [];

      document.querySelectorAll('#linerReelRows .issue-reel-row')
        .forEach(row => {
          reels.push({
            reel_id: row.querySelector('.issue-reel-select').value,
            layer_position: 'Liner',
            weight_kg: Number(row.querySelector('.issue-reel-weight').value)
          });
        });

      document.querySelectorAll('#flutingReelRows .issue-reel-row')
        .forEach(row => {
          reels.push({
            reel_id: row.querySelector('.issue-reel-select').value,
            layer_position: 'Fluting',
            weight_kg: Number(row.querySelector('.issue-reel-weight').value)
          });
        });

      if (!reels.length) {
        throw Error('Add at least one liner or fluting reel');
      }

      for (const item of reels) {
        if (!item.reel_id) {
          throw Error('Select a reel in every added row');
        }

        if (!Number.isFinite(item.weight_kg) || item.weight_kg <= 0) {
          throw Error('Enter a valid weight for every selected reel');
        }
      }

      const reelIds = reels.map(x => x.reel_id);

      if (new Set(reelIds).size !== reelIds.length) {
        throw Error('Do not select the same reel more than once');
      }

      r = await db.rpc('issue_multiple_reels', {
        p_job_id: x.job_id,
        p_reels: reels
      });

    } else if (x.method === 'exact') {
      const ids = (x.reel_ids || '')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);

      if (!ids.length) {
        throw Error('Enter reel IDs');
      }

      r = await db.rpc('issue_exact_reels', {
        p_job_id: x.job_id,
        p_reel_ids: ids
      });

    } else if (x.method === 'bulk') {
      if (!(Number(x.issue_weight) > 0)) {
        throw Error('Enter issue weight');
      }

      r = await db.rpc('issue_bulk_fifo', {
        p_job_id: x.job_id,
        p_grade: x.material_grade,
        p_weight_kg: Number(x.issue_weight)
      });
    }

    if (r.error) throw r.error;

    e.target.reset();
    updateIssueMethodFields();
    resetDualIssueRows();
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
   COMPLETE JOB
   ========================================================= */

$('#jobRows').onclick=e=>{
  const button=e.target.closest('[data-complete]');
  if(!button)return;

  const id=button.dataset.complete;

  if(!isAdmin){
    msg('Only an administrator can complete a job directly.',true);
    return;
  }

  save(async()=>{
    const {error}=await db.from('production_jobs')
      .update({status:'completed'})
      .eq('id',id);

    if(error)throw error;
  });
};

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
      const {data,error}=await db.from('credit_transactions')
        .insert({
          entry_type:x.entry_type,
          party_name:x.party_name.trim(),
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

$('#accountRows').onclick=e=>{
  const paymentId=e.target.closest('[data-add-payment]')?.dataset.addPayment;
  const historyId=e.target.closest('[data-payment-history]')?.dataset.paymentHistory;

  if(paymentId)addPayment(paymentId);
  if(historyId)showPaymentHistory(historyId);
};

/* =========================================================
   SAVE EMAIL REMINDER SETTINGS
   ========================================================= */

$('#saveEmailReminderSettings')?.addEventListener('click',async()=>{
  if(!isAdmin){
    msg('Admin access required.',true);
    return;
  }

  const enabled=$('#emailRemindersEnabled').checked;
  const reminderTime=$('#emailReminderTime').value;

  if(!reminderTime){
    msg('Please select a reminder time.',true);
    return;
  }

  try{
    const {error}=await db
      .from('email_reminder_settings')
      .update({
        enabled:enabled,
        reminder_time:reminderTime,
        timezone:'Asia/Kolkata',
        recipients:reminderRecipients,
        updated_at:new Date().toISOString(),
        updated_by:currentUser.id
      })
      .eq('id',1);

    if(error)throw error;

    msg('Email reminder settings saved successfully.');
  }catch(error){
    console.error('Settings save error:',error);
    msg('Could not save settings: '+error.message,true);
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


// LOGIN PASSWORD SHOW / HIDE
const passwordToggle = $('#togglePassword');
const loginPassword = $('#loginPassword');

if(passwordToggle && loginPassword){
  passwordToggle.onclick = () => {
    const isHidden = loginPassword.type === 'password';
    loginPassword.type = isHidden ? 'text' : 'password';
    passwordToggle.textContent = isHidden ? 'Hide' : 'Show';
  };
}

// LOGIN CAPS LOCK WARNING
const capsLockWarning=$('#capsLockWarning');

if(loginPassword && capsLockWarning){

  loginPassword.addEventListener('keyup',event=>{
  const capsOn=event.getModifierState?.('CapsLock') || false;
  capsLockWarning.hidden=!capsOn;
});
   
  loginPassword.addEventListener('blur',()=>{
    capsLockWarning.hidden=true;
  });
}
// REMEMBER EMAIL
const rememberEmailCheckbox=$('#rememberEmail');
const loginEmailInput=$('#loginForm')?.querySelector('[name="email"]');
const rememberedEmailKey='slpc_erp_remembered_email';

if(rememberEmailCheckbox && loginEmailInput){

  try{
    const savedEmail=localStorage.getItem(rememberedEmailKey);

    if(savedEmail){
      loginEmailInput.value=savedEmail;
      rememberEmailCheckbox.checked=true;
    }
  }catch(err){
    console.warn('Remember email storage unavailable.');
  }

  rememberEmailCheckbox.addEventListener('change',()=>{
    try{
      if(rememberEmailCheckbox.checked){
        localStorage.setItem(rememberedEmailKey,loginEmailInput.value.trim());
      }else{
        localStorage.removeItem(rememberedEmailKey);
      }
    }catch(err){
      console.warn('Remember email storage unavailable.');
    }
  });

  loginEmailInput.addEventListener('input',()=>{
    if(rememberEmailCheckbox.checked){
      try{
        localStorage.setItem(rememberedEmailKey,loginEmailInput.value.trim());
      }catch(err){
        console.warn('Remember email storage unavailable.');
      }
    }
  });

  $('#loginForm').addEventListener('submit',()=>{
    try{
      if(rememberEmailCheckbox.checked){
        localStorage.setItem(rememberedEmailKey,loginEmailInput.value.trim());
      }else{
        localStorage.removeItem(rememberedEmailKey);
      }
    }catch(err){
      console.warn('Remember email storage unavailable.');
    }
  },true);
}
   
load();

})();



