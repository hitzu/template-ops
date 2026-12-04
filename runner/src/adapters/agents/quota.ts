// Both CLIs report quota exhaustion only as text; this is the one place that reads it.
const QUOTA = /usage limit|rate limit|quota|credit balance|too many requests|\b429\b/i;

export function looksLikeQuota(message: string): boolean {
  return QUOTA.test(message);
}
