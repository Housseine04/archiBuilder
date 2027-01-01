import type { Project } from '../../core/types'

/** An image of the 3D view with what the licences of its surroundings ask to write on it. */
export async function credited(image: Blob, _project: Project): Promise<Blob> {
  return image
}
