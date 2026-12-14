import {portablePreferences,portableAccountPreferenceKeys,PARLOR_PREFERENCE_PREFIXES} from "./backup-native.ts";
import {readParlorAppearance} from "./parlor-appearance.ts";
export async function browserBackupPreferences(accountId:string){
 const preferences=portablePreferences(localStorage);
 const values=Object.fromEntries(PARLOR_PREFERENCE_PREFIXES.flatMap(prefix=>{const value=localStorage.getItem(prefix+accountId);return value===null?[]:[[prefix,value]];}));
 const stored=await readParlorAppearance(accountId),images:Record<string,string>={};
 for(const [key,blob] of Object.entries(stored))images[key]=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);});
 const scopedValues=Object.fromEntries(portableAccountPreferenceKeys(accountId).flatMap(key=>{const value=localStorage.getItem(key);return value===null?[]:[[key,value]];}));
 return {...preferences,scopedValues,parlor:{values,images}};
}
