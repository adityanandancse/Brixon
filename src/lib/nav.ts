import type { useNavigate } from '@tanstack/react-router'

export type AppNavigate = ReturnType<typeof useNavigate>

/**
 * Navigate to a route that isn't part of the type-safe route tree yet.
 *
 * A few destinations arrive in later phases — /admin (admin console) and
 * /article/$id (article detail, Part 2). Until their files exist the router's
 * generated types don't know them, so we navigate by path through a loosened
 * signature. Everywhere else, use the typed `navigate` directly.
 */
export function navigateToPath(
  navigate: AppNavigate,
  to: string,
  params?: Record<string, string>,
): void {
  const loose = navigate as unknown as (opts: {
    to: string
    params?: Record<string, string>
  }) => Promise<void>
  void loose({ to, params })
}
