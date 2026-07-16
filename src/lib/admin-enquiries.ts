import { supabase } from './supabase'

/**
 * An enquiry as the desk sees it in the dashboard and list — enriched with the
 * buyer's party name and item aggregates. Part 1 stays at enquiry level only
 * (no lot labels); the detail screen (Part 2) opens up the full desk view.
 */
export interface AdminEnquiry {
  id: string
  enquiry_ref: string
  status: string
  created_at: string
  buyer_id: string
  party_name: string
  articleCount: number
  totalMetres: number
}

interface EnquiryRow {
  id: string
  enquiry_ref: string
  status: string
  created_at: string
  buyer_id: string
}

interface BuyerRow {
  id: string
  party_name: string | null
}

interface ItemRow {
  enquiry_id: string
  metres: number
}

/**
 * Fetch every enquiry, newest first. As an admin, RLS grants a full read across
 * all buyers — the same query run as a buyer would return only their own rows,
 * which is the firewall working as intended.
 */
export async function fetchAdminEnquiries(): Promise<AdminEnquiry[]> {
  const { data, error } = await supabase
    .from('brixon_enquiries')
    .select('id, enquiry_ref, status, created_at, buyer_id')
    .order('created_at', { ascending: false })

  if (error) throw error
  const rows = (data ?? []) as EnquiryRow[]
  if (rows.length === 0) return []

  const buyerIds = [...new Set(rows.map((r) => r.buyer_id))]
  const enquiryIds = rows.map((r) => r.id)

  const [buyersRes, itemsRes] = await Promise.all([
    supabase.from('brixon_buyers').select('id, party_name').in('id', buyerIds),
    supabase
      .from('brixon_enquiry_items')
      .select('enquiry_id, metres')
      .in('enquiry_id', enquiryIds),
  ])

  const partyById = new Map<string, string>()
  for (const buyer of (buyersRes.data ?? []) as BuyerRow[]) {
    partyById.set(buyer.id, buyer.party_name ?? '—')
  }

  const aggByEnquiry = new Map<string, { count: number; metres: number }>()
  for (const item of (itemsRes.data ?? []) as ItemRow[]) {
    const entry = aggByEnquiry.get(item.enquiry_id) ?? { count: 0, metres: 0 }
    entry.count += 1
    entry.metres += item.metres
    aggByEnquiry.set(item.enquiry_id, entry)
  }

  return rows.map((row) => ({
    ...row,
    party_name: partyById.get(row.buyer_id) ?? '—',
    articleCount: aggByEnquiry.get(row.id)?.count ?? 0,
    totalMetres: aggByEnquiry.get(row.id)?.metres ?? 0,
  }))
}
