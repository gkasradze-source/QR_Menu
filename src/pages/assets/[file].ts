import type { APIRoute } from 'astro';
import { guestAsset } from '../../lib/guest-assets';

export const GET: APIRoute = ({ params }) => {
  const a = guestAsset(params.file ?? '');
  if (!a) return new Response('Not found', { status: 404 });
  return new Response(a.body, {
    headers: {
      'Content-Type': a.type,
      'Cache-Control': a.current ? 'public, max-age=31536000, immutable' : 'public, max-age=300',
    },
  });
};
