import { floorPixels, surfacePixels, type FloorId, type SurfaceId } from './generate'

export type TextureJob = { kind: 'surface'; id: SurfaceId } | { kind: 'floor'; id: FloorId }

const post = self.postMessage.bind(self) as (m: unknown, t: Transferable[]) => void

self.onmessage = ({ data: job }: MessageEvent<TextureJob>) => {
  if (job.kind === 'surface') {
    const { data, size } = surfacePixels(job.id)
    post({ size, layers: [data] }, [data.buffer])
  } else {
    const { size, color, normal, rough } = floorPixels(job.id)
    post({ size, layers: [color, normal, rough] }, [color.buffer, normal.buffer, rough.buffer])
  }
}
