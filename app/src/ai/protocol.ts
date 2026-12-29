/**
 * Contrato cliente <-> servidor del asistente (/api/ai/*). Sólo tipos (se importan con `import type`).
 */
import type { CatalogItem } from '../core/types'
import type { AiModelInfo } from './models'
import type { ProviderId } from './providers'

export type AiMode = 'house' | 'closet'
export type ImageMediaType = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'

export type WirePart = { type: 'text'; text: string } | { type: 'image'; mediaType: ImageMediaType; data: string }

export interface WireMessage {
  role: 'user' | 'assistant'
  content: string | WirePart[]
}

export interface ChatRequestBody {
  messages: WireMessage[]
  /** Contexto del proyecto (JSON); lo construye src/ai/context.ts. */
  context: unknown
  mode: AiMode
}

export interface StatusResponse {
  /** Hay proveedor conectado y modelo elegido. */
  configured: boolean
  provider: { id: ProviderId; baseUrl: string } | null
  /** Si hay clave guardada. La clave en sí nunca sale del servidor local. */
  hasKey: boolean
  model: string
  models: AiModelInfo[]
  reason?: 'not_connected' | 'no_model'
}

/** POST /api/ai/provider */
export interface ConnectRequest {
  provider: ProviderId
  baseUrl?: string
  /** Vacía = conservar la guardada (sólo si el proveedor y la dirección no cambian). */
  apiKey?: string
}

export type ProposalTool = 'propose_house_design' | 'propose_closet_design'

export type StreamEvent =
  | { type: 'text'; text: string }
  | { type: 'proposal'; tool: ProposalTool; input: unknown }
  /** Muebles leídos de enlaces/capturas para agregar al catálogo compartido (ya saneados por el servidor). */
  | { type: 'catalog_items'; items: CatalogItemDraft[] }
  | { type: 'done'; stopReason: string | null; model: string; usage?: { input: number; output: number } }
  | { type: 'error'; message: string }

export interface FetchImageRequest {
  url: string
}
export interface FetchImageResponse {
  dataUrl: string
  title?: string
  sourceUrl: string
}

export interface ApiErrorBody {
  error: string
  code?: string
  /** true = la UI debe sugerir subir una captura. */
  suggestUpload?: boolean
}

/* ---- Catálogo compartido (/api/catalog/shared) ---- */

/** Artículo propuesto para el catálogo: un CatalogItem sin id (lo asigna el servidor al guardarlo). */
export type CatalogItemDraft = Omit<CatalogItem, 'id' | 'addedAt'>

/** GET /api/catalog/shared */
export interface SharedCatalogResponse {
  items: CatalogItem[]
  /** ISO de la última escritura (sirve para saber si hay cambios). */
  updatedAt: string | null
}

/** POST /api/catalog/shared — agrega o actualiza (mismo `url`, o mismo nombre sin url) */
export interface AddCatalogItemsRequest {
  items: CatalogItemDraft[]
}
export interface AddCatalogItemsResponse extends SharedCatalogResponse {
  /** Los artículos tal como quedaron guardados, en el mismo orden que la solicitud. */
  saved: CatalogItem[]
}
/** DELETE /api/catalog/shared/<id> -> SharedCatalogResponse */

/* ---- Propuestas (salida de las herramientas; NO confiables: se validan en applyProposal) ---- */

export interface StyleInfo {
  name?: string
  palette?: string[]
  notes?: string
}

export interface HouseItemProposal {
  catalogId?: string
  name?: string
  kind?: string
  width?: number
  depth?: number
  height?: number
  x?: number
  y?: number
  rotation?: number
  elevation?: number
  color?: string
  accent?: string
  mount?: string
  reason?: string
}

export interface HouseProposalInput {
  summary?: string
  style?: StyleInfo
  wallColor?: string
  floor?: string
  remove_item_ids?: string[]
  items?: HouseItemProposal[]
}

export interface ClosetModuleProposal {
  type?: string
  x?: number
  y?: number
  width?: number
  height?: number
  depth?: number
  count?: number
  columns?: number
  fill?: string
  color?: string
  label?: string
}

export interface ClosetProposalInput {
  summary?: string
  style?: StyleInfo
  frameColor?: string
  boardColor?: string
  modules?: ClosetModuleProposal[]
}
