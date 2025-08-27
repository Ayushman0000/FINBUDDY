async function postJSON(url, data){
  const res = await fetch(url, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(data) });
  const json = await res.json().catch(()=>({}));
  if(!res.ok) throw new Error(json.error||'Request failed');
  return json;
}
document.getElementById('login').addEventListener('submit', async (e)=>{
  e.preventDefault();
  const f = e.target;
  try{
    await postJSON('/api/auth/login', { email: f.email.value, password: f.password.value });
    location.href = '/dashboard.html';
  }catch(err){ alert(err.message); }
});
document.getElementById('register').addEventListener('submit', async (e)=>{
  e.preventDefault();
  const f = e.target;
  try{
    await postJSON('/api/auth/register', { name: f.name.value, email: f.email.value, password: f.password.value });
    location.href = '/dashboard.html';
  }catch(err){ alert(err.message); }
});
