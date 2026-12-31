import { fileURLToPath } from "node:url";
import { defineConfig, configDefaults } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)).replace(/\/$/, "") } },
  test: {
    environment: "node",
    // Las pruebas de las edge functions corren con Deno (ver supabase/README.md).
    exclude: [...configDefaults.exclude, "supabase/**"],
  },
});
