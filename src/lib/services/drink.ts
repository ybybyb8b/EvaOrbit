import "server-only";
import { catalogServingKcal } from "../food-catalog";
import { calculateDrinkKcal } from "../food-calculation";
import { drinkReference, drinkEstimate } from "../drink-variants";
import { validateLibraryLink } from "./food-library-link";
import { placeSupports } from "../place-menu";
import { ValidationError } from "../validation";
import { getRepository } from "../repositories";
import type { NewDrinkLimit, NewDrinkLog } from "../repositories/types";
import type { DrinkKcalMode } from "../types";
import { buildDrinkInputSuggestions } from "../drink-suggestions";
import { buildDrinkPreferenceSummary } from "../drink-preferences";
import { calculateLimitStatus } from "../nutrition";
import { dateInEvaOrbit, dateRange, monthRange, weekRange } from "../time";

export async function listDrinkLogs(input: { date?: string; query?: string; from?: string; to?: string; drinkType?: string; foodPlaceId?: number; drinkMenuId?: number; limit?: number } = {}) {
  const range = input.date ? dateRange(input.date) : null;
  const logs = await (await getRepository()).listDrinkLogs({ from: range?.from ?? input.from, to: range?.to ?? input.to, drinkType: input.drinkType, foodPlaceId: input.foodPlaceId, drinkMenuId:input.drinkMenuId, limit: input.limit });
  const query = input.query?.trim().toLocaleLowerCase();
  return query ? logs.filter((item) => [item.name, item.customName ?? "", item.notes, item.foodPlaceName ?? "", item.foodPlaceCity ?? "", item.foodPlaceLocation ?? "", item.foodPlaceBranch ?? ""].some((value) => value.toLocaleLowerCase().includes(query))) : logs;
}
export async function getTodayDrinks() { return listDrinkLogs({ date: dateInEvaOrbit() }); }
export async function getDrinkLog(id: number) { return (await getRepository()).getDrinkLog(id); }
export async function getDrinkInputSuggestions() { return buildDrinkInputSuggestions(await (await getRepository()).listDrinkLogs()); }
export async function getDrinkPreferenceSummary() { return buildDrinkPreferenceSummary(await (await getRepository()).listDrinkLogs()); }
export async function getDrinkLimits() { return (await getRepository()).listDrinkLimits(); }
export async function checkDrinkLimits(at = new Date()) {
  const repository = await getRepository();
  const limits = (await repository.listDrinkLimits()).filter((limit) => limit.enabled);
  return Promise.all(limits.map(async (limit) => {
    const range = limit.period === "daily" ? dateRange(dateInEvaOrbit(at)) : limit.period === "weekly" ? weekRange(at) : monthRange(at);
    return calculateLimitStatus(limit, await repository.listDrinkLogs(range));
  }));
}
async function validateDrinkLinks(repository:Awaited<ReturnType<typeof getRepository>>,placeId:number|null,menuId:number|null,preserve=false){
 if(placeId!==null){const place=await repository.getFoodPlace(placeId);if(!place||(!preserve&&(place.archivedAt||!placeSupports(place,"drink"))))throw new ValidationError("请选择提供饮品的店铺");}
 if(menuId!==null){const menu=await repository.getFoodDish(menuId);if(!menu||menu.foodPlaceId!==placeId||menu.kind!=="drink"||(!preserve&&menu.archivedAt))throw new ValidationError("饮品菜单不属于所选店铺或已归档");}
}
export async function prepareDrinkLog(repository: Awaited<ReturnType<typeof getRepository>>, request: NewDrinkLog & {libraryBrand?:string}): Promise<NewDrinkLog> {
  const {libraryBrand,...input}=request;
  if(libraryBrand && !input.foodLibraryId && !input.drinkMenuId && input.name){
    const matches=(await repository.searchFoodLibrary(input.name,libraryBrand,{category:"drink"}))
      .filter(item=>item.name===input.name&&item.brand===libraryBrand&&item.category==="drink"&&!item.archivedAt&&
        item.drinkVariants?.length&&(!input.foodPlaceId||!item.foodPlaceId||item.foodPlaceId===input.foodPlaceId));
    if(matches.length===1)input.foodLibraryId=matches[0].id;
  }
  if(input.drinkType==="water")throw new ValidationError("水分类已停用");
  const menu=input.drinkMenuId?await repository.getFoodDish(input.drinkMenuId):null;
  const libraryId=input.foodLibraryId??menu?.foodLibraryId??null;
  await validateLibraryLink(repository,libraryId);
  const library=libraryId?await repository.getFoodLibraryItem(libraryId):null;
  const placeId=input.foodPlaceId??menu?.foodPlaceId??library?.foodPlaceId??null;
  if(library?.foodPlaceId && library.foodPlaceId!==placeId)throw new ValidationError("所选物品不属于该店铺");
  await validateDrinkLinks(repository,placeId,input.drinkMenuId??null);
  const nutritionReference=library?drinkReference(library):null;
  const amount = input.consumedVolumeMl ?? null;
  const mode = input.drinkKcalMode === "serving" && amount !== null ? "auto" : input.drinkKcalMode;
  const linked={...input,foodLibraryId:libraryId,foodPlaceId:placeId,nutritionReference,
    name:menu?.name||input.name||library?.name||"",drinkType:menu?.drinkType??library?.drinkType??input.drinkType};
  if(nutritionReference?.drinkProduct){
    const manual=input.estimatedKcal!=null||input.kcalMin!=null||input.kcalMax!=null;
    const active=mode??(amount===null?"serving":"auto");
    if(manual||active==="manual")return {...linked,drinkKcalMode:"manual"};
    return {...linked,drinkKcalMode:active,...drinkEstimate(nutritionReference,input,amount,active)};
  }
  const estimatedKcal = mode === "manual" ? input.estimatedKcal
    : mode ? calculateDrinkKcal(nutritionReference, amount, mode)
    : input.estimatedKcal ?? calculateDrinkKcal(nutritionReference, amount, "serving");
  return {...linked,drinkKcalMode:mode,estimatedKcal};
}
export async function createDrinkLog(input: NewDrinkLog) {
  const repository = await getRepository();
  const drink=await repository.createDrinkLog(await prepareDrinkLog(repository,input));
  return { drink, limits: await checkDrinkLimits(new Date(drink.occurredAt)) };
}
export async function updateDrinkLog(id: number, input: Record<string, unknown>) {
  const explicitKcal = input.estimatedKcal !== undefined;
  const manualValue = input.estimatedKcal != null;
  const repository = await getRepository();
  const existing = await repository.getDrinkLog(id);
  if (!existing) return null;
  if(input.drinkMenuId && input.drinkMenuId!==existing.drinkMenuId){
    const menu=await repository.getFoodDish(input.drinkMenuId as number);
    if(menu)input={...input,foodPlaceId:input.foodPlaceId??menu.foodPlaceId,foodLibraryId:input.foodLibraryId??menu.foodLibraryId??null};
  }
  if(input.foodLibraryId && input.foodLibraryId!==existing.foodLibraryId && input.foodPlaceId==null){const library=await repository.getFoodLibraryItem(input.foodLibraryId as number);if(library?.foodPlaceId)input={...input,foodPlaceId:library.foodPlaceId};}
  await validateLibraryLink(repository,input.foodLibraryId as number|null|undefined,existing.foodLibraryId);
  const placeId=input.foodPlaceId===undefined?existing.foodPlaceId??null:input.foodPlaceId as number|null;
  const menuId=input.drinkMenuId===undefined?existing.drinkMenuId??null:input.drinkMenuId as number|null;
  await validateDrinkLinks(repository,placeId,menuId,placeId===(existing.foodPlaceId??null)&&menuId===(existing.drinkMenuId??null));
  const menu=menuId!==null&&(menuId!==(existing.drinkMenuId??null)||input.name!==undefined)?await repository.getFoodDish(menuId):null;
  const libraryId=input.foodLibraryId===undefined?existing.foodLibraryId:input.foodLibraryId as number|null;
  const sourceChanged=menuId!==(existing.drinkMenuId??null)||libraryId!==existing.foodLibraryId;
  const requestedMode = input.drinkKcalMode as DrinkKcalMode | undefined;
  const mode = requestedMode ?? (existing.drinkKcalMode && explicitKcal ? "manual" : existing.drinkKcalMode);
  if(sourceChanged){
    const sourceMenu=menuId?await repository.getFoodDish(menuId):null;
    const library=libraryId?await repository.getFoodLibraryItem(libraryId):null;
    if(library?.foodPlaceId && library.foodPlaceId!==placeId)throw new ValidationError("所选物品不属于该店铺");
    input={...input,drinkType:sourceMenu?.drinkType??library?.drinkType??input.drinkType??"other",
      ...(input.customName === undefined && existing.customName ? { customName: null } : {}),
      ...(!mode && !explicitKcal && !library?.drinkVariants?.length && (libraryId||menuId)?{estimatedKcal:catalogServingKcal(library)}:{})};
    if(!menuId && library && !String(input.name??existing.name).trim())input.name=library.name;
  }
  if(input.drinkType==="water" && existing.drinkType!=="water")throw new ValidationError("水分类已停用");
  if(sourceChanged || input.consumedVolumeMl!==undefined || requestedMode || (existing.nutritionReference?.drinkProduct && (input.sugarLevel!==undefined||input.temperature!==undefined||explicitKcal))){
    const library=libraryId && (sourceChanged || !existing.nutritionReference) ? await repository.getFoodLibraryItem(libraryId) : null;
    const reference=sourceChanged?library?drinkReference(library):null:existing.nutritionReference??(library?drinkReference(library):null);
    const amount=(input.consumedVolumeMl===undefined?existing.consumedVolumeMl:input.consumedVolumeMl) as number|null|undefined;
    const activeMode = mode === "serving" && (amount != null || (sourceChanged && requestedMode !== "serving")) ? "auto" : mode;
    input={...input,nutritionReference:reference};
    if(reference?.drinkProduct){
      const spec={sugarLevel:input.sugarLevel===undefined?existing.sugarLevel:input.sugarLevel as string,
        temperature:input.temperature===undefined?existing.temperature:input.temperature as NewDrinkLog["temperature"]};
      const effective=manualValue?"manual":activeMode??(amount==null?"serving":"auto");
      input.drinkKcalMode=effective;
      if(effective!=="manual")Object.assign(input,drinkEstimate(reference,spec,amount??null,effective));
      else if(existing.drinkKcalMode!=="manual"){
        input.kcalMin=input.kcalMin??null;input.kcalMax=input.kcalMax??null;
        input.confidence=input.confidence??"low";
      }
    } else if (activeMode) {
      if(sourceChanged && existing.nutritionReference?.drinkProduct && existing.drinkKcalMode!=="manual"){
        input.kcalMin=input.kcalMin??null;
        input.kcalMax=input.kcalMax??null;
        input.confidence=input.confidence??"low";
      }
      input.drinkKcalMode=activeMode;
      if (activeMode !== "manual") input.estimatedKcal=calculateDrinkKcal(reference,amount??null,activeMode);
    } else if (!explicitKcal && (input.consumedVolumeMl!==undefined || amount!=null)) {
      input.estimatedKcal=calculateDrinkKcal(reference,amount??null,"auto");
    }
  } else if (mode === "manual" && explicitKcal) {
    input.drinkKcalMode="manual";
  }
  const drink = await repository.updateDrinkLog(id, menu?{...input,name:menu.name}:input);
  return drink ? { drink, limits: await checkDrinkLimits(new Date(drink.occurredAt)) } : null;
}
export async function deleteDrinkLog(id: number) { return (await getRepository()).deleteDrinkLog(id); }
export async function createDrinkLimit(input: NewDrinkLimit) { return (await getRepository()).createDrinkLimit(input); }
export async function updateDrinkLimit(id: number, input: Record<string, unknown>) { return (await getRepository()).updateDrinkLimit(id, input); }
export async function deleteDrinkLimit(id: number) { return (await getRepository()).deleteDrinkLimit(id); }
