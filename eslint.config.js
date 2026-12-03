import firebaseRulesPlugin from "@firebase/eslint-plugin-security-rules";

export default [
  {
    ignores: ["dist/**/*", "build/**/*", ".react-router/**/*", "node_modules/**/*"]
  },
  firebaseRulesPlugin.configs["flat/recommended"]
];
