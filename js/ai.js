/* Coach de IA opcional. A chave Gemini nunca é armazenada ou enviada pelo app. */
(function () {
  const AI = window.AI = { history: [], busy: false, error: '', idToken: '', scriptPromise: null };
  const e = U.esc;
  AI.endpoint = () => String(S.cfg.aiUrl || '').trim().replace(/\/$/, '');
  AI.render = () => {
    const messages = AI.history.length ? AI.history.map(m => '<div class="card"><b>' + (m.role === 'user' ? 'Você' : 'Coach') + '</b><p style="white-space:pre-wrap">' + e(m.text) + '</p></div>').join('') : '<div class="card muted">Pergunte sobre como organizar seu treino, adaptar uma sessão ou entender uma progressão. Envie apenas as informações que quiser compartilhar.</div>';
    return '<a href="#perfil" class="muted small">← Perfil</a><h1>Coach de IA</h1><p class="muted">Este login protege o coach e o gerador, não cria conta no app. A chave Gemini fica no Worker. Nada do histórico é enviado sem você confirmar.</p>' +
      (AI.idToken ? '<div class="row between"><span class="hint up">Conectado com Google</span><button class="link" data-a="ai-logout">Sair</button></div>' : AI.busy ? '<div class="card muted">Validando sua conta Google…</div>' : '<div class="card"><p>Entre com a conta Google autorizada pelo dono do app para usar o coach.</p><div id="google-signin"></div></div>') +
      (AI.idToken ? '<div class="card"><h2>Gerar rotina com IA</h2><p class="muted small">Usa seu objetivo, equipamentos, nível e registros recentes para criar uma rotina revisável. Você escolhe exatamente quando compartilhar esse resumo.</p><button class="btn" data-a="ai-plan-start"' + (AI.busy ? ' disabled' : '') + '>Preparar gerador pelo histórico</button></div>' : '') +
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
  function planPayload() {
    const p = S.state.profile || {}, rules = window.HEALTH && HEALTH.rules ? HEALTH.rules() : null;
    const cats = new Set(['empurrar', 'puxar', 'pernas', 'core', 'habilidade']); if (p.muaythai) cats.add('luta');
    const candidates0 = S.allExercises().filter(x => !String(x.id).startsWith('c-') && cats.has(x.cat) && !x.sup && !S.missing(x.id).length && (!rules || (!rules.avoid.has(x.id) && !rules.removeCats.has(x.cat) && !(rules.caps[x.cat] && x.level > rules.caps[x.cat]))));
    const buckets = [];
    for (let level = 1; level <= 5; level++) for (const cat of cats) buckets.push(candidates0.filter(x => (x.level || 1) === level && x.cat === cat).sort((a, b) => a.name.localeCompare(b.name)));
    const candidates = [];
    while (candidates.length < 100 && buckets.some(b => b.length)) for (const b of buckets) if (b.length && candidates.length < 100) candidates.push(b.shift());
    const allowedIds = new Set(candidates.map(x => x.id));
    const history = S.sortedLogs().filter(l => l.type === 'session' && S.daysBetween(l.date, S.today()) <= 90).slice(0, 16).map(l => ({
      weeksAgo: Math.round(S.daysBetween(l.date, S.today()) / 7), completion: Math.max(0, Math.min(100, +l.pct || 0)), rpe: +l.rpe || 0,
      items: (l.items || []).filter(i => allowedIds.has(i.ex)).slice(0, 10).map(i => ({ id: i.ex, unit: i.unit, sets: i.sets, kg: i.kg || [] }))
    }));
    return { profile: { goal: p.objetivo || 'saude', level: +p.nivel || 1, days: +p.dias || 3, time: +p.tempo || 45, split: p.divisao || 'auto', flexGoal: p.flexGoal || 'alongar', muaythai: !!p.muaythai, equipment: S.owned() }, history, exercises: candidates.map(x => ({ id: x.id, name: x.name, category: x.cat, level: x.level, equipment: S.needs(x.id) })) };
  }
  A['ai-plan-start'] = () => {
    if (!AI.idToken) return U.toast('Entre com a conta Google autorizada.');
    const rules = window.HEALTH && HEALTH.rules ? HEALTH.rules() : null;
    if (rules && rules.clearance.length) return U.toast('Há uma condição que pede liberação médica. Resolva isso em Saúde antes de pedir uma nova rotina.');
    AI.pendingPlan = planPayload();
    if (!AI.pendingPlan.exercises.length) { AI.pendingPlan = null; return U.toast('Não encontrei exercícios disponíveis com seu equipamento e suas restrições atuais.'); }
    const n = AI.pendingPlan.history.reduce((a, l) => a + l.items.length, 0);
    U.modal('<h2>Usar meu histórico na IA?</h2><p>Vou enviar ao Gemini, pelo Worker protegido, seu objetivo, nível, frequência, equipamentos, até 16 treinos dos últimos 90 dias (exercícios, séries, resultado e esforço) e uma lista filtrada de exercícios disponíveis.</p><p class="muted small">Nome, e-mail, peso, idade, anotações, dor e condições de saúde ficam de fora. Os registros de exercício são dados pessoais; no plano gratuito do Google, prompts podem ser usados para melhorar produtos. A IA não salva nada no app até você revisar e tocar em “Usar este treino”.</p><p class="small">Resumo: ' + AI.pendingPlan.history.length + ' treinos · ' + n + ' registros de exercício · ' + AI.pendingPlan.exercises.length + ' opções de exercício.</p><label class="chk"><input type="checkbox" id="ai-plan-consent"><span>Autorizo enviar este resumo para gerar uma sugestão desta vez.</span></label><button class="btn block" data-a="ai-plan-confirm">Enviar e gerar sugestão</button><button class="btn ghosty block" data-a="ai-plan-cancel">Cancelar</button>');
  };
  A['ai-plan-cancel'] = () => { AI.pendingPlan = null; U.closeModal(); };
  A['ai-plan-confirm'] = async () => {
    if (!U.$('#ai-plan-consent')?.checked) return U.toast('Marque a autorização para enviar o resumo.');
    if (AI.busy || !AI.pendingPlan) return;
    AI.busy = true; AI.error = ''; U.closeModal(); APP.render();
    try {
      const res = await fetch(AI.endpoint() + '/generate', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + AI.idToken }, body: JSON.stringify(AI.pendingPlan) });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) { AI.idToken = ''; throw new Error('Sua sessão Google expirou ou esta conta não está autorizada. Entre novamente.'); }
      if (!res.ok || !data.plan) throw new Error(data.error || 'Não foi possível gerar a rotina (' + res.status + ').');
      const plan = data.plan, profile = S.state.profile || {}, mode = profile.flexGoal === 'evoluir' ? 'flex' : 'both';
      const sessions = plan.sessions.map((s, si) => {
        const items = s.items.map(it => ({ ex: it.exerciseId, sets: it.sets, min: it.min, max: Math.max(it.min, it.max), unit: it.unit, side: it.side, rest: it.rest }));
        const regs = MOB.demand(items), mobility = MOB.forSession(items, mode, { lvl: +profile.nivel || 1, goal: profile.objetivo || 'saude', flexGoal: profile.flexGoal || 'alongar', time: +profile.tempo || 45, seed: si + 1, limits: profile.limit || [], can: id => !S.missing(id).length });
        const force = { title: s.name, kind: 'forca', items };
        return { name: s.name + (s.focus ? ' · ' + s.focus : ''), duration: +profile.tempo || 45, blocks: mobility.filter(b => /aquec|mobilidade ativa/i.test(b.title)).concat(force, mobility.filter(b => !/aquec|mobilidade ativa/i.test(b.title))) };
      });
      const program = { id: 'ai-' + S.uid(), name: plan.name || 'Rotina sugerida pela IA', rounds: plan.rounds, deloadRounds: [], generated: true, mode: profile.plano || 'fila', sessions, mobilityMode: mode, mobilityOptIn: true,
        notes: [{ title: 'Como a IA montou esta rotina', text: String(plan.rationale || 'A sugestão considera seu perfil e histórico recente. Revise todos os exercícios antes de salvar.') + '\n\nA IA não avalia técnica nem condições de saúde. Ajuste ou remova qualquer exercício que não pareça adequado.' }] };
      PEOPLE.preview = { prog: program, alunoId: null }; AI.pendingPlan = null; location.hash = '#previa';
    } catch (err) { AI.error = err.message || 'Falha ao gerar a rotina.'; location.hash = '#coach'; }
    finally { AI.busy = false; AI.pendingPlan = null; APP.render(); }
  };
  A['ai-logout'] = () => { AI.idToken = ''; AI.error = ''; AI.pendingPlan = null; if (window.google?.accounts?.id) google.accounts.id.disableAutoSelect(); APP.render(); };
})();
