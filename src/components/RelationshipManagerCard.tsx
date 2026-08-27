import { useEffect, useState } from 'react'
import { MessageCircle, Phone } from 'lucide-react'
import { supabase } from '../lib/supabase'

export interface RelationshipManager {
  name: string | null
  phone: string | null
  whatsapp: string | null
}

/** Reduce a phone number to bare digits for a wa.me link (drops +, spaces, etc). */
export function toWhatsAppDigits(value: string): string {
  return value.replace(/\D/g, '')
}

/**
 * Fetch the single global relationship manager (any authenticated user may
 * read it). Blank fields are normalised to null so callers can hide the pieces
 * that aren't set.
 */
export function useRelationshipManager() {
  const [rm, setRm] = useState<RelationshipManager | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    supabase.rpc('brixon_get_relationship_manager').then(({ data, error }) => {
      if (!active) return
      const row = (data ?? null) as RelationshipManager | null
      if (error || !row) {
        setRm(null)
        setLoading(false)
        return
      }
      setRm({
        name: row.name?.trim() || null,
        phone: row.phone?.trim() || null,
        whatsapp: row.whatsapp?.trim() || null,
      })
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [])

  return { rm, loading }
}

/**
 * The buyer-facing "Your relationship manager" card — name plus tap-to-call and
 * tap-to-WhatsApp actions. Renders nothing until loaded and nothing at all when
 * no RM is set; each action hides on its own when its number is missing.
 */
export default function RelationshipManagerCard() {
  const { rm, loading } = useRelationshipManager()
  if (loading || !rm) return null

  const hasAny = Boolean(rm.name || rm.phone || rm.whatsapp)
  if (!hasAny) return null

  const wa = rm.whatsapp ? toWhatsAppDigits(rm.whatsapp) : ''

  return (
    <section className="space-y-4 rounded-xl border border-selvedge bg-cloth p-5">
      <div className="space-y-1">
        <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-thread">
          Your relationship manager
        </h2>
        <p className="font-fraunces text-xl text-ink">
          {rm.name ?? 'Brixon desk'}
        </p>
      </div>

      {rm.phone || wa ? (
        <div className="flex flex-wrap gap-2">
          {rm.phone ? (
            <a
              href={`tel:${rm.phone}`}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-orange px-5 font-mono text-xs uppercase tracking-widest text-cloth transition hover:bg-orange-deep"
            >
              <Phone size={16} />
              Call
            </a>
          ) : null}
          {wa ? (
            <a
              href={`https://wa.me/${wa}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-[#25D366] px-5 font-mono text-xs uppercase tracking-widest text-white transition hover:bg-[#1EBE5D]"
            >
              <MessageCircle size={16} />
              WhatsApp
            </a>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}

/**
 * Compact relationship-manager row for the buyer nav drawer — name with
 * icon-only call / WhatsApp tap targets (44px). Same graceful hiding rules.
 */
export function RelationshipManagerCompact() {
  const { rm, loading } = useRelationshipManager()
  if (loading || !rm) return null

  const hasAny = Boolean(rm.name || rm.phone || rm.whatsapp)
  if (!hasAny) return null

  const wa = rm.whatsapp ? toWhatsAppDigits(rm.whatsapp) : ''

  return (
    <div className="border-t border-selvedge p-3">
      <div className="px-3 pb-2 font-mono text-[10px] uppercase tracking-[0.2em] text-thread">
        Relationship manager
      </div>
      <div className="flex items-center gap-2 px-3">
        <span className="min-w-0 flex-1 truncate font-grotesk text-sm text-ink">
          {rm.name ?? 'Brixon desk'}
        </span>
        {rm.phone ? (
          <a
            href={`tel:${rm.phone}`}
            aria-label="Call relationship manager"
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-selvedge text-ink-soft transition hover:bg-indigo-wash"
          >
            <Phone size={18} />
          </a>
        ) : null}
        {wa ? (
          <a
            href={`https://wa.me/${wa}`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="WhatsApp relationship manager"
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-selvedge text-[#25D366] transition hover:bg-indigo-wash"
          >
            <MessageCircle size={18} />
          </a>
        ) : null}
      </div>
    </div>
  )
}
