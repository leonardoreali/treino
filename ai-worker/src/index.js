const APP_ORIGIN = 'https://leonardoreali.github.io';
const SYSTEM = 'Você é o coach de treino do app Nina Calisthenics. Responda em português brasileiro, de forma clara e concisa. Ajude a organizar treinos, explicar exercícios e sugerir progressões graduais. Não invente dados do usuário nem afirme que alterou o app ou a rotina. Não diagnostique lesões nem dê recomendações médicas; se houver dor, lesão ou condição de saúde, oriente a pessoa a procurar profissional qualificado. Considere apenas as informações fornecidas na conversa. Não peça nome completo, endereço, contatos ou outros dados pessoais. Suas sugestões são educativas e a pessoa decide se as aplica.';

function reply(body, status, origin = APP_ORIGIN) {
  return new Response(JSON.stringify(body), { status, headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Nina-Client',
    'Vary': 'Origin',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  } });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    if (origin !== APP_ORIGIN) return new Response('Forbidden', { status: 403 });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: {
      'Access-Control-Allow-Origin': APP_ORIGIN,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Nina-Client',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
    } });
    const url = new URL(request.url);
    if (url.pathname !== '/chat' || request.method !== 'POST') return reply({ error: 'Rota não encontrada.' }, 404);
    if (!env.GEMINI_API_KEY) return reply({ error: 'O segredo GEMINI_API_KEY ainda não foi configurado no Worker.' }, 503);
    if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') return reply({ error: 'Formato inválido.' }, 415);
    const clientId = (request.headers.get('X-Nina-Client') || '').slice(0, 80);
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const { success } = await env.AI_LIMITER.limit({ key: `${ip}:${clientId}` });
    if (!success) return reply({ error: 'Limite de 10 pedidos por minuto atingido. Aguarde um pouco.' }, 429);

    let data;
    try { data = await request.json(); } catch { return reply({ error: 'Pedido JSON inválido.' }, 400); }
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
