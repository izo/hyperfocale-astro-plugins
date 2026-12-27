import { describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import type { IncomingHttpHeaders, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebDAVError, WebDAVProvider, kDriveWebDAVUrl } from '../../../src/ingest/webdav.js';

const BASE = 'https://dav.example.com/remote.php/dav/files/mathieu/MDR%20Content/';

interface FakeFile {
  content: string;
  etag: string;
}

/**
 * Faux serveur WebDAV : un arbre de fichiers, des réponses 207 dans le style de
 * Nextcloud (préfixe `d:`, propstat 404 pour les propriétés absentes des
 * collections), hrefs encodés.
 */
function fakeDav(files: Record<string, FakeFile>, options: { failing?: string[]; prefix?: string } = {}) {
  const requests: Array<{ method: string; url: string; headers: Record<string, string>; body?: string }> = [];
  const p = options.prefix ?? 'd';
  const basePath = new URL(BASE).pathname;
  const dirsOf = () => {
    const dirs = new Set<string>(['']);
    for (const path of Object.keys(files)) {
      const segments = path.split('/');
      for (let i = 1; i < segments.length; i++) dirs.add(segments.slice(0, i).join('/'));
    }
    return dirs;
  };
  const encode = (path: string) => path.split('/').map(encodeURIComponent).join('/');
  const response = (path: string, collection: boolean) => {
    const href = basePath + encode(path) + (collection && path !== '' ? '/' : '');
    const file = files[path];
    const ok = collection
      ? `<${p}:resourcetype><${p}:collection/></${p}:resourcetype>`
      : `<${p}:resourcetype/><${p}:getcontentlength>${new TextEncoder().encode(file?.content ?? '').length}</${p}:getcontentlength>` +
        `<${p}:getetag>${file?.etag.replace(/"/g, '&quot;')}</${p}:getetag>` +
        `<${p}:getlastmodified>Mon, 28 Sep 2026 08:00:00 GMT</${p}:getlastmodified>`;
    const missing = collection ? `<${p}:propstat><${p}:prop><${p}:getetag/></${p}:prop><${p}:status>HTTP/1.1 404 Not Found</${p}:status></${p}:propstat>` : '';
    return `<${p}:response><${p}:href>${href.replace(/&/g, '&amp;')}</${p}:href><${p}:propstat><${p}:prop>${ok}</${p}:prop><${p}:status>HTTP/1.1 200 OK</${p}:status></${p}:propstat>${missing}</${p}:response>`;
  };

  const fetchFn: typeof fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const body = typeof init?.body === 'string' ? init.body : undefined;
    requests.push({ method, url, headers, ...(body !== undefined ? { body } : {}) });
    const rel = decodeURIComponent(new URL(url).pathname.slice(basePath.length)).replace(/\/$/, '');
    if (options.failing?.includes(rel)) return new Response('boom', { status: 500 });
    const dirs = dirsOf();

    if (method === 'PROPFIND') {
      const items: string[] = [];
      if (dirs.has(rel)) {
        items.push(response(rel, true));
        if (headers.Depth === '1') {
          for (const dir of dirs) if (dir !== '' && dir !== rel && dir.split('/').slice(0, -1).join('/') === rel) items.push(response(dir, true));
          for (const path of Object.keys(files)) if (path.split('/').slice(0, -1).join('/') === rel) items.push(response(path, false));
        }
      } else if (files[rel] !== undefined) {
        items.push(response(rel, false));
      } else {
        return new Response('', { status: 404 });
      }
      return new Response(`<?xml version="1.0"?>\n<${p}:multistatus xmlns:${p}="DAV:" xmlns:oc="http://owncloud.org/ns">${items.join('')}</${p}:multistatus>`, { status: 207 });
    }
    if (method === 'GET') {
      const file = files[rel];
      return file === undefined ? new Response('', { status: 404 }) : new Response(file.content);
    }
    if (method === 'MKCOL') return new Response('', { status: dirs.has(rel) ? 405 : 201 });
    if (method === 'PUT') {
      files[rel] = { content: new TextDecoder().decode(init?.body as Uint8Array), etag: '"new-etag"' };
      return new Response('', { status: 201 });
    }
    return new Response('', { status: 405 });
  };
  return { fetch: fetchFn, requests };
}

describe('WebDAVProvider', () => {
  const tree = () => ({
    'archives/été 2024/index.md': { content: '---\ntitle: T\n---\n', etag: '"e1"' },
    'archives/été 2024/media/01.jpg': { content: 'jpg', etag: 'W/"e2"' },
    'archives/été 2024/media/.DS_Store': { content: 'x', etag: '"e3"' },
    'archives/a&b/index.md': { content: 'amp', etag: '"e4"' },
    '_todo/draft.md': { content: 'x', etag: '"e5"' },
  });

  it('parcourt en PROPFIND Depth 1, décode les hrefs, exclut, rend x-etag brut (jamais un ETag faible), taille et date', async () => {
    const server = fakeDav(tree());
    const provider = new WebDAVProvider({ url: BASE, username: 'mathieu', password: 'pässword', fetch: server.fetch, ignore: ['_todo/'] });
    const listing = await provider.list();
    expect(listing.complete).toBe(true);
    expect(listing.entries).toEqual([
      { path: 'archives/a&b/index.md', kind: 'content', size: 3, hashes: { 'x-etag': '"e4"' }, modifiedAt: '2026-09-28T08:00:00.000Z' },
      { path: 'archives/été 2024/index.md', kind: 'content', size: 17, hashes: { 'x-etag': '"e1"' }, modifiedAt: '2026-09-28T08:00:00.000Z' },
      { path: 'archives/été 2024/media/01.jpg', kind: 'media', size: 3, modifiedAt: '2026-09-28T08:00:00.000Z' },
    ]);
    const propfinds = server.requests.filter((r) => r.method === 'PROPFIND');
    expect(propfinds.every((r) => r.headers.Depth === '1')).toBe(true);
    // `_todo/` n'est jamais parcouru.
    expect(propfinds.some((r) => r.url.includes('_todo'))).toBe(false);
    expect(propfinds[0]?.headers.Authorization).toBe(`Basic ${Buffer.from('mathieu:pässword').toString('base64')}`);
    expect(provider.capabilities).toMatchObject({ incrementalChanges: false, stableIdentity: false, remoteRead: true, hashAlgorithms: ['x-etag'] });
  });

  it('accepte un autre préfixe d\'espace de noms', async () => {
    const server = fakeDav({ 'a/index.md': { content: 'x', etag: '"1"' } }, { prefix: 'D' });
    const listing = await new WebDAVProvider({ url: BASE, fetch: server.fetch }).list();
    expect(listing.entries.map((e) => e.path)).toEqual(['a/index.md']);
    expect(server.requests[0]?.headers.Authorization).toBeUndefined();
  });

  it('une collection illisible rend le listing incomplet ; la racine illisible lève', async () => {
    const files = { 'a/index.md': { content: 'x', etag: '"1"' }, 'b/index.md': { content: 'y', etag: '"2"' } };
    const partial = await new WebDAVProvider({ url: BASE, fetch: fakeDav(files, { failing: ['b'] }).fetch }).list();
    expect(partial.complete).toBe(false);
    expect(partial.entries.map((e) => e.path)).toEqual(['a/index.md']);
    await expect(new WebDAVProvider({ url: BASE, fetch: fakeDav(files, { failing: [''] }).fetch }).list()).rejects.toBeInstanceOf(WebDAVError);
  });

  it('un fichier sans getcontentlength est écarté : listing incomplet, motif nommé', async () => {
    const server = fakeDav({ 'a/index.md': { content: 'x', etag: '"1"' }, 'a/sans-taille.jpg': { content: 'y', etag: '"2"' } });
    const fetchWithoutLength: typeof fetch = async (input, init) => {
      const response = await server.fetch(input, init);
      if (init?.method !== 'PROPFIND') return response;
      const xml = (await response.text()).replace(/(sans-taille\.jpg<\/d:href>.*?)<d:getcontentlength>\d+<\/d:getcontentlength>/s, '$1');
      return new Response(xml, { status: 207 });
    };
    const listing = await new WebDAVProvider({ url: BASE, fetch: fetchWithoutLength }).list();
    expect(listing.complete).toBe(false);
    expect(listing.entries.map((e) => e.path)).toEqual(['a/index.md']);
    expect(listing.problems).toEqual([{ path: 'a/sans-taille.jpg', reason: '`getcontentlength` absent ou invalide' }]);
  });

  it('identifiants dans l\'URL : authentification basic, jamais dans une erreur', async () => {
    const withCredentials = BASE.replace('https://', 'https://mathieu:s%C3%A9cret@');
    const server = fakeDav({ 'a/index.md': { content: 'x', etag: '"1"' } }, { failing: [''] });
    const provider = new WebDAVProvider({ url: withCredentials, fetch: server.fetch });
    const error = await provider.list().catch((e: WebDAVError) => e);
    expect(error).toBeInstanceOf(WebDAVError);
    // (« mathieu » figure aussi dans le chemin de la collection : on vise les identifiants.)
    expect(error.message).not.toContain('@');
    expect(error.message).not.toContain('cret');
    expect(server.requests[0]?.url).not.toContain('@');
    expect(server.requests[0]?.headers.Authorization).toBe(`Basic ${Buffer.from('mathieu:sécret').toString('base64')}`);
    // Et une URL construite ailleurs est expurgée à la construction de l'erreur.
    expect(new WebDAVError('GET', 'https://user:hunter2@dav.example.com/x', 404).message).toBe(
      '[hyperfocale] WebDAV GET https://dav.example.com/x : 404',
    );
  });

  it('read via GET, chemin encodé ; un chemin invalide est refusé', async () => {
    const server = fakeDav(tree());
    const provider = new WebDAVProvider({ url: BASE.replace(/\/$/, ''), fetch: server.fetch });
    expect(new TextDecoder().decode(await provider.read('archives/été 2024/media/01.jpg'))).toBe('jpg');
    expect(server.requests[0]?.url).toBe(`${BASE}archives/%C3%A9t%C3%A9%202024/media/01.jpg`);
    await expect(provider.read('archives/absent.md')).rejects.toMatchObject({ status: 404 });
    await expect(provider.read('../secret')).rejects.toThrow(/refusé/);
  });

  it('write : MKCOL des parents manquants, PUT, puis l\'ETag du serveur', async () => {
    const server = fakeDav({ 'a/index.md': { content: 'x', etag: '"1"' } });
    const provider = new WebDAVProvider({ url: BASE, fetch: server.fetch });
    const entry = await provider.write('a/neu/media/01.jpg', new TextEncoder().encode('pix'));
    expect(entry).toMatchObject({ path: 'a/neu/media/01.jpg', kind: 'media', size: 3, hashes: { 'x-etag': '"new-etag"' } });
    expect(server.requests.map((r) => `${r.method} ${decodeURIComponent(new URL(r.url).pathname.slice(new URL(BASE).pathname.length))}`)).toEqual([
      'MKCOL a/',
      'MKCOL a/neu/',
      'MKCOL a/neu/media/',
      'PUT a/neu/media/01.jpg',
      'PROPFIND a/neu/media/01.jpg',
    ]);
  });
});

// ─── Durcissement (SEC-007, #158) ────────────────────────────────────────────

describe('WebDAVProvider — transport et bornes', () => {
  const noFetch: typeof fetch = async () => new Response('', { status: 500 });
  const multistatus = (body: string) =>
    `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">${body}</d:multistatus>`;
  const dirResponse = `<d:response><d:href>/dav/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;

  it('refuse http:// hors boucle locale, sauf allowInsecureHttp', () => {
    expect(() => new WebDAVProvider({ url: 'http://dav.example.com/dav/', fetch: noFetch })).toThrow(/https/);
    expect(() => new WebDAVProvider({ url: 'http://dav.example.com/dav/', fetch: noFetch, allowInsecureHttp: true })).not.toThrow();
    expect(() => new WebDAVProvider({ url: 'ftp://dav.example.com/dav/', fetch: noFetch, allowInsecureHttp: true })).toThrow(/https/);
  });

  it.each(['http://localhost:8080/dav/', 'http://127.0.0.1/dav/', 'http://[::1]:3000/', 'http://dav.localhost/'])(
    'admet http:// en boucle locale : %s',
    (url) => {
      expect(() => new WebDAVProvider({ url, fetch: noFetch })).not.toThrow();
    },
  );

  it('des identifiants malformés dans l\'URL ne font pas lever le constructeur', () => {
    expect(() => new WebDAVProvider({ url: 'https://us%er:p%zz@dav.example.com/dav/', fetch: noFetch })).not.toThrow();
  });

  it('une référence numérique hors Unicode (&#x110000;) ne fait pas lever le listing', async () => {
    const file = `<d:response><d:href>/dav/a%26%23x110000%3B.md</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>3</d:getcontentlength></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
    const hostile = `<d:response><d:href>/dav/&#x110000;&#xD800;x.md</d:href><d:propstat><d:prop><d:resourcetype/><d:getcontentlength>3</d:getcontentlength></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
    const provider = new WebDAVProvider({
      url: 'https://dav.example.com/dav/',
      fetch: async () => new Response(multistatus(dirResponse + file + hostile), { status: 207 }),
    });
    await expect(provider.list()).resolves.toBeDefined();
  });

  it('un listing plus gros que maxListingBytes est refusé', async () => {
    const provider = new WebDAVProvider({
      url: 'https://dav.example.com/dav/',
      maxListingBytes: 200,
      fetch: async () => new Response(multistatus(dirResponse + 'x'.repeat(500)), { status: 207 }),
    });
    await expect(provider.list()).rejects.toThrow(/trop volumineux/);
  });

  it('un fichier plus gros que maxFileBytes est refusé, qu\'il déclare sa taille ou non', async () => {
    const declared = new WebDAVProvider({
      url: 'https://dav.example.com/dav/',
      maxFileBytes: 10,
      fetch: async () => new Response('x'.repeat(50), { headers: { 'content-length': '50' } }),
    });
    await expect(declared.read('a.bin')).rejects.toThrow(/trop volumineux/);

    const stream = new WebDAVProvider({
      url: 'https://dav.example.com/dav/',
      maxFileBytes: 10,
      fetch: async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode('x'.repeat(50)));
              controller.close();
            },
          }),
        ),
    });
    await expect(stream.read('a.bin')).rejects.toThrow(/trop volumineux/);

    const small = new WebDAVProvider({
      url: 'https://dav.example.com/dav/',
      maxFileBytes: 10,
      fetch: async () => new Response('petit'),
    });
    expect(new TextDecoder().decode(await small.read('a.bin'))).toBe('petit');
  });

  it('un serveur qui ne répond pas est interrompu par timeoutMs', async () => {
    const hanging: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason ?? new Error('abort')));
      });
    const provider = new WebDAVProvider({ url: 'https://dav.example.com/dav/', fetch: hanging, timeoutMs: 30 });
    await expect(provider.list()).rejects.toBeDefined();
  });

  it('le signal de l\'appelant reste honoré avec le délai par défaut', async () => {
    const hanging: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('annulé')));
      });
    const provider = new WebDAVProvider({ url: 'https://dav.example.com/dav/', fetch: hanging });
    const controller = new AbortController();
    const pending = provider.read('a.bin', { signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toThrow(/annulé/);
  });
});

describe('WebDAVProvider — parseur XML linéaire (#158, PERF-012)', () => {
  const multistatus = (body: string, prolog = '') =>
    `<?xml version="1.0"?>${prolog}<d:multistatus xmlns:d="DAV:">${body}</d:multistatus>`;
  const dirResponse = `<d:response><d:href>/dav/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
  const providerFor = (body: string) =>
    new WebDAVProvider({
      url: 'https://dav.example.com/dav/',
      timeoutMs: 0,
      maxListingBytes: 64 * 1024 * 1024,
      fetch: async () => new Response(body, { status: 207 }),
    });

  // Le tokenizer précédent mettait 15 s sur 8 Ko de `<!--` non fermés, plus d'une minute
  // sur 20 Ko. La réponse hostile ne se referme pas : un `>` final laisserait l'ancienne
  // expression tout avaler comme une seule balise, en temps linéaire. Avec elle, ce test
  // ne se termine pas : l'expression est synchrone, le délai de vitest ne peut l'interrompre.
  it.each([
    ['commentaires', '<!--'],
    ['instructions de traitement', '<?pi '],
    ['sections CDATA', '<![CDATA['],
    ['déclarations', '<!X '],
    ['balises sans `>`', '<d:response '],
  ])('%s jamais fermés : rendus en temps linéaire, sans lever', async (_label, fragment) => {
    const hostile = `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">${dirResponse}${fragment.repeat(20_000)}`;
    const start = performance.now();
    await expect(providerFor(hostile).list()).resolves.toBeDefined();
    expect(performance.now() - start).toBeLessThan(2_000);
  }, 20_000);

  it('une imbrication hors de toute mesure est refusée, sans parcours quadratique', async () => {
    const start = performance.now();
    await expect(providerFor(multistatus('<a>'.repeat(100_000))).list()).rejects.toThrow(/trop profonde/);
    expect(performance.now() - start).toBeLessThan(10_000);
  }, 20_000);

  it('des balises fermantes qui ne correspondent à rien ne parcourent pas la pile à chaque fois', async () => {
    const start = performance.now();
    await expect(providerFor(multistatus('<a>'.repeat(200) + '</b>'.repeat(300_000))).list()).resolves.toBeDefined();
    expect(performance.now() - start).toBeLessThan(10_000);
  }, 20_000);

  it('lit toujours ce qu\'un serveur réel envoie : prologue, DOCTYPE, commentaire, CDATA, balise autofermante avec espace', async () => {
    const file =
      `<!-- une note du serveur --><?cache ttl=0?>` +
      `<d:response><d:href><![CDATA[/dav/a.md]]></d:href><d:propstat><d:prop>` +
      `<d:resourcetype /><d:getcontentlength>3</d:getcontentlength><d:getetag foo="a/b">"e1"</d:getetag>` +
      `</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
    const body = multistatus(dirResponse + file, '<!DOCTYPE multistatus>');
    const listing = await providerFor(body).list();
    expect(listing.entries.map((entry) => entry.path)).toEqual(['a.md']);
    expect(listing.entries[0]?.size).toBe(3);
    expect(listing.entries[0]?.hashes).toEqual({ 'x-etag': '"e1"' });
  });
});

/** Serveur HTTP local ; rend son port et de quoi l'arrêter. */
async function listen(server: Server) {
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return {
    port: (server.address() as AddressInfo).port,
    close: () => new Promise<void>((done) => { server.closeAllConnections(); server.close(() => done()); }),
  };
}

describe('WebDAVProvider — redirection vers un autre hôte', () => {
  // Le vrai `fetch` de Node, pas un faux : c'est lui qui retire `Authorization`.
  // Autre hôte, puis même hôte sur un autre port.
  it.each([301, 302, 303, 307, 308].flatMap((status) => [[status, 'localhost'], [status, '127.0.0.1']] as const))('%i vers %s : les identifiants ne suivent ni PROPFIND, ni GET, ni MKCOL, ni PUT', async (status, host) => {
    const elsewhere: IncomingHttpHeaders[] = [];
    const other = await listen(
      createServer((req, res) => {
        elsewhere.push(req.headers);
        res.writeHead(401).end();
      }),
    );
    const origin: IncomingHttpHeaders[] = [];
    const first = await listen(
      createServer((req, res) => {
        origin.push(req.headers);
        res.writeHead(status, { Location: `http://${host}:${other.port}${req.url}` }).end();
      }),
    );
    try {
      const provider = new WebDAVProvider({ url: `http://127.0.0.1:${first.port}/dav/`, username: 'u', password: 'secret' });
      await expect(provider.list()).rejects.toThrow(WebDAVError);
      await expect(provider.read('a.md')).rejects.toThrow(WebDAVError);
      await expect(provider.write('a.md', new Uint8Array([1]))).rejects.toThrow(WebDAVError);
      await expect(provider.write('d/a.md', new Uint8Array([1]))).rejects.toThrow(WebDAVError);
      expect(origin.every((headers) => headers.authorization !== undefined)).toBe(true);
      expect(elsewhere.length).toBe(4);
      expect(elsewhere.filter((headers) => headers.authorization !== undefined)).toEqual([]);
    } finally {
      await first.close();
      await other.close();
    }
  });
});

describe('kDriveWebDAVUrl', () => {
  it('compose l\'hôte du kDrive et encode le dossier', () => {
    expect(kDriveWebDAVUrl({ driveId: 123456, folder: '/Common documents/Été #1/' })).toBe(
      'https://123456.connect.kdrive.infomaniak.com/Common%20documents/%C3%89t%C3%A9%20%231/',
    );
    expect(kDriveWebDAVUrl({ driveId: '42' })).toBe('https://42.connect.kdrive.infomaniak.com/');
  });

  it.each(['', 'abc', '12.evil.com', '1/2', '-1'])('refuse le driveId « %s »', (driveId) => {
    expect(() => kDriveWebDAVUrl({ driveId, folder: 'a' })).toThrow(/driveId/);
  });

  it.each(['..', 'a/../b', './a', 'a//b', 'a\\b', 'a\nb'])('refuse le dossier « %s »', (folder) => {
    expect(() => kDriveWebDAVUrl({ driveId: 1, folder })).toThrow(/dossier refusé/);
  });
});

describe('WebDAVProvider — redirections et refus', () => {
  const multistatus = (responses: string) => new Response(`<d:multistatus xmlns:d="DAV:">${responses}</d:multistatus>`, { status: 207 });
  const self = (href: string) =>
    `<d:response><d:href>${href}</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
  const denied = (href: string) => `<d:response><d:href>${href}</d:href><d:status>HTTP/1.1 403 Forbidden</d:status></d:response>`;

  it('suit une redirection de même origine avec les identifiants, sans laisser `fetch` la suivre', async () => {
    const seen: Array<{ url: string; redirect: RequestInit['redirect']; auth: boolean }> = [];
    const fetchFn: typeof fetch = async (input, init) => {
      const url = String(input);
      seen.push({ url, redirect: init?.redirect, auth: 'Authorization' in (init?.headers as Record<string, string>) });
      if (url.endsWith('/dav/a.md')) return new Response(null, { status: 302, headers: { Location: '/autre/a.md' } });
      if (url.endsWith('/autre/a.md')) return new Response(null, { status: 302, headers: { Location: 'https://cdn.example.net/a.md' } });
      return new Response('ok');
    };
    const provider = new WebDAVProvider({ url: 'https://h.example/dav/', username: 'u', password: 'p', fetch: fetchFn });
    expect(new TextDecoder().decode(await provider.read('a.md'))).toBe('ok');
    expect(seen).toEqual([
      { url: 'https://h.example/dav/a.md', redirect: 'manual', auth: true },
      { url: 'https://h.example/autre/a.md', redirect: 'manual', auth: true },
      { url: 'https://cdn.example.net/a.md', redirect: 'manual', auth: false },
    ]);
  });

  it('une redirection en boucle lève', async () => {
    const fetchFn: typeof fetch = async (input) => new Response(null, { status: 307, headers: { Location: String(input) } });
    await expect(new WebDAVProvider({ url: 'https://h.example/dav/', fetch: fetchFn }).read('a.md')).rejects.toBeInstanceOf(WebDAVError);
  });

  it('un refus en statut d\'une réponse 207 rend le listing incomplet ; sur la racine, il lève', async () => {
    const fetchFn: typeof fetch = async (input) =>
      String(input).endsWith('/dav/') ? multistatus(self('/dav/') + self('/dav/b/')) : multistatus(denied('/dav/b/'));
    const listing = await new WebDAVProvider({ url: 'https://h.example/dav/', fetch: fetchFn }).list();
    expect(listing.complete).toBe(false);
    expect(listing.problems?.map((p) => p.path)).toEqual(['b']);
    await expect(
      new WebDAVProvider({ url: 'https://h.example/dav/', fetch: async () => multistatus(denied('/dav/')) }).list(),
    ).rejects.toBeInstanceOf(WebDAVError);
  });
});
