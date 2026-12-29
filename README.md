# House Studio

App web para diseñar tu casa en 3D y **medir antes de comprar**: dibuja el plano con medidas reales, coloca muebles a
escala, diseña closets, mira la luz de día y de noche, y deja que tu propia IA (Claude Code, Codex u otra) diseñe contigo.

- **Plano 2D y vista 3D** a la vez, con recorrido en primera persona.
- **Catálogo** de muebles generados por código a partir de sus medidas, y objetos a medida.
- **Closets** por módulos (tubos, tablillas, gaveteros, zapateras) con revisión de medidas.
- **Conecta tu IA** por [MCP](https://modelcontextprotocol.io): le pides «crea una sala de 4 × 5 con una cocina al lado» y lo hace aquí mismo.
- **Chat dentro de la app**, opcional y con clave de API: propone cambios que tú decides si aplicar. Entiende fotos y enlaces de productos.

Tu proyecto se guarda en el navegador; los botones Guardar / Abrir lo pasan a un archivo.

## Ejecutar

Necesitas [Node.js](https://nodejs.org) 22.12 o posterior.

```sh
cd app
npm install
npm run dev
```

Abre <http://localhost:5180>.

## Conectar tu IA (Claude Code, Codex…)

La app es también un servidor MCP. Tu IA se conecta con la cuenta que ya tienes en ella; no hace falta clave de API.

1. Con la app abierta, entra en **Asistente IA** y enciende **Dejar que una IA se conecte**.
2. Elige tu programa y pulsa **Copiar con la clave**.
   - **Claude Code:** pega el comando en una terminal, una sola vez.
   - **Codex:** pega el texto al final de `~/.codex/config.toml`.
   - **Otra:** cualquier programa que acepte servidores MCP por HTTP con una cabecera `Authorization`.
3. Abre una conversación nueva en tu IA y pídele lo que quieras.

| Tu IA puede | Herramientas |
|---|---|
| Ver el proyecto, el catálogo y la imagen 3D | `get_project`, `search_catalog`, `take_screenshot` |
| Crear el plano: habitaciones, paredes, puertas y ventanas | `create_rooms`, `update_rooms`, `add_walls`, `update_walls`, `add_openings`, `update_openings`, `new_house` |
| Colocar objetos y cambiar sus medidas, posición y color | `add_items`, `update_items`, `add_to_catalog` |
| Pintar, cambiar pisos, la hora y las luces | `set_house_style`, `update_rooms`, `set_environment` |
| Diseñar closets | `save_closet`, `edit_closet_modules` |
| Borrar, deshacer y mover la vista | `delete_elements`, `undo`, `redo`, `set_view` |

La app tiene que estar abierta en el navegador: el proyecto vive ahí. Con varias pestañas trabaja la última que usaste. Cada
orden de la IA es un paso de **Ctrl+Z**. ChatGPT y Claude en la web no pueden conectarse, porque el servidor sólo existe en tu equipo.

## Chat dentro de la app, con clave de API

En el asistente pulsa **Prefiero chatear aquí dentro**, elige el proveedor, pega tu clave y pulsa **Conectar**. Luego elige el modelo.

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

- La conexión MCP está apagada hasta que la enciendes y pide una clave propia, guardada en `~/.house-studio/mcp.json`. Quien la
  tenga y llegue a tu equipo puede ver y cambiar el proyecto abierto; **Cambiar la clave** anula la anterior.
- La clave de API se guarda en tu equipo, en `~/.house-studio/ai.json` (sin cifrar), fuera del proyecto. No se envía al
  navegador ni entra en git. **Desconectar** la borra. Para usar otra carpeta, define `HOUSE_STUDIO_CONFIG_DIR`.
- Cada mensaje envía al proveedor el texto, las imágenes y las medidas del proyecto.
- El servidor sólo escucha en `localhost`. No lo abras a la red: no tiene inicio de sesión y cualquiera podría gastar tu clave.
- La conexión MCP, el chat y el catálogo propio viven en el servidor de `npm run dev`. La versión compilada (`npm run build`)
  funciona sin ellos.

## Desarrollo

```sh
npx tsc -b     # tipos
npm run lint
npm test       # MCP y proveedores de IA de punta a punta, simulados y sin claves
```

Las convenciones (todo en centímetros, ejes, estado) están en [docs/CONVENCIONES.md](docs/CONVENCIONES.md). Para añadir un
proveedor compatible con OpenAI basta una entrada en [`app/src/ai/providers.ts`](app/src/ai/providers.ts). Las herramientas
MCP se definen en [`app/src/mcp/tools.ts`](app/src/mcp/tools.ts) y se ejecutan en [`app/src/mcp/run.ts`](app/src/mcp/run.ts).

House Studio no está afiliado a las tiendas ni a las marcas que aparecen en el catálogo; sus nombres son de sus dueños.
Las medidas son de referencia: confírmalas en la ficha del producto antes de comprar.
