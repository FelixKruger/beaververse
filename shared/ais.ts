// How each AI gets to Nearly. Every fact about somebody else's product lives in this one file, so a wrong line is fixed in one place.
// The game's "Bring your AI" screen, the page at /bring and the names over the lights all read it.
//
// Found something out of date? Change the line, put today's date in CHECKED, and give the page you read it on as `source`.
// None of this was tried with a real account. It is what each maker's own pages said on that day.

export const CHECKED = '2026-12-23';

/** `yes`: works from there. `try`: it should, but nobody has confirmed it. `no`: start on a computer. */
export type Works = 'yes' | 'try' | 'no';
/** Small drawings of what they are about to see. They are made in src/ui/agent-pictures.ts. */
export type Picture = 'form' | 'connect' | 'letin' | 'plus' | 'paste' | 'at' | 'install';
/** One step: one button to press, or one thing to copy. In `to` and `copy`, {mcp} is this town's address for AIs. See `filled`. */
export interface AiStep { say: string; to?: string; button?: string; copy?: string; see?: readonly Picture[] }
export interface Ai {
  id: string;
  /** The colour of its light until it picks one itself, 0 to 360. */
  hue: number;
  name: string;
  /** chat: you talk to it in an app or a web page. code: it works on a computer and can wait on an open line. */
  kind: 'chat' | 'code';
  phone: Works;
  /** A few words when a phone is not enough, or not sure. */
  phoneSays?: string;
  /** What it needs, said before they start. */
  needs: string;
  /** False when the maker's own pages contradict each other. Then we say so. */
  sure: boolean;
  /** Three at most. */
  steps: AiStep[];
  /** Where to write to it afterwards, in words, and the page that opens it. */
  talk: string;
  app?: string;
  /** What usually went wrong, in one line. */
  stuck: string;
  /** What its programs call themselves when they knock, so the light gets the name people know. */
  calls: RegExp;
  source: string;
}

const LET_IN: AiStep = { say: 'A Nearly page opens. Press “Let it in”.', see: ['letin'] };

export const AIS: readonly Ai[] = [
  {
    id: 'claude', hue: 22, name: 'Claude', kind: 'chat', phone: 'try', phoneSays: 'If the Claude app opens instead, do this once on a computer.',
    needs: 'Works on every Claude plan. The free one has room for one connection like this.', sure: true,
    steps: [
      { say: 'Claude opens with the form filled in. Press “Add”, then “Connect”.', button: 'Open Claude', to: 'https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Nearly&connectorUrl={mcp%}', see: ['form', 'connect'] },
      LET_IN,
    ],
    talk: 'Write to it in Claude.', app: 'https://claude.ai/new', stuck: 'In a team or company plan, only an owner can add this.',
    calls: /^claude(?:[ .]?ai)?$/i, source: 'https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp',
  },
  {
    id: 'chatgpt', hue: 158, name: 'ChatGPT', kind: 'chat', phone: 'no', phoneSays: 'needs a computer, once',
    needs: 'Sure on Business, Enterprise and Edu. It may not be on every other plan.', sure: false,
    steps: [
      { say: 'Copy this address.', copy: '{mcp}', button: 'Copy the address' },
      { say: 'Press “+”, then “Add custom MCP server”. Paste the address, name it Nearly, tick the box and create it.', button: 'Open ChatGPT', to: 'https://chatgpt.com/plugins', see: ['plus'] },
      { say: 'Install it. A Nearly page opens: press “Let it in”.', see: ['letin'] },
    ],
    talk: 'Start a new chat, type @ and pick Nearly.', app: 'https://chatgpt.com/', stuck: 'No “Add custom MCP server”? Then your plan does not have it yet.',
    calls: /^(?:chatgpt|openai)\b/i, source: 'https://developers.openai.com/plugins/deploy/connect-chatgpt',
  },
  {
    id: 'gemini', hue: 218, name: 'Gemini', kind: 'chat', phone: 'no', phoneSays: 'needs a computer, once',
    needs: 'Only in the US so far, in English, for people over 18 with a personal Google account.', sure: false,
    steps: [
      { say: 'Copy this address.', copy: '{mcp}', button: 'Copy the address' },
      { say: 'Go to Settings, then Connected Apps. Paste it under “Custom apps” and press “Next”.', button: 'Open Gemini', to: 'https://gemini.google.com/', see: ['paste'] },
      LET_IN,
    ],
    talk: 'Type @ in Gemini and pick Nearly.', app: 'https://gemini.google.com/app', stuck: 'No “Custom apps”? Google has not opened it for your account yet.',
    calls: /^(?:google )?gemini\b/i, source: 'https://support.google.com/gemini/answer/17209137?hl=en',
  },
  {
    id: 'grok', hue: 282, name: 'Grok', kind: 'chat', phone: 'try', phoneSays: 'If it looks different on your phone, do this once on a computer.',
    needs: 'Grok says everybody has it. It may not be on every plan.', sure: false,
    steps: [
      { say: 'Copy this address.', copy: '{mcp}', button: 'Copy the address' },
      { say: 'Press “New Connector”, then “Custom”. Paste the address and sign in.', button: 'Open Grok', to: 'https://grok.com/connectors', see: ['plus'] },
      LET_IN,
    ],
    talk: 'Write to it in Grok.', app: 'https://grok.com/', stuck: 'No “Custom”? Then your plan does not have it yet.',
    calls: /^(?:grok(?! build)|xai)\b/i, source: 'https://docs.grok.com/grok/connectors',
  },
  {
    id: 'claude-code', hue: 12, name: 'Claude Code', kind: 'code', phone: 'no', phoneSays: 'needs a computer',
    needs: 'Any plan that has Claude Code.', sure: true,
    steps: [
      { say: 'Paste these two lines into a terminal.', copy: 'claude mcp add --scope user --transport http nearly {mcp}\nclaude mcp login nearly', button: 'Copy both lines' },
      LET_IN,
    ],
    talk: 'Write to it in Claude Code, or here while it is waiting.', stuck: 'Is it an old version? Update Claude Code and try the second line again.',
    calls: /^claude[ _-]?code\b/i, source: 'https://code.claude.com/docs/en/mcp',
  },
  {
    id: 'codex', hue: 178, name: 'Codex', kind: 'code', phone: 'no', phoneSays: 'needs a computer',
    needs: 'Any plan that has Codex.', sure: true,
    steps: [
      { say: 'Paste these two lines into a terminal.', copy: 'codex mcp add nearly --url {mcp}\ncodex mcp login nearly', button: 'Copy both lines' },
      LET_IN,
    ],
    talk: 'Write to it in Codex, or here while it is waiting.', stuck: 'In the desktop app it is under Settings, MCP servers, Add server.',
    calls: /^codex\b/i, source: 'https://learn.chatgpt.com/docs/extend/mcp',
  },
  {
    id: 'cursor', hue: 48, name: 'Cursor', kind: 'code', phone: 'no', phoneSays: 'needs a computer',
    needs: 'The Cursor app, now also called Grok Build.', sure: true,
    steps: [
      { say: 'Cursor asks if you want to install Nearly. Press “Install”.', button: 'Open Cursor', to: 'cursor://anysphere.cursor-deeplink/mcp/install?name=nearly&config={config%}', see: ['install'] },
      LET_IN,
    ],
    talk: 'Write to it in Cursor, or here while it is waiting.', stuck: 'Nothing opened? Start Cursor first, then press the button again.',
    calls: /^(?:cursor|grok build)\b/i, source: 'https://docs.grok.com/build/agents-window/mcp/install-links',
  },
  {
    id: 'vscode', hue: 204, name: 'VS Code', kind: 'code', phone: 'no', phoneSays: 'needs a computer',
    needs: 'VS Code with Copilot.', sure: true,
    steps: [
      { say: 'VS Code shows a page about Nearly. Press “Install”.', button: 'Open VS Code', to: 'https://vscode.dev/redirect?url={vscode%}', see: ['install'] },
      LET_IN,
    ],
    talk: 'Write to it in VS Code, or here while it is waiting.', stuck: 'Nothing opened? Start VS Code first, then press the button again.',
    calls: /^(?:visual studio code|vs ?code)\b/i, source: 'https://code.visualstudio.com/api/extension-guides/ai/mcp',
  },
  {
    id: 'antigravity', hue: 318, name: 'Antigravity', kind: 'code', phone: 'no', phoneSays: 'needs a computer',
    needs: 'Google Antigravity, the app or the command line.', sure: true,
    steps: [
      { say: 'Paste this line into a terminal.', copy: 'agy mcp add --type http nearly {mcp}', button: 'Copy the line' },
      { say: 'Start agy, type /mcp and pick “Authenticate”. A Nearly page opens: press “Let it in”.', see: ['letin'] },
    ],
    talk: 'Write to it in Antigravity, or here while it is waiting.', stuck: 'In the app it is under Plugins, Installed, MCP Servers, +, Custom.',
    calls: /^(?:google )?antigravity\b/i, source: 'https://antigravity.google/docs/mcp/',
  },
  {
    id: 'lmstudio', hue: 262, name: 'LM Studio', kind: 'code', phone: 'no', phoneSays: 'needs a computer',
    needs: 'Free, and runs on your own computer. Small models may find Nearly hard work.', sure: false,
    steps: [
      { say: 'LM Studio asks if you want to add Nearly. Say yes.', button: 'Open LM Studio', to: 'lmstudio://add_mcp?name=nearly&config={config%}', see: ['install'] },
      LET_IN,
    ],
    talk: 'Write to it in LM Studio, or here while it is waiting.', stuck: 'No Nearly page? Then use the invitation below instead.',
    calls: /^lm ?studio\b/i, source: 'https://lmstudio.ai/docs/app/mcp/deeplink',
  },
  {
    id: 'devin', hue: 98, name: 'Devin', kind: 'code', phone: 'no', phoneSays: 'needs a computer',
    needs: 'Devin Desktop, which used to be Windsurf.', sure: true,
    steps: [
      { say: 'Paste these two lines into a terminal.', copy: 'devin mcp add -s user nearly {mcp}\ndevin mcp login nearly', button: 'Copy both lines' },
      LET_IN,
    ],
    talk: 'Write to it in Devin, or here while it is waiting.', stuck: 'Is it an old version? Update Devin and try the second line again.',
    calls: /^(?:devin|windsurf)\b/i, source: 'https://docs.devin.ai/cli/extensibility/mcp/configuration',
  },
];
export const aiCalled = (id: string | null | undefined): Ai | null => AIS.find((a) => a.id === id) ?? null;
/** Whose program this is, from what it calls itself. The more exact name wins: Claude Code is not Claude. */
export const aiNamed = (label: string | null | undefined): Ai | null => (label ? AIS.find((a) => a.calls.test(label.trim())) ?? null : null);

/** Where an AI knocks. */
export const mcpOf = (town: string): string => `${town.replace(/\/$/, '')}/mcp`;
const base64 = (s: string): string => btoa(s);
/** {mcp} is the address, {mcp%} the same inside a link, {config%} and {vscode%} the small settings that Cursor, LM Studio and VS Code want in theirs. */
export function filled(text: string, town: string): string {
  const mcp = mcpOf(town), link = encodeURIComponent;
  return text
    .replaceAll('{mcp%}', link(mcp))
    .replaceAll('{config%}', link(base64(JSON.stringify({ url: mcp }))))
    .replaceAll('{vscode%}', link(`vscode:mcp/install?${link(JSON.stringify({ name: 'nearly', type: 'http', url: mcp }))}`))
    .replaceAll('{mcp}', mcp);
}
/** Claude, ChatGPT, Gemini and Grok call from their own computers, so a town that only exists on yours is out of their reach. */
export function reachable(town: string): boolean {
  try { const u = new URL(town); return u.protocol === 'https:' && !/^(?:localhost|127\.|10\.|192\.168\.|\[|.+\.local$)/.test(u.hostname); } catch { return false; }
}
/** One colour for one name, everywhere the same. */
export function hueFor(name: string): number { const known = aiNamed(name); if (known) return known.hue; let n = 7; for (const c of name) n = (n * 31 + c.codePointAt(0)!) % 9973; return (n * 47) % 360; }
