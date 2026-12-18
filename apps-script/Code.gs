/**
 * Apps Script de la planilla "Fin de Curso 2C.2026 (respuestas)".
 *
 * Cada vez que llega una respuesta del formulario, calcula las métricas
 * agregadas (sin datos personales ni texto libre) y publica data.json en
 * el repo de GitHub Pages. El sitio (index.html) lee ese archivo.
 *
 * Setup: ver apps-script/README.md
 */

const CONFIG = {
  sheetName: 'Respuestas de formulario 1',
  repo: 'agrojas/is2-metricas-cursada',
  branch: 'main',
  path: 'data.json',
};

// Índices de columna (0-based) en la hoja de respuestas.
const COL = {
  timestamp: 0,
  satMateria: 1,
  satTp: 2,
  temas: 3,
  dictado: 4,
  docentes: 5,
  tematica: 6,
  aporte: 7,
  dificultadTp: 8,
  carga: 9,
  fijacion: 10,
  dedPersonal: 11,
  dedCompaneros: 12,
  lenguajes: 13,
  infra: 14,
  frontend: 15,
  servicios: 16,
  experiencia: 21,
  materias: 22,
  base: 23,
  usoIa: 24,
  herramientasIa: 25,
  postulaDocente: 28,
  presencial: 30,
  tpIndividual: 31,
  dificultadTpInd: 32,
};

const DIMENSIONS = [
  'satMateria', 'satTp', 'temas', 'dictado', 'docentes', 'tematica', 'aporte',
  'dificultadTp', 'carga', 'fijacion', 'dedPersonal', 'dedCompaneros', 'usoIa', 'dificultadTpInd',
];

// Categorías multi-selección: label en el gráfico + regex sobre la respuesta.
const STACK = {
  ia: {
    col: 'herramientasIa',
    items: [
      ['Claude / Claude Code', /claude/],
      ['Gemini', /gemini/],
      ['GitHub Copilot', /copilot/],
      ['ChatGPT', /chatgpt/],
      ['OpenAI Codex', /codex/],
      ['OpenCode', /open ?code/],
      ['Figma Make', /figma/],
    ],
  },
  backend: {
    col: 'lenguajes',
    items: [
      ['Python', /python/],
      ['Go', /\bgo\b/],
      ['JS / TS', /javascript|typescript/],
      ['Java', /\bjava\b/],
      ['Elixir', /elixir/],
      ['Rust', /rust/],
      ['Kotlin', /kotlin/],
    ],
  },
  data: {
    col: 'servicios',
    items: [
      ['SQL relacional', /sql relacional/],
      ['MongoDB', /mongodb/],
      ['Message Queues', /message queues/],
      ['AI Providers', /ai providers/],
    ],
  },
  infra: {
    col: 'infra',
    items: [
      ['AWS', /\baws\b/],
      ['PaaS (Fly/Railway/Heroku/Render)', /fly\.io|railway|heroku|render/],
      ['GCP', /\bgcp\b/],
      ['Azure', /azure/],
    ],
  },
  frontend: {
    col: 'frontend',
    items: [
      ['React Native', /react native/],
      ['Expo', /expo/],
      ['ReactJS / Vite', /reactjs/],
      ['Next.js', /nextjs|next\.js/],
      ['Android Nativo', /android/],
    ],
  },
};

// ---------------------------------------------------------------------------
// Entradas
// ---------------------------------------------------------------------------

/** Trigger instalable "Al enviar formulario". */
function onFormSubmit() {
  publish();
}

/** Ejecutar a mano para forzar una actualización. */
function publish() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sheet = SpreadsheetApp.getActive().getSheetByName(CONFIG.sheetName);
    const values = sheet.getDataRange().getDisplayValues();
    const data = computeMetrics(values);
    pushToGitHub(JSON.stringify(data, null, 2) + '\n');
  } finally {
    lock.releaseLock();
  }
}

/** Ejecutar una vez para crear el trigger. */
function installTrigger() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'onFormSubmit')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('onFormSubmit')
    .forSpreadsheet(SpreadsheetApp.getActive())
    .onFormSubmit()
    .create();
}

// ---------------------------------------------------------------------------
// Cálculo (función pura: recibe la hoja como matriz de strings con header)
// ---------------------------------------------------------------------------

function computeMetrics(values) {
  const rows = values.slice(1).filter(r => String(r[COL.timestamp]).trim() !== '');
  const n = rows.length;
  const get = (r, key) => String(r[COL[key]] || '').trim();
  const lower = (r, key) => get(r, key).toLowerCase();
  const isYes = s => /^s[ií]/i.test(s);

  const dims = {};
  DIMENSIONS.forEach(key => {
    const nums = rows.map(r => get(r, key)).filter(v => v !== '').map(Number).filter(v => !isNaN(v));
    dims[key] = {
      avg: round2(nums.reduce((a, b) => a + b, 0) / nums.length),
      tens: nums.filter(v => v === 10).length,
      min: Math.min.apply(null, nums),
    };
  });

  const materiasNums = rows.map(r => Number(get(r, 'materias'))).filter(v => !isNaN(v) && v > 0);
  const freq = {};
  materiasNums.forEach(v => { freq[v] = (freq[v] || 0) + 1; });
  const mode = Number(Object.keys(freq).sort((a, b) => freq[b] - freq[a] || a - b)[0]);

  const yesNo = key => {
    const si = rows.filter(r => isYes(get(r, key))).length;
    return { si: si, no: n - si };
  };

  const exp = rows.map(r => lower(r, 'experiencia'));
  const work = {
    ft: exp.filter(s => /full time/.test(s)).length,
    pt: exp.filter(s => /part time/.test(s)).length,
    st: exp.filter(s => /no trabajo/.test(s)).length,
  };
  work.no = n - work.ft - work.pt - work.st;

  const stack = {};
  Object.keys(STACK).forEach(cat => {
    const def = STACK[cat];
    stack[cat] = def.items
      .map(([label, re]) => ({ label: label, count: rows.filter(r => re.test(lower(r, def.col))).length }))
      .sort((a, b) => b.count - a.count);
  });

  const dates = rows.map(r => get(r, 'timestamp').split(' ')[0]);
  const toKey = d => d.split('/').reverse().map(p => p.padStart(2, '0')).join('');
  dates.sort((a, b) => toKey(a).localeCompare(toKey(b)));

  return {
    n: n,
    period: { from: dates[0], to: dates[dates.length - 1] },
    dims: dims,
    materias: { avg: round2(materiasNums.reduce((a, b) => a + b, 0) / materiasNums.length), mode: mode },
    base: yesNo('base'),
    work: work,
    tpInd: yesNo('tpIndividual'),
    presencial: yesNo('presencial'),
    postulantes: rows.filter(r => isYes(get(r, 'postulaDocente'))).length,
    stack: stack,
  };
}

function round2(x) {
  return Math.round(x * 100) / 100;
}

// ---------------------------------------------------------------------------
// GitHub
// ---------------------------------------------------------------------------

function pushToGitHub(content) {
  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  if (!token) throw new Error('Falta la propiedad de script GITHUB_TOKEN');
  const url = 'https://api.github.com/repos/' + CONFIG.repo + '/contents/' + CONFIG.path;
  const headers = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' };

  const current = UrlFetchApp.fetch(url + '?ref=' + CONFIG.branch, { headers: headers, muteHttpExceptions: true });
  let sha = null;
  if (current.getResponseCode() === 200) {
    const body = JSON.parse(current.getContentText());
    sha = body.sha;
    const existing = Utilities.newBlob(Utilities.base64Decode(body.content.replace(/\n/g, ''))).getDataAsString('UTF-8');
    if (existing === content) return; // sin cambios
  } else if (current.getResponseCode() !== 404) {
    throw new Error('GitHub GET ' + current.getResponseCode() + ': ' + current.getContentText());
  }

  const payload = {
    message: 'data: actualizar métricas desde formulario',
    content: Utilities.base64Encode(content, Utilities.Charset.UTF_8),
    branch: CONFIG.branch,
  };
  if (sha) payload.sha = sha;

  const res = UrlFetchApp.fetch(url, {
    method: 'put',
    headers: headers,
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() >= 300) {
    throw new Error('GitHub PUT ' + res.getResponseCode() + ': ' + res.getContentText());
  }
}

// Permite testear computeMetrics con node.
if (typeof module !== 'undefined') module.exports = { computeMetrics };
