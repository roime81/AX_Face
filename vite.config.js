import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { axMiddleware } from './server/bridge.js';
const bridge = { name:'ax-face-local-bridge', configureServer(server){server.middlewares.use(axMiddleware)}, configurePreviewServer(server){server.middlewares.use(axMiddleware)} };
export default defineConfig({plugins:[svelte(),bridge],server:{host:'127.0.0.1',port:5173,strictPort:true},preview:{host:'127.0.0.1',port:4173,strictPort:true}});