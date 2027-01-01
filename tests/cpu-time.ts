/** The time this thread has spent calculating, in milliseconds. Other programs on the machine do not count, as they would with a clock. */
export const cpuTime = (): number => {
  const { user, system } = process.threadCpuUsage()
  return (user + system) / 1000
}
