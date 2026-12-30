import { defineConfig } from "vitest/config";

// 앱과 같은 "@/" 경로를 테스트에서도 쓴다.
export default defineConfig({ resolve: { alias: { "@": import.meta.dirname } } });
