import type { OpenLinks } from '../../online/types'

/** What « Votre compte » says of who comes in without being a device: the Claude accounts, and the clients who have a link. */

export const claudeText = (count: number) => (count === 0 ? "Aucun compte Claude n'est relié."
  : count === 1 ? 'Un compte Claude est relié. Il ne lit et ne propose que dans un projet dont vous lui donnez la ligne.'
    : `${count} comptes Claude sont reliés. Ils ne lisent et ne proposent que dans un projet dont vous leur donnez la ligne.`)

export function linksText(links: readonly OpenLinks[]): string {
  const count = links.reduce((sum, one) => sum + one.count, 0)
  if (count === 0) return "Aucun lien n'est ouvert."
  if (count === 1) return `Un lien est ouvert, pour ${links[0]!.name}. Il se retire dans le menu de ce projet, avec « Liens pour vos clients ».`
  return `${count} liens sont ouverts : ${links.map((one) => `${one.name} (${one.count})`).join(', ')}. Ils se retirent dans le menu de chaque projet, avec « Liens pour vos clients ».`
}
