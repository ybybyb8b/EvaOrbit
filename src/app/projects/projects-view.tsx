"use client";
import {useWorkspaceData,WorkspaceLink as Link} from "@/components/workspace-data-context";
import {useFormPreview,FormPreviewNotice} from "@/components/form-preview";

import { ErrorNotice } from "@/components/error-notice";
import { useServerDataState } from "@/components/use-data-refresh";
import { PageLogAction } from "@/components/bottom-log-core";
import { FormSheet } from "@/components/form-sheet";
import { useLocale } from "@/components/locale-controller";

import { ChoiceSelect } from "@/components/choice-select";
import { type FormEvent, useState } from "react";
import { Icon } from "@/components/icons";
import { PageHeading as PageHeader } from "@/components/page-heading";
import type { ApiError, Project, ProjectStatus } from "@/lib/types";

const statusLabels:Record<ProjectStatus,string>={active:"Active",paused:"Paused",archived:"Archived"};
function updated(value:string){return new Intl.DateTimeFormat("en-US",{month:"short",day:"numeric",year:"numeric"}).format(new Date(value));}
export function ProjectsView({initial}:{initial:Project[]}){
  const {read}=useWorkspaceData(),preview=useFormPreview();
  const {english}=useLocale();
  const projectStatusCopy:Record<ProjectStatus,string>=english?statusLabels:{active:"进行中",paused:"已暂停",archived:"已归档"};
  const [projects,setProjects]=useServerDataState(initial);const [show,setShow]=useState(false);const [saving,setSaving]=useState(false);const [error,setError]=useState("");const [draft,setDraft]=useState({name:"",description:"",status:"active" as ProjectStatus});
  function closeEditor(){
    setShow(false);
    setDraft({name:"",description:"",status:"active"});
    setError("");
  }
  async function submit(event:FormEvent){
    event.preventDefault();
    if(preview||saving)return;
    const fallback=english?"Could not create project.":"无法创建工坊，请重试。";
    setSaving(true);
    setError("");
    try{
      const response=await read("/api/projects",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...draft,description:draft.description||null})});
      const result=await response.json() as Project|ApiError;
      if(!response.ok)throw new Error((result as ApiError).error||fallback);
      setProjects(current=>[result as Project,...current]);
      closeEditor();
    }catch(reason){
      setError(reason instanceof Error?reason.message:fallback);
    }finally{
      setSaving(false);
    }
  }
  return <div className="page projects-page"><PageHeader eyebrow="工作" title="Projects" action={<PageLogAction label="新增工坊" disabled={show || saving} onClick={()=>setShow(true)}><Icon name="plus"/>{english?"New project":"新增工坊"}</PageLogAction>}/>
    {show&&<FormSheet title={english?"Create a project":"新增工坊"} onClose={closeEditor} formId="project-create-form" submitLabel={english?"Create project":"创建工坊"} busy={saving} submitDisabled={preview}>
      <form id="project-create-form" className="editor-card" onSubmit={submit}>
        {preview&&<FormPreviewNotice/>}
        <div className="form-grid">
          <label className="field"><span>Project name</span><input required maxLength={200} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
          <label className="field"><span>Status</span><ChoiceSelect value={draft.status} onChange={e=>setDraft({...draft,status:e.target.value as ProjectStatus})}>{Object.entries(projectStatusCopy).map(([value,label])=><option value={value} key={value}>{label}</option>)}</ChoiceSelect></label>
          <label className="field wide"><span>Description <small>Optional</small></span><textarea rows={3} maxLength={5000} value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})}/></label>
        </div>
        {error&&<ErrorNotice>{error}</ErrorNotice>}
      </form>
    </FormSheet>}
    {projects.length?<div className="project-list">{projects.map(project=><Link href={`/projects/${project.id}`} className="project-row" key={project.id}><div className="project-row-main"><span className="project-status-dot" data-status={project.status}/><div><strong>{project.name}</strong>{project.description&&<p>{project.description}</p>}</div></div><div className="project-counts"><span><b>{project.ideaCount??0}</b> Ideas</span><span><b>{project.doingCount}</b> Doing</span><span><b>{project.toSolveCount}</b> To Solve</span></div><time dateTime={project.updatedAt}>{updated(project.updatedAt)}</time><span className="project-state">{statusLabels[project.status]}</span></Link>)}</div>:<div className="empty-state"><span className="empty-icon"><Icon name="projects"/></span><h2>No projects yet</h2><p>Create EvaOrbit, Refuel, or any personal project you want to keep moving.</p><button className="button secondary" onClick={()=>setShow(true)}><Icon name="plus"/>New project</button></div>}
  </div>;
}
