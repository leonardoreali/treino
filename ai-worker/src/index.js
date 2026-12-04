const APP_ORIGIN = 'https://leonardoreali.github.io';
const SYSTEM = 'Você é o coach de treino do app Nina Calisthenics. Responda em português brasileiro, de forma clara e concisa. Ajude a organizar treinos, explicar exercícios e sugerir progressões graduais. Não invente dados do usuário nem afirme que alterou o app ou a rotina. Não diagnostique lesões nem dê recomendações médicas; se houver dor, lesão ou condição de saúde, oriente a pessoa a procurar profissional qualificado. Considere apenas as informações fornecidas na conversa. Não peça nome completo, endereço, contatos ou outros dados pessoais. Suas sugestões são educativas e a pessoa decide se as aplica.';
const PLAN_SYSTEM = 'Você é um programador de treinos de calistenia. Gere uma rotina em português usando SOMENTE os exerciseId fornecidos no catálogo. Respeite a divisão, categoria, nível e equipamento disponível. Se Muay Thai estiver ativo, use apenas movimentos de luta que existam no catálogo e limite o volume para preservar a recuperação. Use o histórico para manter exercícios com progresso e ajustar séries/repetições; reduza ou mantenha o estímulo se houver queda de desempenho ou esforço alto. Inclua descanso semanal razoável, não prescreva até a falha para iniciantes e não invente exercícios. Não diagnostique condições médicas. Retorne apenas JSON válido no schema solicitado, sem markdown.';
const GOOGLE_KEYS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const GOOGLE_KEYS_CACHE = new Request(GOOGLE_KEYS_URL);
let cachedKeys;

function reply(body, status, origin = APP_ORIGIN) {
  return new Response(JSON.stringify(body), { status, headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Vary': 'Origin',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  } });
}

function decodePart(value) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(normalized + '='.repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
function decodeJson(value) { return JSON.parse(new TextDecoder().decode(decodePart(value))); }
async function googleKeys(forceRefresh = false) {
  if (!forceRefresh && cachedKeys && cachedKeys.until > Date.now()) return cachedKeys.keys;
  const cache = caches.default;
  let response = !forceRefresh ? await cache.match(GOOGLE_KEYS_CACHE) : null;
  if (!response) {
    response = await fetch(GOOGLE_KEYS_URL);
    if (!response.ok) throw new Error('Google signing keys unavailable');
    await cache.put(GOOGLE_KEYS_CACHE, response.clone());
  }
  const body = await response.json();
  const cacheControl = response.headers.get('Cache-Control') || '';
  const maxAge = +(cacheControl.match(/max-age=(\d+)/i) || [])[1] || 300;
  cachedKeys = { keys: body.keys || [], until: Date.now() + Math.max(60, maxAge - 30) * 1000 };
  return cachedKeys.keys;
}
async function verifyGoogleToken(token, env) {
  if (typeof token !== 'string' || token.length > 5000) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  let header, claims;
  try { header = decodeJson(parts[0]); claims = decodeJson(parts[1]); } catch { return null; }
  if (header.alg !== 'RS256' || !header.kid || claims.aud !== env.GOOGLE_CLIENT_ID || !['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss) || !claims.sub || !claims.exp || claims.exp <= Math.floor(Date.now() / 1000) || claims.iat > Math.floor(Date.now() / 1000) + 60) return null;
  let keys = await googleKeys();
  let jwk = keys.find(k => k.kid === header.kid && k.alg === 'RS256' && k.use === 'sig');
  if (!jwk) { keys = await googleKeys(true); jwk = keys.find(k => k.kid === header.kid && k.alg === 'RS256' && k.use === 'sig'); }
  if (!jwk) return null;
  try {
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const signed = new TextEncoder().encode(parts[0] + '.' + parts[1]);
    const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, decodePart(parts[2]), signed);
    if (!valid) return null;
  } catch { return null; }
  const allowedEmail = String(env.GOOGLE_ALLOWED_EMAIL || '').trim().toLowerCase();
  if (!allowedEmail || claims.email_verified !== true || String(claims.email || '').toLowerCase() !== allowedEmail) return null;
  return claims;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    if (origin !== APP_ORIGIN) return new Response('Forbidden', { status: 403 });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: {
      'Access-Control-Allow-Origin': APP_ORIGIN,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
    } });
    const url = new URL(request.url);
    if (!['/chat', '/session', '/generate'].includes(url.pathname) || request.method !== 'POST') return reply({ error: 'Rota não encontrada.' }, 404);
    if (!env.GEMINI_API_KEY || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_ALLOWED_EMAIL) return reply({ error: 'O Worker ainda não está configurado.' }, 503);
    const bearer = (request.headers.get('Authorization') || '').match(/^Bearer (.+)$/i);
    let identity = null;
    try { identity = bearer && await verifyGoogleToken(bearer[1], env); }
    catch { return reply({ error: 'Não foi possível validar a sessão Google agora. Tente novamente.' }, 503); }
    if (!identity) return reply({ error: 'Conta Google não autorizada ou sessão expirada. Entre novamente com a conta permitida.' }, 401);
    const { success } = await env.AI_LIMITER.limit({ key: identity.sub });
    if (!success) return reply({ error: 'Limite de 10 pedidos por minuto atingido. Aguarde um pouco.' }, 429);
    if (url.pathname === '/session') return reply({ ok: true }, 200);
    if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') return reply({ error: 'Formato inválido.' }, 415);
    if (+request.headers.get('Content-Length') > 50000) return reply({ error: 'Pedido muito grande.' }, 413);

    let data;
    try {
      const raw = await request.text();
      if (raw.length > 50000) return reply({ error: 'Pedido muito grande.' }, 413);
      data = JSON.parse(raw);
    } catch { return reply({ error: 'Pedido JSON inválido.' }, 400); }
    if (url.pathname === '/generate') {
      const p = data.profile && typeof data.profile === 'object' ? data.profile : {};
      const profile = { goal: String(p.goal || 'saude').slice(0, 24), level: Math.max(1, Math.min(4, +p.level || 1)), days: Math.max(2, Math.min(6, +p.days || 3)), time: Math.max(20, Math.min(90, +p.time || 45)), split: String(p.split || 'auto').slice(0, 16), flexGoal: String(p.flexGoal || 'alongar').slice(0, 16), muaythai: !!p.muaythai, equipment: Array.isArray(p.equipment) ? p.equipment.slice(0, 30).map(x => String(x).slice(0, 32)) : [] };
      const exercises = Array.isArray(data.exercises) ? data.exercises.slice(0, 120).filter(x => x && /^[a-z0-9-]{1,64}$/i.test(x.id) && typeof x.name === 'string').map(x => ({ id: x.id, name: x.name.slice(0, 80), category: String(x.category || '').slice(0, 24), level: Math.max(1, Math.min(5, +x.level || 1)), equipment: Array.isArray(x.equipment) ? x.equipment.slice(0, 8).map(q => String(q).slice(0, 32)) : [] })) : [];
      const history = Array.isArray(data.history) ? data.history.slice(0, 16).map(l => ({ weeksAgo: Math.max(0, Math.min(52, +l.weeksAgo || 0)), completion: Math.max(0, Math.min(100, +l.completion || 0)), rpe: Math.max(0, Math.min(10, +l.rpe || 0)), items: Array.isArray(l.items) ? l.items.slice(0, 10).filter(i => i && exercises.some(x => x.id === i.id)).map(i => ({ id: i.id, unit: ['reps', 's', 'min'].includes(i.unit) ? i.unit : 'reps', sets: Array.isArray(i.sets) ? i.sets.slice(0, 8).map(n => Math.max(0, Math.min(300, +n || 0))) : [], kg: Array.isArray(i.kg) ? i.kg.slice(0, 8).map(n => Math.max(0, Math.min(300, +n || 0))) : [] })) : [] })) : [];
      if (!exercises.length) return reply({ error: 'Não encontrei exercícios compatíveis no catálogo.' }, 400);
      const prompt = 'Crie um programa de ' + profile.days + ' sessões por semana. Retorne JSON com este formato: {"name":"...","rounds":8,"rationale":"...","sessions":[{"name":"...","focus":"...","items":[{"exerciseId":"id do catálogo","sets":3,"min":8,"max":12,"unit":"reps","side":false,"rest":90}]}]}. Use de 3 a 7 exercícios por sessão e no máximo 6 sessões. Não inclua dados pessoais nem saúde. Dados permitidos: ' + JSON.stringify({ profile, history, exercises });
      try {
        const upstream = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY }, body: JSON.stringify({ systemInstruction: { parts: [{ text: PLAN_SYSTEM }] }, contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 3500, temperature: 0.35 } }) });
        const result = await upstream.json().catch(() => ({}));
        if (!upstream.ok) return reply({ error: upstream.status === 429 ? 'A cota gratuita do Gemini foi atingida por enquanto. Tente mais tarde.' : 'O Gemini não conseguiu criar o treino agora.' }, upstream.status === 429 ? 429 : 502);
        const rawPlan = result.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
        let plan; try { plan = JSON.parse(rawPlan); } catch { return reply({ error: 'A IA retornou um formato que não consegui validar. Tente novamente.' }, 502); }
        const allowed = new Map(exercises.map(x => [x.id, x]));
        if (!Array.isArray(plan.sessions) || !plan.sessions.length || plan.sessions.length > 6) return reply({ error: 'A IA retornou uma rotina incompleta.' }, 502);
        plan.sessions = plan.sessions.map(s => ({ name: String(s.name || 'Sessão').slice(0, 60), focus: String(s.focus || '').slice(0, 100), items: (Array.isArray(s.items) ? s.items : []).slice(0, 7).filter(i => allowed.has(i.exerciseId)).map(i => ({ exerciseId: i.exerciseId, sets: Math.max(1, Math.min(6, +i.sets || 3)), min: Math.max(1, Math.min(300, +i.min || 8)), max: Math.max(1, Math.min(300, +i.max || +i.min || 8)), unit: ['reps', 's', 'min'].includes(i.unit) ? i.unit : 'reps', side: !!i.side, rest: Math.max(30, Math.min(300, +i.rest || 90)) })) })).filter(s => s.items.length >= 2);
        if (!plan.sessions.length) return reply({ error: 'A IA escolheu exercícios inválidos. Tente novamente.' }, 502);
        plan.rounds = Math.max(4, Math.min(16, +plan.rounds || 8)); plan.rationale = String(plan.rationale || 'Rotina montada com base no perfil, no catálogo disponível e no seu histórico recente.').slice(0, 600);
        return reply({ plan }, 200);
      } catch { return reply({ error: 'Não foi possível conectar ao Gemini agora.' }, 502); }
    }
    const message = typeof data.message === 'string' ? data.message.trim() : '';
    if (!message || message.length > 1500) return reply({ error: 'A mensagem deve ter entre 1 e 1.500 caracteres.' }, 400);
    const history = Array.isArray(data.history) ? data.history.slice(-6).filter(m => m && ['user', 'model'].includes(m.role) && typeof m.text === 'string').map(m => ({ role: m.role, parts: [{ text: m.text.slice(0, 1500) }] })) : [];
    const contents = [...history, { role: 'user', parts: [{ text: message }] }];
    try {
      const upstream = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: SYSTEM }] }, contents, generationConfig: { maxOutputTokens: 512, temperature: 0.5 } }),
      });
      const result = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        const status = upstream.status === 429 ? 429 : 502;
        return reply({ error: status === 429 ? 'A cota gratuita do Gemini foi atingida por enquanto. Tente mais tarde.' : 'O Gemini não conseguiu responder agora. Tente novamente em alguns minutos.' }, status);
      }
      const text = result.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
      if (!text) return reply({ error: 'O Gemini não retornou uma resposta de texto.' }, 502);
      return reply({ text }, 200);
    } catch {
      return reply({ error: 'Não foi possível conectar ao Gemini agora.' }, 502);
    }
  },
};
