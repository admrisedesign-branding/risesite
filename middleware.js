// Domínio próprio da Nitarle Guedes (www.nitarleguedesadv.com.br) servido por este mesmo projeto.
// A página dela mora em /nitarle/index.html. Um rewrite do vercel.json não serve para a raiz,
// porque o arquivo index.html (a home da RISE) tem precedência sobre rewrites; por isso a troca
// é feita aqui, antes dos arquivos. Qualquer outro domínio passa direto, sem mudança.
export const config = { matcher: ['/', '/nitarleguedes', '/nitarleguedes/'] };

const DOMINIO = 'nitarleguedesadv.com.br';

export default function middleware(request) {
  const url = new URL(request.url);
  const host = (request.headers.get('host') || url.host || '').toLowerCase().replace(/:\d+$/, '');
  const noDominio = host === DOMINIO || host === 'www.' + DOMINIO;
  if (!noDominio) return;                                   // riseagencia.com e prévias: segue normal
  if (url.pathname !== '/') {                               // /nitarleguedes no domínio dela volta para a raiz
    return Response.redirect(new URL('/' + url.search, url), 308);
  }
  return new Response(null, { headers: { 'x-middleware-rewrite': new URL('/nitarle/index.html' + url.search, url).toString() } });
}
