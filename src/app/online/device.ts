/** What kind of device this is, as far as the screens need to know. */

type About = Pick<Navigator, 'userAgent' | 'maxTouchPoints'>

/** An iPad says it is a Mac, but no Mac has a touch screen. */
export const isTablet = ({ userAgent, maxTouchPoints }: About = navigator): boolean =>
  /iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)

/** Offered as the name of this device, for the architect to change. */
export function deviceName(about: About = navigator): string {
  if (isTablet(about)) return 'iPad'
  const [, name] = [[/iPhone/, 'iPhone'], [/Android/, 'Android'], [/Macintosh/, 'Mac']].find(([sign]) => (sign as RegExp).test(about.userAgent)) ?? []
  return name as string | undefined ?? 'Ordinateur'
}

/** Opened from the Home Screen or the dock, and not in a browser. */
export const isInstalled = (): boolean => matchMedia('(display-mode: standalone)').matches
