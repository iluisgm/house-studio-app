import { CATEGORY_IDS, CLOSET_MODULE_TYPES, MODEL_KINDS } from '../src/core/types'

/**
 * Esquemas de las dos propuestas estructuradas (casa y closet). server/aiPlugin.ts ofrece el del modo actual como
 * herramienta y el modelo la llama al final de su respuesta para entregar un diseño estructurado; el cliente valida y corrige todo antes de aplicarlo (src/ai/applyProposal.ts).
 */

const FLOORS = ['marble', 'wood', 'tile', 'concrete', 'carpet', 'vinyl'] as const
const MOUNTS = ['floor', 'wall', 'ceiling'] as const
const MATERIALS = ['board', 'wire', 'fabric', 'plastic'] as const
const FILLS = ['none', 'shirts', 'long', 'pants', 'folded', 'shoes', 'boxes', 'suitcases', 'bags'] as const

const styleSchema = {
  type: 'object',
  description: 'Estilo de diseño resultante (de la inspiración del usuario o el que tú propones).',
  properties: {
    name: { type: 'string', description: 'Nombre corto del estilo, p. ej. "Japandi cálido".' },
    palette: {
      type: 'array',
      description: '3 a 6 colores hexadecimales (#rrggbb) de la paleta.',
      items: { type: 'string' },
    },
    notes: { type: 'string', description: 'Una o dos frases sobre materiales, ambiente y cómo se adaptó a las medidas reales.' },
  },
  required: ['name', 'palette', 'notes'],
}

export const PROPOSE_HOUSE_TOOL = {
  name: 'propose_house_design',
  description:
    'Propone cambios al diseño de la CASA: objetos nuevos a colocar (muebles, lámparas, decoración, etc.), objetos existentes a quitar y, opcionalmente, color de paredes y piso. Todo en centímetros y en el sistema de ejes del plano. El usuario revisará la propuesta y decidirá si aplicarla. Úsala cuando el usuario pida diseñar, amueblar, reorganizar o adaptar un estilo; para preguntas simples responde sólo con texto.',
  input_schema: {
    type: 'object',
    properties: {
      summary: { type: 'string', description: 'Resumen de 1 a 3 frases de lo que propones y por qué.' },
      style: styleSchema,
      wallColor: { type: 'string', description: 'Color hexadecimal para pintar todas las paredes (opcional).' },
      floor: { type: 'string', enum: [...FLOORS], description: 'Material de piso (opcional).' },
      remove_item_ids: {
        type: 'array',
        description: 'Ids EXACTOS de objetos ya colocados que se deben quitar (opcional). Sólo ids que existan en el contexto.',
        items: { type: 'string' },
      },
      items: {
        type: 'array',
        description: 'Objetos NUEVOS a colocar. x, y = centro de la huella en cm del plano.',
        items: {
          type: 'object',
          properties: {
            catalogId: { type: 'string', description: 'Id del catálogo si hay algo parecido (preferido). Omitir si es a medida.' },
            name: { type: 'string', description: 'Nombre en español, p. ej. "Sofá 3 plazas lino".' },
            kind: { type: 'string', enum: [...MODEL_KINDS], description: 'Tipo de modelo 3D procedural más parecido.' },
            width: { type: 'number', description: 'Ancho en cm (eje X local del objeto).' },
            depth: { type: 'number', description: 'Fondo en cm (eje Z local; el frente apunta a +y a 0°).' },
            height: { type: 'number', description: 'Alto en cm.' },
            x: { type: 'number', description: 'Centro de la huella, cm, x→derecha.' },
            y: { type: 'number', description: 'Centro de la huella, cm, y→abajo.' },
            rotation: { type: 'number', description: 'Grados horarios vistos desde arriba. 0° = frente hacia +y (abajo en el plano).' },
            elevation: { type: 'number', description: 'Base sobre el piso en cm (0 para objetos de piso; p. ej. 120 para un espejo de pared).' },
            color: { type: 'string', description: 'Color principal hexadecimal #rrggbb.' },
            accent: { type: 'string', description: 'Color secundario hexadecimal opcional.' },
            mount: { type: 'string', enum: [...MOUNTS], description: 'floor = apoyado en el piso, wall = colgado de pared, ceiling = techo.' },
            reason: { type: 'string', description: 'Por qué va ahí (una frase).' },
          },
          required: ['name', 'kind', 'width', 'depth', 'height', 'x', 'y', 'rotation', 'color', 'mount', 'reason'],
        },
      },
    },
    required: ['summary', 'style', 'items'],
  },
} as const

export const PROPOSE_CLOSET_TOOL = {
  name: 'propose_closet_design',
  description:
    'Propone un diseño completo de módulos para el CLOSET activo (reemplaza los módulos actuales). Las cajas están en la elevación frontal: x desde la cara interior izquierda, y desde el piso hasta el borde inferior del módulo, en centímetros. El usuario revisará la propuesta y decidirá si aplicarla. Úsala cuando el usuario pida organizar o rediseñar el closet; para preguntas simples responde sólo con texto.',
  input_schema: {
    type: 'object',
    properties: {
      summary: { type: 'string', description: 'Resumen de 1 a 3 frases de la organización propuesta y por qué.' },
      style: styleSchema,
      frameColor: { type: 'string', description: 'Color hexadecimal del marco/estructura (opcional).' },
      boardColor: { type: 'string', description: 'Color hexadecimal de los tableros (opcional).' },
      modules: {
        type: 'array',
        description: 'Lista COMPLETA de módulos del closet resultante.',
        items: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: [...CLOSET_MODULE_TYPES] },
            x: { type: 'number', description: 'cm desde la cara interior izquierda hasta el borde izquierdo del módulo.' },
            y: { type: 'number', description: 'cm desde el piso hasta el borde INFERIOR del módulo.' },
            width: { type: 'number', description: 'Ancho en cm (divider: grosor del panel).' },
            height: { type: 'number', description: 'Alto en cm (shelf: grosor de la tablilla; rod: zona de colgado).' },
            depth: { type: 'number', description: 'Fondo en cm (opcional; por defecto el fondo interior).' },
            count: { type: 'integer', description: 'drawers: nº de gavetas · shoeRack: nº de niveles · cubby: nº de filas.' },
            columns: { type: 'integer', description: 'cubby: nº de columnas.' },
            fill: { type: 'string', enum: [...FILLS], description: 'Contenido de ejemplo para visualizar la capacidad.' },
            color: { type: 'string', description: 'Color hexadecimal opcional.' },
            material: { type: 'string', enum: [...MATERIALS], description: 'Material con que se dibuja (opcional; por defecto board).' },
            label: { type: 'string', description: 'Etiqueta corta, p. ej. "Camisas" o "Ropa de ella".' },
          },
          required: ['type', 'x', 'y', 'width', 'height'],
        },
      },
    },
    required: ['summary', 'style', 'modules'],
  },
} as const

/* ------------------------------------------------------------ artículos para el catálogo compartido */

const hexSchema = { type: 'string', description: 'Color hexadecimal #rrggbb.' }

/** Un artículo propuesto para el catálogo (espejo de CatalogItemDraft; el servidor lo sanea con sanitizeCatalogDraft). */
export const CATALOG_ITEM_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string', description: 'Nombre en español, estilo "VIDJA lámpara de piso, blanco".' },
    category: { type: 'string', enum: CATEGORY_IDS.filter((c) => c !== 'custom') },
    kind: { type: 'string', enum: [...MODEL_KINDS], description: 'Modelo 3D procedural más parecido.' },
    width: { type: 'number', description: 'Ancho frontal en cm (diámetro si es redondo).' },
    depth: { type: 'number', description: 'Fondo de atrás a frente en cm (diámetro si es redondo).' },
    height: { type: 'number', description: 'Alto total en cm.' },
    color: hexSchema,
    accent: hexSchema,
    mount: { type: 'string', enum: [...MOUNTS] },
    elevation: { type: 'number', description: 'cm del piso a la base; sólo para objetos de pared/techo.' },
    emitsLight: { type: 'boolean', description: 'true en lámparas.' },
    brand: { type: 'string', description: 'Tienda o marca: "IKEA", "Ashley", "Amazon"…' },
    url: { type: 'string', description: 'Enlace del producto.' },
    price: { type: 'number', description: 'Precio, sólo el número (sin moneda).' },
    approx: { type: 'boolean', description: 'true si alguna medida no está en la ficha y es estimada.' },
    needsReview: { type: 'boolean', description: 'true si ningún kind encaja bien.' },
    note: { type: 'string', description: 'Nota corta: de dónde salen las medidas, qué falta verificar.' },
    tags: { type: 'array', items: { type: 'string' }, description: 'Palabras clave en español, minúsculas.' },
    params: {
      type: 'object',
      description: 'Parámetros del modelo 3D (ver la guía de params).',
      additionalProperties: { type: ['string', 'number', 'boolean'] },
    },
  },
  required: ['name', 'category', 'kind', 'width', 'depth', 'height', 'color', 'mount'],
}
