// /api/nitarle-lead.js — recebe os contatos da página /nitarleguedes (Nitarle Guedes Advocacia) e entrega
// ao Capta, no espaço PRÓPRIO da Nitarle (nunca no da RISE ou de outro cliente).
// O token fica só aqui, em variável de ambiente (o repositório é público).
//
// Env na Vercel (projeto risesite):
//   CAPTA_NITARLE_INGEST_TOKEN  (obrigatória) token de captação do espaço da Nitarle no Capta
//   CAPTA_NITARLE_SLUG          (opcional)    padrão: nitarle-guedes
//   CAPTA_INGEST_URL            (opcional)    padrão: https://capta.riseagencia.com/api/capta-ingest
//
// As duas respostas de botão vão em "respostas", com o texto das duas perguntas cadastradas no Capta
// ("Qual é a sua situação?" e "Detalhe da situação"): é o que dá a pontuação e a temperatura.
// No Capta o detalhe é UMA pergunta só, com as opções dos três caminhos: a nota é dividida pelo máximo
// de todas as perguntas, e três perguntas separadas derrubariam a nota de quem só responde uma.
// Órgão/empresa e o relato viram anotação.
// Mudou pergunta ou opção no formulário do site? Mudar aqui e no Capta (capta_perguntas) junto.

const SLUG = process.env.CAPTA_NITARLE_SLUG || 'nitarle-guedes';
const INGEST_URL = process.env.CAPTA_INGEST_URL || 'https://capta.riseagencia.com/api/capta-ingest';

const P1 = 'Qual é a sua situação?';
const P2 = 'Detalhe da situação';
const SITUACAO = {
  'Servidor(a) público(a)': { pontos: 20, tag: 'servidor-publico',
    opcoes: { 'Militar': 30, 'Professor(a)': 22, 'Saúde': 22, 'Outra carreira': 10 } },
  'Consumidor(a)': { pontos: 15, tag: 'consumidor',
    opcoes: { 'Energia elétrica': 20, 'Água': 20, 'Telefone ou internet': 18, 'Banco ou cartão': 20, 'Nome negativado': 22, 'Outra empresa': 10 } },
  'Outro assunto': { pontos: 3, tag: 'outro-assunto',
    opcoes: { 'Quero tirar uma dúvida': 3, 'Tenho um processo em andamento': 5, 'Outro': 2 } },
};

const CONSENT_VERSAO = 'nitarle-site-v1';
const CONSENT_TEXTO = 'Ao enviar, você abre uma conversa no WhatsApp com a sua mensagem pronta. Seus dados são usados só para responder ao seu contato.';

const txt = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

function origemDe(utm) {
  const meio = String(utm.utm_medium || '').toLowerCase();
  if (utm.fbclid || /paid|cpc|cpm|ads|anuncio/.test(meio)) return 'meta_paid';
  if (/instagram|ig/.test(String(utm.utm_source || '').toLowerCase())) return 'instagram';
  return 'site';
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false, erro: 'Use POST.' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  body = body && typeof body === 'object' ? body : {};
  if (JSON.stringify(body).length > 6000) return res.status(413).json({ ok: false, erro: 'Envio grande demais.' });

  // Robô: campo escondido preenchido. Responde "ok" sem registrar.
  if (txt(body.website, 50)) return res.status(200).json({ ok: true });

  const nome = txt(body.nome, 120);
  const fone = String(body.whatsapp || '').replace(/\D/g, '');
  const tipo = txt(body.tipo, 60);
  const perfil = txt(body.perfil, 60);
  const sit = SITUACAO[tipo];
  const falta = [];
  if (nome.split(' ').length < 2) falta.push('nome');
  if (fone.length < 10 || fone.length > 13) falta.push('whatsapp');
  if (!sit) falta.push('tipo');
  else if (!(perfil in sit.opcoes)) falta.push('perfil');
  if (falta.length) return res.status(400).json({ ok: false, erro: 'Confira os campos.', campos: falta });

  const token = process.env.CAPTA_NITARLE_INGEST_TOKEN;
  if (!token) {
    console.error('[nitarle-lead] falta CAPTA_NITARLE_INGEST_TOKEN');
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
  const tags = ['site-nitarle', sit.tag];
  if (origem === 'meta_paid') tags.push('trafego-pago'); // contratos originados pelo funil da RISE

  const orgao = txt(body.orgao, 120);
  const relato = txt(body.relato, 900);
  const extra = { fonte: utm.utm_source || origem };
  if (orgao) extra.orgao_ou_empresa = orgao;
  if (relato) extra.notas = 'O que aconteceu: ' + relato;

  const payload = {
    slug: SLUG, token, nome, contato: fone, origem,
    respostas: [
      { texto: P1, label: tipo, pontos: sit.pontos },
      { texto: P2, label: perfil, pontos: sit.opcoes[perfil] },
    ],
    tags, extra, utm,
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
      console.error('[nitarle-lead] capta respondeu', r.status, (await r.text().catch(() => '')).slice(0, 200));
      return res.status(502).json({ ok: false, erro: 'Não foi possível registrar agora.' });
    }
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error('[nitarle-lead] falha ao falar com o capta:', e.message);
    return res.status(502).json({ ok: false, erro: 'Não foi possível registrar agora.' });
  }
};
