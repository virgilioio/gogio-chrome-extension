// Where Gio lives. The publishable (anon) key is public by design: every
// request still carries the person's own session.
export const ATS_URL = 'https://app.gogio.io'
export const OAUTH_START_URL = `${ATS_URL}/chrome-oauth/start`
export const SUPABASE_URL = 'https://etrxjxstjfcozdjumfsj.supabase.co'
export const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV0cnhqeHN0amZjb3pkanVtZnNqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDk1MzM3MjMsImV4cCI6MjA2NTEwOTcyM30.xhhEmT2ikIqFO9IiZZC22zhWlSTC-ytBxP6EGGXtC44'
export const API_URL = `${SUPABASE_URL}/functions/v1/chrome-extension-api`
/** Let Gio work: the agent that carries out a goal step by step (phase 3). */
export const AGENT_URL = `${SUPABASE_URL}/functions/v1/helper-agent`
