# House Studio

App web para diseñar tu casa en 3D y **medir antes de comprar**: dibuja el plano con medidas reales, coloca muebles a
escala, diseña closets, mira la luz de día y de noche, y pide ideas a un asistente de IA con el proveedor que tú conectes.

- **Plano 2D y vista 3D** a la vez, con recorrido en primera persona.
- **Catálogo** de muebles generados por código a partir de sus medidas, y objetos a medida.
- **Closets** por módulos (tubos, tablillas, gaveteros, zapateras) con revisión de medidas.
- **Asistente de IA** opcional: propone cambios que tú decides si aplicar. Entiende fotos y enlaces de productos.

Tu proyecto se guarda en el navegador; los botones Guardar / Abrir lo pasan a un archivo.

## Ejecutar

Necesitas [Node.js](https://nodejs.org) 22.12 o posterior.

```sh
cd app
npm install
npm run dev
```

Abre <http://localhost:5180>.

## Conectar tu proveedor de IA

Abre el asistente, elige el proveedor, pega tu clave y pulsa **Conectar**. Luego elige el modelo.

| Proveedor | Clave |
|---|---|
| Anthropic (Claude) | [platform.claude.com](https://platform.claude.com/settings/keys) |
| OpenAI | [platform.openai.com](https://platform.openai.com/api-keys) |
| Google Gemini | [aistudio.google.com](https://aistudio.google.com/apikey) |
| OpenRouter | [openrouter.ai](https://openrouter.ai/keys) |
| Ollama, LM Studio | No hace falta: corren en tu equipo |
| Otro compatible con OpenAI | La de tu servicio, si la pide |

El modelo debe admitir **herramientas** (para entregar propuestas) y, si vas a usar fotos, **visión**. En Ollama y
LM Studio sube el contexto a 32 mil tokens o más: con menos, las instrucciones no caben y las respuestas salen mal.

### Privacidad y seguridad

- La clave se guarda en tu equipo, en `~/.house-studio/ai.json` (sin cifrar), fuera del proyecto. No se envía al
  navegador ni entra en git. **Desconectar** la borra. Para usar otra carpeta, define `HOUSE_STUDIO_CONFIG_DIR`.
- Cada mensaje envía al proveedor el texto, las imágenes y las medidas del proyecto.
- El servidor sólo escucha en `localhost`. No lo abras a la red: no tiene inicio de sesión y cualquiera podría gastar tu clave.
- El asistente y el catálogo propio viven en el servidor de `npm run dev`. La versión compilada (`npm run build`)
  funciona sin ellos.

## Desarrollo

```sh
npx tsc -b     # tipos
npm run lint
npm test       # proveedores de IA contra servidores simulados, sin claves
```

Las convenciones (todo en centímetros, ejes, estado) están en [docs/CONVENCIONES.md](docs/CONVENCIONES.md). Para añadir un
proveedor compatible con OpenAI basta una entrada en [`app/src/ai/providers.ts`](app/src/ai/providers.ts).

House Studio no está afiliado a las tiendas ni a las marcas que aparecen en el catálogo; sus nombres son de sus dueños.
Las medidas son de referencia: confírmalas en la ficha del producto antes de comprar.
