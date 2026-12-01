// `swagger-ui-dist` ships a UMD bundle without TypeScript declarations.
// The docs page only needs the default factory, so a minimal shim is enough.
declare module "swagger-ui-dist/swagger-ui-bundle.js" {
  const SwaggerUIBundle: unknown;
  export default SwaggerUIBundle;
}
