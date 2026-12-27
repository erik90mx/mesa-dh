// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="../../motor/src/types/dice-box-threejs.d.ts" />

declare module "*/openai-tool-route.mjs" {
  export function toolRouteFromError(body: string): "chat" | "chat-no-reasoning" | "responses" | null;
}
