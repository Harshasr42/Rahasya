// The nutrients shown first (Quick View, photo review). Everything else stays one tap away.
import type { NutrientId } from "@/types/nutrition";

export const ESSENTIALS: NutrientId[] = ["energy", "total_sugars", "sodium", "saturated_fat", "protein"];
export const isEssential = (id: NutrientId) => ESSENTIALS.includes(id);
