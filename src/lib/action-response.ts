/**
 * Shared type for server action results. Used by ai/flows and other server modules.
 */
export interface ActionResponse {
  success: boolean;
  message?: string;
  error?: string;
}
