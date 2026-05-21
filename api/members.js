import { Redis } from '@upstash/redis';
import { createClient } from '@supabase/supabase-js';

const kv = Redis.fromEnv();

export const config = { runtime: 'edge' };

const MEMBERS_KEY = 'km:members';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

async function verifyAuth(req) {
  const token = req.headers.get('Authorization')?.replace('Bearer ', '');
  if (!token) return null;
  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: { user } } = await supabase.auth.getUser();
  return user;
}

const DEFAULT_MEMBERS = [
  { id: '1', name: 'Anna', color: 'bg-emerald-100 text-emerald-800' },
  { id: '2', name: 'Max', color: 'bg-blue-100 text-blue-800' },
  { id: '3', name: 'Lisa', color: 'bg-purple-100 text-purple-800' },
  { id: '4', name: 'Tom', color: 'bg-amber-100 text-amber-800' },
];

export default async function handler(req) {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS });
  }

  const user = await verifyAuth(req);
  if (!user) {
    return Response.json({ error: 'Nicht autorisiert' }, { status: 401, headers: CORS });
  }

  if (req.method === 'GET') {
    let members = await kv.get(MEMBERS_KEY);
    if (!members) {
      await kv.set(MEMBERS_KEY, DEFAULT_MEMBERS);
      members = DEFAULT_MEMBERS;
    }
    return Response.json(members, { headers: CORS });
  }

  if (req.method === 'POST') {
    const body = await req.json();
    const members = (await kv.get(MEMBERS_KEY)) || [];
    const MEMBER_COLORS = [
      'bg-emerald-100 text-emerald-800',
      'bg-blue-100 text-blue-800',
      'bg-purple-100 text-purple-800',
      'bg-amber-100 text-amber-800',
      'bg-rose-100 text-rose-800',
      'bg-cyan-100 text-cyan-800',
      'bg-orange-100 text-orange-800',
      'bg-indigo-100 text-indigo-800',
      'bg-pink-100 text-pink-800',
      'bg-teal-100 text-teal-800',
    ];
    const newMember = {
      id: Date.now().toString(),
      name: body.name,
      color: MEMBER_COLORS[members.length % MEMBER_COLORS.length],
    };
    members.push(newMember);
    await kv.set(MEMBERS_KEY, members);
    return Response.json(newMember, { status: 201, headers: CORS });
  }

  if (req.method === 'DELETE') {
    const url = new URL(req.url);
    const id = url.searchParams.get('id');
    if (!id) {
      return Response.json({ error: 'Missing id' }, { status: 400, headers: CORS });
    }
    let members = (await kv.get(MEMBERS_KEY)) || [];
    members = members.filter((m) => m.id !== id);
    await kv.set(MEMBERS_KEY, members);
    return Response.json({ ok: true }, { headers: CORS });
  }

  return Response.json({ error: 'Method not allowed' }, { status: 405, headers: CORS });
}
