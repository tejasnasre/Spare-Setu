/**
 * Validated environment. Fails fast at boot when required config is missing,
 * so a misconfigured deploy never serves traffic.
 */
const isProd = process.env.NODE_ENV === "production";

function required(name: string): string {
  const v = process.env[name];
  if (!v || !v.trim()) throw new Error(`Missing required env var: ${name}`);
  return v.trim();
}
function optional(name: string, fallback = ""): string {
  return process.env[name]?.trim() || fallback;
}
function list(name: string): string[] {
  return optional(name)
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export const env = {
  isProd,
  port: Number(optional("PORT", "3000")),
  databaseUrl: required("DATABASE_URL"),
  authSecret: required("BETTER_AUTH_SECRET"),
  authUrl: required("BETTER_AUTH_URL"),
  corsOrigins: list("CORS_ORIGINS"),
  trustedOrigins: list("TRUSTED_ORIGINS"),
  /** Set when running behind a trusted reverse proxy / load balancer. */
  trustProxy: optional("TRUST_PROXY") === "true",
  redisUrl: optional("REDIS_URL"),
  /** Dev only: Mailpit base URL (http://localhost:8025). Emails go there instead of Brevo. Ignored in production. */
  mailCatcherUrl: isProd ? "" : optional("MAIL_CATCHER_URL"),
  brevo: {
    apiKey: optional("BREVO_API_KEY"),
    senderEmail: optional("BREVO_SENDER_EMAIL", "no-reply@sparesetu.in"),
    senderName: optional("BREVO_SENDER_NAME", "Spare Setu"),
    /** Sender id for transactional SMS (max 11 alphanumeric characters). */
    smsSender: optional("BREVO_SMS_SENDER", "SpareSetu"),
  },
  imagekit: {
    publicKey: optional("IMAGEKIT_PUBLIC_KEY"),
    privateKey: optional("IMAGEKIT_PRIVATE_KEY"),
    urlEndpoint: optional("IMAGEKIT_URL_ENDPOINT"),
  },
  /** Semantic search providers (docs/search.md). Each is optional; with neither, search is keyword-only. */
  embeddings: {
    geminiApiKey: optional("GEMINI_API_KEY"),
  },
  /**
   * Server-side Gemini calls for AI request drafting, inventory extraction and
   * substitute explanations. The key never leaves the server; missing key = 503 AI_UNAVAILABLE.
   */
  ai: {
    geminiApiKey: optional("GEMINI_API_KEY"),
    geminiModel: optional("GEMINI_MODEL", "gemini-3.7-flash"),
    geminiBaseUrl: optional("GEMINI_API_BASE_URL", "https://generativelanguage.googleapis.com/v1beta").replace(/\/$/, ""),
    timeoutMs: Number(optional("AI_TIMEOUT_MS", "25000")) || 25000,
  },
  /**
   * Online payment gateway (env-gated). Without RAZORPAY_KEY_ID/SECRET online
   * payments stay disabled and orders use offline payment status only. Webhooks
   * additionally require RAZORPAY_WEBHOOK_SECRET.
   */
  payments: {
    razorpay: {
      keyId: optional("RAZORPAY_KEY_ID"),
      keySecret: optional("RAZORPAY_KEY_SECRET"),
      webhookSecret: optional("RAZORPAY_WEBHOOK_SECRET"),
      apiBaseUrl: optional("RAZORPAY_API_BASE_URL", "https://api.razorpay.com").replace(/\/$/, ""),
      timeoutMs: Number(optional("PAYMENT_TIMEOUT_MS", "15000")) || 15000,
    },
  },
  expo: {
    /** Optional Expo access token, required when Enhanced Push Security is enabled in the Expo dashboard. */
    accessToken: optional("EXPO_ACCESS_TOKEN"),
  },
  /** Deep-link / web base used inside emails (verify email, reset password, invites). */
  appUrl: optional("APP_URL", "sparesetu://"),
  /** Current Terms of Service version users must accept. Bump to force re-acceptance. */
  termsVersion: optional("TERMS_VERSION", "2026-12-01"),
} as const;

if (isProd) {
  if (!/^https:\/\//.test(env.authUrl) || /localhost|127\.0\.0\.1/.test(env.authUrl)) {
    throw new Error("BETTER_AUTH_URL must be the public https URL of the API in production (email links and cookies depend on it)");
  }
  // Supabase transaction pooler (6543) breaks the jobs' session-level advisory lock; use the session pooler (5432).
  if (/\.pooler\.supabase\.com:6543\b/.test(env.databaseUrl)) {
    throw new Error("DATABASE_URL must use Supabase's session pooler (port 5432), not the transaction pooler (6543)");
  }
  if (env.authSecret.length < 32) throw new Error("BETTER_AUTH_SECRET must be >= 32 chars in production");
  if (!env.brevo.apiKey) throw new Error("BREVO_API_KEY is required in production");
  if (!env.imagekit.privateKey) throw new Error("IMAGEKIT_PRIVATE_KEY is required in production");
}
