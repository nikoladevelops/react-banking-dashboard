/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Defaults to same-origin "/api". */
  readonly VITE_API_BASE_URL?: string;
  /** Optional: shows a "fill in demo login" button on the login page. */
  readonly VITE_DEMO_USERNAME?: string;
  readonly VITE_DEMO_PASSWORD?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module "*.svg?react" {
  import * as React from "react";
  const ReactComponent: React.FunctionComponent<React.SVGProps<SVGSVGElement>>;
  export default ReactComponent;
}
