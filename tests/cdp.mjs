// Minimal CDP client using Node's built-in WebSocket.
export class CDP {
  constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map(); this.listeners = []; }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    const c = new CDP(ws);
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && c.pending.has(msg.id)) {
        const { res, rej } = c.pending.get(msg.id); c.pending.delete(msg.id);
        if (msg.error) rej(new Error(JSON.stringify(msg.error))); else res(msg.result);
      } else if (msg.method) c.listeners.forEach((l) => l(msg));
    };
    return c;
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    this.ws.send(JSON.stringify(payload));
    return new Promise((res, rej) => this.pending.set(id, { res, rej }));
  }
  close() { this.ws.close(); }
}
export async function browserWS(port) {
  const v = await (await fetch("http://127.0.0.1:" + port + "/json/version")).json();
  return v.webSocketDebuggerUrl;
}
export async function targets(port) {
  return (await fetch("http://127.0.0.1:" + port + "/json")).json();
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
