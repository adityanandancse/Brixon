import type { TabKey } from '../components/BrixonTabBar'
import type { AppNavigate } from './nav'

/**
 * Single source of truth for where the buyer tab bar sends you. Every buyer
 * screen wires its BrixonTabBar through here so all four tabs stay live
 * everywhere.
 */
export function navigateTab(navigate: AppNavigate, tab: TabKey): void {
  switch (tab) {
    case 'search':
      void navigate({ to: '/catalogue', search: {} })
      break
    case 'saved':
      void navigate({ to: '/saved' })
      break
    case 'enquiries':
      void navigate({ to: '/enquiries' })
      break
    case 'you':
      void navigate({ to: '/profile' })
      break
  }
}
