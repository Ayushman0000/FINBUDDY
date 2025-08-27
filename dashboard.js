function formatINR(n){ return new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(n||0)); }
function todayISO(){ return new Date().toISOString().slice(0,10); }

const views = document.querySelectorAll('.view');
document.querySelectorAll('.side-link').forEach(btn=>{
  btn.addEventListener('click', ()=>{
    document.querySelectorAll('.side-link').forEach(x=>x.classList.remove('active'));
    btn.classList.add('active');
    views.forEach(v=>v.classList.remove('active'));
    document.getElementById(btn.dataset.view).classList.add('active');
  });
});
document.getElementById('logoutBtn').addEventListener('click', async ()=>{
  await apiPost('/api/auth/logout', {}); location.href='/';
});
document.getElementById('themeToggle').addEventListener('click', ()=>{
  document.documentElement.classList.toggle('dark');
  localStorage.setItem('finbuddy:theme', document.documentElement.classList.contains('dark') ? 'dark' : 'light');
});
if(localStorage.getItem('finbuddy:theme')==='dark'){ document.documentElement.classList.add('dark'); }

// Initialize
(async function init(){
  const me = await apiGet('/api/auth/me');
  document.getElementById('meBtn').textContent = '🙍 ' + (me?.name || '');

  // Load data
  await Promise.all([loadExpenses(), loadBudgets(), loadGoals(), loadInvoices()]);
  updateStats();
  setupForms();
})();

let Expenses = [];
let Budgets = [];
let Goals = [];
let Invoices = [];

async function loadExpenses(){
  Expenses = await apiGet('/api/expenses') || [];
  const recent = document.getElementById('recentExpenses');
  const all = document.getElementById('allExpenses');
  recent.innerHTML = '';
  all.innerHTML = '';
  Expenses.slice(0,5).forEach(e=> recent.appendChild(expenseItem(e)));
  Expenses.forEach(e=> all.appendChild(expenseItem(e, true)));
}
function expenseItem(e, withDelete=false){
  const div = document.createElement('div'); div.className='item';
  const left = document.createElement('div'); left.innerHTML = `<strong>${e.category}</strong><div class="muted" style="font-size:12px">${new Date(e.date).toLocaleString('en-IN')} • ${e.payment_method||'UPI'}</div><div>${e.note||''}</div>`;
  const right = document.createElement('div');
  right.innerHTML = `<div style="font-weight:700">${formatINR(e.amount)}</div>`;
  if (e.receipt_path){ const a = document.createElement('a'); a.href='/' + e.receipt_path; a.textContent='📷'; a.target='_blank'; a.style.marginLeft='8px'; right.appendChild(a); }
  if(withDelete){
    const del = document.createElement('button'); del.className='btn ghost'; del.textContent='🗑️';
    del.onclick = async ()=>{ await apiDelete('/api/expenses/'+e.id); await loadExpenses(); updateStats(); };
    right.appendChild(del);
  }
  div.appendChild(left); div.appendChild(right); return div;
}

async function loadBudgets(){
  Budgets = await apiGet('/api/budgets') || [];
  const list = document.getElementById('budgetsList'); list.innerHTML='';
  Budgets.forEach(b=>{
    const d = document.createElement('div'); d.className='item';
    d.innerHTML = `<div><strong>${b.period}</strong><div class="muted" style="font-size:12px">${formatINR(b.amount)} • since ${b.start}</div></div>`;
    const del = document.createElement('button'); del.className='btn ghost'; del.textContent='🗑️';
    del.onclick = async ()=>{ await apiDelete('/api/budgets/'+b.id); await loadBudgets(); updateStats(); };
    d.appendChild(del); list.appendChild(d);
  });
}

async function loadGoals(){
  Goals = await apiGet('/api/goals') || [];
  const list = document.getElementById('goalsList'); list.innerHTML='';
  Goals.forEach(g=>{
    const d = document.createElement('div'); d.className='item';
    const p = Math.min(100, Math.round((g.saved / (g.target||1))*100));
    d.innerHTML = `<div><strong>${g.title}</strong><div class="muted" style="font-size:12px">Target ${formatINR(g.target)} • by ${g.deadline}</div><div style="font-size:12px">Progress: ${p}%</div></div>`;
    const actions = document.createElement('div');
    const add = document.createElement('button'); add.className='btn'; add.textContent='+ ₹500';
    add.onclick = async ()=>{ await apiPost('/api/goals/'+g.id+'/saved', { delta: 500 }); await loadGoals(); updateStats(); };
    const sub = document.createElement('button'); sub.className='btn ghost'; sub.textContent='− ₹500';
    sub.onclick = async ()=>{ await apiPost('/api/goals/'+g.id+'/saved', { delta: -500 }); await loadGoals(); updateStats(); };
    const del = document.createElement('button'); del.className='btn ghost'; del.textContent='🗑️';
    del.onclick = async ()=>{ await apiDelete('/api/goals/'+g.id); await loadGoals(); updateStats(); };
    actions.append(add, sub, del);
    d.appendChild(actions); list.appendChild(d);
  });
}

async function loadInvoices(){
  Invoices = await apiGet('/api/invoices') || [];
  const list = document.getElementById('invoicesList'); list.innerHTML='';
  Invoices.forEach(inv=>{
    const d = document.createElement('div'); d.className='item';
    const items = JSON.parse(inv.items_json||'[]');
    d.innerHTML = `<div><strong>${inv.bill_to}</strong><div class="muted" style="font-size:12px">${inv.date} • ${items.length} items</div></div>`;
    const a = document.createElement('a'); a.className='btn'; a.textContent='⬇️ PDF'; a.href = `/api/invoices/${inv.id}/pdf`;
    d.appendChild(a); list.appendChild(d);
  });
}

function updateStats(){
  // Spend this month
  const month = new Date().toISOString().slice(0,7);
  const monthSpend = Expenses.filter(e=> (e.date||'').startsWith(month)).reduce((s,e)=> s + Number(e.amount||0), 0);
  const monthlyBudget = Budgets.find(b=> b.period==='Monthly');
  const budgetAmt = monthlyBudget ? Number(monthlyBudget.amount) : 0;
  const budgetUsage = budgetAmt ? Math.min(100, Math.round((monthSpend / budgetAmt)*100)) : 0;
  const goalScore = Goals.length ? Math.min(100, Math.round(Goals.reduce((s,g)=> s + (g.saved/g.target)*100,0)/Goals.length)) : 60;
  const score = Math.round(0.6 * (100 - Math.max(0, (monthSpend-budgetAmt)/(budgetAmt||1)*100)) + 0.4 * goalScore);
  document.getElementById('statSpend').textContent = formatINR(monthSpend);
  document.getElementById('statBudget').textContent = formatINR(budgetAmt);
  document.getElementById('statScore').textContent = `${Math.max(0, Math.min(100, score))}/100`;
  // AI-ish tip
  const tip = !monthlyBudget ? 'Set a monthly budget to unlock smarter insights.' :
              (monthSpend > budgetAmt ? 'You overspent this month. Try a 3-day no-spend challenge.' :
              (budgetUsage > 70 ? 'You are nearing your budget. Cook at home this week.' :
               (Goals[0] && (Goals[0].target-Goals[0].saved)<=2000 ? 'Add ₹200/week to finish your top goal early.' :
                'Nice pacing! Set a micro-goal: save ₹100/day for 5 days.')));
  document.getElementById('aiTip').textContent = tip;

  // Leaderboard (mock + your total saved)
  const you = Goals.reduce((s,g)=> s + Number(g.saved||0), 0);
  const peers = [{name:'You', saved: you}, {name:'Aarav', saved:14500}, {name:'Diya', saved:22100}, {name:'Kabir', saved:9800}].sort((a,b)=>b.saved-a.saved);
  const list = document.getElementById('leaderboard'); list.innerHTML='';
  peers.forEach((p,i)=>{
    const d = document.createElement('div'); d.className='item';
    d.innerHTML = `<div><strong>${i+1}. ${p.name}</strong><div class="muted" style="font-size:12px">Saved</div></div><div style="font-weight:700">${formatINR(p.saved)}</div>`;
    list.appendChild(d);
  });
}

function setupForms(){
  const expForm = document.getElementById('expenseForm');
  expForm.date.value = new Date().toISOString().slice(0,16);
  expForm.addEventListener('submit', async (e)=>{
    e.preventDefault();
    const fd = new FormData(expForm);
    try{
      await apiPostForm('/api/expenses', fd);
      expForm.reset(); expForm.date.value = new Date().toISOString().slice(0,16);
      await loadExpenses(); updateStats();
    }catch(err){ alert(err.message); }
  });

  const budgetForm = document.getElementById('budgetForm');
  budgetForm.start.value = todayISO();
  budgetForm.addEventListener('submit', async (e)=>{
    e.preventDefault();
    const data = Object.fromEntries(new FormData(budgetForm).entries());
    try { await apiPost('/api/budgets', data); budgetForm.reset(); budgetForm.start.value=todayISO(); await loadBudgets(); updateStats(); }
    catch(err){ alert(err.message); }
  });

  const goalForm = document.getElementById('goalForm');
  goalForm.deadline.value = todayISO();
  goalForm.addEventListener('submit', async (e)=>{
    e.preventDefault();
    const data = Object.fromEntries(new FormData(goalForm).entries());
    try { await apiPost('/api/goals', data); goalForm.reset(); goalForm.deadline.value=todayISO(); await loadGoals(); updateStats(); }
    catch(err){ alert(err.message); }
  });

  const itemsDiv = document.getElementById('invoiceItems');
  function addLine(desc='', qty=1, rate=1000){
    const wrap = document.createElement('div'); wrap.className='item';
    wrap.innerHTML = `<input placeholder="Description" value="${desc}"><input type="number" placeholder="Qty" value="${qty}"><input type="number" placeholder="Rate" value="${rate}">`;
    itemsDiv.appendChild(wrap);
  }
  addLine('Design work',1,1000);
  document.getElementById('addLine').addEventListener('click', ()=> addLine('',1,0));
  document.getElementById('invoiceForm').addEventListener('submit', async (e)=>{
    e.preventDefault();
    const f = e.target;
    const items = Array.from(itemsDiv.children).map(row=>{
      const [d,q,r] = row.querySelectorAll('input');
      return { description:d.value, qty:Number(q.value||0), rate:Number(r.value||0) };
    });
    const data = { bill_from: f.bill_from.value, bill_to: f.bill_to.value, date: f.date.value, items };
    try{
      await apiPost('/api/invoices', data);
      itemsDiv.innerHTML=''; addLine();
      await loadInvoices();
    }catch(err){ alert(err.message); }
  });
}
