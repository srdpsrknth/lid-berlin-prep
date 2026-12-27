// Talks to one file in a private GitHub repository. The access key is passed in and never stored here.
const API = 'https://api.github.com/repos/';
export const FILE = 'progress.json';

export class SyncError extends Error {
  constructor(kind) { super(kind); this.kind = kind; }
}

async function call({ repo, token }, path, init = {}) {
  let res;
  try {
    res = await fetch(API + repo + path, {
      ...init,
      cache: 'no-store', // GitHub allows caching for 60 seconds, which would hide the other device's changes
      signal: AbortSignal.timeout?.(20000),
      headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${token}`, 'x-github-api-version': '2022-11-28' },
    });
  } catch { throw new SyncError('offline'); }
  if (res.status === 401) throw new SyncError('key');
  if (res.status === 429 || (res.status === 403 && (res.headers.get('x-ratelimit-remaining') === '0' || res.headers.get('retry-after')))) throw new SyncError('busy');
  if (res.status === 403) throw new SyncError('access');
  if (res.status >= 500) throw new SyncError('busy');
  return res;
}

// Refuses anything but a private repository, because progress and exam results are personal.
export async function checkRepo(config) {
  const res = await call(config, '');
  if (res.status !== 200) throw new SyncError('access');
  if ((await res.json()).private !== true) throw new SyncError('public');
}

export async function pull(config) {
  const res = await call(config, `/contents/${FILE}`);
  if (res.status === 404) return { data: null, sha: undefined };
  if (res.status !== 200) throw new SyncError('access');
  const body = await res.json();
  try { return { data: JSON.parse(atob(body.content.replace(/\s/g, ''))), sha: body.sha }; } catch { throw new SyncError('file'); }
}

// Returns false if another device wrote in between; the caller then pulls, merges and tries again.
export async function push(config, data, sha) {
  const res = await call(config, `/contents/${FILE}`, {
    method: 'PUT',
    body: JSON.stringify({ message: 'Update progress', content: btoa(JSON.stringify(data)), sha }), // the data is plain ASCII
  });
  if (res.status === 200 || res.status === 201) return true;
  if (res.status === 409 || res.status === 422) return false;
  throw new SyncError('access');
}
