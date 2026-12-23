/** Apple Health has seven named valence classifications. Values here are representative
 * anchor positions on its continuous [-1, 1] scale, not classification boundaries.
 * Energy is EvaOrbit-only and can be absent for imported Health records. */
export const MOOD_VALENCE = [
 {code:"veryUnpleasant",score:-1,en:"Very unpleasant",zh:"非常不愉快"},
 {code:"unpleasant",score:-2/3,en:"Unpleasant",zh:"不愉快"},
 {code:"slightlyUnpleasant",score:-1/3,en:"Slightly unpleasant",zh:"有点不愉快"},
 {code:"neutral",score:0,en:"Neutral",zh:"中性"},
 {code:"slightlyPleasant",score:1/3,en:"Slightly pleasant",zh:"有点愉快"},
 {code:"pleasant",score:2/3,en:"Pleasant",zh:"愉快"},
 {code:"veryPleasant",score:1,en:"Very pleasant",zh:"非常愉快"},
] as const;
export type MoodValenceCode=typeof MOOD_VALENCE[number]["code"];
export const MOOD_ENERGY = [
 {level:-2,en:"Drained",zh:"精疲力竭"},
 {level:-1,en:"Low energy",zh:"精力偏低"},
 {level:0,en:"Moderate energy",zh:"精力一般"},
 {level:1,en:"Energized",zh:"精力较好"},
 {level:2,en:"Full of energy",zh:"精力充沛"},
] as const;
export type JournalMoodEnergy=typeof MOOD_ENERGY[number]["level"];
export const UUID_PATTERN=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type JournalMoodKind="momentaryEmotion"|"dailyMood";
export const MOOD_LABELS={
 amazed:"惊叹",amused:"愉快",angry:"生气",annoyed:"恼火",anxious:"焦虑",ashamed:"羞愧",brave:"勇敢",calm:"平静",confident:"自信",content:"满足",disappointed:"失望",discouraged:"沮丧",disgusted:"厌恶",drained:"精疲力尽",embarrassed:"尴尬",excited:"兴奋",frustrated:"挫败",grateful:"感激",guilty:"内疚",happy:"开心",hopeful:"充满希望",hopeless:"绝望",indifferent:"冷淡",irritated:"烦躁",jealous:"嫉妒",joyful:"喜悦",lonely:"孤独",overwhelmed:"不堪重负",passionate:"热情",peaceful:"安宁",proud:"自豪",relieved:"如释重负",sad:"伤心",satisfied:"满意",scared:"害怕",stressed:"压力大",surprised:"惊讶",worried:"担忧"
} as const;
export const MOOD_ASSOCIATIONS={
 community:"社区",currentEvents:"时事",dating:"约会",education:"教育",family:"家庭",fitness:"健身",friends:"朋友",health:"健康",hobbies:"兴趣",identity:"自我认同",money:"金钱",partner:"伴侣",selfCare:"自我照顾",spirituality:"精神生活",tasks:"事务",travel:"旅行",weather:"天气",work:"工作"
} as const;
export type MoodLabelCode=keyof typeof MOOD_LABELS;
export type MoodAssociationCode=keyof typeof MOOD_ASSOCIATIONS;
export type MoodPoint={column:number;row:number};
export function moodPoint(u:number,v:number):MoodPoint{
 const clamp=(number:number,max:number)=>Math.max(0,Math.min(max,Math.round(number)));
 return {column:clamp(u*6,6),row:clamp((1-v)*4,4)};
}
export function nearestValence(score:number){return MOOD_VALENCE.reduce((best,current)=>Math.abs(current.score-score)<Math.abs(best.score-score)?current:best);}
export function moodEnergyLabel(level:JournalMoodEnergy|undefined,english:boolean){return MOOD_ENERGY.find(v=>v.level===level)?.[english?"en":"zh"]??"";}
export function moodCodeLabel(code:string,english:boolean){return english?code.replace(/([a-z])([A-Z])/g,"$1 $2").replace(/^./,s=>s.toUpperCase()):({...MOOD_LABELS,...MOOD_ASSOCIATIONS} as Record<string,string>)[code]??code;}

export type MoodTone="green"|"orange"|"rose"|"blue"|"neutral"|"low";
export function moodCardTone(score:number|null,energy?:JournalMoodEnergy):MoodTone{
 if(score===null)return "neutral";
 if(energy!==undefined){if(score===0||energy===0)return "neutral";return score>0?energy>0?"green":"blue":energy>0?"orange":"rose";}
 return score>.3?"green":score<-.3?"low":"neutral";
}
