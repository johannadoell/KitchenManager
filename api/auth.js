import { createClient } from '@supabase/supabase-js';

export const config = { runtime: 'edge' };

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function getAdminClient() {
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function getAnonClient() {
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY);
}

export default async function handler(req) {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS });
  }

  if (req.method === 'GET') {
    return Response.json({
      supabaseUrl: process.env.SUPABASE_URL,
      supabaseAnonKey: process.env.SUPABASE_ANON_KEY,
    }, { headers: CORS });
  }

  if (req.method === 'POST') {
    const body = await req.json();
    const url = process.env.SUPABASE_URL;
    const svcKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const anonKey = process.env.SUPABASE_ANON_KEY;

    if (!url || !svcKey || !anonKey) {
      return Response.json({
        error: 'Server-Konfiguration unvollständig',
        debug: { hasUrl: !!url, hasSvcKey: !!svcKey, hasAnonKey: !!anonKey },
      }, { status: 500, headers: CORS });
    }

    if (body.action === 'signup') {
      const admin = getAdminClient();
      const { data, error } = await admin.auth.admin.createUser({
        email: body.email,
        password: body.password,
        email_confirm: true,
      });
      if (error) {
        return Response.json({ error: error.message }, { status: 400, headers: CORS });
      }

      const anon = getAnonClient();
      const { data: signInData, error: signInError } = await anon.auth.signInWithPassword({
        email: body.email,
        password: body.password,
      });
      if (signInError) {
        return Response.json({ error: signInError.message }, { status: 400, headers: CORS });
      }
      return Response.json({
        session: signInData.session,
        user: signInData.user,
      }, { headers: CORS });
    }

    if (body.action === 'login') {
      const anon = getAnonClient();
      const { data, error } = await anon.auth.signInWithPassword({
        email: body.email,
        password: body.password,
      });
      if (error) {
        return Response.json({ error: error.message }, { status: 400, headers: CORS });
      }
      return Response.json({
        session: data.session,
        user: data.user,
      }, { headers: CORS });
    }

    return Response.json({ error: 'Unknown action' }, { status: 400, headers: CORS });
  }

  return Response.json({ error: 'Method not allowed' }, { status: 405, headers: CORS });
}
