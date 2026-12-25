import { defineConfig } from "vitest/config";
import { loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

// 构建产物输出到独立 PenAI Chat BFF 网关的 ../gateway/public 目录，由网关同源托管。
// 开发期将 /api 与 /chat-auth 代理到本地 BFF 网关（默认 http://127.0.0.1:3000）。
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "CHAT_DEV_");
  const gatewayUrl = env.CHAT_DEV_GATEWAY_URL || "http://127.0.0.1:3000";
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { "@": path.resolve(__dirname, "src") },
    },
    server: {
      port: 5174,
      proxy: {
        "/api": {
          target: gatewayUrl,
          changeOrigin: true,
        },
        "/chat-auth": {
          target: gatewayUrl,
          changeOrigin: true,
        },
      },
    },
    build: {
      outDir: path.resolve(__dirname, "../gateway/public"),
      emptyOutDir: true,
      rollupOptions: {
        output: {
          manualChunks(moduleId) {
            const marker = "/node_modules/";
            const markerIndex = moduleId.lastIndexOf(marker);
            if (markerIndex < 0) return undefined;

            const parts = moduleId.slice(markerIndex + marker.length).split("/");
            const packageName = parts[0]?.startsWith("@")
              ? `${parts[0]}/${parts[1]}`
              : parts[0];
            if (!packageName) return undefined;

            if (["react", "react-dom", "scheduler"].includes(packageName)) {
              return "vendor-react";
            }
            if (["reactflow", "@xyflow/react"].includes(packageName)) {
              return "vendor-graph";
            }
            if (packageName === "recharts" || packageName.startsWith("d3-")) {
              return "vendor-charts";
            }
            if (
              ["react-markdown", "remark-gfm", "unified"].includes(packageName) ||
              packageName.startsWith("remark-") ||
              packageName.startsWith("rehype-")
            ) {
              return "vendor-markdown";
            }
            return undefined;
          },
        },
      },
    },
    test: {
      environment: "jsdom",
      setupFiles: ["./src/test/setup.ts"],
    },
  };
});
