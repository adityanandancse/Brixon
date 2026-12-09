/**
 * Shared messaging for the buyer order / enquiry submit flows.
 *
 * Articles can be hidden from an individual buyer (per-buyer hidden rules). When
 * a hidden item is still sitting in a cart, the order/enquiry RPCs reject it with
 * "article_hidden" (optionally "article_hidden:<article_no>"). We translate that
 * into one calm, buyer-facing line so the submission fails cleanly.
 */

/** The friendly line shown when a cart/order item has been hidden from the buyer. */
export const ARTICLE_UNAVAILABLE_MESSAGE =
  'This article is no longer available to you.'

/**
 * True when a submit/order RPC failed because an article is now hidden from this
 * buyer. The RPC raises "article_hidden" or "article_hidden:<article_no>".
 */
export function isArticleHiddenError(raw: string | null | undefined): boolean {
  return (raw ?? '').includes('article_hidden')
}
