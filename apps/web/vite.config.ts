import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';
import { readdirSync, rmSync, existsSync } from 'fs';

/**
 * Strips unused legacy/dev assets from dist/ during production builds
 * (never touches source files in apps/web/public/) so public hosting stays compact (~18 MB total).
 */
function pruneUnusedDistAssets(): Plugin {
  return {
    name: 'prune-unused-dist-assets',
    closeBundle() {
      const distDir = resolve(__dirname, 'dist');
      const removePath = (rel: string) => {
        const full = resolve(distDir, rel);
        if (existsSync(full)) rmSync(full, { recursive: true, force: true });
      };
      const removeMatching = (relDir: string, pattern: RegExp) => {
        const dir = resolve(distDir, relDir);
        if (!existsSync(dir)) return;
        for (const f of readdirSync(dir)) {
          if (pattern.test(f)) rmSync(resolve(dir, f), { force: true });
        }
      };

      // Story cutscenes (on hold; Story mode locked)
      removePath('cutscenes');
      // Uncompressed MP3 music/ambience (compressed .m4a versions are used)
      removeMatching('audio/music', /\.mp3$/i);
      removeMatching('audio/ambience', /\.mp3$/i);
      // Giant legacy footstep MP3s (compressed .m4a/.ogg are used)
      removePath('audio/sfx/footstep_stone.mp3');
      removePath('audio/sfx/footstep_wood.mp3');
      // Legacy orientation key art & uncompressed 1600px PNG (WebP + og-image.jpg are used)
      removeMatching('art', /^key_art_(dark|bright)_/i);
      removeMatching('art', /_v1\.(png|jpg)$/i);
      removePath('art/key_art_square_1600.png');
    },
  };
}

export default defineConfig({
  plugins: [react(), pruneUnusedDistAssets()],
  server: {
    host: true,
    port: 5173,
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        viewer: resolve(__dirname, 'viewer.html'),
      },
      output: {
        manualChunks: {
          vendor_react: ['react', 'react-dom', 'zustand'],
          vendor_three: ['three', 'three-stdlib'],
          vendor_r3f: ['@react-three/fiber', '@react-three/drei'],
        },
      },
    },
  },
});
