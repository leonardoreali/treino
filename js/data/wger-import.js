/* Expande o catálogo local com dados wger, deduplicando nomes e preservando equipamentos e atribuição. */
(function () {
  const normalize = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const known = new Set(EXERCISES.map(x => normalize(x.name)));
  const eqNames = {
    halteres: 'Halteres', polia: 'Polia / cabos', 'barra-livre': 'Barra e anilhas', banco: 'Banco ou cadeira',
    'banco-inclinado': 'Banco regulável/inclinado', colchonete: 'Colchonete', barra: 'Barra fixa', kettlebell: 'Kettlebell',
    'faixa-elastica-longa': 'Faixa elástica longa', 'bola-suica': 'Bola suíça',
  };
  Object.entries(eqNames).forEach(([id, name]) => {
    if (!EQUIP.some(x => x.id === id)) EQUIP.push({ id, name, gym: ['halteres', 'polia', 'barra-livre', 'banco-inclinado', 'kettlebell'].includes(id) });
    EQUIP_NEEDS[id] = EQUIP_NEEDS[id] || [];
    if (window.EQUIP_GYM && ['halteres', 'polia', 'barra-livre', 'banco-inclinado', 'kettlebell'].includes(id) && !EQUIP_GYM.includes(id)) EQUIP_GYM.push(id);
  });
  let imported = 0;
  WGER_SOURCE.forEach(row => {
    const key = normalize(row.name);
    if (!key || known.has(key)) return;
    known.add(key);
    const ex = { id: row.id, name: row.name, cat: row.cat, level: row.level, how: row.how, q: row.q,
      equip: row.equip, video: row.video || undefined, videoUrl: row.videoUrl || undefined,
      videoAuthor: row.videoAuthor || undefined, videoLicense: row.videoLicense || undefined,
      pat: ({ empurrar: 'empurrar-h', puxar: 'puxar-h', pernas: 'agachar', core: 'estabilizar', cardio: 'locomover' })[row.cat],
      w: row.equip.some(id => ['halteres', 'polia', 'barra-livre', 'kettlebell'].includes(id)) || undefined,
      source: row.source, sourceAuthor: row.author, sourceLanguage: row.lang, sourceLicense: row.license };
    EXERCISES.push(ex);
    if (row.equip.length) EQUIP_NEEDS[ex.id] = row.equip.slice();
    imported++;
  });
  window.WGER_IMPORTED_COUNT = imported;
})();
