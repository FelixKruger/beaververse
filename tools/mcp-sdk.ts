// Optional interoperability probe. Install the official SDK into ignored artifacts/mcp-client, never the game.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import type { Page } from 'playwright-core';
export async function sdkProbe(a: Page, base: string): Promise<void> {
  const root=pathToFileURL(resolve('artifacts/mcp-client/node_modules/@modelcontextprotocol/sdk/dist/esm/')).href+'/';
  const {auth}=await import(root+'client/auth.js'),{Client}=await import(root+'client/index.js'),{StreamableHTTPClientTransport}=await import(root+'client/streamableHttp.js');
  let client:any,tokens:any,verifier='',authorization:URL|undefined;
  const provider={redirectUrl:'http://127.0.0.1:9855/callback',clientMetadata:{client_name:'Official SDK fixture',redirect_uris:['http://127.0.0.1:9855/callback'],grant_types:['authorization_code','refresh_token'],response_types:['code'],token_endpoint_auth_method:'none'},clientInformation:()=>client,saveClientInformation:(v:any)=>{client=v;},tokens:()=>tokens,saveTokens:(v:any)=>{tokens=v;},redirectToAuthorization:(url:URL)=>{authorization=url;},saveCodeVerifier:(v:string)=>{verifier=v;},codeVerifier:()=>verifier,state:()=> 'sdk-fixture'};
  assert.equal(await auth(provider,{serverUrl:base+'/mcp'}),'REDIRECT');assert.ok(authorization);
  const page=await a.context().newPage();
  try { await page.route('http://127.0.0.1:9855/callback**',r=>r.fulfill({status:200,body:'Approved.'}));await page.goto(authorization!.href);await page.waitForFunction(()=>!(document.getElementById('yes') as HTMLButtonElement).disabled);await page.getByText('Let it in',{exact:true}).click();await page.waitForURL('http://127.0.0.1:9855/callback**');const back=new URL(page.url());assert.equal(back.searchParams.get('iss'),base);assert.equal(await auth(provider,{serverUrl:base+'/mcp',authorizationCode:back.searchParams.get('code')}),'AUTHORIZED');
    const mcp=new Client({name:'official-sdk-fixture',version:'1'}),transport=new StreamableHTTPClientTransport(new URL(base+'/mcp'),{authProvider:provider});
    try {await mcp.connect(transport);assert.ok((await mcp.listTools()).tools.some((t:any)=>t.name==='note_search'));const looked=await mcp.callTool({name:'look',arguments:{}});assert.ok(!looked.isError);assert.ok(!('key' in JSON.parse(looked.content[0].text)));console.log('Official MCP SDK: discovery, dynamic registration, PKCE browser approval, token exchange, Streamable HTTP initialize, tools/list and look passed.');} finally {await mcp.close();}
  }finally{await page.close();}
}
