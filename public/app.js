async function api(url, method="GET", body=null, token=null){
  const opts = { method, headers: { "Content-Type":"application/json" } };
  if(token) opts.headers.Authorization = "Bearer " + token;
  if(body) opts.body = JSON.stringify(body);

  const r = await fetch(url, opts);
  const data = await r.json().catch(()=> ({}));
  if(!r.ok) throw new Error(data.message || "Request failed");
  return data;
}
