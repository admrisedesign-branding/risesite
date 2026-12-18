// /api/metodo-lead.js — recebe o formulário da landing /metodo (Método RISE, público geral) e entrega ao Capta (tenant "rise").
// O token do Capta fica só aqui, em variável de ambiente (nunca no HTML nem no repositório, que é público).
//
// Env na Vercel (projeto risesite):
//   CAPTA_RISE_INGEST_TOKEN  (obrigatória) token de captação do espaço da RISE no Capta (a mesma de /api/matriculas-lead)
//   CAPTA_INGEST_URL         (opcional)    padrão: https://capta.riseagencia.com/api/capta-ingest

const SLUG = 'rise';
const INGEST_URL = process.env.CAPTA_INGEST_URL || 'https://capta.riseagencia.com/api/capta-ingest';

// Mesmos textos e pontos já cadastrados no Capta (capta_perguntas) para a pontuação do lead.
const PERGUNTA_DESAFIO = 'Qual é o principal desafio da escola hoje?';
const DESAFIO = {
  'Receber mais interessados': 2,
  'Melhorar o atendimento': 2,
  'Transformar contatos em matrículas': 3,
  'Organizar o processo todo': 3,
};

// Respostas das 4 perguntas da landing: só valores conhecidos entram (vão para as notas do lead no Capta).
const RX_OPC = {
  tipo: ['Escola ou curso', 'Advocacia, clínica ou consultório', 'Loja ou comércio', 'Serviços e outros negócios'],
  mensagens: ['Até 30', '30 a 100', 'Mais de 100', 'Não sei'],
  resposta: ['Na hora', 'Em algumas horas', 'No dia seguinte', 'Depende do dia'],
  divulgacao: ['Instagram', 'Anúncios pagos', 'Google ou site', 'Indicação'],
};
function respostas(b) {
  const r = b && typeof b === 'object' ? b : {};
  const um = (k) => (RX_OPC[k].includes(txt(r[k], 60)) ? txt(r[k], 60) : '');
  const div = Array.isArray(r.divulgacao) ? r.divulgacao.map((v) => txt(v, 40)).filter((v) => RX_OPC.divulgacao.includes(v)) : [];
  const est = Number(r.estimativa);
  return {
    tipo_negocio: um('tipo'),
    mensagens_por_mes: um('mensagens'),
    tempo_de_resposta: um('resposta'),
    clientes_chegam_por: [...new Set(div)].join(', '),
    clientes_perdidos_mes_estimado: Number.isFinite(est) && est > 0 && est < 1000 ? String(Math.round(est)) : '',
  };
}

const CONSENT_VERSAO = 'rise-metodo-v1';
const CONSENT_TEXTO = 'Autorizo a RISE a entrar em contato comigo por WhatsApp ou telefone sobre o resultado que recebi no site e a usar os dados que informei só para essa finalidade, conforme a Política de Privacidade.';

const txt = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

function origemDe(utm) {
  const fonte = String(utm.utm_source || '').toLowerCase();
  const meio = String(utm.utm_medium || '').toLowerCase();
  if (/(^|[^a-z])(ig|instagram)([^a-z]|$)/.test(fonte)) return 'instagram_paid';
  if (utm.fbclid || /paid|cpc|cpm|ads|anuncio/.test(meio) || /(facebook|fb|meta)/.test(fonte)) return 'meta_paid';
  return 'site_metodo';
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false, erro: 'Use POST.' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  body = body && typeof body === 'object' ? body : {};
  if (JSON.stringify(body).length > 6000) return res.status(413).json({ ok: false, erro: 'Envio grande demais.' });

  // Robô: campo escondido preenchido ou formulário enviado rápido demais. Responde "ok" sem registrar nada.
  if (txt(body.website, 50) || (Number(body.t) >= 0 && Number(body.t) < 1500)) return res.status(200).json({ ok: true });

  const nome = txt(body.nome, 120);
  const empresa = txt(body.empresa, 120);
  const fone = String(body.whatsapp || '').replace(/\D/g, '');
  const desafio = txt(body.desafio, 80);

  const falta = [];
  if (nome.length < 2) falta.push('nome');
  if (empresa.length < 2) falta.push('empresa');
  if (fone.length < 10 || fone.length > 13) falta.push('whatsapp');
  if (desafio && !(desafio in DESAFIO)) falta.push('desafio');
  if (body.consentimento !== true) falta.push('consentimento');
  if (falta.length) return res.status(400).json({ ok: false, erro: 'Confira os campos.', campos: falta });

  const token = process.env.CAPTA_RISE_INGEST_TOKEN;
  if (!token) {
    console.error('[metodo-lead] falta CAPTA_RISE_INGEST_TOKEN');
    return res.status(500).json({ ok: false, erro: 'Formulário indisponível no momento.' });
  }

  const u = body.utm && typeof body.utm === 'object' ? body.utm : {};
  const utm = {
    utm_source: txt(u.utm_source, 120), utm_medium: txt(u.utm_medium, 120), utm_campaign: txt(u.utm_campaign, 200),
    utm_content: txt(u.utm_content, 200), utm_term: txt(u.utm_term, 200),
    fbclid: txt(u.fbclid, 300), gclid: txt(u.gclid, 300),
    referrer: txt(u.referrer, 500), landing: txt(u.landing || body.pagina, 500),
  };
  const origem = origemDe(utm);

  const payload = {
    slug: SLUG, token,
    nome, contato: fone, origem,
    respostas: [
      desafio ? { texto: PERGUNTA_DESAFIO, label: desafio, pontos: DESAFIO[desafio] } : null,
    ].filter(Boolean),
    extra: { empresa, ...respostas(body.raiox), fonte: utm.utm_source || origem, notas: 'Landing Método RISE (público geral)' },
    utm,
    consentimento: { contato: true, canal: 'site', versao: CONSENT_VERSAO, texto: CONSENT_TEXTO, url: txt(body.pagina, 300) },
  };

  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 9000);
    const r = await fetch(INGEST_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload), signal: ctl.signal,
    });
    clearTimeout(timer);
    if (!r.ok) {
      console.error('[metodo-lead] capta respondeu', r.status, (await r.text().catch(() => '')).slice(0, 200));
      return res.status(502).json({ ok: false, erro: 'Não foi possível registrar agora.' });
    }
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error('[metodo-lead] falha ao falar com o capta:', e.message);
    return res.status(502).json({ ok: false, erro: 'Não foi possível registrar agora.' });
  }
};
