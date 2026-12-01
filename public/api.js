export const ENDPOINT = 'https://script.google.com/macros/s/AKfycbwv9-6_gmyUG-WfRhF5ueKmdl79d0nLa9iF-dB7DcxxmGUAb7iKevjJB33hvTaYmPUz/exec';
const TOKEN_KEY = 'winter-break-response-token-v1';

function browserToken() {
  try {
    let token = localStorage.getItem(TOKEN_KEY);
    if (!token || !/^[a-zA-Z0-9_-]{40,160}$/.test(token)) {
      token = crypto.randomUUID() + crypto.randomUUID();
      localStorage.setItem(TOKEN_KEY, token);
    }
    return token;
  } catch {
    throw Error('Allow browser storage to save and update your response.');
  }
}

export async function api(action, body) {
  const url = new URL(ENDPOINT);
  const options = {credentials:'omit', redirect:'follow', signal:AbortSignal.timeout(45000)};
  if (action === 'state') {
    url.searchParams.set('action', 'state');
    url.searchParams.set('_', Date.now());
  } else {
    options.method = 'POST';
    // A simple text/plain request avoids an unsupported CORS preflight.
    options.headers = {'Content-Type':'text/plain;charset=UTF-8'};
    options.body = JSON.stringify({...body, action,
      ...(['me','response'].includes(action) ? {token:browserToken()} : {})});
  }
  let response;
  try { response = await fetch(url, options); }
  catch { throw Error('Could not reach the group planner. Check your connection and try again.'); }
  let value;
  try { value = await response.json(); }
  catch { throw Error('The planner service is unavailable. Please try again shortly.'); }
  if (!response.ok || !value.ok) throw Error(value.error || 'Please try again.');
  return value;
}
