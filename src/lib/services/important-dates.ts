import {configuredR2Store} from "../r2-store";
import {usesSupabase} from "../config";
import {r2DatePhotoMaxBytes} from "../important-date-background";
import {parseDayAsset} from "../day-r2-ref";
import {readRestoredDayOriginal} from "../day-r2-assets";
import "server-only";
import { getRepository } from "../repositories";
import { parseImportantDateCategory,parseImportantDate } from "../important-dates-validation";

export async function listImportantDates() { return (await getRepository()).listImportantDates(); }
export async function getImportantDate(id:number) { return (await listImportantDates()).find(item=>item.id===id)??null; }
export async function saveImportantDate(id: number | null, value: unknown) { return (await getRepository()).saveImportantDate(id, parseImportantDate(value,usesSupabase()&&configuredR2Store()?r2DatePhotoMaxBytes:undefined)); }
export async function removeImportantDate(id: number) { return (await getRepository()).deleteImportantDate(id); }

export async function listImportantDateCategories() { return (await getRepository()).listImportantDateCategories(); }

export async function saveImportantDateCategory(value:unknown){const input=parseImportantDateCategory(value);return (await getRepository()).saveImportantDateCategory(input.name,input.color);}
export async function getImportantDateBackground(id:number,version:string){const image=await(await getRepository()).getImportantDateBackground(id,version);return parseDayAsset(image)?await readRestoredDayOriginal(image!):image;}
