// Owner key stays in an environment variable, never a URL or a repository file.
const [address, action='list', id=''] = process.argv.slice(2), key=process.env.NEARLY_OWNER_KEY;
if(!address || !key) throw new Error('Set NEARLY_OWNER_KEY, then give the town address and list, hide ID, ok ID, back ID, or restore ISO-TIME.');
const url=new URL('/owner',address);
if(url.protocol !== 'https:' && !['127.0.0.1','localhost'].includes(url.hostname)) throw new Error('Use https.');
const body=action==='restore'?{action,time:id}:{action,id};
const response=await fetch(url,{method:action==='list'?'GET':'POST',headers:{Authorization:`Bearer ${key}`,Origin:url.origin},...(action==='list'?{}:{body:JSON.stringify(body)})});
console.log(await response.text());if(!response.ok)process.exitCode=1;
