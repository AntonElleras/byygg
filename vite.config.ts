import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { aiPlugin } from './server/vitePlugin'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Läser ANTHROPIC_API_KEY från .env.local. Tomt prefix gör att även variabler
  // utan VITE_ läses, men de används bara här på servern och skickas aldrig till webbläsaren.
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), aiPlugin(env)],
  }
})
