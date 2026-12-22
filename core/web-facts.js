'use strict';
// “Soru sor” için internetten kısa bilgi: Türkçe Vikipedi’nin herkese açık arama hizmeti (ücretsiz, anahtar gerekmez).
// Yalnızca sorunun anahtar sözcükleri gönderilir. Ulaşılamazsa boş liste döner; soru yine cevaplanır.
const API = 'https://tr.wikipedia.org/w/api.php';
const STOP = new Set(('ve veya ya da ile de ki mi mı mu mü ne neden niçin niye nasıl nedir neydi kim kimdir kimdi kimin kime hangi hangisi hangileri nerede nereye nereden neresi kaç kaçıncı zaman ' +
  'bir bu şu o bunu şunu onu bunun onun için gibi kadar göre daha en çok az var yok mıdır midir mudur müdür mıydı miydi muydu müydü idi ise olan olarak olur oldu olmuş olduğu ' +
  'bana bize sana size ben biz sen siz hakkında ilgili bilgi verir misin misiniz mısın mısınız musun müsün anlat anlatır söyle söyler acaba peki hocam lütfen şey demek denir eder etti yaptı yapar tane sonra önce').split(' '));
const words = (s) => String(s || '').toLocaleLowerCase('tr').replace(/[’'][a-zçğıöşüâîû]+/g, '').split(/[^0-9a-zçğıöşüâîû]+/).filter((w) => w.length > 1 && !STOP.has(w));
const stem = (w) => w.slice(0, 5);

async function getJson(fetchImpl, params, signal) {
  const r = await fetchImpl(API + '?' + new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', ...params }), {
    signal, headers: { 'User-Agent': 'SeminerAsistani/1.0 (masaustu egitim uygulamasi)', Accept: 'application/json' },
  });
  if (!r.ok) throw new Error('http ' + r.status);
  const j = await r.json();
  return ((j && j.query && j.query.pages) || []).filter((p) => p && typeof p.title === 'string').sort((a, b) => (a.index || 99) - (b.index || 99));
}

// Uzun maddeden soruyla en ilgili paragraflar
function pick(text, keys, max) {
  const ps = String(text || '').split(/\n+/).map((x) => x.trim()).filter((x) => x.length > 60 && !/^=+/.test(x));
  const sc = ps.map((p, i) => { const l = p.toLocaleLowerCase('tr'); return [keys.reduce((n, k) => n + (l.includes(stem(k)) ? 1 : 0), 0) + (i === 0 ? 0.5 : 0), i]; }).filter((x) => x[0] > 0).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  const keep = []; let n = 0;
  for (const [, i] of sc) { if (n >= max) break; keep.push(i); n += ps[i].length; }
  return keep.sort((a, b) => a - b).map((i) => ps[i]).join('\n').slice(0, max);
}

// → [{title, text}] (en çok 4 madde, toplam yaklaşık 9 bin karakter)
async function webFacts(question, topic, fetchImpl, timeoutMs) {
  const q = [...new Set(words(String(question || '').slice(0, 400)))].slice(0, 8), t = [...new Set(words(String(topic || '').slice(0, 150)))].slice(0, 6);
  if (!q.length && !t.length) return [];
  const ac = new AbortController(), tm = setTimeout(() => ac.abort(), timeoutMs || 7000);
  const intro = (s, n) => getJson(fetchImpl, { generator: 'search', gsrsearch: s, gsrlimit: String(n), gsrnamespace: '0', prop: 'extracts', exintro: '1', explaintext: '1', exlimit: String(n) }, ac.signal).catch(() => []);
  try {
    let hits = q.length ? await intro(q.join(' '), 3) : [];
    if (!hits.length && q.length > 1) hits = await intro(q.join(' OR '), 3);
    if (hits.length < 2 && t.length) hits = hits.concat(await intro(t.join(' '), 2));
    const seen = new Set(), out = [];
    hits = hits.filter((h) => !seen.has(h.title) && seen.add(h.title)).slice(0, 4);
    const keys = q.length ? q : t;
    // ilk iki maddenin tam metninden ilgili bölümler
    const full = await Promise.all(hits.slice(0, 2).map((h) => getJson(fetchImpl, { titles: h.title, prop: 'extracts', explaintext: '1', exlimit: '1', redirects: '1' }, ac.signal).then((p) => (p[0] && p[0].extract) || '').catch(() => '')));
    hits.forEach((h, i) => {
      const head = String(h.extract || '').replace(/\s+/g, ' ').trim().slice(0, 900), more = i < 2 ? pick(full[i], keys, 2400) : '';
      const text = (head + (more && !head.includes(more.slice(0, 80)) ? '\n' + more : '')).trim();
      if (text.length > 40) out.push({ title: h.title, text });
    });
    return out;
  } finally { clearTimeout(tm); }
}

module.exports = { webFacts, words };
