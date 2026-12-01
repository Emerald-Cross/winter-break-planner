import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync, mkdirSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes} from 'node:crypto';
import {selectable} from './public/dates.js';
const root = dirname(fileURLToPath(import.meta.url));
const defaults = JSON.parse(readFileSync(join(root,'options.json'),'utf8'));
export function createApp({dataDir = process.env.DATA_DIR || join(root,'data')} = {}) {
  mkdirSync(dataDir,{recursive:true});
  const db = new DatabaseSync(join(dataDir,'planner.sqlite'));
  db.exec(`PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS responses (session TEXT PRIMARY KEY, body TEXT NOT NULL); CREATE TABLE IF NOT EXISTS suggestions (category TEXT, label TEXT, normalized TEXT, UNIQUE(category,normalized));`);
  const clients = new Set();
  function state() {
    const options = structuredClone(defaults);
    for(const row of db.prepare('SELECT category,label FROM suggestions ORDER BY rowid').all()) options[row.category].push(row.label);
    const responses = db.prepare('SELECT body FROM responses').all().map(r => JSON.parse(r.body));
    const people = responses.map(r => ({firstName:r.firstName,dates:r.dates}));
    const counts = Object.fromEntries(Object.keys(defaults).map(k => [k,Object.fromEntries(options[k].map(label => [label,responses.filter(r => k === 'chat' ? r.chat === label : r[k].includes(label)).length]))]));
    return {options,people,counts,total:people.length};
  }
  const notify = () => {for(const client of clients) client.write('event: update\ndata: {}\n\n');};
  const heartbeat = setInterval(() => {for(const client of clients) client.write(': heartbeat\n\n');},20000);
  heartbeat.unref();
  const server = createServer(async(req,res) => {
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','same-origin');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    const send = (code,body) => {res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(body));};
    const path = new URL(req.url,'http://localhost').pathname;
    if(path === '/health') return send(200,{ok:true});
    if(!path.startsWith('/api/')) {
      if(req.method !== 'GET' && req.method !== 'HEAD') return send(405,{error:'Method not allowed'});
      const assets = {'/':['index.html','text/html'],'/app.js':['app.js','text/javascript'],'/dates.js':['dates.js','text/javascript'],'/style.css':['style.css','text/css'],'/winter.svg':['winter.svg','image/svg+xml']};
      if(!assets[path]) return send(404,{error:'Not found'});
      const [file,type] = assets[path];
      res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-cache'});
      return res.end(req.method === 'HEAD' ? undefined : readFileSync(join(root,'public',file)));
    }
    res.setHeader('Cache-Control','no-store');
    const cookie = req.headers.cookie?.match(/(?:^|;\s*)winter_session=([a-f0-9]{64})(?:;|$)/);
    const session = cookie?.[1] || randomBytes(32).toString('hex');
    if(!cookie) res.setHeader('Set-Cookie',`winter_session=${session}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
    try {
      if(req.method === 'GET' && path === '/api/state') return send(200,state());
      if(req.method === 'GET' && path === '/api/me') {
        const row = db.prepare('SELECT body FROM responses WHERE session=?').get(session);
        return send(200,{response:row ? JSON.parse(row.body) : null});
      }
      if(req.method === 'GET' && path === '/api/events') {
        res.writeHead(200,{'Content-Type':'text/event-stream','Connection':'keep-alive','X-Accel-Buffering':'no'});
        res.write('event: update\ndata: {}\n\n');clients.add(res);req.on('close',() => clients.delete(res));return;
      }
      if(req.method !== 'POST') return send(405,{error:'Method not allowed'});
      if(req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return send(403,{error:'Invalid origin'});
      if(!req.headers['content-type']?.startsWith('application/json')) return send(415,{error:'Expected JSON'});
      let raw='';
      for await(const chunk of req) {raw+=chunk;if(Buffer.byteLength(raw)>20000) return send(413,{error:'Response too large'});}
      let body; try {body=JSON.parse(raw);} catch {return send(400,{error:'Invalid JSON'});}
      if(!body || typeof body !== 'object') return send(400,{error:'Invalid request'});
      const clean = (s,max=160) => typeof s === 'string' ? s.trim().slice(0,max) : '';
      if(path === '/api/suggestions') {
        const category = body.category, label = clean(body.label,100).replace(/\s+/g,' ');
        if(!Object.hasOwn(defaults,category) || !label) return send(400,{error:'Enter a suggestion'});
        const existing = state().options[category].find(o => o.toLowerCase() === label.toLowerCase());
        if(existing) return send(200,{label:existing});
        if(db.prepare('SELECT count(*) AS n FROM suggestions WHERE category=?').get(category).n >= 100) return send(400,{error:'This question has reached its suggestion limit'});
        db.prepare('INSERT OR IGNORE INTO suggestions VALUES (?,?,?)').run(category,label,label.toLowerCase());notify();return send(201,{label});
      }
      if(path === '/api/response') {
        const options = state().options;
        const response = {firstName:clean(body.firstName,60),lastName:clean(body.lastName,80),phone:clean(body.phone,40),groupChat:clean(body.groupChat),chat:clean(body.chat,100),invite:clean(body.invite,1000),dates:body.dates};
        if(!response.firstName) return send(400,{error:'Please enter your first name'});
        if(!['','Yes','no'].includes(response.groupChat)) return send(400,{error:'Invalid group chat choice'});
        if(response.chat && !options.chat.includes(response.chat)) return send(400,{error:'Choose a listed chat option'});
        if(!Array.isArray(body.dates) || body.dates.some(d => !selectable.has(d))) return send(400,{error:'Choose available calendar dates'});
        response.dates=[...new Set(body.dates)];
        for(const key of ['activities','places','contributions']) {
          if(!Array.isArray(body[key]) || body[key].some(o => !options[key].includes(o))) return send(400,{error:'Choose listed options'});
          response[key]=[...new Set(body[key])];
        }
        db.prepare('INSERT INTO responses VALUES (?,?) ON CONFLICT(session) DO UPDATE SET body=excluded.body').run(session,JSON.stringify(response));
        notify();return send(200,{saved:true});
      }
      return send(404,{error:'Not found'});
    } catch(error) {console.error(error); if(!res.headersSent) send(500,{error:'Something went wrong. Please try again.'});else res.end();}
  });
  server.on('close',() => {clearInterval(heartbeat);for(const client of clients) client.end();db.close();});
  return server;
}
if(process.argv[1] === fileURLToPath(import.meta.url)) {
  const server=createApp();server.listen(Number(process.env.PORT)||3000,'0.0.0.0',() => console.log('Winter Break planner ready'));
  const stop=()=> {server.close();server.closeAllConnections();};process.on('SIGTERM',stop);process.on('SIGINT',stop);
}
