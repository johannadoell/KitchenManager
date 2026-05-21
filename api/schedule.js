import { Redis } from '@upstash/redis';
import { createClient } from '@supabase/supabase-js';

const kv = Redis.fromEnv();

export const config = { runtime: 'edge' };

const MEMBERS_KEY = 'km:members';
const SCHEDULE_PREFIX = 'km:schedule:';
const COMPLETIONS_PREFIX = 'km:completions:';

const TASKS = [
  { id: 'dishwasher', name: 'Spülmaschine', icon: '🫧', description: 'Ein- & ausräumen, Tabs nachfüllen' },
  { id: 'tidy', name: 'Küche aufgeräumt halten', icon: '✨', description: 'Oberflächen frei halten, Sachen wegräumen' },
];

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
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

function addWeeks(weekKey, offset) {
  const [year, weekStr] = weekKey.split('-W');
  const weekNum = parseInt(weekStr);
  const jan4 = new Date(parseInt(year), 0, 4);
  const dayOfWeek = jan4.getDay() || 7;
  const monday = new Date(jan4);
  monday.setDate(jan4.getDate() - dayOfWeek + 1 + (weekNum - 1) * 7);
  monday.setDate(monday.getDate() + offset * 7);
  const d = new Date(Date.UTC(monday.getFullYear(), monday.getMonth(), monday.getDate()));
  const dn = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dn);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const wn = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(wn).padStart(2, '0')}`;
}

function generateRotation(members, tasks, prevAssignments) {
  if (members.length === 0) return {};
  const usedMemberIds = new Set();
  const assignments = {};

  tasks.forEach((task) => {
    const prevMemberId = prevAssignments[task.id];
    const prevIndex = prevMemberId ? members.findIndex((m) => m.id === prevMemberId) : -1;

    let assigned = false;
    for (let i = 1; i <= members.length; i++) {
      const nextIndex = (prevIndex + i) % members.length;
      const candidate = members[nextIndex];
      if (!usedMemberIds.has(candidate.id)) {
        assignments[task.id] = candidate.id;
        usedMemberIds.add(candidate.id);
        assigned = true;
        break;
      }
    }
    if (!assigned) {
      const nextIndex = (prevIndex + 1) % members.length;
      assignments[task.id] = members[nextIndex].id;
    }
  });

  return assignments;
}

export default async function handler(req) {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS });
  }

  const user = await verifyAuth(req);
  if (!user) {
    return Response.json({ error: 'Nicht autorisiert' }, { status: 401, headers: CORS });
  }

  const url = new URL(req.url);
  const weekKey = url.searchParams.get('week');

  if (!weekKey) {
    return Response.json({ error: 'Missing week param' }, { status: 400, headers: CORS });
  }

  if (req.method === 'GET') {
    let assignments = await kv.get(SCHEDULE_PREFIX + weekKey);
    const members = (await kv.get(MEMBERS_KEY)) || [];

    if (!assignments) {
      const prevWeek = addWeeks(weekKey, -1);
      const prevAssignments = (await kv.get(SCHEDULE_PREFIX + prevWeek)) || {};
      assignments = generateRotation(members, TASKS, prevAssignments);
      await kv.set(SCHEDULE_PREFIX + weekKey, assignments);
    }

    const completions = (await kv.get(COMPLETIONS_PREFIX + weekKey)) || {};

    return Response.json({ tasks: TASKS, assignments, completions, members }, { headers: CORS });
  }

  if (req.method === 'PUT') {
    const body = await req.json();

    if (body.type === 'toggle') {
      const completions = (await kv.get(COMPLETIONS_PREFIX + weekKey)) || {};
      completions[body.taskId] = !completions[body.taskId];
      await kv.set(COMPLETIONS_PREFIX + weekKey, completions);
      return Response.json({ completions }, { headers: CORS });
    }

    if (body.type === 'regenerate') {
      const members = (await kv.get(MEMBERS_KEY)) || [];
      const prevWeek = addWeeks(weekKey, -1);
      const prevAssignments = (await kv.get(SCHEDULE_PREFIX + prevWeek)) || {};
      const assignments = generateRotation(members, TASKS, prevAssignments);
      await kv.set(SCHEDULE_PREFIX + weekKey, assignments);
      return Response.json({ assignments }, { headers: CORS });
    }

    return Response.json({ error: 'Unknown type' }, { status: 400, headers: CORS });
  }

  return Response.json({ error: 'Method not allowed' }, { status: 405, headers: CORS });
}
