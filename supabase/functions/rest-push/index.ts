import webpush from 'npm:web-push@3.6.7';
import { createRestPushHandler } from './dispatch.mjs';

function requireEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing Edge secret: ${name}`);
  return value;
}
const project = requireEnv('SUPABASE_URL');
const key = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
webpush.setVapidDetails(requireEnv('VAPID_SUBJECT'), requireEnv('VAPID_PUBLIC_KEY'), requireEnv('VAPID_PRIVATE_KEY'));

async function rpc(name: string, body: Record<string, unknown>) {
  const response = await fetch(`${project}/rest/v1/rpc/${name}`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Rest RPC failed (${response.status})`);
  if (response.status === 204) return null;
  const value = await response.text();
  return value ? JSON.parse(value) : null;
}

type Job = { user_id: string, device_id: string, version: number };
type Subscription = { endpoint: string, keys: { p256dh: string, auth: string } };
Deno.serve(createRestPushHandler({
  secret: requireEnv('REST_PUSH_CRON_SECRET'),
  claim: (job: Job) => rpc('claim_rest_push', {
    p_user_id: job.user_id, p_device_id: job.device_id, p_version: job.version,
  }),
  expire: (job: Job, registration: string) => rpc('expire_rest_push', {
    p_user_id: job.user_id, p_device_id: job.device_id, p_registration_id: registration,
  }),
  async send(subscription: Subscription, payload: object) {
    const request = webpush.generateRequestDetails(subscription, JSON.stringify(payload), {
      TTL: 10, urgency: 'high', contentEncoding: 'aes128gcm',
    });
    const response = await fetch(request.endpoint, {
      method: request.method, headers: request.headers, body: request.body,
      redirect: 'error', signal: AbortSignal.timeout(8000),
    });
    await response.body?.cancel();
    return response.status;
  },
}));
