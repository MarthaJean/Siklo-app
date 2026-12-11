import type { tx } from "@/stores/locale";

declare module "vue" {
  interface ComponentCustomProperties {
    $tx: typeof tx;
  }
}

export {};
