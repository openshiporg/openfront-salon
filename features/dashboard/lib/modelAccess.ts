import { redirect } from 'next/navigation'
import { getAuthenticatedUser } from '../actions'
import { canSeeModels, homePathFor } from './sidebarAccess'
import { platformNavItems } from '@/features/platform/lib/navigation'

/**
 * Raw model pages (/dashboard/<list>, /<id>, /create) are for whoever sets the system up.
 * Everyone else is sent to their own platform home, the same place "Dashboard" takes them.
 * A person may still open their own user record from the sidebar profile menu.
 */
export async function guardModelPage(item?: { listKey: string; id: string }) {
  const me: any = await getAuthenticatedUser()
  const user = me?.success ? me.data?.authenticatedItem : undefined
  if (!user) return // signed out: the middleware sends them to sign in
  if (canSeeModels(user)) return
  if (item && item.listKey === 'users' && item.id === user.id) return
  redirect(homePathFor(user, platformNavItems))
}
