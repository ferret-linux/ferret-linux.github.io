const REPOS = {
  pkgs:  { label: 'reynard-pkgs',  wordmark: 'Packages repository', repoFile: 'reynard-pkgs.repo' },
  kmods: { label: 'reynard-kmods', wordmark: 'Kernel module repository', repoFile: 'reynard-kmods.repo' },
};

let activeRepo = 'pkgs';
let loadSeq = 0;
const cache = {};

const $ = id => document.getElementById(id);

function syncRepoHeader(repo) {
  const info = REPOS[repo];
  const wordmark = $('navbar-repo-name');
  const repoCmd = $('repo-cmd');
  if (wordmark) wordmark.textContent = info.wordmark;
  if (repoCmd) repoCmd.textContent = `sudo curl -fsSLo /etc/yum.repos.d/${info.repoFile} https://reynard-linux.github.io/repo/${info.repoFile}`;
}

function switchRepo(repo) {
  if (!Object.hasOwn(REPOS, repo)) repo = 'pkgs';
  activeRepo = repo;

  const repoSelect = $('repo-select');
  if (repoSelect) repoSelect.value = repo;
  syncRepoHeader(repo);

  loadRepo(repo);
}

// ── Load & parse repodata ────────────────────────────────
async function loadRepo(repo) {
  const seq = ++loadSeq;
  const list = $('pkg-list');
  $('stat-total').closest('.stats').hidden = false;
  if (cache[repo]) { updateStats(repo, cache[repo]); renderPackages(); return; }

  list.innerHTML = stateBox(`Loading ${REPOS[repo].label}…`, 'Fetching repodata');

  try {
    const base = `${repo}/x86_64/repodata/`;

    // Step 1: find real primary filename from repomd.xml
    const repomdRes = await fetch(base + 'repomd.xml');
    if (!repomdRes.ok) throw new Error('HTTP ' + repomdRes.status);
    const repomdDoc = new DOMParser().parseFromString(await repomdRes.text(), 'application/xml');
    if (seq !== loadSeq || repo !== activeRepo) return;
    const primaryHref = [...repomdDoc.querySelectorAll('data')]
      .find(el => el.getAttribute('type') === 'primary')
      ?.querySelector('location')?.getAttribute('href');
    if (!primaryHref) throw new Error('primary not found in repomd.xml');

    // Step 2: fetch & decompress primary.xml(.gz|.zst)
    const file = primaryHref.split('/').pop();
    const res = await fetch(base + file);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const xml = await decompress(await res.arrayBuffer(), file);
    if (seq !== loadSeq || repo !== activeRepo) return;

    cache[repo] = parseXml(xml);
    updateStats(repo, cache[repo]);
    renderPackages();
  } catch (err) {
    if (seq !== loadSeq || repo !== activeRepo) return;
    $('stat-total').closest('.stats').hidden = true;
    const recovery = err.unsupported
      ? 'Open this page in a current version of Chrome or Firefox, or browse'
      : 'Check your connection and reload, or browse';
    list.innerHTML = stateBox('Couldn\'t load the package list', `${esc(err.message)}. ${recovery} <a href="https://github.com/reynard-linux/packages">the packages repo on GitHub</a>.`);
  }
}

// ── Decompress repodata ─────────────────────────────────
async function decompress(buf, file) {
  if (file.endsWith('.xml')) return new TextDecoder().decode(buf);
  const format = file.endsWith('.zst') ? 'zstd' : 'gzip';
  let ds;
  try { ds = new DecompressionStream(format); }
  catch {
    if (format !== 'zstd') throw Object.assign(new Error(`This browser can't read ${format}-compressed repodata`), { unsupported: true });
    // no native zstd (Firefox, older Chromium): fall back to the vendored pure-JS decoder
    await loadScript('vendor/fzstd.js');
    return new TextDecoder().decode(fzstd.decompress(new Uint8Array(buf)));
  }
  const writer = ds.writable.getWriter();
  writer.write(new Uint8Array(buf));
  writer.close();
  const chunks = [];
  for (const reader = ds.readable.getReader();;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  const out = new Uint8Array(chunks.reduce((s, c) => s + c.length, 0));
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.length; }
  return new TextDecoder().decode(out);
}

// ── Parse primary.xml ────────────────────────────────────
function parseXml(xml) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  return [...doc.querySelectorAll('package[type="rpm"]')].map(el => {
    const ver = el.querySelector('version');
    const loc = el.querySelector('location');
    const href = loc?.getAttribute('href') || '';
    const xmlBase = loc?.getAttribute('xml:base') || '';
    return {
      name:    el.querySelector('name')?.textContent    || '',
      arch:    el.querySelector('arch')?.textContent    || '',
      version: ver ? `${ver.getAttribute('ver')}-${ver.getAttribute('rel')}` : '',
      summary: el.querySelector('summary')?.textContent || '',
      size:    parseInt(el.querySelector('size')?.getAttribute('package') || 0),
      time:    parseInt(el.querySelector('time')?.getAttribute('file')    || 0),
      dlUrl:   xmlBase ? xmlBase + href : href,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

// ── Stats ────────────────────────────────────────────────
function updateStats(repo, pkgs, shown = pkgs.length) {
  $('stat-repo').textContent = REPOS[repo].label;
  $('stat-total').textContent = shown === pkgs.length ? `${pkgs.length}` : `${shown} of ${pkgs.length}`;
  const newest = pkgs.reduce((m, p) => p.time > m ? p.time : m, 0);
  $('stat-updated').textContent = newest ? new Date(newest * 1000).toISOString().slice(0, 10) : '—';
}

// ── Render ───────────────────────────────────────────────
function renderPackages() {
  const list  = $('pkg-list');
  const query = $('search-input').value.toLowerCase().trim();
  const sort  = $('sort-select').value;
  const pkgs  = cache[activeRepo];
  if (!pkgs) return;

  let out = pkgs.filter(p =>
    p.name.toLowerCase().includes(query) || p.summary.toLowerCase().includes(query)
  );

  const sorters = {
    size:    (a, b) => b.size - a.size || a.name.localeCompare(b.name),
    name:    (a, b) => a.name.localeCompare(b.name),
    version: (a, b) => a.version.localeCompare(b.version, undefined, { numeric: true, sensitivity: 'base' }) || a.name.localeCompare(b.name),
  };
  if (sorters[sort]) out.sort(sorters[sort]);
  updateStats(activeRepo, pkgs, out.length);

  if (!out.length) {
    list.innerHTML = `<div class="state-row"><p><b>No packages match</b>Nothing in ${REPOS[activeRepo].label} matches “${esc(query)}”.</p><button type="button" class="mini" data-clear-search style="margin-top:var(--s4)">Clear search</button></div>`;
    return;
  }

  list.innerHTML = `<table class="pkgs"><thead><tr><th scope="col">Package</th><th scope="col">Version</th><th scope="col" class="hide-sm">Arch</th><th scope="col" class="hide-sm">Size</th><th scope="col" class="act"><span class="vh">Download</span></th></tr></thead><tbody>` + out.map(p => `
    <tr>
      <td class="n"><code>${esc(p.name)}</code>${p.summary ? `<small>${esc(p.summary)}</small>` : ''}</td>
      <td class="num">${esc(p.version)}</td>
      <td class="num hide-sm">${esc(p.arch)}</td>
      <td class="num hide-sm">${fmtSize(p.size)}</td>
      <td class="act">${p.dlUrl ? `<a class="mini" href="${esc(p.dlUrl)}" download><i class="i i-down" aria-hidden="true"></i>.rpm</a>` : ''}</td>
    </tr>`).join('') + '</tbody></table>';
}

// ── Helpers ──────────────────────────────────────────────
const loadScript = src => new Promise((ok, fail) => {
  const s = Object.assign(document.createElement('script'), { src, onload: ok });
  s.onerror = () => fail(new Error(`Couldn't load ${src}`));
  document.head.append(s);
});
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const stateBox = (title, msg) => `<p class="state-row"><b>${title}</b>${msg}</p>`;
const fmtSize = b => !b ? '' : b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : b >= 1024 ? (b / 1024).toFixed(0) + ' KB' : b + ' B';

// ── Boot ─────────────────────────────────────────────────
const initialRepo = new URLSearchParams(window.location.search).get('repo');
if (initialRepo && Object.hasOwn(REPOS, initialRepo)) {
  activeRepo = initialRepo;
  const repoSelect = $('repo-select');
  if (repoSelect) repoSelect.value = initialRepo;
}
syncRepoHeader(activeRepo);
loadRepo(activeRepo);

$('search-input')?.addEventListener('input', renderPackages);
$('sort-select')?.addEventListener('change', renderPackages);
$('repo-select')?.addEventListener('change', e => switchRepo(e.target.value));
$('pkg-list')?.addEventListener('click', (e) => {
  if (!e.target.closest('[data-clear-search]')) return;
  const search = $('search-input');
  if (search) { search.value = ''; search.focus(); }
  renderPackages();
});