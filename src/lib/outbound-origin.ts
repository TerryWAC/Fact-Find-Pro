/**
 * Which address goes into links that are emailed or handed to someone else
 * (activation links, the Version 1 retirement notice).
 *
 * An admin can be signed in on one of Vercel's own deployment addresses, and
 * the team-scoped ones sit behind Vercel's team-only login. A link built from
 * such an address sends the recipient to a "request access" wall instead of
 * the product. In production these links therefore always carry the product's
 * public address. An attached custom domain is left exactly as it is.
 *
 * Pure functions, no I/O. See src/lib/auth-origin.ts for the request wiring.
 */

export interface OutboundOriginContext {
  /** process.env.VERCEL_ENV */
  vercelEnv?: string
  /** process.env.NEXT_PUBLIC_APP_URL */
  appUrl?: string
  /** The product's public address, e.g. https://www.factfindpro.com */
  productionOrigin: string
}

function hostnameOf(origin: string): string | null {
  try {
    return new URL(origin).hostname.toLowerCase()
  } catch {
    return null
  }
}

/** True for Vercel's own deployment addresses: project, team-scoped and per-deployment URLs. */
export function isVercelDeploymentOrigin(origin: string): boolean {
  const hostname = hostnameOf(origin)
  return hostname !== null && (hostname === 'vercel.app' || hostname.endsWith('.vercel.app'))
}

/**
 * The origin to put in a link someone else will open.
 *
 * Outside production the request origin is kept, so previews and local runs
 * keep pointing at themselves. In production a Vercel deployment address (or
 * anything that is not a usable URL) is replaced by the configured public
 * address, falling back to the product's own domain.
 */
export function resolveOutboundOrigin(requestOrigin: string, context: OutboundOriginContext): string {
  const current = requestOrigin.replace(/\/$/, '')
  if (context.vercelEnv !== 'production') return current
  if (hostnameOf(current) !== null && !isVercelDeploymentOrigin(current)) return current

  const explicit = context.appUrl?.trim().replace(/\/$/, '')
  if (explicit && hostnameOf(explicit) !== null && !isVercelDeploymentOrigin(explicit)) return explicit
  return context.productionOrigin.replace(/\/$/, '')
}
