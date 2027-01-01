/** A figure that was refused, or whose unit is asked, is not left behind without a word: the form waits, and shows it. */
export function isWaiting(form: Element | null | undefined): boolean {
  const field = form?.querySelector('[aria-invalid="true"]')
  field?.scrollIntoView({ block: 'center' })
  return Boolean(field)
}
