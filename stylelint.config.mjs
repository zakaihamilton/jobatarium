export default {
  extends: ["stylelint-config-standard"],
  overrides: [
    {
      files: ["src/**/*.module.css"],
      rules: {
        "selector-class-pattern": "^(?:[a-z][a-zA-Z0-9]*|[a-z][a-z0-9]*(?:-[a-z0-9]+)*)$",
        "selector-pseudo-class-no-unknown": [true, { ignorePseudoClasses: ["global"] }],
      },
    },
  ],
  rules: {
    "custom-property-empty-line-before": null,
    "declaration-empty-line-before": null,
    "import-notation": null,
    "media-feature-range-notation": null,
    "no-descending-specificity": null,
    "rule-empty-line-before": null,
  },
};
