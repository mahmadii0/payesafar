// Node 22+; point this ONLY at a disposable database and a dedicated Chromium profile.
// Uses the browser's DevTools protocol, without a frontend test dependency.
import assert from 'node:assert/strict';
const base = process.env.APP_URL || 'http://localhost:8080';
const debug = process.env.CHROMIUM_DEBUG_URL || 'http://localhost:9222';
const page = await (await fetch(`${debug}/json/new?about:blank`, {method:'PUT'})).json();
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok, bad) => {socket.onopen=ok; socket.onerror=bad});
const pending = new Map(); let sequence=0;
socket.onmessage = ({data}) => {const m=JSON.parse(data); if(pending.has(m.id)){const [ok,bad]=pending.get(m.id); pending.delete(m.id); m.error?bad(Error(m.error.message)):ok(m.result)}};
function send(method,params={}) {const id=++sequence;return new Promise((ok,bad)=>{pending.set(id,[ok,bad]);socket.send(JSON.stringify({id,method,params}))})}
async function js(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
const pause=ms=>new Promise(ok=>setTimeout(ok,ms));
async function wait(expr){for(let i=0;i<100;i++){if(await js(expr))return;await pause(100)}throw Error(`UI did not reach: ${expr} at ${await js("location.pathname+location.hash")} (${await js("document.querySelector(\"#authMessage, .route-error, .account-error\")?.textContent")})`)}
const q=s=>`document.querySelector(${JSON.stringify(s)})`;
async function click(s){await wait(`${q(s)} && !${q(s)}.disabled`);await js(`${q(s)}.click()`)}
async function fill(s,v){await wait(q(s));await js(`${q(s)}.value=${JSON.stringify(v)};${q(s)}.dispatchEvent(new Event('change',{bubbles:true}))`)}
async function route(hash,sel){await js(`location.hash=${JSON.stringify(hash)}`);await wait(q(sel))}
const stamp=Date.now().toString(); const dest='Smoke '+stamp;
const email=i=>`smoke${stamp}-${i}@example.edu`;const phone=i=>'0910000000'+i;
async function register(i){await click('#registerTab');await fill('#registerName','Student '+i);await fill('#registerStudentNumber','05111'+stamp.slice(-8)+i);await fill('#registerPhone',phone(i));await fill('#registerEmail',email(i));await fill('#registerPassword','test-password-123');await click('#registerForm [type=submit]');await wait(q('#profile-audio'));await fill('#profile-audio','music');await fill('#profile-talk_level','2');await fill('#profile-travel_style','planned');await fill('#profile-punctuality','2');await click('.profile-save-button');await wait(q('.profile-completion-badge.is-complete'))}
async function logout(){await click('#logoutButton');await wait(q('#loginForm'))}
async function login(i){await fill('#loginEmail',email(i));await fill('#loginPassword','test-password-123');await click('#loginForm [type=submit]');await wait('location.hash==="#/overview" && !document.querySelector("#appLayout").hidden')}
try {
 await send('Emulation.setTimezoneOverride',{timezoneId:'America/Los_Angeles'});
 await send('Page.navigate',{url:base+'/login.html'});await register(1);
 await route('/create-trip','#tripType');if(await js('!document.querySelector("#skipTripAssistant").closest("form").hidden')) await click('#skipTripAssistant');await fill('#tripType','inter_city');await fill('#tripDestination',dest);
 const wall=new Date(Date.now()+86400000).toISOString().slice(0,10)+'T17:42';await fill('#departureAt',wall);await click('.trip-submit-button');await wait(q('.trip-lobby-page'));const lobby=await js('location.hash.slice(1)');await logout();
 await register(2);await route('/discover','#discoverFilters');await wait(q('.trip-row'));await fill('#filterDestination',dest);await click('#discoverFilters [type=submit]');await click('.trip-details-button');await wait(q('.compatibility-score'));
 assert.match(await js(`${q('.trip-dialog-body')}.textContent`),/۱۷:۴۲/);await click('.dialog-close');await click('.trip-request-button');await wait(q('.trip-cancel-button'));await logout();
 await login(1);await route(lobby,'.lobby-request-card');await click('.lobby-accept-button');await wait(q('.lobby-slot.is-occupied button'));await click('.lobby-slot.is-occupied button');await wait(`${q('.lobby-slot.is-occupied')}.textContent.includes('${phone(2)}')`);await logout();
 await login(2);await click('#notificationToggle');await wait(q('.notification-card'));await click('.notification-card');await wait(q('.contact-phone'));assert.equal(await js(`${q('.contact-phone')}.textContent`),phone(1));
 await js('window.confirm=()=>true');await click('.connection-cancel-button');await wait(q('.connection-cancelled'));await route('/requests','.request-account-card');assert.match(await js(`${q('.request-account-card')}.textContent`),/انصراف/);await logout();
 console.log('PASS: registration, preferences, Tehran scheduling/display, discover/filter/details, join, owner acceptance/contact, notification/read, requester contact and withdrawal, logout/login');
} finally {socket.close();await fetch(`${debug}/json/close/${page.id}`)}