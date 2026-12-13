// Picks the extraction provider: Gemini when GEMINI_API_KEY + GEMINI_MODEL are set, else Claude.
import "server-only";
import { claudeModel, extractLabel as extractLabelClaude, type ExtractCallResult } from "./claude";
import { extractLabelGemini, geminiConfigured, geminiModel } from "./gemini";
import type { LabelImage } from "./extractPrompt";

export const extractProvider = (): "gemini" | "anthropic" | null =>
  geminiConfigured() ? "gemini" : process.env.ANTHROPIC_API_KEY ? "anthropic" : null;

export const extractModel = () => (extractProvider() === "gemini" ? geminiModel() : claudeModel());

/** One model call for up to 3 photos of one packet (quota: 1 per call). `focus` makes it a T4 second read of those rows. */
export function extractLabel(images: LabelImage[], focus?: readonly string[]): Promise<ExtractCallResult> {
  return extractProvider() === "gemini" ? extractLabelGemini(images, focus) : extractLabelClaude(images, focus);
}
