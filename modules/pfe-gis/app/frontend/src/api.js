// Small client for the Go API. Every call sends the session token and
// turns an error answer into an Error with code, details and status.
const TOKEN = 'pfe.token';
const USER = 'pfe.user';
const SIGN_IN = ['/auth/sign-in', '/auth/google', '/auth/platform', '/auth/platform/start']; // here, a 401 is an answer to show, not an expired session

export const session = {
  token: () => sessionStorage.getItem(TOKEN),
  user: () => JSON.parse(sessionStorage.getItem(USER) || 'null'),
  save(token, user) {
    sessionStorage.setItem(TOKEN, token);
    sessionStorage.setItem(USER, JSON.stringify(user));
  },
  clear() {
    sessionStorage.removeItem(TOKEN);
    sessionStorage.removeItem(USER);
  },
};

export async function api(path, options) {
  const res = await send(path, options);
  return res.status === 204 ? null : res.json();
}

// Sends one file, with other form fields if needed.
export function upload(path, file, fields = {}) {
  const form = new FormData();
  Object.entries(fields).forEach(([k, v]) => form.append(k, v));
  form.append('file', file);
  return api(path, { method: 'POST', body: form });
}

// Saves a file of the API, under the given name or the one of the server.
export async function download(path, name) {
  const res = await send(path);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(await res.blob());
  link.download =
    name ?? res.headers.get('Content-Disposition')?.match(/filename="(.+)"/)?.[1] ?? 'export';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

async function send(path, { method = 'GET', body } = {}) {
  const form = body instanceof FormData; // the browser writes its own content type
  const headers = form ? {} : { 'Content-Type': 'application/json' };
  if (session.token()) headers.Authorization = `Bearer ${session.token()}`;
  const res = await fetch(`/api${path}`, {
    method,
    headers,
    body: form || !body ? body : JSON.stringify(body),
  }).catch(() => {
    throw Object.assign(
      new Error('The server cannot be reached. Check that it is running, then try again.'),
      { details: {} },
    );
  });
  if (res.ok) return res;
  if (res.status === 401 && !SIGN_IN.includes(path)) {
    session.clear();
    window.location.assign('/sign-in');
  }
  const data = await res.json().catch(() => null);
  const err = new Error(data?.message || 'Something went wrong. Try again.');
  err.code = data?.error;
  err.details = data?.details || {};
  err.status = res.status;
  throw err;
}
