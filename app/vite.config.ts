import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import aiPlugin from './server/aiPlugin'
import catalogPlugin from './server/catalogPlugin'
import mcpPlugin from './server/mcpPlugin'

// Catálogo agregado por la persona. Se ignora en el vigilante de archivos: escribirlo no debe recargar la página
// (borraría la conversación en memoria). Ruta absoluta para no afectar a src/catalog/data.
const dataDir = fileURLToPath(new URL('./data', import.meta.url)).replace(/\\/g, '/')

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), aiPlugin(), catalogPlugin(), mcpPlugin()],
  server: {
    // Sólo este equipo. La API local usa la clave de IA de quien la configura y no tiene inicio de sesión:
    // con `host: true`, cualquiera de la red podría gastar esa clave.
    host: 'localhost',
    port: 5180,
    strictPort: true, // el proyecto se guarda en localStorage, que depende del puerto
    watch: { ignored: [`${dataDir}/**`] },
  },
})
