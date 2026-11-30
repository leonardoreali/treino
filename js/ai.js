/* Coach de IA opcional. A chave Gemini nunca é armazenada ou enviada pelo app. */
(function () {
  const AI = window.AI = { history: [], busy: false, error: '', idToken: '', scriptPromise: null };
  const e = U.esc;
  AI.endpoint = () => String(S.cfg.aiUrl || '').trim().replace(/\/$/, '');
  AI.render = () => {
    const messages = AI.history.length ? AI.history.map(m => '<div class="card"><b>' + (m.role === 'user' ? 'Você' : 'Coach') + '</b><p style="white-space:pre-wrap">' + e(m.text) + '</p></div>').join('') : '<div class="card muted">Pergunte sobre como organizar seu treino, adaptar uma sessão ou entender uma progressão. Envie apenas as informações que quiser compartilhar.</div>';
    return '<a href="#perfil" class="muted small">← Perfil</a><h1>Coach de IA</h1><p class="muted">Este login protege apenas o coach, não cria conta no app. A chave Gemini fica no Worker. Não envie dados pessoais ou de saúde.</p>' +
      (AI.idToken ? '<div class="row between"><span class="hint up">Conectado com Google</span><button class="link" data-a="ai-logout">Sair</button></div>' : AI.busy ? '<div class="card muted">Validando sua conta Google…</div>' : '<div class="card"><p>Entre com a conta Google autorizada pelo dono do app para usar o coach.</p><div id="google-signin"></div></div>') +
      messages + (AI.error ? '<p class="bad" role="alert">' + e(AI.error) + '</p>' : '') + (AI.busy ? '<p class="muted" role="status">Pensando…</p>' : '') +
      (AI.idToken ? '<div class="card"><label for="ai-message">Sua pergunta</label><textarea id="ai-message" rows="4" maxlength="1500" placeholder="Ex.: Como posso tornar meu treino de pernas um pouco mais desafiador?"></textarea><div class="row between"><span class="muted small">Limite: 1.500 caracteres · até 10 pedidos por minuto</span><button class="btn" data-a="ai-send"' + (AI.busy ? ' disabled' : '') + '>Enviar</button></div></div>' : '');
  };
  V.coach = AI.render;
  V.after.coach = () => AI.mount();
  AI.mount = () => {
    const host = U.$('#google-signin');
    if (!host || AI.idToken) return;
    if (!S.cfg.googleClientId) { host.innerHTML = '<p class="bad">Configure o Client ID do Google em Perfil → Ajustes.</p>'; return; }
    if (!AI.endpoint()) { host.innerHTML = '<p class="bad">Configure o endereço do Worker em Perfil → Ajustes.</p>'; return; }
    const render = () => {
      if (!U.$('#google-signin') || !window.google?.accounts?.id) return;
      google.accounts.id.initialize({ client_id: S.cfg.googleClientId, callback: response => {
        AI.authorize(response.credential || '');
      }, auto_select: false });
      google.accounts.id.renderButton(U.$('#google-signin'), { theme: 'outline', size: 'large', text: 'continue_with', shape: 'rectangular', locale: 'pt-BR' });
    };
    if (window.google?.accounts?.id) return render();
    if (!AI.scriptPromise) AI.scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script'); script.src = 'https://accounts.google.com/gsi/client'; script.async = true;
      script.onload = resolve; script.onerror = () => reject(new Error('Não carregou o login Google. Confira a conexão.')); document.head.appendChild(script);
    });
    AI.scriptPromise.then(render).catch(err => { const el = U.$('#google-signin'); if (el) el.textContent = err.message; });
  };
  AI.authorize = async token => {
    if (!token) return;
    AI.error = ''; AI.busy = true; APP.render();
    try {
      const res = await fetch(AI.endpoint() + '/session', { method: 'POST', headers: { Authorization: 'Bearer ' + token } });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || 'Esta conta Google não está autorizada para o coach.');
      AI.idToken = token;
    } catch (err) { AI.error = err.message || 'Não foi possível validar a conta Google.'; }
    finally { AI.busy = false; APP.render(); }
  };
  A['ai-save'] = () => {
    const url = U.$('#ai-url').value.trim();
    const clientId = U.$('#google-client-id').value.trim();
    if (url && (!/^https:\/\//i.test(url) || !/\.workers\.dev(?:\/|$)/i.test(url))) return U.toast('Use o endereço HTTPS do Worker terminado em .workers.dev.');
    if (clientId && !/^[^\s]+\.apps\.googleusercontent\.com$/.test(clientId)) return U.toast('Confira o formato do Google OAuth Client ID.');
    AI.idToken = ''; S.cfg.aiUrl = url.replace(/\/$/, ''); S.cfg.googleClientId = clientId; S.saveCfg(); APP.render(); U.toast(url ? 'Configuração do coach salva neste aparelho.' : 'Coach de IA desligado.');
  };
  A['ai-send'] = async () => {
    if (AI.busy) return;
    const endpoint = AI.endpoint(), input = U.$('#ai-message'), message = (input && input.value || '').trim();
    if (!endpoint) { AI.error = 'Configure primeiro o endereço do Worker em Perfil → Ajustes.'; APP.render(); return; }
    if (!AI.idToken) { AI.error = 'Entre com a conta Google autorizada antes de usar o coach.'; APP.render(); return; }
    if (!message) return U.toast('Escreva uma pergunta primeiro.');
    if (message.length > 1500) return U.toast('A pergunta pode ter até 1.500 caracteres.');
    AI.error = ''; AI.busy = true; AI.history.push({ role: 'user', text: message }); APP.render();
    try {
      const res = await fetch(endpoint + '/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + AI.idToken }, body: JSON.stringify({ message, history: AI.history.slice(-7, -1).map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', text: m.text })) }) });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) { AI.idToken = ''; throw new Error('Sua sessão Google expirou ou esta conta não está autorizada. Entre novamente.'); }
      if (!res.ok) throw new Error(data.error || (res.status === 429 ? 'Limite temporário atingido. Aguarde um minuto.' : 'Não foi possível consultar o coach (' + res.status + ').'));
      AI.history.push({ role: 'assistant', text: String(data.text || 'Não recebi uma resposta.') });
    } catch (err) { AI.history.pop(); AI.error = err.message || 'Falha de conexão com o coach.'; }
    finally { AI.busy = false; APP.render(); }
  };
  A['ai-logout'] = () => { AI.idToken = ''; AI.error = ''; if (window.google?.accounts?.id) google.accounts.id.disableAutoSelect(); APP.render(); };
})();
