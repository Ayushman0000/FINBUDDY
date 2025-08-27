async function apiGet(url){
  const res = await fetch(url, { credentials:'same-origin' });
  if(res.status===401){ location.href='/'; return; }
  return res.json();
}
async function apiPost(url, data){
  const res = await fetch(url, { method:'POST', headers:{'Content-Type':'application/json'}, credentials:'same-origin', body: JSON.stringify(data) });
  if(res.status===401){ location.href='/'; return; }
  const json = await res.json();
  if(!res.ok) throw new Error(json.error||'Request failed');
  return json;
}
async function apiPostForm(url, formData){
  const res = await fetch(url, { method:'POST', body: formData, credentials:'same-origin' });
  if(res.status===401){ location.href='/'; return; }
  const json = await res.json();
  if(!res.ok) throw new Error(json.error||'Request failed');
  return json;
}
async function apiDelete(url){
  const res = await fetch(url, { method:'DELETE', credentials:'same-origin' });
  if(res.status===401){ location.href='/'; return; }
  return res.json();
}
