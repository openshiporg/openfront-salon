import { headers } from "next/headers";

/**
 * Get the base URL for the application dynamically
 * Works both server-side and client-side without requiring environment variables
 */

export async function getBaseUrl(): Promise<string> {
  // Client-side: use window.location
  if (typeof window !== 'undefined') {
    return window.location.origin;
  }

  // Server-side: try to get from headers
  if (typeof process !== 'undefined') {
    try {
      // Import headers from next/headers (only works in app directory)
      const headersList = await headers();

      // APP_URL when set, else the Host this request arrived on.
      // X-Forwarded-* headers are never read: any caller can send them.
      const { originFromHeaders } = await import('@/features/keystone/mcp-oauth/core');
      const origin = originFromHeaders(headersList);
      if (origin) return origin;
    } catch (e) {
      // headers() might not be available in all contexts (e.g., API routes)
      // Fall through to default
    }
  }

  // Production fallback - return empty string and let relative URLs work
  return '';
}

/**
 * Get the GraphQL endpoint URL
 * Uses NEXT_PUBLIC_BACKEND_URL if set, otherwise falls back to current origin
 */
export async function getGraphQLEndpoint(): Promise<string> {
  // Use environment variable if set
  if (process.env.NEXT_PUBLIC_BACKEND_URL) {
    return `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/graphql`;
  }

  // Fallback to current origin
  const baseUrl = await getBaseUrl();
  return `${baseUrl}/api/graphql`;
}

/**
 * Server-side GraphQL target for storefront data fetches: loopback with a signed end-user identity
 * unless an explicit NEXT_PUBLIC_BACKEND_URL points elsewhere. Build one per request (it carries the
 * visitor's identity).
 */
export async function getServerGraphQLTarget(
  sourceHeaders?: { get(name: string): string | null } | null,
): Promise<{ endpoint: string; fetch?: typeof fetch }> {
  if (process.env.NEXT_PUBLIC_BACKEND_URL) return { endpoint: await getGraphQLEndpoint() };
  const { getServerGraphQLTarget: dashboardTarget } = await import("@/features/dashboard/lib/getBaseUrl");
  return dashboardTarget(sourceHeaders);
}
