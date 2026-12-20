/**
 * Centralized UI visibility feature flags.
 * Setting a flag to `false` hides the feature from all navigation, home cards,
 * command palette, and active tab views WITHOUT deleting any code or data.
 * Flip back to `true` at any time to restore the feature instantly.
 */
export const FEATURE_FLAGS = {
  majalis: false,
  chat: false,
} as const;
