const features = ["auth", "sites", "categories", "tags", "settings"];

const crossFeatureRules = features.map((feature) => ({
  name: `no-${feature}-cross-feature-internals`,
  severity: "error",
  from: { path: `^src/features/${feature}/` },
  to: {
    path: `^src/features/(?!${feature}/)[^/]+/(?!(index|actions|types)\\.ts$)`,
  },
}));

module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "app-does-not-import-db-internals",
      severity: "error",
      from: { path: "^src/app" },
      to: { path: "^src/(platform/db|features/.+/(repository|service))" },
    },
    {
      name: "components-do-not-import-db-internals",
      severity: "error",
      from: { path: "^src/(features/.+/components|shared/ui)" },
      to: { path: "^src/(platform/db|features/.+/(repository|service))" },
    },
    {
      name: "platform-does-not-import-features",
      severity: "error",
      from: { path: "^src/platform" },
      to: { path: "^src/features" },
    },
    ...crossFeatureRules,
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsConfig: { fileName: "tsconfig.json" },
    enhancedResolveOptions: { exportsFields: ["exports"] },
    reporterOptions: { text: { highlightFocused: true } },
  },
};
