// The agent door needs only a readable body and a streaming reply, not a Node HTTP server.
import { Readable } from 'node:stream';
import type { AgentRequest, AgentResponse, Agents } from '../server/agents.ts';
import { EventEmitter } from 'node:events';
export function agentFetch(agents: Agents, request: Request, address: string): Promise<Response> {
  const req = (request.body ? Readable.fromWeb(request.body as import('node:stream/web').ReadableStream) : Readable.from([])) as Readable & { method: string; headers: Record<string,string> };
  req.method = request.method; req.headers = Object.fromEntries(request.headers);
  return new Promise(resolve => {
    const events = new EventEmitter(), headers = new Headers();
    let status = 200, started = false, ended = false;
    const encoder = new TextEncoder();
    let controller: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream<Uint8Array>({ start(c) { controller = c; }, cancel() { ended = true; events.emit('close'); req.destroy(); } });
    const start = () => { if (!started) { started = true; resolve(new Response(status === 204 ? null : stream, { status, headers })); } };
    const res = {
      get headersSent() { return started; }, get writableEnded() { return ended; }, get destroyed() { return ended; },
      setHeader(k: string, v: string) { headers.set(k, v); return res; },
      writeHead(code: number, values?: Record<string,string>) { status = code; for (const [k,v] of Object.entries(values ?? {})) headers.set(k,v); return res; },
      write(text: string) { if (!ended) { start(); controller.enqueue(encoder.encode(text)); } return true; },
      end(text?: string) { if (ended) return res; if (text) res.write(text); start(); ended = true; controller.close(); events.emit('close'); return res; },
      once(name: string, fn: (...args: unknown[]) => void) { events.once(name,fn); return res; }
    };
    request.signal.addEventListener('abort', () => { res.end(); req.destroy(); }, { once: true });
    void agents.http(req as AgentRequest, res as AgentResponse, new URL(request.url), address, new URL(request.url).origin).catch(() => { res.writeHead(500); res.end('{"why":"The town restarted. Invite your agent again."}'); });
  });
}
