import {JournalView} from "../journal-view";
import {notFound} from "next/navigation";
export const metadata={title:"Journal"};
export default async function JournalDetailPage({params}:{params:Promise<{id:string}>}){const id=Number((await params).id);if(!Number.isSafeInteger(id)||id<1)notFound();return <JournalView initialId={id}/>;}
