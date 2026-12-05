// Picks the extraction provider: Gemini when GEMINI_API_KEY + GEMINI_MODEL are set, else Claude.
import "server-only";
import { claudeModel, extractLabel as extractLabelClaude, type ExtractCallResult } from "./claude";
import { extractLabelGemini, geminiConfigured, geminiModel } from "./gemini";
import type { ImageType } from "./upload";

export const extractProvider = (): "gemini" | "anthropic" | null =>
  geminiConfigured() ? "gemini" : process.env.ANTHROPIC_API_KEY ? "anthropic" : null;

export const extractModel = () => (extractProvider() === "gemini" ? geminiModel() : claudeModel());

export function extractLabel(image: Uint8Array, mediaType: ImageType): Promise<ExtractCallResult> {
  return extractProvider() === "gemini" ? extractLabelGemini(image, mediaType) : extractLabelClaude(image, mediaType);
}
