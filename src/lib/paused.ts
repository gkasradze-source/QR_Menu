/** What guests see while the platform owner has paused a restaurant (Control room). Not cached: status 503. */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function pausedPage(name: string): Response {
  const html = `<!doctype html><html lang="ka"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><meta name="color-scheme" content="light dark"><title>${esc(name)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans Georgian",sans-serif;background:Canvas;color:CanvasText;text-align:center;padding:24px;box-sizing:border-box}h1{font-size:22px;margin:0 0 16px}p{margin:4px 0;opacity:.8}</style></head>
<body><main><h1>${esc(name)}</h1><p lang="ka">მენიუ ახლა მიუწვდომელია. გთხოვთ, მიმართოთ მიმტანს.</p><p lang="en">The menu is not available right now. Please ask your waiter.</p><p lang="ru">Меню сейчас недоступно. Пожалуйста, обратитесь к официанту.</p></main></body></html>`;
  return new Response(html, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '3600' } });
}
