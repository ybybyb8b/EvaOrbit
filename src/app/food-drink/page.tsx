import type { Metadata } from "next";
import { FoodDrinkHome } from "./food-drink-home";

export const metadata: Metadata = { title: "Food & Drink" };
export default async function FoodDrinkPage({ searchParams }: { searchParams: Promise<{ record?: string; limit?: string }> }) {
  const { record, limit } = await searchParams;
  return <FoodDrinkHome initialLimitId={Number(limit) || undefined} initialRecord={record === "food" || record === "drink" ? record : undefined} />;
}
