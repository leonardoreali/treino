/* Coach de IA opcional. A chave Gemini nunca é armazenada ou enviada pelo app. */
(function () {
  const AI = window.AI = { history: [], busy: false, error: '' };
  const e = U.esc;
  AI.endpoint = () => String(S.cfg.aiUrl || '').trim().replace(/\/$/, '');
  AI.render = () => {
    const messages = AI.history.length ? AI.history.map(m => '<div class="card"><b>' + (m.role === 'user' ? 'Você' : 'Coach') + '</b><p style="white-space:pre-wrap">' + e(m.text) + '</p></div>').join('') : '<div class="card muted">Pergunte sobre como organizar seu treino, adaptar uma sessão ou entender uma progressão. Envie apenas as informações que quiser compartilhar.</div>';
    return '<a href="#perfil" class="muted small">← Perfil</a><h1>Coach de IA</h1><p class="muted">As mensagens são enviadas ao Google Gemini pelo seu Worker. Não envie dados pessoais ou informações de saúde. O coach dá sugestões; ele não altera sua rotina.</p>' +
      messages + (AI.error ? '<p class="bad" role="alert">' + e(AI.error) + '</p>' : '') + (AI.busy ? '<p class="muted" role="status">Pensando…</p>' : '') +
      '<div class="card"><label for="ai-message">Sua pergunta</label><textarea id="ai-message" rows="4" maxlength="1500" placeholder="Ex.: Como posso tornar meu treino de pernas um pouco mais desafiador?"></textarea><div class="row between"><span class="muted small">Limite: 1.500 caracteres · até 10 pedidos por minuto</span><button class="btn" data-a="ai-send"' + (AI.busy ? ' disabled' : '') + '>Enviar</button></div></div>';
  };
  V.coach = AI.render;
  A['ai-save'] = () => {
    const url = U.$('#ai-url').value.trim();
    if (url && (!/^https:\/\//i.test(url) || !/\.workers\.dev(?:\/|$)/i.test(url))) return U.toast('Use o endereço HTTPS do Worker terminado em .workers.dev.');
    S.cfg.aiUrl = url.replace(/\/$/, ''); S.saveCfg(); APP.render(); U.toast(url ? 'Endereço do coach salvo neste aparelho.' : 'Coach de IA desligado.');
  };
  A['ai-send'] = async () => {
    const endpoint = AI.endpoint(), input = U.$('#ai-message'), message = (input && input.value || '').trim();
    if (!endpoint) { AI.error = 'Configure primeiro o endereço do Worker em Perfil → Ajustes.'; APP.render(); return; }
    if (!message) return U.toast('Escreva uma pergunta primeiro.');
    if (message.length > 1500) return U.toast('A pergunta pode ter até 1.500 caracteres.');
    AI.error = ''; AI.busy = true; AI.history.push({ role: 'user', text: message }); APP.render();
    try {
      const clientId = S.cfg.aiClientId || (S.cfg.aiClientId = crypto.randomUUID()); S.saveCfg();
      const res = await fetch(endpoint + '/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Nina-Client': clientId }, body: JSON.stringify({ message, history: AI.history.slice(-7, -1).map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', text: m.text })) }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || (res.status === 429 ? 'Limite temporário atingido. Aguarde um minuto.' : 'Não foi possível consultar o coach (' + res.status + ').'));
      AI.history.push({ role: 'assistant', text: String(data.text || 'Não recebi uma resposta.') });
    } catch (err) { AI.history.pop(); AI.error = err.message || 'Falha de conexão com o coach.'; }
    finally { AI.busy = false; APP.render(); }
  };
})();
