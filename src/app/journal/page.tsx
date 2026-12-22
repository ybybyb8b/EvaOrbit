import {JournalView} from "./journal-view";
export const metadata={title:"Journal"};
export default async function JournalPage({searchParams}:{searchParams:Promise<{write?:string}>}){return <JournalView initialId={null} initialWrite={(await searchParams).write==="1"}/>;}
