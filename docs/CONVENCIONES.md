# Convenciones del código — House Studio

Para quien quiera modificar `app/`.

## Stack

Vite 8 · React 19 · TypeScript 7 (estricto) · three.js + @react-three/fiber 9 + @react-three/drei 10 ·
zustand 5 (+ immer, zundo para deshacer) · lucide-react (iconos) · CSS plano con variables (sin Tailwind).

Restricciones de TypeScript: `verbatimModuleSyntax` (usar `import type` para tipos) y `erasableSyntaxOnly`
(nada de `enum`, `namespace` ni parameter properties).

## Unidades y ejes (lo más importante)

- **Todo el dominio está en centímetros.** Nunca metros en datos.
- Plano 2D: `x` → derecha, `y` → abajo (igual que SVG).
- 3D: `X = plan.x`, `Z = plan.y`, `Y = altura`. Mundo three.js en metros.
- Todo lo que se dibuja desde el dominio va dentro de `<SceneCm>` (`scene/SceneCm.tsx`, un `<group scale={0.01}>`),
  así la geometría se construye directamente en cm.
- Los eventos de puntero de R3F (`e.point`) vienen en **metros de mundo** → usar `worldToPlan(e.point)`.
- Rotación de objetos: grados, horario visto desde arriba (como `rotate()` de SVG).
  En 3D: `rotation.y = rotationToY(grados)`. A 0° el frente del objeto mira a `+y` del plano (`+Z`).
- `PlacedItem.x/y` es el **centro** de la huella; `elevation` es la base sobre el piso.
- `Opening.offset` es la distancia desde `wall.a` al **centro** del hueco sobre el eje de la pared.

Ayudantes en `src/core/units.ts` (vectores, paredes, formato, `uid`, `areLightsOn`, `isNight`).

## Datos y estado

- Tipos: `src/core/types.ts` (contrato; no cambiar firmas, sólo agregar opcionales).
- Proyecto (persistido + deshacer): `src/store/useProject.ts`.
  - Leer: `useProject((s) => s.project.house.walls)`.
  - Escribir: acciones (`addWall`, `updateItem`, …) o `mutate((p) => { … })` (immer, 1 paso de deshacer).
  - Arrastres: `beginGesture()` en pointerdown → `mutate`/`update*` en cada move → `endGesture()` en pointerup.
- UI (no persistido): `src/store/useUI.ts` — `mode`, `view`, `tool`, `selection`, `placingCatalogId`,
  `wallView`, `showCeiling`, `showDimensions`, `gridSnap`, `collisions`, …
- Catálogo: `src/catalog/index.ts` → `CATALOG`, `CATEGORIES`, `getCatalogItem(id)`, `useFullCatalog()`.
- Deshacer/rehacer (Ctrl+Z / Ctrl+Y) y guardar/abrir los maneja el shell (`ui/TopBar`): **no** duplicar esos atajos.

## Estilo visual

- Usar las variables y clases de `src/styles/tokens.css` (`.panel`, `.btn`, `.btn-primary`, `.btn-accent`,
  `.icon-btn`, `.segmented`, `.field`, `.label`, `.chip`, `.badge`, `.hint`, `.pop-in`). No colores sueltos en la UI.
- Tono: juguetón y moderno (inspiración "modo construcción" de un simulador de vida): esquinas redondeadas,
  botones con rebote, paneles flotantes. Textos de interfaz en **español**.
- CSS propio de cada módulo en un `.css` dentro de su carpeta, con prefijo de clase propio
  (`.p2d-…`, `.s3d-…`, `.clo-…`, `.ai-…`) para no chocar.
- Cada componente raíz de módulo llena su contenedor (`width:100%; height:100%`).

## Verificar

Desde `app/`: `npx tsc -b`, `npm run lint` y `npm test`. Sin assets externos (modelos o texturas por red): todo es procedural.
