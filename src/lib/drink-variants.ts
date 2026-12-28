import {calculateDrinkKcal,foodNutritionReference} from "./food-calculation.ts";
import type {DrinkLog,FoodLibraryItem,FoodNutritionReference} from "./types.ts";

// Freeze the product's small reference table with this entry, including its source.
// A later edit to this drink uses its original references, just like ordinary portions.
export function drinkReference(item:FoodLibraryItem):FoodNutritionReference {
  const base=foodNutritionReference(item);
  if(item.category!=="drink"||!item.drinkVariants?.length)return base;
  return {...base,drinkProduct:{brand:item.brand,name:item.name,portion:item.defaultPortion,variants:item.drinkVariants}};
}

type Spec=Pick<DrinkLog,"sugarLevel"|"temperature">;
export function drinkEstimate(reference:FoodNutritionReference|null,spec:Spec,amount:number|null,mode:"serving"|"auto"){
  const product=reference?.drinkProduct;
  if(!product)return {estimatedKcal:calculateDrinkKcal(reference,amount,mode)};
  const row=product.variants.find(v=>v.sugarLevel===spec.sugarLevel&&v.temperature===spec.temperature);
  // Millilitres consumed do not identify a cup size. Never extrapolate from ice or sugar.
  if(!row||(amount===null?mode!=="serving":amount!==row.servingMl))
    return {estimatedKcal:null,kcalMin:null,kcalMax:null,confidence:"low" as const};
  return {estimatedKcal:row.kcal,kcalMin:row.kcalMin,kcalMax:row.kcalMax,confidence:row.confidence};
}
