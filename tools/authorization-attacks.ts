// The same named hostile HTTP requests run against Node and workerd, using only a disposable beaver.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
export async function publicMetadataProbe(base:string):Promise<void>{
  for(const [client,redirect]of [['https://chatgpt.com/oauth/codex/client.json','http://127.0.0.1:9877/callback'],['https://chatgpt.com/oauth/client.json','https://chatgpt.com/connector_platform_oauth_redirect']]){
    const q=new URLSearchParams({client_id:client,redirect_uri:redirect,response_type:'code',code_challenge:createHash('sha256').update('s'.repeat(43)).digest('base64url'),code_challenge_method:'S256',resource:base+'/mcp'});
    const r=await fetch(base+'/oauth/authorize?'+q);assert.equal(r.status,200,'Public CIMD document did not fit: '+client);await r.text();
  }
}
export async function authorizationAttacks(base: string, key: string): Promise<string[]> {
  const passed:string[]=[],verifier='s'.repeat(43),challenge=createHash('sha256').update(verifier).digest('base64url');
  const send=(path:string,body?:unknown,headers:Record<string,string>={})=>fetch(base+path,{method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},...(body===undefined?{}:{body:typeof body==='string'?body:JSON.stringify(body)})});
  const fails=async(name:string,r:Promise<Response>,status=400)=>{assert.equal((await r).status,status,name);passed.push(name);};
  const client=await send('/oauth/register',{client_name:'Attack fixture',redirect_uris:['http://127.0.0.1/callback'],token_endpoint_auth_method:'none'}).then(r=>r.json()) as any;assert.ok(client.client_id);
  const good=new URLSearchParams({client_id:client.client_id,redirect_uri:'http://127.0.0.1:9877/callback',response_type:'code',code_challenge:challenge,code_challenge_method:'S256',resource:base+'/mcp',state:'fixture'});
  const authorize=(values:Record<string,string>,duplicate=false)=>{const q=new URLSearchParams(good);for(const [k,v]of Object.entries(values))q.set(k,v);if(duplicate)q.append('resource',base+'/mcp');return send('/oauth/authorize?'+q);};
  await fails('HTTP redirect to a remote host',send('/oauth/register',{redirect_uris:['http://evil.example/callback']}));
  await fails('Redirect containing credentials',send('/oauth/register',{redirect_uris:['https://user@evil.example/callback']}));
  await fails('Redirect prefix substitution',authorize({redirect_uri:'http://127.0.0.1:9877/callback/evil'}));
  await fails('Metadata SSRF to loopback',authorize({client_id:'https://127.0.0.1/private'}));
  await fails('Plain PKCE downgrade',authorize({code_challenge_method:'plain'}));
  await fails('Authorization for another resource',authorize({resource:'https://evil.example/mcp'}));
  await fails('Duplicate resource fields',authorize({},true));
  const page=await authorize({}),cookie=page.headers.get('set-cookie')?.split(';')[0]??'',html=await page.text(),m=/id:"([\w-]+)",csrf:"([\w-]+)"/.exec(html);assert.ok(m);
  assert.match(page.headers.get('content-security-policy')??'',/frame-ancestors 'none'/);
  const approval={id:m[1],csrf:m[2],yes:true},owner={Origin:base,Cookie:cookie,Authorization:'Bearer '+key};
  await fails('Approval from another origin',send('/oauth/approve',approval,{...owner,Origin:'https://evil.example'}),403);
  await fails('Approval without browser cookie',send('/oauth/approve',approval,{Origin:base,Authorization:'Bearer '+key}),403);
  await fails('Approval with forged CSRF',send('/oauth/approve',{...approval,csrf:'forged'},owner),403);
  const approved=await send('/oauth/approve',approval,owner).then(r=>r.json()) as any,code=new URL(approved.redirect).searchParams.get('code')!;
  const token=(more:Record<string,string>)=>send('/oauth/token',new URLSearchParams({grant_type:'authorization_code',client_id:client.client_id,code,code_verifier:verifier,redirect_uri:good.get('redirect_uri')!,resource:base+'/mcp',...more}).toString(),{'Content-Type':'application/x-www-form-urlencoded'});
  await fails('Code with wrong verifier',token({code_verifier:'t'.repeat(43)}));
  await fails('Replay of consumed code',token({}));
  await fails('Token for another resource',token({resource:'https://evil.example/mcp'}));
  await fails('Token in URL cannot authorize MCP',send('/mcp?access_token=made-up-token'),401);
  return passed;
}
